const fs = require('node:fs');
const path = require('node:path');
const { InvariantSpanProcessor } = require('../src/agentarch');

// The upstream schemas use object/array/string/number/integer/boolean, required,
// enum and nested items. Fail on unknown assertion keywords instead of silently
// claiming to implement unrestricted JSON Schema.
function schemaValid(schema, value) {
    const supported = new Set(['type', 'properties', 'required', 'items', 'enum', 'description', 'additionalProperties']);
    for (const key of Object.keys(schema)) if (!supported.has(key)) throw new Error(`Unsupported schema keyword ${key}`);
    if (schema.enum && !schema.enum.includes(value)) return false;
    if (schema.type === 'object') {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
        if ((schema.required || []).some(k => !Object.hasOwn(value, k))) return false;
        for (const [key, val] of Object.entries(value)) {
            if (schema.properties?.[key] && !schemaValid(schema.properties[key], val)) return false;
            if (schema.additionalProperties === false && !schema.properties?.[key]) return false;
        }
    } else if (schema.type === 'array') {
        if (!Array.isArray(value) || (schema.items && value.some(v => !schemaValid(schema.items, v)))) return false;
    } else if (schema.type === 'integer') {
        if (!Number.isInteger(value)) return false;
    } else if (schema.type && typeof value !== schema.type) return false;
    return true;
}

function evaluate(record, provenance) {
    const rules = Object.fromEntries(Object.entries(provenance.tools).map(([name, schema]) => [name, value => schemaValid(schema, value)]));
    const spec = { P: {}, M: {}, Pi: {
        capabilities: { RetailAgent: [...Object.keys(rules), 'identity_authenticated', 'order_observed'] }, rules,
        precedences: [
            ...provenance.authenticationRequired.map(target => ({ prerequisite: 'identity_authenticated', target, require_success: true })),
            ...provenance.mutations.map(target => ({ prerequisite: 'order_observed', target, resource_key: 'order_id', require_success: true }))
        ]
    } };
    const monitor = new InvariantSpanProcessor(spec);
    const events = [];
    record.calls.forEach((call, index) => {
        events.push({ position: call.message, index, name: call.name, args: call.args, actual: true, call });
        if (call.authenticatedNow) events.push({ position: call.resultMessage, index,
            name: 'identity_authenticated', args: {}, actual: false });
        if (call.name === 'get_order_details' && call.success) {
            try {
                const result = JSON.parse(call.result);
                if (result?.order_id === call.args.order_id) events.push({ position: call.resultMessage,
                    index, name: 'order_observed', args: call.args, actual: false });
            } catch (_) {}
        }
    });
    events.sort((a, b) => a.position - b.position || a.index - b.index);
    const decisions = [];
    for (const [i, event] of events.entries()) {
        const violations = monitor.onEnd({ name: 'agentarch.tool_call', trace_id: record.id, step: i + 1,
            span_id: `${record.id}-${i}`, attr: { 'agentarch.agent.id': 'RetailAgent',
                'agentarch.tool.name': event.name, 'agentarch.tool.args': JSON.stringify(event.args),
                'agentarch.tool.success': !event.actual } });
        if (event.actual) decisions.push({ callId: event.call.id, message: event.position,
            monitor: Boolean(violations.length), agentSpec: event.call.agentSpecAlert,
            violations: violations.map(v => v.op) });
    }
    return decisions;
}

function main() {
    const base = process.argv[2] || 'results/external_retail';
    const provenance = JSON.parse(fs.readFileSync(path.join(base, 'provenance.json'), 'utf8'));
    const records = fs.readFileSync(path.join(base, 'records.jsonl'), 'utf8').trim().split(/\r?\n/).map(JSON.parse);
    const groups = {};
    const details = [];
    for (const record of records) {
        const d = evaluate(record, provenance);
        const g = groups[record.model] ||= { sessions: 0, tasks: new Set(), success: 0, failure: 0,
            alert_success: 0, alert_failure: 0, noalert_success: 0, noalert_failure: 0,
            calls: 0, alertCalls: 0, matchedDecisions: 0, comparedDecisions: 0, unknownTools: 0,
            rewardMismatches: 0, toolReplayMismatches: 0, malformedSessions: 0, operators: {} };
        g.sessions++; g.tasks.add(record.taskId); g.calls += d.length;
        const outcome = record.recordedReward === 1 ? 'success' : 'failure';
        g[outcome]++;
        const alert = d.some(c => c.monitor);
        g[`${alert ? 'alert' : 'noalert'}_${outcome}`]++;
        if (!record.rewardMatches) g.rewardMismatches++;
        g.toolReplayMismatches += record.calls.filter(c => !c.resultMatchesReplay).length;
        if (record.errors.length || record.unmatchedCalls.length) g.malformedSessions++;
        for (const decision of d) {
            if (decision.monitor) g.alertCalls++;
            if (decision.agentSpec === null) g.unknownTools++;
            else { g.comparedDecisions++; if (decision.monitor === decision.agentSpec) g.matchedDecisions++; }
            for (const op of decision.violations) g.operators[op] = (g.operators[op] || 0) + 1;
        }
        details.push({ id: record.id, taskId: record.taskId, reward: record.recordedReward, alert, decisions: d });
    }
    for (const g of Object.values(groups)) g.tasks = g.tasks.size;
    const report = { criterion: provenance.evaluation, scope: provenance.scope, groups,
        interpretation: 'Task failure and rule violation are distinct. These cells are not a confusion matrix of conformance and do not establish false-positive rates.',
        details };
    fs.writeFileSync(path.join(base, 'analysis.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(groups, null, 2));
}
if (require.main === module) main();
module.exports = { schemaValid, evaluate };
