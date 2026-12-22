# The photo editor's model files for the graphics chip

How the three files in our storage under `vendor/edit-v2/` were made (2026-12-22). They are made once and uploaded; the app
never runs these scripts. Since SF1 (the same day) the app runs its models on the processor: it uses `lama-512-fp16-w8.onnx`
there, and the other two only in a test build with the chip on. Python 3 with `onnx`, `onnxruntime` and `numpy`.

| File | From | Steps |
|---|---|---|
| `fashn-human-parser-fp16-w8.onnx` (66,563,030 B, sha256 `2e18f026…`) | the half-precision ONNX export of FASHN's human parser | `pack-parser.py` |
| `schp-pascal-7-fp16-w8.onnx` (68,497,537 B, sha256 `a2d3db35…`) | SCHP Pascal-Person-Part, full precision, made half precision with `onnxruntime.transformers.float16` (`keep_io_types=True`, `op_block_list=["Resize"]`) | `pack-parser.py` |
| `lama-512-fp16-w8.onnx` (55,564,058 B, sha256 `8160cd75…`) | Carve/LaMa-ONNX `lama_fp32.onnx` (big-lama, Apache-2.0) | `lama-fourier.py`, then `pack-lama.py` |

Why packed: WebGPU needs half-precision weights (the int8 files give wrong labels there), which are twice the download.
Packed they are the size of the int8 files, and onnxruntime unpacks them once, when it makes the session.

Check a new file before it is used, with WebGPU and `shader-f16` as well as on the processor: a wrong unit shows as wrong
labels or a coloured patch, not as an error. A changed file needs a new name, because browsers keep these for a year.
