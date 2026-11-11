"""Anna Lush, round 3 (2026-11-10): clean tattoo references, the left arm alone from five sides, on Seedream 5.5 edit
(it and Wan 2.7 Pro held the sleeve in round 2; Seedream follows the framing and costs less).
Budget: $5.00 for the experiments. DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ["DRY"] = "1"
dry = os.environ.pop("DRY_RUN", "")
exec(open(HERE + "/anna_round1.py").read().split("\nbodies = ")[0])   # the references and their uploaded URLs
import atlas

TAG, BUDGET = "anna", 5.00
R1 = HERE + "/out/anna-r1/"
for k, f in (("r1_left", "r1-body-left.png"), ("r1_front", "r1-body-front.png"), ("r1_back", "r1-body-back.png")):
    url[k] = atlas.upload(R1 + f)

CLEAN = ("A clean tattoo reference photograph for a character sheet. The only subject is one woman's LEFT arm, close up. "
         "Fair skin with natural texture. Plain seamless white background, soft even studio light with no hard shadows, "
         "sharp focus over the whole arm. The black-and-grey line-work tattoo is crisp and fully legible and is copied "
         "exactly from the reference images: the same designs in the same places, nothing added, nothing left out. "
         "No text overlay, no labels, no watermark, no border, one single picture.")
OUTER = ("The designs on the outer side of the arm, from the top down: a large peony with leaves on the shoulder cap, a "
         "second peony with small blossoms below it, a large butterfly toward the back of the upper arm, a small "
         "butterfly just above the elbow, a leopard climbing on the upper forearm among leaves, and an ornamental "
         "mandala lace pattern over the lower forearm, the wrist and the back of the hand down to the knuckles.")

jobs3 = [
    ("tattoo-outer", "1584*2816", ["tat_sleeve", "r1_left", "tat_forearm"],
     f"{CLEAN} The arm hangs straight down, relaxed, and is seen from her left side, so the OUTER side of the arm faces "
     f"the camera, from the top of the shoulder to the fingertips, filling the picture from top to bottom. Only a "
     f"sliver of a white bra strap and of her side is in frame. {OUTER} Exactly as in image 1 and image 2; image 3 "
     f"shows the leopard and the hand close up."),
    ("tattoo-inner", "2816*1584", ["tat_upper", "tat_sleeve", "tat_forearm"],
     f"{CLEAN} She holds the arm straight out to her side at shoulder height with the palm turned to the camera, so "
     f"the INNER side of the arm faces the camera, from the armpit to the fingertips, filling the picture from side to "
     f"side. On the inner upper arm the cursive word Luciano is written along the arm exactly as in image 1, in the "
     f"same handwriting and at the same size, with the leaves of the peony wrapping around from the outer side. The "
     f"mandala lace reaches around the inner elbow as in image 1. On the inner forearm only the edges of the leopard "
     f"and of the mandala lace show, wrapping around from the outer side; the palm has no tattoo."),
    ("tattoo-forearm-hand", "1776*2368", ["tat_forearm", "tat_sleeve"],
     f"{CLEAN} A close-up of the left forearm and hand seen from above, the back of the hand toward the camera, "
     f"fingers relaxed, dark nail polish, from just above the elbow to the fingertips, exactly as in image 1: the "
     f"leopard on the upper forearm among leaves, then the ornamental mandala lace covering the lower forearm, the "
     f"wrist and the back of the hand down to the knuckles."),
    ("tattoo-front", "1584*2816", ["tat_sleeve", "r1_front", "r1_left"],
     f"{CLEAN} The arm hangs straight down, relaxed, and is seen from the FRONT of her body, from the top of the "
     f"shoulder to the fingertips, filling the picture from top to bottom, as her left arm appears in image 2. Only a "
     f"sliver of a white bra and of her side is in frame. From the front the sleeve shows the front edge of the same "
     f"designs: the peony and its leaves on the front of the shoulder, blossoms on the biceps, the leopard and the "
     f"mandala lace on the forearm and the back of the hand. No lettering is visible from the front. {OUTER}"),
    ("tattoo-back", "1584*2816", ["tat_sleeve", "r1_back", "r1_left"],
     f"{CLEAN} The arm hangs straight down, relaxed, and is seen from BEHIND her, from the top of the shoulder to the "
     f"fingertips, filling the picture from top to bottom, as her left arm appears in image 2. Only a sliver of a "
     f"white bra strap and of her back is in frame. From behind the sleeve shows the back edge of the same designs: "
     f"peony leaves on the back of the shoulder, the large butterfly on the back of the upper arm, the small "
     f"butterfly at the elbow, and the mandala lace on the forearm and hand. No lettering is visible. {OUTER}"),
]
names = [(slot, {"model": MODEL, "prompt": prompt, "reference_images": [url[r] for r in refs], "size": size,
                 "output_format": "png", "background": "opaque"}) for slot, size, refs, prompt in jobs3]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = 0.0
for n, b in names:
    q = atlas.quote(b)
    total += q
    print(f"  quote {n:22s} ${q:.3f}  {b['size']}  {len(b['reference_images'])} refs")
print(f"round 3: {len(names)} pictures, ${total:.3f}; Anna has spent ${atlas.spent(TAG):.3f} of ${BUDGET:.2f}")
if dry:
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r3-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/anna-r3", limit=900)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"Anna has now spent ${atlas.spent(TAG):.3f} of ${BUDGET:.2f}")
