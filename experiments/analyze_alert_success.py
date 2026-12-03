"""Exploratory alert/success association in the retained external trajectories.

Fisher is computed by integer hypergeometric weights. Cluster bootstrap samples
whole task IDs, retaining all trials and both alert groups within each task.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import platform
import numpy as np


def fisher_two_sided(table):
    (a, b), (c, d) = table
    if any(not isinstance(x, int) or x < 0 for row in table for x in row):
        raise ValueError('Nonnegative integer counts required')
    n, success, total = a + b, a + c, a + b + c + d
    if not total:
        raise ValueError('Empty contingency table')
    failure = total - success
    weight = lambda x: math.comb(success, x) * math.comb(failure, n - x)
    observed = weight(a)
    numerator = sum(weight(x) for x in range(max(0, n - failure), min(n, success) + 1) if weight(x) <= observed)
    return numerator / math.comb(total, n)


def cluster_interval(rows, repetitions=20000, seed=20261202):
    counts = {}
    for row in rows:
        cells = counts.setdefault(row['taskId'], [0, 0, 0, 0])
        index = (0 if row['alert'] else 2) + (0 if row['reward'] == 1 else 1)
        cells[index] += 1
    data = np.asarray([counts[k] for k in sorted(counts)], dtype=np.int64)
    alert_tasks = int((data[:, :2].sum(axis=1) > 0).sum())
    rng = np.random.default_rng(seed)
    samples, undefined = [], 0
    for start in range(0, repetitions, 1000):
        indices = rng.integers(0, len(data), size=(min(1000, repetitions - start), len(data)))
        totals = data[indices].sum(axis=1)
        n_alert, n_other = totals[:, :2].sum(axis=1), totals[:, 2:].sum(axis=1)
        valid = (n_alert > 0) & (n_other > 0)
        undefined += int((~valid).sum())
        samples.extend((totals[valid, 0] / n_alert[valid] - totals[valid, 2] / n_other[valid]).tolist())
    # Percentiles use defined ratios; retain the omitted-denominator count.
    # One exposed task cannot identify between-exposed-task variation.
    interval = np.quantile(samples, [.025, .975], method='linear').tolist() if alert_tasks >= 2 and samples else None
    return {'method': 'Percentile nonparametric bootstrap of task clusters; all trials retained',
            'tasks': len(data), 'tasksWithAlert': alert_tasks, 'repetitions': repetitions,
            'seed': seed, 'undefinedReplicates': undefined, 'definedReplicates': len(samples),
            'difference95': interval,
            'intervalStatus': 'percentiles_of_defined_replicates' if interval else 'not_reported_with_only_one_alert_task'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path, default=Path('results/external_retail/analysis.json'))
    parser.add_argument('--output', type=Path, default=Path('results/alert_success_statistics'))
    args = parser.parse_args()
    if args.output.exists():
        raise FileExistsError('Use a fresh output directory')
    original = json.loads(args.source.read_text(encoding='utf8'))
    groups = {}
    for model, expected in original['groups'].items():
        rows = [r for r in original['details'] if r['id'].startswith(model + '-')]
        cells = [[sum(r['alert'] and r['reward'] == 1 for r in rows),
                  sum(r['alert'] and r['reward'] == 0 for r in rows)],
                 [sum(not r['alert'] and r['reward'] == 1 for r in rows),
                  sum(not r['alert'] and r['reward'] == 0 for r in rows)]]
        (a, b), (c, d) = cells
        assert [a, b, c, d] == [expected[k] for k in ['alert_success', 'alert_failure', 'noalert_success', 'noalert_failure']]
        p_alert, p_other = a / (a + b), c / (c + d)
        groups[model] = {'tableRows': ['alert', 'no_alert'], 'tableColumns': ['success', 'failure'],
                         'table': cells, 'successWithAlert': p_alert, 'successWithoutAlert': p_other,
                         'difference': p_alert - p_other, 'oddsRatioSuccess': a * d / (b * c) if b * c else None,
                         'fisherTwoSided': fisher_two_sided(cells),
                         'fisherInterpretation': 'Exploratory aggregate contrast assuming independent sessions; task-cluster interval handles repeated trials.',
                         'clusterBootstrap': cluster_interval(rows)}
    report = {'schemaVersion': 1, 'source': str(args.source),
              'sourceSha256': hashlib.sha256(args.source.read_bytes()).hexdigest(),
              'scriptSha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
              'python': platform.python_version(), 'numpy': np.__version__,
              'interpretation': 'Observational association with benchmark task reward, separate from conformance accuracy. No causal or independent rule-validity interpretation.',
              'groups': groups}
    args.output.mkdir(parents=True)
    (args.output / 'analysis.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf8')
    print(json.dumps(groups, indent=2))


if __name__ == '__main__':
    main()
