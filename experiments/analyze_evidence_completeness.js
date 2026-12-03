const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { AgentArchSpanProcessor, EvidenceAwareSpanProcessor } = require('../src/agentarch');
const { getSystemSpec } = require('../scenarios/scenario_loader');
const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const source = 'results/prospective_queries/spans.jsonl';
const conditions = [
    { id: 'complete', label: 'Completa', modify() {} },
    { id: 'missing_ids', label: 'Sin IDs de cláusulas', modify(s) { delete s.attr['agentarch.prompt.active_clause_ids']; } },
    { id: 'missing_hashes', label: 'Sin hashes', modify(s) { delete s.attr['agentarch.prompt.active_clause_hashes']; } },
    { id: 'missing_verified', label: 'Sin respaldo', modify(s) { delete s.attr['agentarch.memory.verified']; } },
    { id: 'missing_ttl', label: 'Sin TTL', modify(s) { delete s.attr['agentarch.memory.ttl']; } },
    { id: 'missing_arguments', label: 'Sin argumentos', modify(s) { delete s.attr['agentarch.tool.args']; } },
    { id: 'missing_tool_event', label: 'Sin un tramo de herramienta', drop: true, modify() {} },
    { id: 'missing_session_start', label: 'Sin inicio de sesión', prefixUnknown: true, modify() {} },
    { id: 'unused_result_removed', label: 'Sin resultado no requerido', modify(s) { delete s.attr['agentarch.tool.result']; delete s.attr['agentarch.tool.success']; } }
];
function main() {
    const output = process.argv[2] || 'results/evidence_completeness';
    if (fs.existsSync(output)) throw new Error('Fresh output directory required');
    fs.mkdirSync(output, { recursive: true });
    const groups = new Map();
    for (const span of fs.readFileSync(source, 'utf8').trim().split(/\r?\n/).map(JSON.parse)) {
        const list = groups.get(span.traceId) || []; list.push(span); groups.set(span.traceId, list);
    }
    const rows = [], details = [];
    for (const condition of conditions) {
        const row = { id: condition.id, label: condition.label, sessions: 0, legacyAlert: 0, legacyError: 0,
            NO_VIOLATION_OBSERVED: 0, INSUFFICIENT_EVIDENCE: 0, VIOLATION: 0, partialEvidence: 0, unknownChecks: {} };
        for (const [traceId, captured] of groups) {
            const sorted = captured.filter(s => s.name !== 'agentarch.session').map(s => ({ name: s.name,
                step: s.attributes['agentarch.step'], trace_id: traceId, span_id: s.spanId, attr: structuredClone(s.attributes) }))
                .sort((a, b) => a.step - b.step);
            const firstTool = sorted.findIndex(s => s.name === 'agentarch.tool_call');
            const spans = sorted.filter((_, i) => !condition.drop || i !== firstTool);
            const explicit = new EvidenceAwareSpanProcessor(getSystemSpec(), { historyComplete: !condition.prefixUnknown });
            const legacy = new AgentArchSpanProcessor(getSystemSpec());
            let legacyError = null;
            for (const span of spans) {
                condition.modify(span);
                explicit.onEnd(span);
                if (!legacyError) { try { legacy.onEnd(span); } catch (e) { legacyError = e.message; } }
            }
            const assessment = explicit.getAssessment(), legacyAlerts = legacy.auditQueue.drain();
            row.sessions++; row[assessment.verdict]++;
            if (assessment.evidenceStatus === 'PARTIAL') row.partialEvidence++;
            if (legacyAlerts.length) row.legacyAlert++;
            if (legacyError) row.legacyError++;
            for (const [op, count] of Object.entries(assessment.coverage)) if (count.unknown) row.unknownChecks[op] = (row.unknownChecks[op] || 0) + count.unknown;
            details.push({ traceId, condition: condition.id, legacyAlert: Boolean(legacyAlerts.length), legacyError,
                verdict: assessment.verdict, evidenceStatus: assessment.evidenceStatus, counts: assessment.counts,
                integrityIssues: assessment.integrityIssues });
        }
        assert.equal(row.sessions, 30);
        assert.equal(row.VIOLATION, 0, 'Removing evidence must not manufacture violations');
        if (['complete', 'unused_result_removed'].includes(condition.id)) assert.equal(row.NO_VIOLATION_OBSERVED, 30);
        else assert.equal(row.INSUFFICIENT_EVIDENCE, 30);
        rows.push(row);
    }
    const report = { source, sourceSha256: digest(source), scriptSha256: digest(__filename),
        processorSha256: digest('src/agentarch/evidence_processor.js'),
        design: 'Paired deterministic removal of specified metadata/events in all 30 recorded typed-query sessions. No new inference or independently labeled behavioral faults. Legacy errors are reported, not counted as clean sessions.',
        interpretation: 'Tests explicit handling of unavailable evidence; does not establish semantic truth, missing-event detection without sequence markers, or a false-positive rate for all nine rules.', rows, details };
    fs.writeFileSync(path.join(output, 'analysis.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(rows, null, 2));
}
if (require.main === module) main();
module.exports = { conditions };
