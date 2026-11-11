"""Aria, round 6 (2026-11-10): the body experiments. Daniel: the body and the bust-up are not good; the face must
match a lot more; the breasts must be bigger, the same size and SHAPE as the red and pink sets; try other models
(Wan 2.7), cut the body out of its background and guide with it, try other resolutions; "generate more, try more
things". Budget raised to $10.00 for all experiments.

Two pieces (bust-up, full body front) x eleven set-ups. Every job gets the locked face and the body cut-outs
(background removed locally with macOS Vision, gen/lift.swift). Two ways of asking:
  D = describe: the locked face is image 1, the body cut-outs follow, the wording carries the body.
  E = edit the body: the pink-set body cut-out is image 1 and is KEPT; the model adds her head, white underwear, studio.
DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG = "aria"
BUDGET = round(10.00 - atlas.spent("anna"), 3)
IN = HERE + "/in-aria/"
url = {"face": atlas.upload(HERE + "/out/aria-r4/r4-pick-black-hair.png"),
       "pink": atlas.upload(IN + "cut-pink.png"), "red": atlas.upload(IN + "cut-red.png"),
       "mirror": atlas.upload(IN + "cut-mirror.png")}

LOOK = ("A real studio photograph: soft even light, plain seamless white background, natural skin texture with visible "
        "pores and fine detail, true-to-life colour, sharp focus. No tattoos. No text, no watermark, no border, one "
        "single picture of one woman.")
BREASTS = ("She has very large breasts, much larger than average and exactly as large as in the body reference "
           "pictures: full, heavy, natural, round and wide, each one wider than her face, filling and overflowing the "
           "cups with deep cleavage. Their size AND their shape match the reference pictures; they are the widest part "
           "of her upper body. Do not make them smaller, higher or firmer than in the references.")
UPPER = "Her shoulders are soft and rounded and her upper arms are full, as in the body reference pictures."
LOWER = ("Her waist is soft with a little belly, her hips are wide and her thighs full, as in the body reference "
         "pictures; she has the same overall weight. Do not slim her and do not lengthen her; her legs continue in the "
         "same proportions down to the feet.")
WHITE_BRA = "She wears basic plain white underwear: a simple smooth white bra with thin straps"
FRAME = {"bust": ("A bust-up portrait from the top of her head to just below her breasts, the whole of both breasts in "
                  "frame. She faces the camera straight on, head level, shoulders square, arms down, a calm neutral "
                  "expression with lips closed and her eyes on the camera."),
         "body": ("A full-body picture from head to feet, seen from the front, with a little space above her head and "
                  "below her feet. She stands barefoot, upright and relaxed, arms loose at her sides, looking at the "
                  "camera with a calm neutral expression.")}


def describe(piece):
    refs = ["face", "pink", "red"] + (["mirror"] if piece == "body" else [])
    n = "image 2 (pink set) and image 3 (red set)" + (" and image 4 (red set, further away)" if piece == "body" else "")
    p = (f"{FRAME[piece]} The face is the face of image 1 and must be IDENTICAL to it: the same woman, the same eyes, "
         f"brows, nose, lips, jaw, cheeks and skin, the same age (an adult in her early twenties), the same long, "
         f"sleek, straight jet-black hair with a middle part, the same thin necklace. Copy the face; do not reinterpret "
         f"it. Her body is the real body shown in the body reference pictures, {n}, cut out of their backgrounds. "
         f"{BREASTS} {UPPER} {LOWER if piece == 'body' else ''} From the body pictures take only the body; ignore the "
         f"red and pink lingerie, and use the skin tone of image 1 over the whole body. {WHITE_BRA}"
         f"{' and a simple white thong' if piece == 'body' else ''}. {LOOK}")
    return refs, " ".join(p.split())


def edit(piece):
    refs = ["pink", "face", "red"]
    more = ("Extend the picture upward to the top of her head and crop it just below her breasts"
            if piece == "bust" else
            "Extend the picture upward to the top of her head and downward to her bare feet, the legs continuing in "
            "the same full proportions, so she stands upright in a full-body front view with a little space above "
            "and below")
    p = (f"Image 1 is a real photograph of a woman's body, cut out of its background, with her head out of frame. KEEP "
         f"THIS BODY EXACTLY AS IT IS: the same very large, full, heavy, natural breasts with exactly this size, this "
         f"shape and this cleavage, the same soft shoulders and full upper arms, the same waist, belly and hips. "
         f"Change only these things. One: {more}. Two: give her the head of image 2; the face must be IDENTICAL to "
         f"image 2, the same woman, the same eyes, brows, nose, lips, jaw and skin, an adult in her early twenties, "
         f"with the same long, sleek, straight jet-black hair with a middle part and the same thin necklace, facing "
         f"the camera straight on with a calm neutral expression. Three: replace the pink lingerie with basic plain "
         f"white underwear, a simple smooth white bra with thin straps"
         f"{' and a simple white thong' if piece == 'body' else ''}, covering the breasts the same way and keeping "
         f"their size and shape. Four: her arms hang relaxed at her sides. Five: the skin tone of image 2 over the "
         f"whole body. Image 3 shows the same body in a red set, to confirm the size and shape of the breasts. {LOOK}")
    return refs, " ".join(p.split())


def body_for(setup, piece):
    model_key, way = setup
    refs, prompt = (describe if way == "D" else edit)(piece)
    imgs = [url[r] for r in refs]
    tall = piece == "body"
    if model_key.startswith("seedream"):
        size = {("2k", False): "2048*2048", ("2k", True): "1776*2368", ("1k", False): "1024*1024", ("1k", True): "864*1152"}[
            (model_key[-2:], tall)]
        return {"model": "bytedance/seedream-v5.5/edit", "size": size, "output_format": "png", "background": "opaque",
                "reference_images": imgs, "prompt": prompt}
    if model_key.startswith("nb2-"):
        return {"model": "google/nano-banana-2/edit-developer", "images": imgs, "aspect_ratio": "3:4" if tall else "1:1",
                "resolution": model_key[-2:], "prompt": prompt}
    if model_key == "nb21-2k":
        return {"model": "google/nano-banana-2.1-developer/edit", "reference_images": imgs,
                "aspect_ratio": "3:4" if tall else "1:1", "resolution": "2k", "prompt": prompt}
    if model_key == "nbpro-2k":
        return {"model": "google/nano-banana-pro/edit-developer", "images": imgs,
                "aspect_ratio": "3:4" if tall else "1:1", "resolution": "2k", "prompt": prompt}
    if model_key in ("wan27pro", "wan27"):
        return {"model": f"alibaba/wan-2.7{'-pro' if model_key == 'wan27pro' else ''}/image-edit", "images": imgs,
                "size": "2K", "n": 1, "prompt": prompt}
    raise SystemExit(model_key)


SETUPS = [("seedream-2k", "D"), ("seedream-2k", "E"), ("seedream-1k", "D"), ("nb2-2k", "D"), ("nb2-2k", "E"),
          ("nb2-4k", "D"), ("nb21-2k", "D"), ("nbpro-2k", "D"), ("wan27pro", "E"), ("wan27pro", "D"), ("wan27", "E")]
names = [(f"{piece}--{mk}--{way}", body_for((mk, way), piece)) for piece in ("bust", "body") for mk, way in SETUPS]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = 0.0
for n, b in names:
    q = atlas.quote(b)
    total += q
    print(f"  quote {n:24s} ${q:.3f}")
print(f"Aria round 6: {len(names)} pictures, ${total:.3f}; Aria has spent ${atlas.spent(TAG):.3f}, "
      f"all experiments ${atlas.spent():.3f} of $10.00")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r6-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/aria-r6", limit=1500)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $10.00")
