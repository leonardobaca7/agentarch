const assert = require('node:assert/strict');
const { runRole } = require('../experiments/run_iterative_evaluation');
(async () => {
    const messages = [{ role: 'user', content: 'request' }];
    let observed = false;
    const result = await runRole(messages, async (history, index) => {
        if (index === 0) return { action: 'tool', name: 'verify_inventory', args: {} };
        assert.equal(JSON.parse(history.at(-1).content.replace('Observed action result: ', '')).stock, 7);
        observed = true;
        return { action: 'done', name: '', args: {} };
    }, async () => ({ ok: true, stock: 7 }), 3);
    assert.equal(observed, true);
    assert.equal(result.ended, true);
    const exhausted = await runRole([], async () => ({ action: 'read', name: 'x', args: {} }), async () => ({}), 2);
    assert.deepEqual(exhausted, { ended: false, actions: 2 });
    console.log('Sequential feedback and retained budget exhaustion verified.');
})().catch(error => { console.error(error); process.exitCode = 1; });
