"""Aria, round 8 (2026-11-10): the pieces FROM the fill-in pictures. Round 7's "swap" (her face filled into the real
red-set picture, white underwear) kept the real body. Those pictures now show Aria herself, face and real body in
one image, so they are the body reference: a straight front bust-up and a straight front full body, two takes each,
on Seedream 5.5. Budget $10.00 for all experiments. DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG = "aria"
BUDGET = round(10.00 - atlas.spent("anna"), 3)
R7 = HERE + "/out/aria-r7/"
url = {"face": atlas.upload(HERE + "/out/aria-r4/r4-pick-black-hair.png"),
       "swapS": atlas.upload(R7 + "r7-swap-red--seedream.png"),
       "swapW": atlas.upload(R7 + "r7-swap-red--wan27pro.png")}
refs = [url["face"], url["swapS"], url["swapW"]]

LOOK = ("A real studio photograph: soft even light, plain seamless white background, natural skin texture with visible "
        "pores and fine detail, true-to-life colour, sharp focus. No tattoos. No text, no watermark, no border, one "
        "single picture of one woman.")
SAME = ("Image 2 and image 3 are photographs of this woman in plain white underwear: that is her body. KEEP HER BODY "
        "EXACTLY as it is in image 2 and image 3: the very large, full, heavy, natural breasts with exactly that size, "
        "shape and cleavage, the soft rounded shoulders, the full upper arms, the soft waist and belly, the wide hips. "
        "Do not make the breasts smaller, do not slim her. Her face is IDENTICAL to image 1, the approved face: the same "
        "eyes, brows, nose, lips, jaw and skin, an adult in her early twenties, with long, sleek, straight jet-black "
        "hair with a middle part and a thin necklace. She wears the same basic plain white bra")
bust = (f"A bust-up portrait from the top of her head to just below her breasts, the whole of both breasts in frame. She "
        f"faces the camera straight on, head level, shoulders square, arms down at her sides, a calm neutral expression "
        f"with lips closed and her eyes on the camera. {SAME}. {LOOK}")
body = (f"A full-body picture from head to feet, seen straight from the front, with a little space above her head and "
        f"below her feet. She stands barefoot, upright and relaxed, arms loose at her sides, looking at the camera with "
        f"a calm neutral expression. {SAME} and the same simple white thong. Her thighs are full and her legs continue "
        f"in the same proportions down to her feet; do not lengthen her. {LOOK}")
names = [(n, {"model": "bytedance/seedream-v5.5/edit", "size": size, "output_format": "png", "background": "opaque",
              "reference_images": refs, "prompt": " ".join(p.split())})
         for n, size, p in [("bust-from-swap-1", "2048*2048", bust), ("bust-from-swap-2", "2048*2048", bust),
                            ("body-from-swap-1", "1776*2368", body), ("body-from-swap-2", "1776*2368", body)]]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = 0.0
for n, b in names:
    q = atlas.quote(b)
    total += q
    print(f"  quote {n:20s} ${q:.3f}")
print(f"Aria round 8: {len(names)} pictures, ${total:.3f}; all experiments ${atlas.spent():.3f} of $10.00 (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r8-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/aria-r8", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $10.00 (ledger)")
