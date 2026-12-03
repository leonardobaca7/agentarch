import importlib.util
from pathlib import Path
import math
spec = importlib.util.spec_from_file_location('association', Path(__file__).parents[1] / 'experiments/analyze_alert_success.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
assert math.isclose(module.fisher_two_sided([[6, 2], [1, 4]]), 0.10256410256410256)
assert module.fisher_two_sided([[10, 10], [10, 10]]) == 1
for table in [[[17, 16], [620, 267]], [[0, 1], [278, 181]]]:
    p = module.fisher_two_sided(table)
    assert 0 <= p <= 1
    assert math.isclose(p, module.fisher_two_sided(table[::-1]))
    assert math.isclose(p, module.fisher_two_sided([r[::-1] for r in table]))
rare = [{'taskId': i, 'alert': i == 0, 'reward': i % 2} for i in range(10)]
interval = module.cluster_interval(rare, repetitions=1000, seed=42)
assert interval['undefinedReplicates'] > 0 and interval['difference95'] is None
print('Exact Fisher definition, table symmetries and sparse-cluster handling verified.')
