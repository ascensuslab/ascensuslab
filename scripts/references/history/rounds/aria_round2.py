"""Aria, round 2 (2026-11-10): the FACE only. Daniel: the bust-up takes do not look good; "focus on the face first.
We need a good looking front pic". A close-up front portrait from face pictures B, C and D, keeping what makes them
good (the make-up, the light), a little younger. Four takes on Seedream 5.5 and one on Nano Banana 2 dev (it held a
face best in Anna's comparison). The experiments' budget is $5.00 in all. DRY_RUN=1 quotes only; ONLY=a,b picks jobs."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG = "aria"
BUDGET = round(5.00 - atlas.spent("anna"), 3)
A7 = "/Volumes/SSD 1TB/downloads/New Folder With Items 7/"
url = {"B": atlas.upload(A7 + "ChatGPT Image 14. sep. 2026, 17_54_00 1.png"),
       "C": atlas.upload(A7 + "file_000000002734720caf6d1959c979e4dc.png"),
       "D": atlas.upload(A7 + "file_00000000532871fda51e7a28617a62ab.png")}
refs = [url["B"], url["C"], url["D"]]

FRAME = ("A close-up beauty portrait of a woman's face, from the top of her head to her collarbones, the face filling "
         "most of the picture. She faces the camera straight on, head level, eyes on the camera, with the same calm, "
         "confident, soft look she has in image 1, lips closed. Only bare shoulders and two thin black straps are in "
         "frame below the neck.")
WHO = ("She is the woman shown in image 1 (three-quarter view), image 2 (profile) and image 3 (profile): this is her "
       "face seen from the front, unmistakably the same person. Keep everything that makes her striking in those "
       "pictures: the almond-shaped brown eyes with long dark lashes, the dark straight lifted eyebrows, the nose as it "
       "reads in both profiles, the high cheekbones, the full soft lips, the defined jaw and chin, the smooth even "
       "skin, and the long, sleek, glossy, straight jet-black hair with a middle part.")
MAKEUP_SAME = "Her make-up is the same as in the reference pictures: defined lashes, soft contour, glossy rose-nude lips."
MAKEUP_LIGHT = ("Her make-up is lighter than in the reference pictures: fresh natural skin, a little mascara, a soft "
                "rose lip; her cheeks are slightly softer and fuller.")
AGE = "She looks slightly younger than in the reference pictures: an adult woman in her early twenties."
REAL = ("A real photograph taken with a portrait lens: natural skin texture with visible pores and fine detail, "
        "true-to-life colour, the eyes in sharp focus. No tattoos, no jewellery. No text, no watermark, no border, one "
        "single picture of one woman.")
GREY = ("Soft, flattering beauty lighting from the front as in image 2 and image 3, a gentle glow on the skin, a soft "
        "shadow under the chin, against the same plain light-grey studio background as image 2.")
WHITE = "Soft, flattering beauty lighting from the front, a gentle glow on the skin, against a plain seamless white background."
BLACK = ("Soft, flattering beauty lighting from the front as in image 1, a gentle glow on the skin, against the same "
         "plain black background as image 1.")

S55 = "bytedance/seedream-v5.5/edit"
def seedream(prompt):
    return {"model": S55, "size": "1776*2368", "output_format": "png", "background": "opaque",
            "reference_images": refs, "prompt": prompt}
names = [
    ("face-grey", seedream(f"{FRAME} {WHO} {MAKEUP_SAME} {AGE} {GREY} {REAL}")),
    ("face-white", seedream(f"{FRAME} {WHO} {MAKEUP_SAME} {AGE} {WHITE} {REAL}")),
    ("face-black", seedream(f"{FRAME} {WHO} {MAKEUP_SAME} {AGE} {BLACK} {REAL}")),
    ("face-grey-light", seedream(f"{FRAME} {WHO} {MAKEUP_LIGHT} {AGE} {GREY} {REAL}")),
    ("face-grey--nb2", {"model": "google/nano-banana-2/edit-developer", "images": refs, "aspect_ratio": "3:4",
                        "resolution": "2k", "prompt": f"{FRAME} {WHO} {MAKEUP_SAME} {AGE} {GREY} {REAL}"}),
]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = 0.0
for n, b in names:
    q = atlas.quote(b)
    total += q
    print(f"  quote {n:18s} ${q:.3f}  {len(b['prompt'].split())} words")
print(f"Aria round 2: {len(names)} pictures, ${total:.3f}; Aria has spent ${atlas.spent(TAG):.3f}, "
      f"all experiments ${atlas.spent():.3f} of $5.00")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r2-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/aria-r2", limit=900)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $5.00")
