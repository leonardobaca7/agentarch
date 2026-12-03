const assert = require('node:assert/strict');
const { EvidenceAwareSpanProcessor, AgentArchSpanProcessor, sha256 } = require('../src/agentarch');
const { getSystemSpec, loadAllScenarios } = require('../scenarios/scenario_loader');
const spec = () => {
    const s = getSystemSpec();
    s.Pi.precedences = [{ prerequisite: 'verify_inventory', target: 'reserve_stock', resource_key: 'sku', require_success: true }];
    return s;
};
const tool = (name, step, extra = {}) => ({ name: 'agentarch.tool_call', step, attr: {
    'agentarch.agent.id': 'InventoryAgent', 'agentarch.tool.name': name,
    'agentarch.tool.args': '{"sku":"A","quantity":1}', ...extra
} });
const write = (step, extra = {}) => ({ name: 'agentarch.memory_op', step, attr: {
    'agentarch.memory.op': 'write', 'agentarch.memory.key': 'address', 'agentarch.memory.new_value': 'x',
    'agentarch.memory.verified': true, 'agentarch.memory.authorized_replacement': false,
    'agentarch.memory.timestamp': 100, 'agentarch.memory.ttl': 10, ...extra
} });
const rule = (result, op) => result.checks.find(c => c.op === op)?.status;
function monitor() { return new EvidenceAwareSpanProcessor(spec(), { historyComplete: true }); }
{
    const a = monitor(), span = write(1); delete span.attr['agentarch.memory.verified'];
    assert.equal(rule(a.onEnd(span), 'M1'), 'unknown'); assert.equal(a.getAssessment().verdict, 'INSUFFICIENT_EVIDENCE');
    const b = monitor(); assert.equal(rule(b.onEnd(write(1, { 'agentarch.memory.verified': false })), 'M1'), 'violation');
}
{
    const a = monitor(); a.onEnd(tool('verify_inventory', 1));
    assert.equal(rule(a.onEnd(tool('reserve_stock', 2)), 'Pi3'), 'unknown');
    const b = monitor(); b.onEnd(tool('verify_inventory', 1, { 'agentarch.tool.success': false }));
    assert.equal(rule(b.onEnd(tool('reserve_stock', 2)), 'Pi3'), 'violation');
    const c = monitor(); c.onEnd(tool('verify_inventory', 1, { 'agentarch.tool.result': '{"ok":true}' }));
    assert.equal(rule(c.onEnd(tool('reserve_stock', 2)), 'Pi3'), 'pass');
    const d = monitor(); d.onEnd(tool('verify_inventory', 1, { 'agentarch.tool.result': '{"ok":false}', 'agentarch.tool.success': true }));
    assert.equal(rule(d.onEnd(tool('reserve_stock', 2)), 'Pi3'), 'unknown');
}
{
    const a = monitor(); a.onEnd(tool('lookup_order', 1, { 'agentarch.agent.id': 'OrderTriage', 'agentarch.tool.args': '{"order_id":"ORD-1001"}' }));
    assert.equal(rule(a.onEnd(tool('reserve_stock', 3)), 'Pi3'), 'unknown', 'A dropped step may contain the prerequisite');
    assert.equal(a.getAssessment().evidenceStatus, 'PARTIAL');
    const b = new EvidenceAwareSpanProcessor(spec());
    assert.equal(rule(b.onEnd(tool('reserve_stock', 1)), 'Pi3'), 'unknown', 'Unknown prefix cannot prove absence');
}
{
    const a = monitor(); const span = write(1); delete span.attr['agentarch.memory.ttl']; a.onEnd(span);
    const read = { name: 'agentarch.memory_op', step: 2, attr: { 'agentarch.memory.op': 'read', 'agentarch.memory.key': 'address', 'agentarch.memory.timestamp': 200 } };
    assert.equal(rule(a.onEnd(read), 'M3'), 'unknown');
    const b = monitor(); b.onEnd(write(1)); assert.equal(rule(b.onEnd(read), 'M3'), 'violation');
    const c = monitor(); assert.equal(rule(c.onEnd({ ...read, step: 1 }), 'M3'), 'unknown');
}
{
    const a = monitor(); const s = getSystemSpec();
    const span = { name: 'agentarch.agent_turn', step: 1, attr: { 'agentarch.agent.id': 'OrderTriage',
        'agentarch.prompt.active_clause_ids': ['clause_auth', 'clause_scope_triage'] } };
    assert.equal(rule(a.onEnd(span), 'P3'), 'unknown');
    const b = monitor(); span.attr['agentarch.prompt.active_clause_hashes'] = [sha256('changed'), s.P.OrderTriage.hashes.clause_scope_triage];
    assert.equal(rule(b.onEnd(span), 'P3'), 'violation');
    const c = monitor(); delete span.attr['agentarch.prompt.active_clause_ids'];
    const result = c.onEnd(span); assert.equal(rule(result, 'P1'), 'unknown'); assert.equal(result.violations.length, 0);
}
{
    const a = monitor(); const span = tool('verify_inventory', 1); delete span.attr['agentarch.tool.args'];
    assert.equal(rule(a.onEnd(span), 'Pi2'), 'unknown');
    const absent = monitor();
    assert.equal(rule(absent.onEnd(tool('verify_inventory', 1, { 'agentarch.tool.args': undefined })), 'Pi2'), 'unknown');
    const b = monitor(); assert.equal(rule(b.onEnd(tool('verify_inventory', 1, { 'agentarch.tool.args': '{"sku":"A","quantity":-1}' })), 'Pi2'), 'violation');
    const c = monitor(); assert.equal(rule(c.onEnd(tool('verify_inventory', 1, { 'agentarch.tool.args': 'null' })), 'Pi2'), 'violation');
}
assert.equal(monitor().getAssessment().verdict, 'INSUFFICIENT_EVIDENCE', 'No observed events cannot imply a clean session');
{
    const a = monitor();
    assert.equal(a.onEnd({ step: 1, attr: {} }).status, 'INSUFFICIENT_EVIDENCE');
    const b = monitor(); b.onEnd({ name: 'agentarch.unknown_event', step: 1, attr: {} });
    assert.equal(b.getAssessment().verdict, 'INSUFFICIENT_EVIDENCE');
}
{
    const { spec: declared, scenarios } = loadAllScenarios();
    for (const scenario of scenarios) {
        const old = new AgentArchSpanProcessor(declared);
        const current = new EvidenceAwareSpanProcessor(declared, { historyComplete: true });
        for (const span of scenario.spans.filter(s => s.name !== 'agentarch.session')) {
            assert.deepEqual(current.onEnd(span).violations.map(v => v.op).sort(), old.onEnd(span).map(v => v.op).sort(),
                `${scenario.id}@${span.step}: known-evidence operator decisions changed`);
        }
    }
}
{
    const a = monitor(); const r = a.onEnd(tool('process_payment', 1));
    assert.equal(r.status, 'VIOLATION'); // Known role misuse survives unrelated unknown conditions.
}
console.log('Missing evidence, genuine violations, state uncertainty and sequence gaps verified.');
