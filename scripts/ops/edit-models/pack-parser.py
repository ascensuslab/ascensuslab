#!/usr/bin/env python3
"""Packs a half-precision ONNX model's weights as int8, unpacked once when the browser makes its session.

    python pack-parser.py <model-fp16.onnx> <out.onnx>

The int8 model files the photo editor runs on the processor (QOperator / QDQ) give wrong labels on WebGPU, and the
half-precision ones are twice the download. Here the graph stays half precision; only the stored weights are int8 with one
scale per output channel, followed by Cast, Mul and Cast nodes that onnxruntime folds into constants. Used for
fashn-human-parser-fp16-w8.onnx and schp-pascal-7-fp16-w8.onnx (src/components/lightbox/retouch/v2/partMap.ts).
"""
import os
import sys

import numpy as np
import onnx
from onnx import TensorProto as T
from onnx import helper as oh
from onnx import numpy_helper as nh

SMALLEST = 4096  # values; smaller tensors keep their precision

src, dst = sys.argv[1:3]
model = onnx.load(src)
graph = model.graph

users: dict[str, set[str]] = {}
for node in graph.node:
    for name in node.input:
        users.setdefault(name, set()).add(node.op_type)


def output_axis(name: str, ndim: int) -> int:
    ops = users.get(name, set())
    if "Conv" in ops:
        return 0
    if "ConvTranspose" in ops:
        return 1
    return ndim - 1  # MatMul: one scale per output column


weights, unpack, packed, kept = [], [], 0, 0
for t in graph.initializer:
    if t.data_type not in (T.FLOAT16, T.FLOAT):
        weights.append(t)
        continue
    a = nh.to_array(t).astype(np.float32)
    if a.ndim < 2 or a.size < SMALLEST:
        weights.append(t)
        kept += a.nbytes
        continue
    axis = output_axis(t.name, a.ndim)
    others = tuple(i for i in range(a.ndim) if i != axis)
    scale = np.maximum(np.abs(a).max(axis=others, keepdims=True), 1e-12) / 127.0
    q = np.clip(np.round(a / scale), -127, 127).astype(np.int8)
    packed += q.nbytes
    n = t.name
    half = t.data_type == T.FLOAT16
    weights += [nh.from_array(q, n + "_w8"), nh.from_array(scale.astype(np.float32), n + "_s")]
    unpack += [
        oh.make_node("Cast", [n + "_w8"], [n + "_f"], to=T.FLOAT),
        oh.make_node("Mul", [n + "_f", n + "_s"], [n + "_m" if half else n]),
    ]
    if half:
        unpack.append(oh.make_node("Cast", [n + "_m"], [n], to=T.FLOAT16))

nodes = unpack + list(graph.node)
del graph.node[:]
graph.node.extend(nodes)
del graph.initializer[:]
graph.initializer.extend(weights)
onnx.save(model, dst)
print(dst, os.path.getsize(dst), "bytes; packed", packed, "kept", kept)
