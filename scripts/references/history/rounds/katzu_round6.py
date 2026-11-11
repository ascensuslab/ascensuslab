"""Katzu, round 6 (2026-11-10): the full-body side views, thinner. Daniel: "in the sides full body she needs to look
thinner, like she is not that fat, and her hips are not that big, but it's fine if they are a little bigger".
Image 1 = her current side picture, image 2 = her kept full-body front (how slim she is from the front). One change:
the build seen from the side. Two strengths per side. Seedream 5.5. The cap is $25.00. DRY_RUN=1 quotes only."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "katzu", 25.00
BUDGET = round(CAP - atlas.spent("anna") - atlas.spent("aria"), 3)
url = {"left": atlas.upload(HERE + "/out/katzu-r5/r5-body-left-side-v2.png"),
       "right": atlas.upload(HERE + "/out/katzu-r5/r5-body-right-side.png"),
       "front": atlas.upload(HERE + "/out/katzu-r3/r3-front--face-A.png")}

KEEP = ("Image 1 is a full-body photograph of this woman standing side-on. Make the same picture again and keep "
        "everything that is not named below: her head, her face in profile and her long straight dark hair, her very "
        "large breasts with exactly that size and shape, her short height, her white bra and thong, her upright side-on "
        "pose with her arm at her side, the framing with empty space above her head, the light and the plain background. "
        "Her skin is fair and slightly pale, as in image 2. Image 2 is the same woman from the front.")
SLIM = ("Change ONE thing: her build below the bust is slimmer than in image 1, so that she is not heavy. Seen from the "
        "side her belly is flat to softly curved and does not stick out, her waist is narrower, her bottom and hips "
        "project clearly less than in image 1, only a gentle natural curve, and her thighs and upper arms are slimmer. "
        "She is a slim-waisted woman with a large bust and moderate hips, a little fuller at the hips than at the waist, "
        "matching how she looks from the front in image 2.")
SLIMMER = ("Change ONE thing: her build below the bust is much slimmer than in image 1; she is not fat at all. Seen from "
           "the side her belly is flat, her waist is slim, her bottom is small and rounded and her hips project only "
           "slightly, far less than in image 1, and her thighs, calves and upper arms are slim. She is a slim woman "
           "with a large bust and only slightly fuller hips.")
END = ("A real studio photograph with natural skin texture. No tattoos. No text, no watermark, no border, one single "
       "picture of one woman.")
jobs = [("left-side-slimmer", "left", SLIM), ("left-side-much-slimmer", "left", SLIMMER),
        ("right-side-slimmer", "right", SLIM), ("right-side-much-slimmer", "right", SLIMMER)]
names = [(n, {"model": "bytedance/seedream-v5.5/edit", "size": "1776*2368", "output_format": "png", "background": "opaque",
              "reference_images": [url[v], url["front"]], "prompt": " ".join(f"{KEEP} {how} {END}".split())})
         for n, v, how in jobs]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = sum(atlas.quote(b) for n, b in names)
print(f"Katzu round 6: {len(names)} pictures, ${total:.3f}; all the reference work ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r6-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/katzu-r6", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
