"""Katzu, round 7 (2026-11-10): the thinner side views with a fuller bottom. Daniel: "her butt needs to be bigger, like
nice shaped butt ... she is not flat". Image 1 = round 6's "slimmer" side view. Round 6's notes: Katzu, round 6: the full-body side views, thinner. Daniel: "in the sides full body she needs to look
thinner, like she is not that fat, and her hips are not that big, but it's fine if they are a little bigger".
Image 1 = her current side picture, image 2 = her kept full-body front (how slim she is from the front). One change:
the build seen from the side. Two strengths per side. Seedream 5.5. The cap is $25.00. DRY_RUN=1 quotes only."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "katzu", 25.00
BUDGET = round(CAP - atlas.spent("anna") - atlas.spent("aria"), 3)
url = {"left": atlas.upload(HERE + "/out/katzu-r6/r6-left-side-slimmer.png"),
       "right": atlas.upload(HERE + "/out/katzu-r6/r6-right-side-slimmer.png"),
       "front": atlas.upload(HERE + "/out/katzu-r3/r3-front--face-A.png")}

KEEP = ("Image 1 is a full-body photograph of this woman standing side-on. Make the same picture again and keep "
        "everything that is not named below: her head, her face in profile and her long straight dark hair, her very "
        "large breasts with exactly that size and shape, her slim waist and her flat belly, her short height, her white "
        "bra and thong, her upright side-on pose with her arm at her side, the framing with empty space above her head, "
        "the light and the plain background. Her skin is fair and slightly pale, as in image 2. Image 2 is the same "
        "woman from the front.")
ROUND = ("Change ONE thing: her bottom. It is bigger and beautifully shaped: full, round, lifted and firm, curving "
         "clearly outward behind her in a smooth round arc from the small of her back to the top of her thigh, clearly "
         "bigger than in image 1. She is not flat. Her waist stays slim and her belly stays flat, so the curve of her "
         "lower back into her bottom is pronounced; her thighs stay toned and in proportion.")
ROUNDER = ("Change ONE thing: her bottom. It is much bigger and beautifully shaped: a large, full, round, lifted, "
           "firm bubble shape that projects well out behind her in a smooth round arc from the small of her back to the "
           "top of her thigh, much bigger than in image 1. She is not flat at all. Her waist stays slim and her belly "
           "stays flat, so the curve of her lower back into her bottom is strong; her upper thighs are a little fuller "
           "to carry it, her legs otherwise in proportion.")
END = ("A real studio photograph with natural skin texture. No tattoos. No text, no watermark, no border, one single "
       "picture of one woman.")
jobs = [("left-side-round", "left", ROUND), ("left-side-rounder", "left", ROUNDER),
        ("right-side-round", "right", ROUND), ("right-side-rounder", "right", ROUNDER)]
names = [(n, {"model": "bytedance/seedream-v5.5/edit", "size": "1776*2368", "output_format": "png", "background": "opaque",
              "reference_images": [url[v], url["front"]], "prompt": " ".join(f"{KEEP} {how} {END}".split())})
         for n, v, how in jobs]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = sum(atlas.quote(b) for n, b in names)
print(f"Katzu round 7: {len(names)} pictures, ${total:.3f}; all the reference work ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r7-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/katzu-r7", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
