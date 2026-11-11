"""Aria, round 15 (2026-11-10): more side views, more face angles and expressions. Daniel ticked what is good in her
set (the front face, four expressions, the bust-up, the full front and the three relaxed fronts) and left both face
profiles, the body's left, right and back, and four expressions unticked: "do more gens for side profiles they dont
look that good ... maybe a little more expressions, different angles too on face".
  profiles: this time her original profile pictures C (facing left) and D (facing right) give the profile line.
  body sides and back: two takes each. face: ten more angles and mild expressions.
Seedream 5.5. No tattoos. Budget $10.00 for all experiments. DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG = "aria"
BUDGET = round(10.00 - atlas.spent("anna"), 3)
A7 = "/Volumes/SSD 1TB/downloads/New Folder With Items 7/"
url = {"face": atlas.upload(HERE + "/out/aria-r4/r4-pick-defined.png"),
       "body": atlas.upload(HERE + "/out/aria-r12/r12-fill-red-defined-1.png"),
       "front": atlas.upload(HERE + "/out/aria-r13/r13-full-front-1.png"),
       "C": atlas.upload(A7 + "file_000000002734720caf6d1959c979e4dc.png"),
       "D": atlas.upload(A7 + "file_00000000532871fda51e7a28617a62ab.png"),
       "E": atlas.upload("/Users/daniel/Desktop/Aria/ChatGPT Image 28. sep. 2026, 12_00_22.png")}

REAL = ("A real photograph taken with a portrait lens: natural skin texture with visible pores and fine detail, "
        "true-to-life colour, sharp focus. No tattoos. No text, no watermark, no border, one single picture.")
LOOK = ("A real studio photograph: soft even light, plain seamless white background, natural skin texture with visible "
        "pores and fine detail, true-to-life colour, sharp focus. No tattoos anywhere. No text, no watermark, no border, "
        "one single picture of one woman.")
WHO = ("She is the woman of image 1, the approved front portrait: the same person, the same age (an adult in her early "
       "twenties), the same skin, make-up, brows and lashes, the same full lips, the same long, sleek, straight "
       "jet-black hair with a middle part, the same white halter straps and thin necklace, the same soft light and "
       "plain light background.")


def profile(side, guide):
    edge = "left" if side == "LEFT" else "right"
    how = ("Image 2 is a profile photograph of this same woman: take her profile line from it exactly, the forehead, the "
           "bridge and tip of the nose, the lips, the chin and the jaw, and the way her sleek hair falls straight down "
           "and covers her ear. From image 2 take only the profile line and the hair; her age, skin and make-up are "
           "those of image 1." if guide in ("C", "D") else
           "Image 2 is a sheet of this same woman; its bottom row shows her in profile: take her profile line from it, "
           "the forehead, the nose, the lips, the chin and the jaw. Her sleek hair falls straight down and covers her ear.")
    return (f"A close-up side profile portrait, from the top of her head to her collarbones. She is turned a full 90 "
            f"degrees: her {side} side faces the camera and her face points to the {edge} edge of the picture; only one "
            f"eye is visible. She looks straight ahead with a calm neutral expression, lips closed, chin level. {WHO} "
            f"{how} {REAL}")


HER_UP = ("Image 1 is the approved photograph of this woman: KEEP HER EXACTLY, the same very large, full, heavy, natural "
          "breasts with exactly that size and shape, the same soft rounded shoulders and full upper arms, the same skin, "
          "the same long, sleek, straight jet-black hair, the same thin necklace and plain white bra. Her face is the "
          "face of image 2, an adult in her early twenties. Do not make her breasts smaller.")


def bust_profile(side):
    edge = "left" if side == "LEFT" else "right"
    return (f"A bust-up side view, from the top of her head to just under the band of her bra. She stands side-on: her "
            f"{side} side faces the camera, her face points to the {edge} edge of the picture, head in profile with the "
            f"profile line of image 3 (the same woman), looking straight ahead, lips closed, her arm relaxed at her side. "
            f"Seen from the side her breasts project far forward, as large and heavy as in image 1. {HER_UP} {LOOK}")


HER_FULL = ("Image 1 is the approved full-body photograph of this woman and image 2 shows her upper body closer: KEEP HER "
            "EXACTLY: the same short, compact build (about 150 cm, about six heads tall, short legs with full soft "
            "thighs), the same very large, full, heavy, natural breasts with exactly the size and shape of image 2, the "
            "same soft rounded shoulders and full upper arms, the same soft waist and belly, the same hips, the same "
            "skin, the same long, sleek, straight jet-black hair, the same plain white bra and white thong, barefoot. Do "
            "not make her breasts smaller, do not slim her, do not make her taller or her legs longer.")
FRAME = ("A full-body picture from head to feet, framed like image 1: she does not fill the height of the picture, there "
         "is clear empty space above her head.")


def side(sd):
    edge = "left" if sd == "LEFT" else "right"
    return (f"{FRAME} A strict side view: she stands upright and relaxed with her {sd} side to the camera, her whole "
            f"body turned 90 degrees and facing the {edge} edge of the picture, her head in profile with the profile "
            f"line of image 3 (the same woman), her arms hanging naturally at her sides, her hair falling down her back. "
            f"Seen from the side her breasts project far forward, as large and heavy as in image 2, and her belly, hips "
            f"and bottom keep the soft full shape of image 1. {HER_FULL} {LOOK}")


BACK = (f"{FRAME} A back view: she stands upright and relaxed with her back to the camera, facing straight away, arms "
        f"hanging naturally at her sides, her long straight jet-black hair falling down the middle of her back, the bra "
        f"band and the thong seen from behind, her soft full hips, bottom and thighs as in image 1 seen from behind. "
        f"{HER_FULL} {LOOK}")

KEEPFACE = ("Image 1 is the approved portrait of this woman. Make the same portrait again and keep everything: the same "
            "person, the same age (an adult in her early twenties), the same face shape, eyes, lashes, brows, nose, lips, "
            "skin and make-up, the same long, sleek, straight jet-black hair with a middle part, the same close-up "
            "framing from the top of her head to her collarbones, the same white halter straps and thin necklace, the "
            "same soft light and plain light background. Image 2 is a sheet of the same woman from other angles; use it "
            "only to keep her consistent. One single face, not a grid.")
MILD = "The change is natural and mild; nothing exaggerated, no wide eyes."
FACES = [
    ("face-34-left", "Change the angle only: a three-quarter view, her head and shoulders turned about 45 degrees toward the left edge of the picture, as in the top-right face of image 2 mirrored if needed; her eyes look into the camera; neutral expression, lips closed."),
    ("face-34-right", "Change the angle only: a three-quarter view, her head and shoulders turned about 45 degrees toward the right edge of the picture, as in the top-right face of image 2; her eyes look into the camera; neutral expression, lips closed."),
    ("face-34-right-v2", "Change the angle only: a three-quarter view turned the OTHER way from the top-right face of image 2: her nose points toward the RIGHT edge of the picture, her head and shoulders turned about 45 degrees to the right, so the cheek on the left side of the picture is the one we see most of and her far eye is near the right edge of her face; her eyes look into the camera; neutral expression, lips closed."),
    ("face-34-left-away", "Change the angle only: a three-quarter view, her head turned about 45 degrees toward the left edge of the picture, and her eyes look where her head points, past the camera; neutral expression, lips closed."),
    ("face-from-above", "Change the angle only: the camera is a little above her eye level and she looks up into it, her chin slightly lowered; neutral soft expression, lips closed."),
    ("face-from-below", "Change the angle only: the camera is a little below her eye level, her chin slightly raised, and she looks down into it; neutral confident expression, lips closed."),
    ("expr-smile-tilt", "Change one thing: a soft closed-lip smile with her head tilted a little to one side, her eyes on the camera."),
    ("expr-smirk", "Change one thing: a small smirk, one corner of her closed lips lifted slightly, her eyes on the camera, a hint of amusement."),
    ("expr-lips-parted", "Change one thing: her lips are slightly parted, relaxed, as if about to speak; her eyes on the camera; no smile."),
    ("expr-look-up-away", "Change one thing: her eyes look up and to one side, away from the camera, as if thinking; her head stays facing the camera; lips closed, relaxed."),
    ("expr-soft-pout", "Change one thing: a very slight pout, her closed lips pushed forward just a little, her eyes on the camera, relaxed brows."),
]

S = "bytedance/seedream-v5.5/edit"
def job(size, refs, prompt):
    return {"model": S, "size": size, "output_format": "png", "background": "opaque",
            "reference_images": [url[r] for r in refs], "prompt": " ".join(prompt.split())}
names = [
    ("profile-left-1", job("1776*2368", ["face", "C"], profile("LEFT", "C"))),
    ("profile-left-2", job("1776*2368", ["face", "C"], profile("LEFT", "C"))),
    ("profile-left-3", job("1776*2368", ["face", "E"], profile("LEFT", "E"))),
    ("profile-right-1", job("1776*2368", ["face", "D"], profile("RIGHT", "D"))),
    ("profile-right-2", job("1776*2368", ["face", "D"], profile("RIGHT", "D"))),
    ("profile-right-3", job("1776*2368", ["face", "E"], profile("RIGHT", "E"))),
    ("bust-profile-left", job("2048*2048", ["body", "face", "C"], bust_profile("LEFT"))),
    ("bust-profile-right", job("2048*2048", ["body", "face", "D"], bust_profile("RIGHT"))),
    ("body-left-1", job("1776*2368", ["front", "body", "C"], side("LEFT"))),
    ("body-left-2", job("1776*2368", ["front", "body", "C"], side("LEFT"))),
    ("body-right-1", job("1776*2368", ["front", "body", "D"], side("RIGHT"))),
    ("body-right-2", job("1776*2368", ["front", "body", "D"], side("RIGHT"))),
    ("body-back-1", job("1776*2368", ["front", "body"], BACK)),
    ("body-back-2", job("1776*2368", ["front", "body"], BACK)),
] + [(n, job("1776*2368", ["face", "E"], f"{KEEPFACE} {change} {MILD} {REAL}")) for n, change in FACES]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = sum(atlas.quote(b) for n, b in names)
print(f"Aria round 15: {len(names)} pictures, ${total:.3f}; all experiments ${atlas.spent():.3f} of $10.00 (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r15-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/aria-r15", limit=1800)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $10.00 (ledger)")
