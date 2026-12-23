#!/usr/bin/env python3
"""Makes lama-512-fp16-w8.onnx, step 1: LaMa's Fourier units as matrix products.

    python lama-fourier.py <lama_fp32.onnx> <lama-fast.onnx>

Input: Carve/LaMa-ONNX lama_fp32.onnx (big-lama, Apache-2.0). Its 36 Fourier units are written there as about 60 small
operations each, slow everywhere and slowest on WebGPU. At the fixed 512 px each unit's transform is 64 x 64, so the real
transform and its inverse are two matrix products each. 2,841 operations become 1,257; the result differs by at most 0.02
of 255 and takes 40 % less time on a processor.
"""
import collections
import os
import sys
import tempfile

import numpy as np
import onnx
import onnxruntime as ort
from onnx import helper as oh
from onnx import numpy_helper as nh
from onnx.tools import update_model_dims

SIZE = 512
N = 64  # a Fourier unit's side at 512 px
K = N // 2 + 1  # the half spectrum of a real signal
C = 192  # its channels

src, dst = sys.argv[1:3]

# fixed sizes and constant folding first: the shapes below are then plain numbers in the graph
model = update_model_dims.update_inputs_outputs_dims(
    onnx.load(src), {"image": [1, 3, SIZE, SIZE], "mask": [1, 1, SIZE, SIZE]}, {"output": [1, 3, SIZE, SIZE]}
)
with tempfile.TemporaryDirectory() as tmp:
    fixed, folded = os.path.join(tmp, "fixed.onnx"), os.path.join(tmp, "folded.onnx")
    onnx.save(model, fixed)
    options = ort.SessionOptions()
    options.log_severity_level = 3
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
    options.optimized_model_filepath = folded
    ort.InferenceSession(fixed, options, providers=["CPUExecutionProvider"])
    model = onnx.load(folded)
graph = model.graph

made_by = {o: n for n in graph.node for o in n.output}
used_by = collections.defaultdict(list)
for node in graph.node:
    for name in node.input:
        used_by[name].append(node)
dims = {t.name: list(t.dims) for t in graph.initializer}

# the transforms (orthonormal, as LaMa's): rows x -> re | im, then columns on (re, im), and back
n_, k_ = np.arange(N), np.arange(K)
w = 2 * np.pi * np.outer(n_, k_) / N
f = 2 * np.pi * np.outer(n_, n_) / N
s = 1 / np.sqrt(N)
twice = np.where((k_ == 0) | (k_ == N // 2), 1.0, 2.0)[:, None]  # the other half of the spectrum
matrices = {
    "dft_a": np.concatenate([np.cos(w), -np.sin(w)], 1) * s,
    "dft_b": np.block([[np.cos(f), -np.sin(f)], [np.sin(f), np.cos(f)]]) * s,
    "idft_b": np.block([[np.cos(f), np.sin(f)], [-np.sin(f), np.cos(f)]]) * s,
    "idft_a": np.concatenate([np.cos(w).T * twice, -np.sin(w).T * twice], 0) * s,
}
shapes = {
    "sh_a": [1, C, N, 2, K],
    "sh_b": [1, C, K, 2 * N],
    "sh_c": [1, C, K, 2, N],
    "sh_d": [1, 2 * C, N, K],
    "sh_e": [1, C, 2, N, K],
    "sh_f": [1, C, N, 2 * K],
}
for name, a in matrices.items():
    graph.initializer.append(nh.from_array(a.astype(np.float32), name))
for name, v in shapes.items():
    graph.initializer.append(nh.from_array(np.array(v, np.int64), name))


def chain(first: str, prefix: str, steps):
    """one node after the other; returns the nodes and the last output's name"""
    nodes, at = [], first
    for i, (op, arg) in enumerate(steps, 1):
        out = f"{prefix}{i}"
        nodes.append(oh.make_node(op, [at], [out], perm=arg) if op == "Transpose" else oh.make_node(op, [at, arg], [out]))
        at = out
    return nodes, at


added, units = [], 0
for conv in [n for n in graph.node if n.op_type == "Conv" and dims.get(n.input[1]) == [2 * C, 2 * C, 1, 1]]:
    # back from the unit's convolution to the features that enter its first row transform
    entry, seen, todo = None, set(), [conv.input[0]]
    while todo:
        name = todo.pop()
        node = made_by.get(name)
        if node is None or name in seen:
            continue
        seen.add(name)
        if node.op_type == "MatMul" and dims.get(node.input[1]) == [N, K]:
            assert entry in (None, node.input[0])
            entry = node.input[0]
            continue
        todo += [i for i in node.input if i not in dims]
    relu = conv
    while relu.op_type != "Relu":
        relu = used_by[relu.output[0]][0]
    # the Add that brings the entry back in takes the inverse transform's result
    adds = [n for n in used_by[entry] if n.op_type == "Add"]
    assert len(adds) == 1
    result = next(i for i in adds[0].input if i != entry)
    forward, spectrum = chain(entry, f"fu{units}_f", [
        ("MatMul", "dft_a"), ("Reshape", "sh_a"), ("Transpose", [0, 1, 4, 3, 2]), ("Reshape", "sh_b"),
        ("MatMul", "dft_b"), ("Reshape", "sh_c"), ("Transpose", [0, 1, 3, 4, 2]), ("Reshape", "sh_d"),
    ])  # fmt: skip
    conv.input[0] = spectrum
    inverse, back = chain(relu.output[0], f"fu{units}_i", [
        ("Reshape", "sh_e"), ("Transpose", [0, 1, 4, 2, 3]), ("Reshape", "sh_b"), ("MatMul", "idft_b"),
        ("Reshape", "sh_c"), ("Transpose", [0, 1, 4, 3, 2]), ("Reshape", "sh_f"), ("MatMul", "idft_a"),
    ])  # fmt: skip
    adds[0].input[list(adds[0].input).index(result)] = back
    added += forward + inverse
    units += 1
assert units == 36, units

# keep what the output still needs, in order
every = list(graph.node) + added
made_at = {o: i for i, n in enumerate(every) for o in n.output}
order, done = [], set()
sys.setrecursionlimit(100_000)


def visit(i: int) -> None:
    if i in done:
        return
    done.add(i)
    for name in every[i].input:
        if name in made_at:
            visit(made_at[name])
    order.append(i)


visit(made_at[graph.output[0].name])
nodes = [every[i] for i in order]
needed = {i for n in nodes for i in n.input}
weights = [t for t in graph.initializer if t.name in needed]
del graph.node[:]
graph.node.extend(nodes)
del graph.initializer[:]
graph.initializer.extend(weights)
del graph.value_info[:]
del model.opset_import[:]
model.opset_import.append(oh.make_opsetid("", 17))
onnx.checker.check_model(model)
onnx.save(model, dst)
print(dst, os.path.getsize(dst), "bytes;", len(nodes), "operations")
