"""Aria, round 11 (2026-11-10), after round 10 (the bust-up came out as a half body; she did not look short yet).
A tight bust-up, and the full body pushed shorter. Image 3 = round 10's straight half body.
Round 10's notes follow. Aria, round 10 (2026-11-10): the body pick made STRAIGHT, with the face he prefers. Daniel: the faces are good but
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
       "face": atlas.upload(HERE + "/out/aria-r4/r4-pick-defined.png"),
       "straight": atlas.upload(HERE + "/out/aria-r10/r10-half-straight-1.png")}
refs = [url["pick"], url["face"], url["straight"]]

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
    ("bust-tight-1", "2048*2048", f"A tight bust-up portrait: the picture starts just above the top of her head and ENDS just under the band of her bra. Her waist, navel and hips are NOT in the picture. {STRAIGHT} Image 3 shows her already standing straight. {FACE} {BODY} Her breasts fill the lower half of the picture, exactly as large as in image 1. {LOOK}"),
    ("bust-tight-2", "2048*2048", f"A tight bust-up portrait: the picture starts just above the top of her head and ENDS just under the band of her bra. Her waist, navel and hips are NOT in the picture. {STRAIGHT} Image 3 shows her already standing straight. {FACE} {BODY} Her breasts fill the lower half of the picture, exactly as large as in image 1. {LOOK}"),
    ("full-shorter-a", "1776*2368", f"A full-body picture from head to feet. She does not fill the height of the picture: there is clear empty space above her head. {STRAIGHT} Image 3 shows her upper body already standing straight. {SHORT} {FACE} {BODY} Her breasts are exactly as large as in image 1, together wider than her waist. {LOOK}"),
    ("full-shorter-b", "1776*2368", f"A full-body picture from head to feet. She does not fill the height of the picture: there is clear empty space above her head. {STRAIGHT} Image 3 shows her upper body already standing straight. She is a very short, petite-height woman, about 150 cm (4 ft 11 in), and she must look it: only about six heads tall, a short torso, noticeably short legs with full soft thighs and short calves, small feet. Her legs are shorter than her head and torso together. Do not give her long legs and do not stretch her. She stands barefoot. {FACE} {BODY} Her breasts are exactly as large as in image 1, together wider than her waist. {LOOK}"),
    ("full-shorter-c", "1776*2368", f"A full-body picture from head to feet. She does not fill the height of the picture: there is clear empty space above her head. {STRAIGHT} Image 3 shows her upper body already standing straight. She is a very short, petite-height woman, about 150 cm (4 ft 11 in), and she must look it: only about six heads tall, a short torso, noticeably short legs with full soft thighs and short calves, small feet. Her legs are shorter than her head and torso together. Do not give her long legs and do not stretch her. She stands barefoot. {FACE} {BODY} Her breasts are exactly as large as in image 1, together wider than her waist. {LOOK}"),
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
print(f"Aria round 11: {len(names)} pictures, ${total:.3f}; all experiments ${atlas.spent():.3f} of $10.00 (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r11-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/aria-r11", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $10.00 (ledger)")
