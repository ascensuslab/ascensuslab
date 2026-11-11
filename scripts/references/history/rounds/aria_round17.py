"""Aria, round 17 (2026-11-10): slimmer still ("i think a bit slimmer still"). Image 1 = round 16's much-slimmer take.
Round 16's notes: her full-body side views with a slimmer waist. Daniel: "we need to make aria side
slimmer waist while keeping her butt shape same size". Image 1 = her kept side picture, image 2 = her kept front
(how she looks from the front). ONE change: the waist; the bottom and the bust are named as kept. Two strengths per
side, as for Katzu's sides (rounds 6 and 7). Seedream 5.5. The cap is $25.00. DRY_RUN=1 quotes only."""
import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "aria", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
url = {"left": atlas.upload(HERE + "/out/aria-r16/r16-left-waist-much-slimmer.png"),
       "right": atlas.upload(HERE + "/out/aria-r16/r16-right-waist-much-slimmer.png"),
       "front": atlas.upload(HERE + "/out/aria-r14/r14-body-front-relaxed-thighs.png")}

KEEP = ("Image 1 is a full-body photograph of this woman standing side-on. Make the same picture again and keep "
        "everything that is not named below: her head, her face in profile and her long, sleek, straight jet-black hair, "
        "her very large breasts with exactly that size and shape, her bottom with exactly the size and the round shape "
        "it has in image 1, her hips, her full thighs and her legs, her short height, her skin, her thin necklace, her "
        "white bra and thong, her upright side-on pose with her arm at her side, the framing with empty space above her "
        "head, the light and the plain background. Image 2 is the same woman from the front.")
BUTT = ("Her bottom does NOT change: it is not smaller, not flatter and not bigger; it keeps exactly the size and the "
        "round shape it has in image 1, and so do her thighs. Her breasts keep exactly their size.")
SLIM = ("Change ONE thing: her waist, which is slimmer still than in image 1. Seen from the side her midsection between "
        "her ribcage and her hips is clearly narrower from front to back than in image 1: a slim waist and a flat, "
        "firm belly, with a deeper inward curve at the small of her back above her bottom.")
SLIMMER = ("Change ONE thing: her waist, which is much slimmer than in image 1. Seen from the side she has a very slim, "
           "small waist: her midsection between her ribcage and her hips is thin from front to back, about a third "
           "narrower than in image 1, her belly completely flat and toned, with a deep inward curve at the small of her "
           "back, so that her bust and her bottom stand out strongly against it, an hourglass seen from the side.")
END = ("She is an adult woman in her early twenties. A real studio photograph with natural skin texture. No tattoos. "
       "No text, no watermark, no border, one single picture of one woman.")
jobs = [("left-waist-slimmer-still", "left", SLIM), ("left-waist-slimmest", "left", SLIMMER),
        ("right-waist-slimmer-still", "right", SLIM), ("right-waist-slimmest", "right", SLIMMER)]
names = [(n, {"model": "bytedance/seedream-v5.5/edit", "size": "1776*2368", "output_format": "png", "background": "opaque",
              "reference_images": [url[v], url["front"]], "prompt": " ".join(f"{KEEP} {how} {BUTT} {END}".split())})
         for n, v, how in jobs]
done = {e["slot"] for e in json.load(open(atlas.LEDGER)) if e["tag"] == TAG and e.get("status") == "done"}
names = [(n, b) for n, b in names if "r17-" + n not in done]
total = sum(atlas.quote(b) for n, b in names)
print(f"Aria round 17: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r17-" + n, b, BUDGET)] if pid]
got = atlas.wait(ids, HERE + "/out/aria-r17", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
