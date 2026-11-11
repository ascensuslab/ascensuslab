"""Aria, round 14 (2026-11-10): her set, step 2. From round 13's first full-body front (the most compact of the three):
the left side, the right side, the back, and three relaxed fronts as for Anna. Image 1 = that full front, image 2 = body
no. 3 (the approved half body), image 3 = face no. 1 or her profile from round 13. Seedream 5.5. No tattoos.
Budget $10.00 for all experiments. DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG = "aria"
BUDGET = round(10.00 - atlas.spent("anna"), 3)
R13 = HERE + "/out/aria-r13/"
url = {"front": atlas.upload(R13 + "r13-full-front-1.png"),
       "body": atlas.upload(HERE + "/out/aria-r12/r12-fill-red-defined-1.png"),
       "face": atlas.upload(HERE + "/out/aria-r4/r4-pick-defined.png"),
       "pleft": atlas.upload(R13 + "r13-face-profile-left.png"),
       "pright": atlas.upload(R13 + "r13-face-profile-right.png")}

LOOK = ("A real studio photograph: soft even light, plain seamless white background, natural skin texture with visible "
        "pores and fine detail, true-to-life colour, sharp focus. No tattoos anywhere. No text, no watermark, no border, "
        "one single picture of one woman.")
HER = ("Image 1 is the approved full-body photograph of this woman and image 2 shows her upper body closer: that is "
       "exactly how she looks. KEEP HER EXACTLY: the same short, compact build (about 150 cm, about six heads tall, "
       "short legs with full soft thighs), the same very large, full, heavy, natural breasts with exactly the size and "
       "shape of image 2, the same soft rounded shoulders and full upper arms, the same soft waist and belly, the same "
       "hips, the same skin, the same long, sleek, straight jet-black hair with a middle part, the same thin necklace, "
       "the same plain white bra and white thong, barefoot. Do not make her breasts smaller, do not slim her, do not "
       "make her taller or her legs longer.")
FRAME = ("A full-body picture from head to feet, framed like image 1: she does not fill the height of the picture, "
         "there is clear empty space above her head.")
jobs = [
    ("body-left", ["front", "body", "pleft"],
     f"{FRAME} A strict side view: she stands upright with her LEFT side to the camera, facing the left edge of the "
     f"picture, head in profile as in image 3, arms relaxed at her sides. {HER} From the side her breasts project far "
     f"forward, as heavy as in image 2. {LOOK}"),
    ("body-right", ["front", "body", "pright"],
     f"{FRAME} A strict side view: she stands upright with her RIGHT side to the camera, facing the right edge of the "
     f"picture, head in profile as in image 3, arms relaxed at her sides. {HER} From the side her breasts project far "
     f"forward, as heavy as in image 2. {LOOK}"),
    ("body-back", ["front", "body"],
     f"{FRAME} A back view: she stands upright with her back to the camera, facing away, arms relaxed at her sides, her "
     f"long straight jet-black hair falling down her back, the bra band and the thong seen from behind. {HER} {LOOK}"),
    ("body-front-relaxed-hip", ["front", "body", "face"],
     f"{FRAME} Seen from the front in a relaxed, natural stance, the way a person stands when nobody is posing her: her "
     f"weight on one leg, her right hand resting lightly on her hip, her other arm hanging loosely, a soft closed-lip "
     f"smile, her eyes on the camera. Her face is exactly the face of image 3. {HER} {LOOK}"),
    ("body-front-relaxed-thighs", ["front", "body", "face"],
     f"{FRAME} Seen from the front in a relaxed, natural stance, the way a person stands when nobody is posing her: her "
     f"feet a little apart, her arms loose with the hands resting lightly against the front of her thighs, her head "
     f"tilted a little, a calm relaxed face, her eyes on the camera. Her face is exactly the face of image 3. {HER} {LOOK}"),
    ("body-front-relaxed-aside", ["front", "body", "face"],
     f"{FRAME} Seen from the front in a relaxed, natural stance, the way a person stands when nobody is posing her: her "
     f"weight on one leg, her arms hanging loosely, her head turned a little to one side and her eyes looking off to "
     f"that side. Her face is exactly the face of image 3. {HER} {LOOK}"),
]
names = [(n, {"model": "bytedance/seedream-v5.5/edit", "size": "1776*2368", "output_format": "png", "background": "opaque",
              "reference_images": [url[r] for r in refs], "prompt": " ".join(p.split())}) for n, refs, p in jobs]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = sum(atlas.quote(b) for n, b in names)
print(f"Aria round 14: {len(names)} pictures, ${total:.3f}; all experiments ${atlas.spent():.3f} of $10.00 (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r14-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/aria-r14", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $10.00 (ledger)")
