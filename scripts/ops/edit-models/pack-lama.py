#!/usr/bin/env python3
"""Makes lama-512-fp16-w8.onnx, step 2: lama-fourier.py's model in half precision, its weights packed as int8.

    python pack-lama.py <lama-fast.onnx> <out.onnx>

One scale per output channel, as in pack-parser.py, breaks LaMa (a turquoise patch): its channels differ by orders of
magnitude. Here every weight has a scale per output AND per input channel, and a layer that still loses too much keeps its
half precision; so do the Fourier matrices. Checked on a real picture: 1.57 of 255 from the original inside the hole on the
processor, 1.98 on WebGPU with shader-f16, no NaN.
"""
import os
import sys

import numpy as np
import onnx
from onnx import TensorProto as T
from onnx import helper as oh
from onnx import numpy_helper as nh
from onnxruntime.transformers.float16 import convert_float_to_float16

LIMIT = 0.0165  # a layer whose packed weights are further off than this (rms, relative) stays as it is
SMALL, SMALL_LIMIT = 1.3e6, 0.6  # the small layers outside the Fourier blocks are held to a stricter limit

src, dst = sys.argv[1:3]
model = convert_float_to_float16(onnx.load(src), keep_io_types=True)
graph = model.graph
weights, unpack, packed = [], [], 0


def error(a, q, scale):
    return float(np.sqrt(((q * scale - a) ** 2).mean() / max((a**2).mean(), 1e-20)))


for t in graph.initializer:
    a = nh.to_array(t).astype(np.float32) if t.data_type in (T.FLOAT, T.FLOAT16) else None
    if a is None or a.ndim != 4 or a.size < 4096:
        weights.append(t)
        continue
    size = np.abs(a)
    row = np.ones((a.shape[0], 1, 1, 1), np.float32)
    col = np.ones((1, a.shape[1], 1, 1), np.float32)
    for _ in range(12):  # balance outputs against inputs until every row and column peaks near 1
        row *= np.sqrt((size / (row * col)).max(axis=(1, 2, 3), keepdims=True)).clip(1e-6)
        col *= np.sqrt((size / (row * col)).max(axis=(0, 2, 3), keepdims=True)).clip(1e-6)
    row *= (size / (row * col)).max(axis=(1, 2, 3), keepdims=True).clip(1e-12)
    scale = row * col / 127
    q = np.clip(np.round(a / scale), -127, 127)
    off = error(a, q, scale)
    if off > LIMIT or (a.size < SMALL and off > LIMIT * SMALL_LIMIT and ".ffc." not in t.name):
        weights.append(t)
        continue
    packed += 1
    n = t.name
    half = t.data_type == T.FLOAT16
    weights += [
        nh.from_array(q.astype(np.int8), n + "_w8"),
        nh.from_array((row / 127).astype(np.float32), n + "_r"),
        nh.from_array(col.astype(np.float32), n + "_c"),
    ]
    unpack += [
        oh.make_node("Cast", [n + "_w8"], [n + "_f"], to=T.FLOAT),
        oh.make_node("Mul", [n + "_f", n + "_r"], [n + "_g"]),
        oh.make_node("Mul", [n + "_g", n + "_c"], [n + "_h" if half else n]),
    ]
    if half:
        unpack.append(oh.make_node("Cast", [n + "_h"], [n], to=T.FLOAT16))

nodes = unpack + list(graph.node)
del graph.node[:]
graph.node.extend(nodes)
del graph.initializer[:]
graph.initializer.extend(weights)
onnx.save(model, dst)
print(dst, os.path.getsize(dst), "bytes;", packed, "weights packed")
