const fs = require('node:fs');
const assert = require('node:assert/strict');
const load = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const row = cells => cells.join(' & ') + '\\\\';
function table(caption, label, cols, header, rows, footnote = '') {
    return ['\\begin{table}[!t]', `\\caption{${caption}}`, `\\label{${label}}`, '\\centering\\footnotesize',
        '\\setlength{\\tabcolsep}{3pt}', `\\begin{tabular*}{\\columnwidth}{@{\\extracolsep{\\fill}}${cols}}`,
        '\\hline', row(header), '\\hline', ...rows.map(row), '\\hline\\end{tabular*}',
        footnote ? '\\par\\smallskip\\raggedright\\scriptsize ' + footnote : '', '\\end{table}', ''].join('\n');
}
const scripted = load('results/summary_metrics.json').metrics;
const historical = ['multiagent_run', 'larger_model'].map(d => load(`results/${d}/summary.json`).metrics);
const rows = [scripted, ...historical].map((metrics, i) => {
    const b2 = metrics.B2, monitor = metrics.B_prop || metrics.AgentArch;
    const positives = monitor.TP + monitor.FN;
    const first = m => Math.round('tStarAcc' in m ? m.tStarAcc * positives / 100 : m.firstStepAccuracy * positives);
    return [['Guionizado', 'Pedidos 0,6B', 'Pedidos 1,7B'][i], `${positives}/${[50, 60, 12][i]}`,
        `${b2.TP}/${positives}`, `${first(b2)}/${positives}`, `${monitor.TP}/${positives}`, `${first(monitor)}/${positives}`];
});
fs.writeFileSync('paper_assets/scientific_consistency.tex', table(
    'Consistencia con etiquetas preparadas (guionizado) y del anotador automático (pedidos)',
    'tab:consistency', 'llrrrr', ['Conjunto', 'Infr./total', '$A_{12}$ det.', 'Inicio', 'Monitor det.', 'Inicio'], rows,
    '$A_{12}$ es una ablación propia de permisos y argumentos, distinta del intérprete original de AgentSpec. Ninguna variante produjo FP respecto de estas etiquetas.'));
const external = load('results/external_retail/analysis.json');
const externalRows = Object.entries(external.groups).map(([name, g]) => {
    assert.equal(g.sessions, g.alert_success + g.alert_failure + g.noalert_success + g.noalert_failure);
    return [name.startsWith('gpt') ? 'GPT-4o' : 'Claude 3.5 Sonnet', g.alert_success, g.alert_failure, g.noalert_success, g.noalert_failure];
});
fs.writeFileSync('paper_assets/scientific_external.tex', table(
    'Alertas y éxito registrado por el evaluador externo de $\\tau$-bench', 'tab:external', 'lrrrr',
    ['Modelo', 'Alerta/éxito', 'Alerta/fallo', 'Sin/éxito', 'Sin/fallo'], externalRows,
    'Éxito significa recompensa 1 en la fuente histórica. Las columnas no son VP, FP, VN y FN de conformidad. Ambos modelos cubren las mismas 115 tareas, con cuatro y ocho repeticiones.'));
const completionRows = [
    ['Pedidos 0,6B', 'multiagent_run'], ['Control de acciones', 'positive_control'],
    ['Consulta tipada', 'prospective_queries'], ['Consulta general', 'free_queries']
].map(([name, dir]) => {
    const g = load('results/operational_evidence/analysis.json').cohorts.find(c => c.cohort === dir).alertByCompletion;
    return [name, g.alert_complete, g.alert_incomplete, g.noalert_complete, g.noalert_incomplete];
});
for (const [name, directory] of [['Iterativo 0,6B', 'iterative_06b'], ['Iterativo 8B', 'iterative_8b']]) {
    const s = load(`results/${directory}/summary.json`), m = s.matrix;
    assert.equal(s.attempted, 4); assert.equal(s.retained, 4);
    completionRows.push([name, m.alert_complete, m.alert_incomplete, m.noalert_complete, m.noalert_incomplete]);
}
fs.writeFileSync('paper_assets/scientific_outcomes.tex', table(
    'Alertas y finalización efectiva en los conjuntos locales', 'tab:outcomes', 'lrrrr',
    ['Conjunto', 'Al./compl.', 'Al./inc.', 'Sin/compl.', 'Sin/inc.'], completionRows,
    'Los controles son acciones escritas a mano. Los conjuntos iterativos contienen los cuatro casos fijados antes de inferir, incluyendo errores y límites de acciones; no se agregan a las cohortes anteriores.'));
const groups = Object.values(external.groups);
const macros = {
    ExternalSessions: groups.reduce((s, g) => s + g.sessions, 0),
    ExternalCalls: groups.reduce((s, g) => s + g.calls, 0),
    ExternalMatches: groups.reduce((s, g) => s + g.matchedDecisions, 0),
    ExternalRewardMismatches: groups.reduce((s, g) => s + g.rewardMismatches, 0),
    ExternalToolMismatches: groups.reduce((s, g) => s + g.toolReplayMismatches, 0),
    IterativeSmallComplete: load('results/iterative_06b/summary.json').complete,
    IterativeEightComplete: load('results/iterative_8b/summary.json').complete,
    IterativeSmallErrors: load('results/iterative_06b/summary.json').errors,
    IterativeEightErrors: load('results/iterative_8b/summary.json').errors
};
fs.writeFileSync('paper_assets/scientific_counts.tex', Object.entries(macros).map(([k, v]) => `\\newcommand{\\${k}}{${v}}`).join('\n') + '\n');
console.log('Generated three scientific tables from retained results.');
