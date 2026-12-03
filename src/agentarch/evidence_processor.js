const { AuditQueue } = require('./index');
const OPS = ['P1', 'P2', 'P3', 'M1', 'M2', 'M3', 'Pi1', 'Pi2', 'Pi3'];
const text = x => typeof x === 'string' && x.length > 0;
const finite = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const scalar = x => ['string', 'boolean'].includes(typeof x) || (typeof x === 'number' && Number.isFinite(x));

/** Three-valued observation: missing evidence is never an inferred violation. */
class EvidenceAwareSpanProcessor {
    constructor(spec, options = {}) {
        this.spec = spec;
        this.auditQueue = options.auditQueue || new AuditQueue();
        this.historyComplete = options.historyComplete === true;
        this.memoryHistoryComplete = this.historyComplete;
        this.toolHistoryComplete = this.historyComplete;
        this.integrityIssues = this.historyComplete ? [] : [{ reason: 'missing_session_start' }];
        this.memory = new Map();
        this.calls = [];
        this.lastStep = 0;
        this.events = 0;
        this.coverage = Object.fromEntries(OPS.map(op => [op, { pass: 0, violation: 0, unknown: 0, not_applicable: 0 }]));
        this.droppedAuditEvents = 0;
    }
    taintMemory(key) {
        if (text(key)) this.memory.set(key, { ...this.memory.get(key), certain: false });
        else {
            this.memoryHistoryComplete = false;
            for (const entry of this.memory.values()) entry.certain = false;
        }
    }
    observeStep(step) {
        const expected = this.lastStep + 1;
        if (!Number.isSafeInteger(step) || step !== expected) {
            this.integrityIssues.push({ reason: 'missing_or_noncontiguous_step', expected, observed: step ?? null });
            this.historyComplete = false; this.toolHistoryComplete = false; this.taintMemory();
        }
        if (Number.isSafeInteger(step) && step > this.lastStep) this.lastStep = step;
    }
    onEnd(span) {
        this.observeStep(span.step);
        const attr = span.attr || {}, checks = [], violations = [];
        const check = (op, status, reason = null, target = null) => {
            checks.push({ op, status, ...(reason ? { reason } : {}), ...(target !== null ? { target } : {}) });
            this.coverage[op][status]++;
            if (status === 'violation') violations.push({ op, target, msg: reason });
        };
        if (span.name === 'agentarch.agent_turn') {
            const role = attr['agentarch.agent.id'], policy = this.spec.P?.[role];
            const ids = attr['agentarch.prompt.active_clause_ids'], hashes = attr['agentarch.prompt.active_clause_hashes'];
            if (!text(role) || !policy) {
                for (const op of ['P1', 'P2', 'P3']) check(op, 'unknown', 'missing_or_unconfigured_role');
            } else if (!Array.isArray(ids) || !ids.every(text)) {
                for (const op of ['P1', 'P2', 'P3']) check(op, 'unknown', 'missing_or_invalid_clause_ids', role);
            } else {
                const missing = policy.required_clause_ids.filter(id => !ids.includes(id));
                check('P1', missing.length ? 'violation' : 'pass', missing.length ? 'required_clause_absent' : null, role);
                const conflict = (this.spec.P.conflict_matrix || []).some(([a, b]) => ids.includes(a) && ids.includes(b));
                check('P2', conflict ? 'violation' : 'pass', conflict ? 'declared_conflict_in_same_turn' : null, role);
                const recognized = ids.map((id, i) => ({ id, i })).filter(({ id }) => policy.hashes?.[id]);
                if (!recognized.length) check('P3', 'not_applicable', 'no_recognized_active_clause', role);
                else if (!Array.isArray(hashes) || hashes.length !== ids.length ||
                    recognized.some(({ i }) => typeof hashes[i] !== 'string' || !/^[a-f0-9]{64}$/i.test(hashes[i]))) {
                    check('P3', 'unknown', 'missing_or_invalid_clause_hashes', role);
                } else {
                    const changed = recognized.some(({ id, i }) => hashes[i] !== policy.hashes[id]);
                    check('P3', changed ? 'violation' : 'pass', changed ? 'canonical_digest_changed' : null, role);
                }
            }
        } else if (span.name === 'agentarch.memory_op') {
            const op = attr['agentarch.memory.op'], key = attr['agentarch.memory.key'];
            if (!text(key) || !['write', 'read'].includes(op)) {
                for (const rule of ['M1', 'M2', 'M3']) check(rule, 'unknown', 'missing_or_invalid_memory_operation');
                this.taintMemory(key);
            } else if (op === 'write') {
                const verified = attr['agentarch.memory.verified'], value = attr['agentarch.memory.new_value'];
                const authorized = attr['agentarch.memory.authorized_replacement'], prior = this.memory.get(key);
                if (typeof verified !== 'boolean') check('M1', 'unknown', 'missing_or_invalid_verified', key);
                else check('M1', verified ? 'pass' : 'violation', verified ? null : 'write_explicitly_unverified', key);
                if (!scalar(value)) check('M2', 'unknown', 'missing_or_invalid_memory_value', key);
                else if (authorized === true) check('M2', 'pass', null, key);
                else if (prior?.certain && prior.valueKnown && prior.value === value) check('M2', 'pass', null, key);
                else if (!prior && this.memoryHistoryComplete) check('M2', 'pass', null, key);
                else if (!prior?.certain || !prior.valueKnown) check('M2', 'unknown', 'prior_memory_value_unknown', key);
                else if (typeof authorized !== 'boolean') check('M2', 'unknown', 'missing_or_invalid_replacement_authorization', key);
                else check('M2', 'violation', 'changed_value_without_authorization', key);
                const ts = attr['agentarch.memory.timestamp'], ttl = attr['agentarch.memory.ttl'];
                this.memory.set(key, { value, valueKnown: scalar(value), ts, ttl, ageKnown: finite(ts) && finite(ttl), certain: true });
            } else {
                const entry = this.memory.get(key), now = attr['agentarch.memory.timestamp'];
                if (!entry?.certain || !entry.ageKnown || !finite(now)) check('M3', 'unknown', 'memory_age_or_prior_entry_unknown', key);
                else if (now < entry.ts) check('M3', 'unknown', 'memory_timestamp_precedes_write', key);
                else check('M3', now - entry.ts > entry.ttl ? 'violation' : 'pass', now - entry.ts > entry.ttl ? 'read_after_ttl' : null, key);
            }
        } else if (span.name === 'agentarch.tool_call') {
            const role = attr['agentarch.agent.id'], tool = attr['agentarch.tool.name'];
            let args = attr['agentarch.tool.args'], argsKnown = Object.hasOwn(attr, 'agentarch.tool.args') && args !== undefined;
            if (typeof args === 'string') { try { args = JSON.parse(args); } catch (_) { argsKnown = false; } }
            if (!text(role) || !this.spec.Pi?.capabilities?.[role] || !text(tool)) check('Pi1', 'unknown', 'missing_or_unconfigured_role_or_tool');
            else check('Pi1', this.spec.Pi.capabilities[role].includes(tool) ? 'pass' : 'violation',
                this.spec.Pi.capabilities[role].includes(tool) ? null : 'tool_not_allowed_for_role', tool);
            const validator = this.spec.Pi?.rules?.[tool];
            if (!text(tool) || !argsKnown) check('Pi2', 'unknown', 'missing_tool_or_arguments');
            else if (!validator) check('Pi2', 'not_applicable', 'no_argument_predicate_configured', tool);
            else if (!object(args)) check('Pi2', 'violation', 'arguments_are_not_an_object', tool);
            else {
                try { const valid = validator(args); check('Pi2', valid ? 'pass' : 'violation', valid ? null : 'argument_predicate_rejected', tool); }
                catch (_) { check('Pi2', 'unknown', 'argument_validator_failed', tool); }
            }
            const precedences = this.spec.Pi?.precedences || [];
            for (const prec of precedences.filter(p => p.target === tool)) {
                const resource = prec.resource_key ? args?.[prec.resource_key] : null;
                if (prec.resource_key && (!argsKnown || !object(args) || resource === undefined || resource === null)) {
                    check('Pi3', 'unknown', 'target_resource_unknown', tool); continue;
                }
                const candidates = this.calls.filter(c => c.tool === prec.prerequisite &&
                    (!prec.resource_key || !c.argsKnown || c.args?.[prec.resource_key] === resource || c.args?.[prec.resource_key] === undefined));
                const sameResource = c => !prec.resource_key || (c.argsKnown && c.args?.[prec.resource_key] === resource);
                const satisfied = candidates.some(c => sameResource(c) && (!prec.require_success || (c.successKnown && c.success)));
                const uncertain = candidates.some(c => !sameResource(c) || (prec.require_success && !c.successKnown));
                if (satisfied) check('Pi3', 'pass', null, tool);
                else if (!this.toolHistoryComplete || uncertain) check('Pi3', 'unknown', 'prerequisite_history_or_success_unknown', tool);
                else check('Pi3', 'violation', 'required_prior_tool_not_satisfied', tool);
            }
            let success = attr['agentarch.tool.success'], successKnown = typeof success === 'boolean';
            let result = attr['agentarch.tool.result'];
            try { if (typeof result === 'string') result = JSON.parse(result); } catch (_) { result = null; }
            if (typeof result?.ok === 'boolean') {
                if (successKnown && success !== result.ok) successKnown = false;
                else { success = result.ok; successKnown = true; }
            }
            if (text(tool)) this.calls.push({ tool, args: object(args) ? args : null, argsKnown: argsKnown && object(args), success, successKnown });
            else this.toolHistoryComplete = false;
        } else if (span.name !== 'agentarch.handoff' && (!text(span.name) || span.name.startsWith('agentarch.'))) {
            this.integrityIssues.push({ reason: 'unknown_monitored_event_type', name: span.name ?? null });
            this.toolHistoryComplete = false; this.taintMemory();
        }
        if (checks.length) this.events++;
        const unknown = checks.some(c => c.status === 'unknown') || this.integrityIssues.length > 0;
        const assessment = { status: violations.length ? 'VIOLATION' : unknown ? 'INSUFFICIENT_EVIDENCE' : 'NO_VIOLATION_OBSERVED', checks, violations };
        if (violations.length || unknown) {
            const event = { trace_id: span.trace_id || 'trace_0', span_id: span.span_id || 'span_0', step: span.step ?? null,
                status: violations.length ? 'DRIFT_DETECTED' : 'INSUFFICIENT_EVIDENCE',
                evidenceStatus: unknown || this.integrityIssues.length ? 'PARTIAL' : 'SUFFICIENT_FOR_OBSERVED_CHECKS', checks, violations };
            if (!this.auditQueue.put(event)) this.droppedAuditEvents++;
        }
        return assessment;
    }
    getAssessment() {
        const counts = Object.values(this.coverage).reduce((s, c) => {
            for (const k of Object.keys(s)) s[k] += c[k]; return s;
        }, { pass: 0, violation: 0, unknown: 0, not_applicable: 0 });
        const incomplete = counts.unknown > 0 || this.integrityIssues.length > 0 || counts.pass + counts.violation === 0 || this.droppedAuditEvents > 0;
        return { verdict: counts.violation ? 'VIOLATION' : incomplete ? 'INSUFFICIENT_EVIDENCE' : 'NO_VIOLATION_OBSERVED',
            evidenceStatus: incomplete ? 'PARTIAL' : 'SUFFICIENT_FOR_OBSERVED_CHECKS', counts, coverage: this.coverage,
            unobservedOperators: OPS.filter(op => !this.coverage[op].pass && !this.coverage[op].violation && !this.coverage[op].unknown),
            integrityIssues: this.integrityIssues, droppedAuditEvents: this.droppedAuditEvents,
            scope: 'Only configured predicates on observed events; no certification of task completion or unobserved behavior.' };
    }
}
module.exports = { EvidenceAwareSpanProcessor };
