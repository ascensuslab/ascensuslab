# BP1 — the photo editor finds the breasts with a detector (2026-12-21)

Bartolic, 15:05Z: "did we improve the breasts detection? even when shes like on the side for example what happens in those
pics?" — no: the pose-only guess (`detectSubject.ts`) put both breast circles between the shoulders as if she faced the
camera (shoulder middle ± 0.24 × shoulder width), so on a 3/4 turn they sat toward her back and a slider grew her far side
and the cloth under the bust; a 3/4 turn was also classed "front" (side only when the shoulders nearly overlap) and
`chest.facingSide` was never read. 15:14Z card "Fix it"; 15:17Z "theres plently of models on HF"; 15:22Z, after the test
sheet: "good we need detctors like this on everything".

- **The detector.** NudeNet 3.4 `320n.onnx` (YOLOv8n, MIT; 12,150,158 B, sha256 `c15d8273…`), uploaded to our storage at
  `vendor/edit-v2/nudenet-320n.onnx` (immutable, CORS like MI-GAN's). It boxes each breast (covered or not), the face, the
  belly, the butt, armpits, feet and the crotch. `retouch/v2/bodyParts.ts` runs it once per picture through the editor's
  onnxruntime-web (now shared: `aiInpaint.ts getOrt()`), WASM, beside MediaPipe; ≈ 0.1 s in a headless Chromium on one
  thread (first run ≈ 0.4 s, set-up ≈ 1 s with the 12 MB download, cached after). Any failure → null and the old zones.
- **The breasts.** `chestFromParts`: the breast boxes inside her outline, below the shoulders and above the hips; each
  circle on its box's middle, size = the boxes' half size × 1.5 (the old zones' size on front-facing pictures, median of 12
  of Elena's, so a slider moves about as much as before). One box (a turned or covered side): the other circle one box
  width toward the shoulders' middle. No box → the pose guess as before. `BodyAnalysis.parts` keeps every box for the
  next parts (face, belly, butt). Hand-dragged masks (Edit all masks) still win.
- **Tested** with the local editor (PR 538's zip, rebuilt from this code) on 12 of Elena's pictures: the detector found
  both breasts on 11 and one on #16 (thick sweater); on turned #19 / #03 / #22 breasts +40 now grows the breasts'
  outlines, the near one included (sheets: project files `edit-tool-ed1/nudenet-vs-today-12-pictures.jpg`,
  `bp1-turned-before-after.jpg`, `bp1-front-before-after.jpg`). Also tried: NudeNet 640m (same boxes, 104 MB, 20× slower),
  SegFormer clothes parsing (no breasts, NVIDIA non-commercial licence), Sapiens2 (licence bars pornographic / deepfake use).
- Golden: `edit-tool:golden` + 4 checks (BP1). The video editor's body zones are unchanged (its own engine).
