"""Aria, round 7 (2026-11-10): more ways at the body, after round 6 (every Nano Banana job was blocked; Seedream and
Wan came back with a bust that is large but still smaller than the real one, and "edit the body" did not keep it).
  swap     = the red-set picture WITH its painted-over face is image 1: fill that face in with hers, white underwear.
  enlarge  = round 6's best take is image 1: change ONE thing, the breasts, up to the real size.
  cupsize  = describe, with the size said in plain measures.
  half     = describe, framed like the real pictures (head to mid-thigh) so the body maps one to one.
Budget $10.00 for all experiments. DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG = "aria"
BUDGET = round(10.00 - atlas.spent("anna"), 3)
IN = HERE + "/in-aria/"
R6 = HERE + "/out/aria-r6/"
url = {"face": atlas.upload(HERE + "/out/aria-r4/r4-pick-black-hair.png"),
       "pink": atlas.upload(IN + "cut-pink.png"), "red": atlas.upload(IN + "cut-red.png"),
       "red_full": atlas.upload(IN + "cut-red-full.png"),
       "r6_bust": atlas.upload(R6 + "r6-bust--seedream-2k--D.png"),
       "r6_body": atlas.upload(R6 + "r6-body--seedream-2k--D.png")}

LOOK = ("A real studio photograph: soft even light, plain seamless white background, natural skin texture with visible "
        "pores and fine detail, true-to-life colour, sharp focus. No tattoos. No text, no watermark, no border, one "
        "single picture of one woman.")
HER = ("the same woman, the same eyes, brows, nose, lips, jaw and skin, an adult in her early twenties, with long, "
       "sleek, straight jet-black hair with a middle part and a thin necklace")
swap = (f"Image 1 is a real photograph of a woman, cut out of its background; her face has been painted over with red "
        f"scribble. KEEP HER BODY EXACTLY AS IT IS, every proportion: the very large, full, heavy, natural breasts "
        f"with exactly this size, shape and cleavage, the shoulders, the arms, the waist, the belly, the hips, the "
        f"pose and the framing. Change only these things. One: remove the red scribble and put in its place the face "
        f"of image 2, IDENTICAL to image 2: {HER}; the hair is jet black instead of brown. Two: replace the red set "
        f"with basic plain white underwear, a simple smooth white bra with thin straps and a simple white thong, "
        f"covering her the same way and keeping the size and shape of the breasts. Three: the skin tone of image 2 "
        f"over the whole body. {LOOK}")
enlarge = lambda what: (
    f"Image 1 is an approved picture of this woman. Make the same picture again and keep everything: her face, her "
    f"hair, her necklace, her white underwear, her pose, the framing, the light and the background. Change ONE thing: "
    f"her breasts are clearly bigger than in image 1. They have the size and the shape of the real breasts in image 2 "
    f"and image 3: heavier, rounder and fuller, each one wider than her face, reaching past the sides of her ribcage "
    f"and sitting lower on her torso, with deeper cleavage; the white bra is a bigger size to hold them. {what} "
    f"She is an adult in her early twenties. {LOOK}")
describe = lambda frame, size_words: (
    f"{frame} The face is the face of image 1 and must be IDENTICAL to it: {HER}. Copy the face; do not reinterpret "
    f"it. Her body is the real body of image 2 (pink set) and image 3 (red set), cut out of their backgrounds. "
    f"{size_words} Her shoulders are soft and rounded, her upper arms full, her waist soft with a little belly, her "
    f"hips wide. From the body pictures take only the body; ignore the red and pink lingerie, and use the skin tone "
    f"of image 1 over the whole body. She wears basic plain white underwear: a simple smooth white bra with thin "
    f"straps and a simple white thong. {LOOK}")
CUP = ("She has extremely large natural breasts, about a UK 32JJ / US 32M bra size: each breast is as big as her head, "
       "together they are far wider than her ribcage and reach down to her elbows' height, full, heavy, soft and "
       "round, exactly as in image 2 and image 3. They are much bigger than a fashion model's. Do not reduce them.")
BIG = ("She has very large breasts, much larger than average and exactly as large as in image 2 and image 3: full, "
       "heavy, natural, round and wide, each one wider than her face, with deep cleavage. Do not make them smaller, "
       "higher or firmer than in the references.")
BUSTFRAME = ("A bust-up portrait from the top of her head to just below her breasts, the whole of both breasts in "
             "frame. She faces the camera straight on, shoulders square, arms down, a calm neutral expression.")
HALFFRAME = ("A half-body picture from the top of her head to the middle of her thighs, seen from the front, framed "
             "like image 2 with her head added. She stands relaxed, arms loose at her sides, a calm neutral expression, "
             "eyes on the camera.")
S = "bytedance/seedream-v5.5/edit"
def seedream(size, refs, prompt):
    return {"model": S, "size": size, "output_format": "png", "background": "opaque",
            "reference_images": [url[r] for r in refs], "prompt": " ".join(prompt.split())}
def wan(model, refs, prompt):
    return {"model": f"alibaba/{model}/image-edit", "images": [url[r] for r in refs], "size": "2K", "n": 1,
            "prompt": " ".join(prompt.split())}
names = [
    ("swap-red--seedream", seedream("1776*2368", ["red_full", "face", "pink"], swap)),
    ("swap-red--wan27pro", wan("wan-2.7-pro", ["red_full", "face", "pink"], swap)),
    ("swap-red--wan27", wan("wan-2.7", ["red_full", "face", "pink"], swap)),
    ("enlarge-bust--seedream", seedream("2048*2048", ["r6_bust", "red", "pink"], enlarge(""))),
    ("enlarge-body--seedream", seedream("1776*2368", ["r6_body", "red", "pink"],
                                        enlarge("The rest of her body keeps its shape; only the breasts change."))),
    ("cupsize-bust--seedream", seedream("2048*2048", ["face", "pink", "red"], describe(BUSTFRAME, CUP))),
    ("half--seedream", seedream("1776*2368", ["face", "pink", "red"], describe(HALFFRAME, BIG))),
    ("half--wan27pro", wan("wan-2.7-pro", ["face", "pink", "red"], describe(HALFFRAME, BIG))),
]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = 0.0
for n, b in names:
    q = atlas.quote(b)
    total += q
    print(f"  quote {n:26s} ${q:.3f}")
print(f"Aria round 7: {len(names)} pictures, ${total:.3f}; all experiments ${atlas.spent():.3f} of $10.00 (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r7-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/aria-r7", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $10.00 (ledger)")
