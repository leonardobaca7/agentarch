"""Regression against the original tau-bench action translator, offline only."""
import argparse
from pathlib import Path
import os
import sys

os.environ['LITELLM_LOCAL_MODEL_COST_MAP'] = 'True'
p = argparse.ArgumentParser()
p.add_argument('--tau', type=Path, required=True)
p.add_argument('--deps', type=Path)
args = p.parse_args()
if args.deps:
    sys.path.insert(0, str(args.deps.resolve()))
sys.path.insert(0, str(args.tau.resolve()))
from tau_bench.agents.tool_calling_agent import message_to_action

mixed = {'role': 'assistant', 'content': 'The required tracking number is 1234',
         'tool_calls': [{'id': 'x', 'type': 'function',
                         'function': {'name': 'get_order_details', 'arguments': '{"order_id":"#A"}'}}]}
action = message_to_action(mixed)
assert action.name == 'get_order_details'
assert 'content' not in action.kwargs, 'Tool-call commentary must not enter reward as a delivered response'
assert message_to_action({'role': 'assistant', 'content': '1234', 'tool_calls': None}).name == 'respond'
print('Original action translation distinguishes tool commentary and delivered responses.')
