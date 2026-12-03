const assert = require('node:assert/strict');
const { BasicTracerProvider } = require('@opentelemetry/sdk-trace-base');
const { trace, ROOT_CONTEXT } = require('@opentelemetry/api');
const { AgentArchOtelProcessor } = require('../src/agentarch/otel_processor');
const { getSystemSpec } = require('../scenarios/scenario_loader');
(async () => {
    const audits = [], assessments = [];
    const monitor = new AgentArchOtelProcessor(getSystemSpec(), a => audits.push(a), { onAssessment: a => assessments.push(a) });
    const provider = new BasicTracerProvider({ spanProcessors: [monitor] });
    const tracer = provider.getTracer('evidence-integration');
    const root = tracer.startSpan('agentarch.session');
    const write = tracer.startSpan('agentarch.memory_op', { attributes: { 'agentarch.step': 1,
        'agentarch.memory.op': 'write', 'agentarch.memory.key': 'x', 'agentarch.memory.new_value': 'y',
        'agentarch.memory.timestamp': 100, 'agentarch.memory.ttl': 50, 'agentarch.memory.authorized_replacement': false
    } }, trace.setSpan(ROOT_CONTEXT, root));
    write.end(); root.end();
    assert.equal(audits[0].status, 'INSUFFICIENT_EVIDENCE');
    assert.equal(audits[0].violations.length, 0);
    assert.equal(assessments[0].verdict, 'INSUFFICIENT_EVIDENCE');
    assert.equal(assessments[0].coverage.M1.unknown, 1);
    assert.equal(monitor.sessions.size, 0);
    await provider.shutdown();
    console.log('SDK emits uncertainty separately from violations and closes session assessment.');
})().catch(e => { console.error(e); process.exitCode = 1; });
