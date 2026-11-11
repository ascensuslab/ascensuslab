"""Aria, round 10 (2026-11-10): the body pick made STRAIGHT, with the face he prefers. Daniel: the faces are good but
the body pictures do not have the exact face, "try using the one with a touch more definition"; the half-body pick's
body is perfect but must be straight; her hips are slightly smaller; her breasts are big; she is pretty short, so she
must look shorter in the full body. Image 1 = the body pick (r7-swap-red--seedream), image 2 = the face with a touch
more definition (r4-pick-defined). Seedream 5.5. Budget $10.00 for all experiments. DRY_RUN=1 quotes only."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG = "aria"
BUDGET = round(10.00 - atlas.spent("anna"), 3)
url = {"pick": atlas.upload(HERE + "/out/aria-r7/r7-swap-red--seedream.png"),
       "face": atlas.upload(HERE + "/out/aria-r4/r4-pick-defined.png")}
refs = [url["pick"], url["face"]]

LOOK = ("A real studio photograph: soft even light, plain seamless white background, natural skin texture with visible "
        "pores and fine detail, true-to-life colour, sharp focus. No tattoos. No text, no watermark, no border, one "
        "single picture of one woman.")
FACE = ("Her face is EXACTLY the face of image 2, a close-up of this same woman: copy it feature for feature, the same "
        "eyes, brows, lashes, nose, lips, cheeks, jaw and skin, the same make-up, an adult in her early twenties. Do not "
        "take the face from image 1 and do not reinterpret it. Her hair is long, sleek, straight and jet black with a "
        "middle part, and she wears the thin necklace of image 2.")
BODY = ("Her body is the body of image 1, which is exactly right: the same very large, full, heavy, natural breasts with "
        "exactly that size, shape and cleavage, the same soft rounded shoulders and full upper arms, the same soft waist "
        "and belly, the same skin. One small change: her hips are slightly narrower than in image 1, only a little. Do "
        "not make her breasts smaller and do not slim the rest of her. She wears the same plain white bra and white "
        "thong as in image 1.")
STRAIGHT = ("She faces the camera straight on: her shoulders and hips are square to the camera, not turned, her head is "
            "level and upright, not tilted, her arms hang relaxed at her sides, and she looks into the camera with a "
            "calm neutral expression, lips closed.")
SHORT = ("She is a short woman, about 155 cm (5 ft 1 in), and she must look short: a compact frame about six and a half "
         "heads tall, a short torso, short legs with full soft thighs, small feet. Do not give her long model legs and "
         "do not stretch her. She stands barefoot.")
jobs = [
    ("half-straight-1", "1776*2368", f"A half-body picture from the top of her head to her hips, framed like image 1. {STRAIGHT} {FACE} {BODY} {LOOK}"),
    ("half-straight-2", "1776*2368", f"A half-body picture from the top of her head to her hips, framed like image 1. {STRAIGHT} {FACE} {BODY} {LOOK}"),
    ("bust-straight-1", "2048*2048", f"A bust-up portrait from the top of her head to just below her breasts, the whole of both breasts in frame. {STRAIGHT} {FACE} {BODY} {LOOK}"),
    ("bust-straight-2", "2048*2048", f"A bust-up portrait from the top of her head to just below her breasts, the whole of both breasts in frame. {STRAIGHT} {FACE} {BODY} {LOOK}"),
    ("full-short-1", "1776*2368", f"A full-body picture from head to feet with a little space above her head and below her feet. {STRAIGHT} {SHORT} {FACE} {BODY} {LOOK}"),
    ("full-short-2", "1776*2368", f"A full-body picture from head to feet with a little space above her head and below her feet. {STRAIGHT} {SHORT} {FACE} {BODY} {LOOK}"),
    ("full-short-3", "1776*2368", f"A full-body picture from head to feet with a little space above her head and below her feet. {STRAIGHT} {SHORT} {FACE} {BODY} {LOOK}"),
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
    print(f"  quote {n:18s} ${q:.3f}  {b['size']}  {len(b['prompt'].split())} words")
print(f"Aria round 10: {len(names)} pictures, ${total:.3f}; all experiments ${atlas.spent():.3f} of $10.00 (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r10-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/aria-r10", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $10.00 (ledger)")
