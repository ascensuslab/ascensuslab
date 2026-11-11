"""Aria, round 9 (2026-11-10): the full body from Daniel's pick. He chose the Seedream fill-in on the real picture
(r7-swap-red--seedream.png): "this one is perfect ... from this fuller body make the full body ... also add the
original face ref too". Image 1 = that picture, image 2 = the locked face. Four takes on Seedream 5.5.
Budget $10.00 for all experiments. DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG = "aria"
BUDGET = round(10.00 - atlas.spent("anna"), 3)
url = {"pick": atlas.upload(HERE + "/out/aria-r7/r7-swap-red--seedream.png"),
       "face": atlas.upload(HERE + "/out/aria-r4/r4-pick-black-hair.png")}
refs = [url["pick"], url["face"]]

LOOK = ("A real studio photograph: soft even light, plain seamless white background, natural skin texture with visible "
        "pores and fine detail, true-to-life colour, sharp focus. No tattoos. No text, no watermark, no border, one "
        "single picture of one woman.")
HER = ("Image 1 is the approved photograph of this woman: it is exactly how she looks. KEEP HER EXACTLY AS SHE IS IN "
       "IMAGE 1: the same very large, full, heavy, natural breasts with exactly that size, shape and cleavage, the same "
       "soft rounded shoulders and full upper arms, the same soft waist and belly, the same wide hips, the same skin, "
       "the same long, sleek, straight jet-black hair with a middle part, the same thin necklace, the same plain white "
       "bra and white thong. Do not make her breasts smaller and do not slim her. Her face is the face of image 1 and "
       "of image 2 (a close-up of the same face): keep it identical, an adult in her early twenties.")
LEGS = ("Below the hips, which image 1 does not show, her thighs are full and soft and her legs continue in the same "
        "proportions down to her bare feet; do not lengthen her and do not make the legs thinner than her hips suggest.")
FULL = "A full-body picture from head to feet with a little space above her head and below her feet."
jobs = [
    ("full-same-pose", "1776*2368",
     f"{FULL} It is image 1 continued downward: the same pose, the same slight turn of her body, the same arms held a "
     f"little away from her sides, the same tilt of her head and the same look, now seen down to her feet. {HER} {LEGS} {LOOK}"),
    ("full-front-1", "1776*2368",
     f"{FULL} She is seen straight from the front, standing barefoot, upright and relaxed, arms loose at her sides, "
     f"head level, looking at the camera with a calm neutral expression. {HER} {LEGS} {LOOK}"),
    ("full-front-2", "1776*2368",
     f"{FULL} She is seen straight from the front, standing barefoot, upright and relaxed, arms loose at her sides, "
     f"head level, looking at the camera with a calm neutral expression. {HER} {LEGS} {LOOK}"),
    ("full-front-tall", "1584*2816",
     f"{FULL} She fills the height of the tall picture. She is seen straight from the front, standing barefoot, upright "
     f"and relaxed, arms loose at her sides, head level, looking at the camera with a calm neutral expression. {HER} "
     f"{LEGS} {LOOK}"),
]
names = [(n, {"model": "bytedance/seedream-v5.5/edit", "size": size, "output_format": "png", "background": "opaque",
              "reference_images": refs, "prompt": " ".join(p.split())}) for n, size, p in jobs]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = 0.0
for n, b in names:
    q = atlas.quote(b)
    total += q
    print(f"  quote {n:18s} ${q:.3f}  {b['size']}")
print(f"Aria round 9: {len(names)} pictures, ${total:.3f}; all experiments ${atlas.spent():.3f} of $10.00 (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r9-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/aria-r9", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $10.00 (ledger)")
