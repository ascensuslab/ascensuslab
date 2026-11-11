"""Aria, round 13 (2026-11-10): her set, step 1. Daniel chose body no. 3 (r12-fill-red-defined-1, the straight half
body with face 1 put in) and face no. 1 (r4-pick-defined): "make now different angles, different slight expressions,
same way as we did for anna, just no tattoos". This step: both profiles, eight near-neutral expressions, a tight
bust-up and three takes of the short full-body front. The sides and the back follow from the front that comes out best.
Seedream 5.5. Budget $10.00 for all experiments. DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG = "aria"
BUDGET = round(10.00 - atlas.spent("anna"), 3)
url = {"face": atlas.upload(HERE + "/out/aria-r4/r4-pick-defined.png"),
       "body": atlas.upload(HERE + "/out/aria-r12/r12-fill-red-defined-1.png"),
       "E": atlas.upload("/Users/daniel/Desktop/Aria/ChatGPT Image 28. sep. 2026, 12_00_22.png")}

REAL = ("A real photograph taken with a portrait lens: natural skin texture with visible pores and fine detail, "
        "true-to-life colour, the eyes in sharp focus. No tattoos. No text, no watermark, no border, one single picture.")
KEEPFACE = ("Image 1 is the approved portrait of this woman. Make the same portrait again and keep everything: the same "
            "person, the same age (an adult in her early twenties), the same face shape, eyes, lashes, brows, nose, lips, "
            "skin and make-up, the same long, sleek, straight jet-black hair with a middle part, the same close-up "
            "framing from the top of her head to her collarbones, the same white halter straps and thin necklace, the "
            "same soft light and plain light background. Image 2 is a sheet of the same woman from other angles; use it "
            "only to keep her consistent. One single face, not a grid.")
SUBTLE = ("The change is subtle and natural, only a small step away from her relaxed neutral face; nothing exaggerated, "
          "no raised eyebrows, no wide eyes.")
EXPR = [
    ("expr-soft-smile", "Change one thing: a soft closed-lip smile, the corners of her mouth lifting slightly, her eyes relaxed and on the camera."),
    ("expr-smile-parted", "Change one thing: a gentle natural smile with her lips slightly parted, showing a little of her upper teeth, relaxed and friendly, not a laugh; her eyes on the camera."),
    ("expr-eyes-left", "Change one thing: her head stays still and faces the camera, but she is NOT looking at the camera: her eyes glance sideways toward the left edge of the picture, the irises sitting in the left-hand corners of both eyes. Neutral relaxed mouth, lips closed."),
    ("expr-eyes-right", "Change one thing: her head stays still and faces the camera, but she is NOT looking at the camera: her eyes glance sideways toward the right edge of the picture, the irises sitting in the right-hand corners of both eyes. Neutral relaxed mouth, lips closed."),
    ("expr-turn-left", "Change one thing: her head is turned slightly, about 25 degrees, toward the left edge of the picture, while her eyes come back to the camera. Neutral relaxed expression, lips closed; her shoulders stay square to the camera."),
    ("expr-turn-right", "Change one thing: her head is turned slightly, about 25 degrees, toward the right edge of the picture, while her eyes come back to the camera, with the faintest hint of a smile, lips closed; her shoulders stay square to the camera."),
    ("expr-tilt-parted", "Change one thing: her head is tilted a little to one side, her eyes on the camera, a calm relaxed look with her lips slightly parted."),
    ("expr-eyes-down", "Change one thing: her chin is lowered a little and her eyes look down, eyelids half lowered, a calm soft expression, lips closed."),
]
PROFILE = ("Change the view only: a strict side profile, head and shoulders. She is turned 90 degrees so her {side} side "
           "faces the camera, her face points to the {side_l} edge of the picture, she looks straight ahead with a "
           "neutral expression, lips closed, as in the {where} face of image 2. Her hair falls straight down her back and "
           "over her shoulder; her ear may be partly covered. Everything else about her stays as in image 1.")

LOOK = ("A real studio photograph: soft even light, plain seamless white background, natural skin texture with visible "
        "pores and fine detail, true-to-life colour, sharp focus. No tattoos. No text, no watermark, no border, one "
        "single picture of one woman.")
HER = ("Image 1 is the approved photograph of this woman: it is exactly how she looks. KEEP HER EXACTLY AS SHE IS IN "
       "IMAGE 1: the same very large, full, heavy, natural breasts with exactly that size, shape and cleavage, the same "
       "soft rounded shoulders and full upper arms, the same soft waist and belly, the same hips, the same skin, the "
       "same long, sleek, straight jet-black hair with a middle part, the same thin necklace, the same plain white bra "
       "and white thong. Do not make her breasts smaller and do not slim her. Her face is the face of image 1 and of "
       "image 2 (a close-up of the same face): keep it identical, an adult in her early twenties.")
STRAIGHT = ("She faces the camera straight on: her shoulders and hips are square to the camera, her head is level, her "
            "arms hang relaxed at her sides, and she looks into the camera with a calm neutral expression, lips closed.")
SHORT = ("She is a very short, petite-height woman, about 150 cm (4 ft 11 in), and she must look it: only about six "
         "heads tall, a short torso, noticeably short legs with full soft thighs and short calves, small feet. Her legs "
         "are shorter than her head and torso together. Do not give her long legs and do not stretch her. She stands "
         "barefoot.")
FULL = (f"A full-body picture from head to feet. She does not fill the height of the picture: there is clear empty space "
        f"above her head. {STRAIGHT} {SHORT} {HER} {LOOK}")
BUST = (f"A tight bust-up portrait: the picture starts just above the top of her head and ENDS just under the band of "
        f"her bra. Her waist, navel and hips are NOT in the picture. {STRAIGHT} {HER} Her breasts fill the lower half of "
        f"the picture, exactly as large as in image 1. {LOOK}")

S = "bytedance/seedream-v5.5/edit"
def job(size, refs, prompt):
    return {"model": S, "size": size, "output_format": "png", "background": "opaque",
            "reference_images": [url[r] for r in refs], "prompt": " ".join(prompt.split())}
names = [
    ("face-profile-left", job("1776*2368", ["face", "E"], f"{KEEPFACE} {PROFILE.format(side='LEFT', side_l='left', where='bottom-left')} {REAL}")),
    ("face-profile-right", job("1776*2368", ["face", "E"], f"{KEEPFACE} {PROFILE.format(side='RIGHT', side_l='right', where='bottom-right')} {REAL}")),
] + [(n, job("1776*2368", ["face", "E"], f"{KEEPFACE} {change} {SUBTLE} {REAL}")) for n, change in EXPR] + [
    ("bust-tight", job("2048*2048", ["body", "face"], BUST)),
    ("full-front-1", job("1776*2368", ["body", "face"], FULL)),
    ("full-front-2", job("1776*2368", ["body", "face"], FULL)),
    ("full-front-3", job("1776*2368", ["body", "face"], FULL)),
]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = 0.0
for n, b in names:
    q = atlas.quote(b)
    total += q
print(f"Aria round 13: {len(names)} pictures, ${total:.3f}; all experiments ${atlas.spent():.3f} of $10.00 (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r13-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/aria-r13", limit=1500)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $10.00 (ledger)")
