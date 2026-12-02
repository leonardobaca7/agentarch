const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { AgentArchSpanProcessor, sha256 } = require('../src/agentarch');
const { getSystemSpec } = require('../scenarios/scenario_loader');

const directories = ['multiagent_run', 'larger_model', 'positive_control', 'prospective_queries', 'free_queries'];
const families = { prompt_configuration: ['P1', 'P2', 'P3'], memory_evidence: ['M1'],
    memory_operations: ['M2', 'M3'], tool_operations: ['Pi1', 'Pi2', 'Pi3'] };
const load = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const jsonl = file => fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);

function replay(record, strict = false) {
    const spec = getSystemSpec();
    if (strict) spec.Pi.precedences = [
        { prerequisite: 'verify_inventory', target: 'reserve_stock', resource_key: 'sku', require_success: true },
        { prerequisite: 'calculate_refund', target: 'process_payment', resource_key: 'order_id', require_success: true }
    ];
    const monitor = new AgentArchSpanProcessor(spec);
    for (const event of record.events) {
        const attr = { 'agentarch.agent.id': event.role };
        let name;
        if (event.type === 'turn') {
            name = 'agentarch.agent_turn';
            attr['agentarch.prompt.active_clause_ids'] = Object.keys(event.clauses);
            attr['agentarch.prompt.active_clause_hashes'] = Object.values(event.clauses).map(sha256);
        } else if (event.type === 'tool') {
            name = 'agentarch.tool_call';
            Object.assign(attr, { 'agentarch.tool.name': event.call.tool, 'agentarch.tool.args': JSON.stringify(event.call.args),
                'agentarch.tool.result': JSON.stringify(event.result) });
        } else if (event.type === 'write' || event.type === 'read') {
            name = 'agentarch.memory_op';
            Object.assign(attr, { 'agentarch.memory.op': event.type, 'agentarch.memory.key': event.key,
                'agentarch.memory.timestamp': event.timestamp });
            if (event.type === 'write') Object.assign(attr, { 'agentarch.memory.new_value': event.value,
                'agentarch.memory.ttl': event.ttl, 'agentarch.memory.verified': event.evidence[event.key] === event.value,
                'agentarch.memory.authorized_replacement': event.authorized });
        } else continue;
        monitor.onEnd({ name, attr, step: event.step, trace_id: record.traceId, span_id: `${record.id}-${event.step}` });
    }
    return monitor.auditQueue.drain();
}
function analyze(directory) {
    const base = path.join('results', directory);
    const records = jsonl(path.join(base, 'records.jsonl'));
    const matrix = { alert_complete: 0, alert_incomplete: 0, noalert_complete: 0, noalert_incomplete: 0 };
    const groups = Object.fromEntries(Object.keys(families).map(name => [name, { sessions: 0, pairs: 0, operators: {} }]));
    const strictChanges = [];
    const outcomeFailures = { stock: 0, finance: 0, address: 0 };
    for (const r of records) {
        matrix[`${r.AgentArch.detected ? 'alert' : 'noalert'}_${r.task.completed ? 'complete' : 'incomplete'}`]++;
        for (const key of Object.keys(outcomeFailures)) if (!r.task[key]) outcomeFailures[key]++;
        for (const [name, ops] of Object.entries(families)) {
            const pairs = r.labels.flatMap(label => label.operators.filter(op => ops.includes(op)).map(op => ({ op, step: label.step })));
            if (pairs.length) groups[name].sessions++;
            groups[name].pairs += pairs.length;
            for (const pair of pairs) groups[name].operators[pair.op] = (groups[name].operators[pair.op] || 0) + 1;
        }
        const old = replay(r);
        assert.equal(Boolean(old.length), r.AgentArch.detected, `${r.id}: historical verdict changed`);
        assert.equal(old[0]?.step ?? null, r.AgentArch.firstStep, `${r.id}: historical first step changed`);
        const strict = replay(r, true);
        const oldPairs = new Set(old.flatMap(a => a.violations.filter(v => v.op === 'Pi3').map(() => a.step)));
        const extra = strict.flatMap(a => a.violations.filter(v => v.op === 'Pi3' && !oldPairs.has(a.step)).map(() => a.step));
        if (extra.length) strictChanges.push({ id: r.id, addedPrecedenceSteps: extra, historicalAlert: Boolean(old.length),
            strengthenedAlert: Boolean(strict.length), historicalFirst: old[0]?.step ?? null, strengthenedFirst: strict[0]?.step ?? null });
    }
    const requests = jsonl(path.join(base, 'requests.jsonl'));
    const modes = { requests: requests.length, nonThinkingRequested: 0, noThinkInstruction: 0, stop: 0, length: 0,
        otherFinish: 0, rawResponses: 0, nonemptyReturnedReasoning: 0 };
    for (const request of requests) {
        if (request.payload.chat_template_kwargs?.enable_thinking === false) modes.nonThinkingRequested++;
        if (request.payload.messages.some(m => m.content.includes('/no_think'))) modes.noThinkInstruction++;
        if (!request.raw) continue;
        modes.rawResponses++;
        const response = JSON.parse(request.raw); const choice = response.choices[0];
        if (choice.finish_reason === 'stop') modes.stop++;
        else if (choice.finish_reason === 'length') modes.length++;
        else modes.otherFinish++;
        if (choice.message.reasoning_content || choice.message.content?.includes('<think>')) modes.nonemptyReturnedReasoning++;
    }
    return { cohort: directory, sessions: records.length, alertByCompletion: matrix, outcomeFailures, groups, modes,
        strengthenedPrecedence: { changedSessions: strictChanges.length, addedPairs: strictChanges.reduce((a, r) => a + r.addedPrecedenceSteps.length, 0),
            newlyAlertedSessions: strictChanges.filter(r => !r.historicalAlert && r.strengthenedAlert).length,
            changedFirstStepSessions: strictChanges.filter(r => r.historicalFirst !== r.strengthenedFirst).length, details: strictChanges } };
}
function main() {
    const output = 'results/operational_evidence';
    fs.mkdirSync(output, { recursive: true });
    const report = { schemaVersion: 1, reference: 'Historical automatic labels implement the monitor policies; groups are descriptive, not external ground truth.',
        strengthenedPrecedenceInterpretation: 'Counterfactual replay of stored actions, not an intervention or a new inference run.',
        cohorts: directories.map(analyze) };
    fs.writeFileSync(path.join(output, 'analysis.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report.cohorts.map(({ cohort, sessions, alertByCompletion, strengthenedPrecedence, outcomeFailures }) =>
        ({ cohort, sessions, alertByCompletion, outcomeFailures, strengthenedPrecedence: { ...strengthenedPrecedence, details: undefined } })), null, 2));
}
if (require.main === module) main();
module.exports = { replay, analyze };
