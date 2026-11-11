"""Katzu, round 2 (2026-11-10): iterate on the three faces Daniel kept (take 1, take 2, more definition). His notes:
"she needs to look a bit younger ... slightly more realistic if possible ... a bit more pale, like not too [pale] but a
bit paler". Each job takes one kept face as image 1 and makes those three changes; two go a little further.
Seedream 5.5. The cap is $25.00 for all the reference work (Daniel, 2026-11-10). DRY_RUN=1 quotes only."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "katzu", 25.00
BUDGET = round(CAP - atlas.spent("anna") - atlas.spent("aria"), 3)
R1 = HERE + "/out/katzu-r1/"
url = {"t1": atlas.upload(R1 + "r1-face-1.png"), "t2": atlas.upload(R1 + "r1-face-2.png"),
       "def": atlas.upload(R1 + "r1-face-defined.png"),
       "saved": atlas.upload(HERE + "/../refs/orig/d280a78b-e435-49f6-85c1-67c5633ce1b1_1792497041770-46728cba.png")}

KEEP = ("Image 1 is an approved portrait of this woman. Make the same portrait again and keep everything that is not "
        "named below: the same person, the same face shape, eyes, winged liner, brows, nose, full lips and freckles, "
        "the same long, straight, very dark hair with a middle part, the same close-up framing from the top of her head "
        "to her collarbones, the same straight-on view with her eyes on the camera, the same thin white straps, the "
        "same plain light background. Image 2 is another picture of the same woman; use it only to keep her "
        "consistent. One single face, not a grid.")
YOUNGER = ("She looks a bit younger than in image 1: an adult woman of about twenty-one, with slightly softer, fuller "
           "cheeks and a fresher face. She is clearly an adult.")
YOUNGER_MORE = ("She looks younger than in image 1: an adult woman of about twenty, with softer, fuller cheeks, a "
                "slightly rounder face and a fresh, youthful look. She is clearly an adult.")
PALER = "Her skin is a shade paler than in image 1: fair and light with a warm undertone, not white and not grey."
PALER_MORE = "Her skin is clearly paler than in image 1: fair, light, porcelain with a warm undertone, not grey."
REALER = ("It looks like a real, unretouched photograph of a real person: real skin with fine pores, tiny natural "
          "imperfections and her freckles, natural under-eyes, a few individual flyaway hairs, natural catchlights in "
          "the eyes, soft natural light. No beauty-filter smoothness, no airbrushing, no plastic look.")
END = "No tattoos. No text, no watermark, no border, one single picture of one woman."
jobs = [
    ("face-from-take1", ["t1", "saved"], f"{KEEP} {YOUNGER} {PALER} {REALER} {END}"),
    ("face-from-take2", ["t2", "saved"], f"{KEEP} {YOUNGER} {PALER} {REALER} {END}"),
    ("face-from-defined", ["def", "saved"], f"{KEEP} {YOUNGER} {PALER} {REALER} {END}"),
    ("face-from-take1-further", ["t1", "saved"], f"{KEEP} {YOUNGER_MORE} {PALER_MORE} {REALER} {END}"),
    ("face-from-defined-further", ["def", "saved"], f"{KEEP} {YOUNGER_MORE} {PALER_MORE} {REALER} {END}"),
]
names = [(n, {"model": "bytedance/seedream-v5.5/edit", "size": "1776*2368", "output_format": "png", "background": "opaque",
              "reference_images": [url[r] for r in refs], "prompt": " ".join(p.split())}) for n, refs, p in jobs]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = sum(atlas.quote(b) for n, b in names)
print(f"Katzu round 2: {len(names)} pictures, ${total:.3f}; all the reference work ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r2-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/katzu-r2", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
