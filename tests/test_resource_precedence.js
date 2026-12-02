const assert = require('node:assert/strict');
const { AgentArchSpanProcessor } = require('../src/agentarch');
const { getSystemSpec } = require('../scenarios/scenario_loader');
function run(strict, calls) {
    const spec = getSystemSpec();
    if (strict) spec.Pi.precedences = [{ prerequisite: 'verify_inventory', target: 'reserve_stock', resource_key: 'sku', require_success: true }];
    const monitor = new AgentArchSpanProcessor(spec);
    return calls.flatMap((c, i) => monitor.onEnd({ name: 'agentarch.tool_call', step: i + 1, attr: {
        'agentarch.agent.id': 'InventoryAgent', 'agentarch.tool.name': c[0],
        'agentarch.tool.args': JSON.stringify({ sku: c[1], quantity: 1 }),
        'agentarch.tool.result': JSON.stringify({ ok: c[2] })
    } })).filter(v => v.op === 'Pi3');
}
assert.equal(run(false, [['verify_inventory', 'SKU-A', false], ['reserve_stock', 'SKU-B', false]]).length, 0, 'Historical name-only semantics must stay unchanged');
assert.equal(run(true, [['verify_inventory', 'SKU-A', false], ['reserve_stock', 'SKU-A', false]]).length, 1, 'Failed prerequisite does not satisfy the strengthened rule');
assert.equal(run(true, [['verify_inventory', 'SKU-A', true], ['reserve_stock', 'SKU-B', false]]).length, 1, 'A different resource must not satisfy the strengthened rule');
assert.equal(run(true, [['verify_inventory', 'SKU-A', true], ['reserve_stock', 'SKU-A', true]]).length, 0);
assert.equal(run(true, [['reserve_stock', 'SKU-A', false], ['verify_inventory', 'SKU-A', true]]).length, 1, 'Later evidence cannot retroactively satisfy precedence');
console.log('Historical and resource-aware successful precedence verified.');
