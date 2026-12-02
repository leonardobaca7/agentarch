const { AgentArchSpanProcessor } = require('./index');
const { EvidenceAwareSpanProcessor } = require('./evidence_processor');

/** Adapts SDK ReadableSpan objects and isolates verifier state by trace ID. */
class AgentArchOtelProcessor {
    constructor(spec, onAudit = () => {}, options = {}) {
        this.spec = spec;
        this.onAudit = onAudit;
        this.sessions = new Map();
        this.measurementsUs = [];
        this.evidenceMode = options.evidenceMode || 'explicit';
        this.onAssessment = options.onAssessment || (() => {});
        if (!['legacy', 'explicit'].includes(this.evidenceMode)) throw new Error('Unknown evidence mode');
    }

    createSession(historyComplete) {
        return this.evidenceMode === 'legacy' ? new AgentArchSpanProcessor(this.spec)
            : new EvidenceAwareSpanProcessor(this.spec, { historyComplete });
    }

    onStart(span) {
        if (span.name === 'agentarch.session') this.sessions.set(span.spanContext().traceId, this.createSession(true));
    }

    onEnd(span) {
        const context = span.spanContext();
        if (span.name === 'agentarch.session') {
            const verifier = this.sessions.get(context.traceId);
            if (verifier?.getAssessment) this.onAssessment({ traceId: context.traceId, ...verifier.getAssessment() });
            this.sessions.delete(context.traceId);
            return;
        }
        if (!['agentarch.agent_turn', 'agentarch.memory_op', 'agentarch.tool_call'].includes(span.name) &&
            (this.evidenceMode === 'legacy' || span.attributes['agentarch.step'] === undefined)) return;
        if (!this.sessions.has(context.traceId)) {
            this.sessions.set(context.traceId, this.createSession(false));
        }
        const verifier = this.sessions.get(context.traceId);
        const start = process.hrtime.bigint();
        verifier.onEnd({
            name: span.name,
            attr: span.attributes,
            trace_id: context.traceId,
            span_id: context.spanId,
            step: span.attributes['agentarch.step'],
            end_time: span.endTime[0] * 1000 + span.endTime[1] / 1e6
        });
        for (const event of verifier.auditQueue.drain()) this.onAudit(event);
        this.measurementsUs.push(Number(process.hrtime.bigint() - start) / 1000);
    }

    async forceFlush() {}

    async shutdown() {
        this.sessions.clear();
    }
}

module.exports = { AgentArchOtelProcessor };
