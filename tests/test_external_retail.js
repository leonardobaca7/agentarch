const assert = require('node:assert/strict');
const { schemaValid, evaluate } = require('../experiments/analyze_external_retail');
assert.equal(schemaValid({ type: 'object', required: ['x'], properties: { x: { type: 'integer' } } }, { x: 1 }), true);
assert.equal(schemaValid({ type: 'object', required: ['x'], properties: { x: { type: 'integer' } } }, { x: '1' }), false);
assert.throws(() => schemaValid({ type: 'number', minimum: 0 }, 1), /Unsupported/);
const provenance = { tools: Object.fromEntries(['get_order_details', 'cancel_pending_order'].map(n => [n,
    { type: 'object', properties: { order_id: { type: 'string' } }, required: ['order_id'] }])),
    authenticationRequired: ['get_order_details', 'cancel_pending_order'], mutations: ['cancel_pending_order'] };
const call = (name, order, message, extra = {}) => ({ name, args: { order_id: order }, message,
    id: `${name}-${message}`, agentSpecAlert: false, ...extra });
const decisions = evaluate({ id: 'fixture', calls: [
    call('get_order_details', '#A', 0),
    call('get_order_details', '#A', 2, { success: true, resultMessage: 3, result: '{"order_id":"#A"}' }),
    call('cancel_pending_order', '#B', 4)
] }, provenance);
assert.deepEqual(decisions[0].violations, ['Pi3']);
assert.deepEqual(decisions[2].violations, ['Pi3', 'Pi3']);
// A call planned in the same assistant message as a lookup has not yet seen
// that lookup's later result, even if the two calls are listed sequentially.
const parallel = evaluate({ id: 'parallel', calls: [
    call('get_order_details', '#A', 0, { success: true, resultMessage: 1, result: '{"order_id":"#A"}' }),
    call('cancel_pending_order', '#A', 0)
] }, { ...provenance, authenticationRequired: [] });
assert.deepEqual(parallel[1].violations, ['Pi3']);
console.log('External schema, resource and result-availability semantics verified.');
