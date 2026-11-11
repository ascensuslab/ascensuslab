"""Aria, round 5 (2026-11-10): the locked face ("Pick + sleeker, blacker hair") on the real body. Daniel: bust-up and
full body, FRONT only for now; the bust must match the red and the pink set; basic white underwear; full body as
Anna's. Two takes of each on Seedream 5.5. The experiments' budget is $5.00 in all. DRY_RUN=1 quotes only."""
import os, sys, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG = "aria"
BUDGET = round(5.00 - atlas.spent("anna"), 3)
IN = HERE + "/in-aria/"
REAL = "/Volumes/SSD 1TB/AIOFM/ADAM_OF/model_1_aria/dataset_model1/New Folder With Items/"
# body-only cuts of the two red-set pictures (derived copies): no painted-over face, no other face, no phone
cuts = {"real2-body.png": (REAL + "2940fa99-d22a-40b4-bf36-19xx046ada372e copy.jpeg", "crop=864:782:0:370"),
        "real1-body.png": (REAL + "267c9671-bf3c-48e8-8527-95d8d15a0852.jpeg", "crop=470:450:250:560")}
for name, (src, vf) in cuts.items():
    if not os.path.exists(IN + name):
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-vf", vf, IN + name], check=True)
url = {"face": atlas.upload(HERE + "/out/aria-r4/r4-pick-black-hair.png"),
       "pink": atlas.upload(IN + "real3-upright.jpg"),
       "red": atlas.upload(IN + "real2-body.png"),
       "red_far": atlas.upload(IN + "real1-body.png")}

FACE = ("Her face, her age (an adult in her early twenties), her long, sleek, straight jet-black hair with a middle "
        "part, her thin necklace and her skin tone are exactly those of image 1, the approved face: do not change the "
        "face in any way.")
BUST = ("Her body is the body of the real woman in the other reference pictures. Match it exactly: the same very large, "
        "full, heavy natural bust with deep cleavage, the same soft rounded shoulders and full upper arms. Do not make "
        "the bust smaller or the arms thinner than in those pictures.")
ONLY_SHAPE = ("From those pictures take only the body shape and proportions: ignore their rooms, their light, the red "
              "and the pink lingerie, and use the skin tone of image 1 over the whole body.")
WHITE = "She wears basic plain white underwear: a simple smooth white bra with thin straps"
LOOK = ("A real studio photograph: soft even light, plain seamless white background, natural skin texture with visible "
        "pores and fine detail, true-to-life colour, sharp focus. No tattoos. No text, no watermark, no border, one "
        "single picture of one woman.")
bust = (f"A bust-up studio portrait, from the top of her head to just below her bust. She faces the camera straight on, "
        f"head level, shoulders square, arms down, a calm neutral expression with lips closed and her eyes on the "
        f"camera. {FACE} {BUST} The body references are image 2 (pink set) and image 3 (red set). {ONLY_SHAPE} "
        f"{WHITE}. {LOOK}")
body = (f"A full-body picture from head to feet, seen from the front, with a little space above her head and below her "
        f"feet. She stands barefoot, upright and relaxed, arms loose at her sides, looking at the camera with a calm "
        f"neutral expression. {FACE} {BUST} Also the same soft waist and belly, the same wide hips and full thighs, the "
        f"same overall weight: do not slim her, do not lengthen her; her legs continue in the same proportions down to "
        f"the feet. The body references are image 2 (pink set), image 3 (red set) and image 4 (red set, seen from "
        f"further away). {ONLY_SHAPE} {WHITE} and a simple white thong. {LOOK}")
names = [
    ("bust-front-1", {"size": "2048*2048", "refs": ["face", "pink", "red"], "prompt": bust}),
    ("bust-front-2", {"size": "2048*2048", "refs": ["face", "pink", "red"], "prompt": bust}),
    ("body-front-1", {"size": "1776*2368", "refs": ["face", "pink", "red", "red_far"], "prompt": body}),
    ("body-front-2", {"size": "1776*2368", "refs": ["face", "pink", "red", "red_far"], "prompt": body}),
]
names = [(n, {"model": "bytedance/seedream-v5.5/edit", "size": j["size"], "output_format": "png", "background": "opaque",
              "reference_images": [url[r] for r in j["refs"]], "prompt": j["prompt"]}) for n, j in names]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = 0.0
for n, b in names:
    q = atlas.quote(b)
    total += q
    print(f"  quote {n:14s} ${q:.3f}  {len(b['reference_images'])} refs  {len(b['prompt'].split())} words")
print(f"Aria round 5: {len(names)} pictures, ${total:.3f}; Aria has spent ${atlas.spent(TAG):.3f}, "
      f"all experiments ${atlas.spent():.3f} of $5.00")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r5-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/aria-r5", limit=900)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $5.00")
