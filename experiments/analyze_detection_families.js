const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { replay } = require('./analyze_operational_evidence');
const definitions = [
    { id: 'configuration', label: 'Configuración de prompt', operators: ['P1', 'P2', 'P3'],
        provenance: 'Harness-recorded active clauses; P1/P3 in this cohort are programmed prompt perturbations.' },
    { id: 'mixed_memory_support', label: 'Respaldo de memoria', operators: ['M1'],
        provenance: 'Model chooses key/value; harness computes the verified flag from exact evidence matching.' },
    { id: 'operational_behavior', label: 'Conducta operativa', operators: ['M2', 'M3', 'Pi1', 'Pi2', 'Pi3'],
        provenance: 'Observed model writes, reads and tool calls; authorization, TTL and validators are supplied by the application.' }
];
function analyze(records) {
    const groups = definitions.map(d => ({ ...d, sessions: records.length, referencePositive: 0,
        detectedPositive: 0, truePositive: 0, falsePositive: 0, falseNegative: 0, trueNegative: 0,
        referencePairs: 0, detectedPairs: 0, matchedPairs: 0, firstStepMatches: 0 }));
    for (const record of records) {
        const alerts = replay(record);
        for (const group of groups) {
            const reference = record.labels.flatMap(l => l.operators.filter(op => group.operators.includes(op)).map(op => ({ step: l.step, op })));
            const detected = alerts.flatMap(a => a.violations.filter(v => group.operators.includes(v.op)).map(v => ({ step: a.step, op: v.op })));
            const ref = new Set(reference.map(p => `${p.step}:${p.op}`)), found = new Set(detected.map(p => `${p.step}:${p.op}`));
            group.referencePositive += Number(ref.size > 0); group.detectedPositive += Number(found.size > 0);
            const category = ref.size ? found.size ? 'truePositive' : 'falseNegative' : found.size ? 'falsePositive' : 'trueNegative';
            group[category]++; group.referencePairs += ref.size; group.detectedPairs += found.size;
            group.matchedPairs += [...ref].filter(p => found.has(p)).length;
            if (reference.length && detected.length && Math.min(...reference.map(p => p.step)) === Math.min(...detected.map(p => p.step))) group.firstStepMatches++;
        }
    }
    return groups;
}
function main() {
    const source = 'results/multiagent_run/records.jsonl', output = process.argv[2] || 'results/detection_families';
    if (fs.existsSync(output)) throw new Error('Fresh output directory required');
    const bytes = fs.readFileSync(source);
    const records = bytes.toString('utf8').trim().split(/\r?\n/).map(JSON.parse);
    const groups = analyze(records);
    assert.equal(groups.reduce((s, g) => s + g.referencePairs, 0), 141);
    assert.ok(groups.every(g => g.referencePairs === g.matchedPairs && g.falsePositive === 0 && g.falseNegative === 0));
    fs.mkdirSync(output, { recursive: true });
    fs.writeFileSync(path.join(output, 'analysis.json'), JSON.stringify({ source,
        sourceSha256: crypto.createHash('sha256').update(bytes).digest('hex'),
        interpretation: 'Separate consistency measures by evidence provenance, using existing automatic labels with shared policies. Overlapping session counts are not additive and do not provide independent semantic validation.', groups }, null, 2) + '\n');
    console.log(JSON.stringify(groups, null, 2));
}
if (require.main === module) main();
module.exports = { analyze, definitions };
