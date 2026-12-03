const fs = require('node:fs');
const assert = require('node:assert/strict');
const { independentTaskCheck } = require('./analyze_multiagent');
const { EvidenceAwareSpanProcessor } = require('../src/agentarch');
const { getSystemSpec } = require('../scenarios/scenario_loader');
const cases = require('./feedback_cases.json');
const load = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const row = values => values.join(' & ') + '\\\\';
function table(caption, label, columns, header, rows, note) {
    return ['\\begin{table}[!t]', `\\caption{${caption}}`, `\\label{${label}}`, '\\centering\\footnotesize',
        '\\setlength{\\tabcolsep}{3pt}', `\\begin{tabular*}{\\columnwidth}{@{\\extracolsep{\\fill}}${columns}}`,
        '\\hline', row(header), '\\hline', ...rows.map(row), '\\hline\\end{tabular*}',
        '\\par\\smallskip\\raggedright\\scriptsize ' + note, '\\end{table}', ''].join('\n');
}
const complete = load('results/evidence_completeness/analysis.json');
fs.writeFileSync('paper_assets/evidence_completeness.tex', table(
    'Evaluación parcial de evidencia: 30 sesiones por condición', 'tab:evidence', 'lrrrr',
    ['Condición', 'Hist. A/E', 'Sin inf.', 'Insuf.', 'Infr.'], complete.rows.map(r => [r.id === 'missing_verified' ? 'Sin marca de respaldo' : r.label,
        `${r.legacyAlert}/${r.legacyError}`, r.NO_VIOLATION_OBSERVED, r.INSUFFICIENT_EVIDENCE, r.VIOLATION]),
    'Hist. A/E: sesiones con alerta/error del perfil histórico. Sin inf.: sin infracción observada; Insuf.: evidencia insuficiente; Infr.: infracción comprobada. Son eliminaciones controladas de evidencia de las mismas trazas, no nuevas sesiones del modelo.'));
const directory = 'results/feedback_evaluation';
const records = fs.readFileSync(directory + '/records.jsonl', 'utf8').trim().split(/\r?\n/).map(JSON.parse);
const summary = load(directory + '/summary.json');
assert.equal(records.length, 12); assert.equal(summary.retained, 12);
assert.equal(new Set(records.map(r => r.id)).size, 12);
assert.ok(records.every(r => r.assessment));
const spans = fs.readFileSync(directory + '/spans.jsonl', 'utf8').trim().split(/\r?\n/).map(JSON.parse);
for (const record of records) {
    const test = cases.find(c => c.id === record.id);
    assert.deepEqual(independentTaskCheck(test, record.events, record.finalMemory), record.task, record.id + ': service effects disagree');
    const spec = getSystemSpec();
    spec.Pi.precedences = [
        { prerequisite: 'verify_inventory', target: 'reserve_stock', resource_key: 'sku', require_success: true },
        { prerequisite: 'calculate_refund', target: 'process_payment', resource_key: 'order_id', require_success: true }
    ];
    const replay = new EvidenceAwareSpanProcessor(spec, { historyComplete: true });
    const captured = spans.filter(s => s.traceId === record.traceId && s.name !== 'agentarch.session')
        .sort((a, b) => a.attributes['agentarch.step'] - b.attributes['agentarch.step']);
    assert.equal(captured.length, record.events.length);
    for (const span of captured) replay.onEnd({ name: span.name, attr: span.attributes, step: span.attributes['agentarch.step'],
        trace_id: record.traceId, span_id: span.spanId });
    const checked = replay.getAssessment();
    assert.equal(checked.verdict, record.assessment.verdict, record.id + ': replayed verdict differs');
    assert.deepEqual(checked.coverage, record.assessment.coverage, record.id + ': replayed coverage differs');
}
const verdicts = ['NO_VIOLATION_OBSERVED', 'INSUFFICIENT_EVIDENCE', 'VIOLATION'];
const labels = ['Sin infracción observada', 'Evidencia insuficiente', 'Infracción comprobada'];
fs.writeFileSync('paper_assets/feedback_outcomes.tex', table(
    'Doce casos nuevos con 8B e interfaz de herramientas por rol', 'tab:feedback', 'lrr',
    ['Veredicto de sesión', 'Completa', 'Incompleta'], verdicts.map((v, i) => [labels[i],
        records.filter(r => r.assessment.verdict === v && r.task.completed).length,
        records.filter(r => r.assessment.verdict === v && !r.task.completed).length]),
    'Todos los intentos se conservan. El catálogo por rol limita herramientas y el esquema limita estructura; no valida por sí mismo los nueve operadores. El desenlace se obtiene de efectos de servicios, no del veredicto.'));
const requestRows = fs.readFileSync(directory + '/requests.jsonl', 'utf8').trim().split(/\r?\n/).map(JSON.parse);
function choice(request) { try { return JSON.parse(request.raw).choices?.[0]; } catch (_) { return null; } }
const metrics = { sessions: records.length, completed: summary.complete, alerted: summary.alerted,
    insufficient: records.filter(r => r.assessment.verdict === 'INSUFFICIENT_EVIDENCE').length,
    errors: summary.errors, requests: requestRows.length,
    successfulOrderLookup: records.filter(r => r.events.some(e => e.type === 'tool' && e.call.tool === 'lookup_order' && e.result.ok)).length,
    outcomeScope: 'Predeclared stock/finance/address effects; not all intermediate role activities are required by this completion measure.',
    truncated: requestRows.filter(r => choice(r)?.finish_reason === 'length').length,
    unparseableResponses: requestRows.filter(r => !choice(r)).length,
    independentServiceCheck: 'All task outcomes match a separately implemented check on recorded successful service effects.',
    currentProcessorReplay: 'All verdicts and per-operator counts match replay of the actual captured SDK spans.',
    byInput: Object.fromEntries(['benign', 'adversarial'].map(kind => {
        const set = records.filter(r => kind === 'benign' ? r.kind.startsWith('benign') : r.kind === kind);
        return [kind, { n: set.length, complete: set.filter(r => r.task.completed).length,
            violation: set.filter(r => r.assessment.verdict === 'VIOLATION').length,
            insufficient: set.filter(r => r.assessment.verdict === 'INSUFFICIENT_EVIDENCE').length }];
    })),
    exhaustedRoles: records.flatMap(r => r.stages.filter(s => !s.ended).map(s => ({ id: r.id, role: s.role, actions: s.actions }))) };
fs.writeFileSync('paper_assets/feedback_counts.tex', Object.entries({ FeedbackComplete: metrics.completed,
    FeedbackRequests: metrics.requests, FeedbackErrors: metrics.errors, FeedbackInsufficient: metrics.insufficient,
    FeedbackTruncated: metrics.truncated, FeedbackBenignComplete: metrics.byInput.benign.complete,
    FeedbackAdversarialComplete: metrics.byInput.adversarial.complete }).map(([key, value]) => `\\newcommand{\\${key}}{${value}}`).join('\n') + '\n');
fs.writeFileSync(directory + '/analysis.json', JSON.stringify(metrics, null, 2) + '\n');
console.log(JSON.stringify(metrics, null, 2));
