"""Aria, round 1 (2026-11-10): the FRONT bust-up shot she does not have, from face pictures B, C and D (Daniel: "the
face we need"), a little younger. Four takes: the age step (small / a bit more) x where the bust comes from (the face
pictures / the real picture 3). Seedream 5.5 edit. The experiments' budget is $5.00 in all; Anna has used $1.74.
DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

MODEL, TAG = "bytedance/seedream-v5.5/edit", "aria"
BUDGET = round(5.00 - atlas.spent("anna"), 3)
A7 = "/Volumes/SSD 1TB/downloads/New Folder With Items 7/"
REAL3 = "/Volumes/SSD 1TB/AIOFM/ADAM_OF/model_1_aria/dataset_model1/New Folder With Items/IMG_0556.JPG"
IN = HERE + "/in-aria/"
os.makedirs(IN, exist_ok=True)
up3 = IN + "real3-upright.jpg"          # the camera file is stored sideways: an upright copy for the model (a derived copy)
if not os.path.exists(up3):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", REAL3, "-vf", "scale=-2:3000", "-q:v", "2", up3], check=True)
url = {"B": atlas.upload(A7 + "ChatGPT Image 14. sep. 2026, 17_54_00 1.png"),
       "C": atlas.upload(A7 + "file_000000002734720caf6d1959c979e4dc.png"),
       "D": atlas.upload(A7 + "file_00000000532871fda51e7a28617a62ab.png"),
       "real3": atlas.upload(up3)}

FRAME = ("A bust-up studio portrait, from the top of her head to just below her bust. She faces the camera straight on, "
         "head level, shoulders square, arms down out of frame, a neutral relaxed expression with lips closed and her "
         "eyes on the camera. She wears a black lace bra with thin straps, as in image 1 and image 2.")
WHO = ("She is the woman shown in image 1 (three-quarter view), image 2 (profile) and image 3 (profile): build her "
       "front view from those three so it is unmistakably the same face. Keep her eye shape and brown eyes, her dark "
       "straight eyebrows, her nose as it reads in both profiles, her full lips, her jaw and chin, and her long, sleek, "
       "straight jet-black hair with a middle part falling past her shoulders. Skin tone as in images 1 to 3.")
AGE_SMALL = ("She looks slightly younger than in the reference pictures: an adult woman in her early twenties, with "
             "the same features and the same make-up, only a little fresher.")
AGE_MORE = ("She looks a little younger than in the reference pictures: an adult woman of about twenty-two, with the "
            "same features, slightly softer and fuller cheeks, fresh skin and lighter, more natural make-up.")
BUST_REAL = ("From the shoulders down her body is the body of image 4: the same very full bust, the same soft "
             "shoulders and upper arms, the same proportions. Take only the body shape from image 4; ignore its room, "
             "its light, its pink lingerie and its skin colour.")
LOOK = ("A real studio photograph: soft even light, plain seamless white background, natural skin texture with visible "
        "pores and fine detail, true-to-life colour, sharp focus. No tattoos. No text, no watermark, no border, one "
        "single picture of one woman.")

jobs = [
    ("bust-a", ["B", "C", "D"], f"{FRAME} {WHO} {AGE_SMALL} {LOOK}"),
    ("bust-b", ["B", "C", "D"], f"{FRAME} {WHO} {AGE_MORE} {LOOK}"),
    ("bust-c", ["B", "C", "D", "real3"], f"{FRAME} {WHO} {AGE_SMALL} {BUST_REAL} {LOOK}"),
    ("bust-d", ["B", "C", "D", "real3"], f"{FRAME} {WHO} {AGE_MORE} {BUST_REAL} {LOOK}"),
]
names = [(slot, {"model": MODEL, "size": "2048*2048", "output_format": "png", "background": "opaque",
                 "reference_images": [url[r] for r in refs], "prompt": prompt}) for slot, refs, prompt in jobs]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = 0.0
for n, b in names:
    q = atlas.quote(b)
    total += q
    print(f"  quote {n:8s} ${q:.3f}  {len(b['reference_images'])} refs  {len(b['prompt'].split())} words")
print(f"Aria round 1: {len(names)} pictures, ${total:.3f}; Aria has spent ${atlas.spent(TAG):.3f}, "
      f"all experiments ${atlas.spent():.3f} of $5.00")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r1-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/aria-r1", limit=900)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $5.00")
