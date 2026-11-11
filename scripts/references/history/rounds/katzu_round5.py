"""Katzu, round 5 (2026-11-10): what is left of her set. Daniel kept the redrawn bust-ups and half bodies and one
profile per side ("looks very well done ... now only the subtle expressions correct?"). This round: the mild expressions
and the two face angles Aria has (from face A), and the two full-body side views that were held back, now with her
picked profiles: Aria's side pictures with the whole head covered and redrawn as Katzu's.
Seedream 5.5. The cap is $25.00. DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "katzu", 25.00
BUDGET = round(CAP - atlas.spent("anna") - atlas.spent("aria"), 3)
ARIA = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/aria/"
IN = HERE + "/in-katzu/"
ORIG = HERE + "/../refs/orig/d280a78b-e435-49f6-85c1-67c5633ce1b1_"
url = {"A": atlas.upload(HERE + "/out/katzu-r2/r2-face-from-defined-further.png"),
       "sheet": atlas.upload(ORIG + "1792497037975-52ce10e1.png"),
       "pleft": atlas.upload(HERE + "/out/katzu-r4/r4-profile-left-1.png"),
       "pright": atlas.upload(HERE + "/out/katzu-r4/r4-profile-right-1.png"),
       "front": atlas.upload(HERE + "/out/katzu-r3/r3-front--face-A.png")}
# Aria's two side pictures; the head is in profile, so the cover reaches back over the hair behind the face box
SIDES = {"left-side": ("r15-body-left-1.png", (741, 355, 120, 120), +0.30),
         "right-side": ("r15-body-right-1.png", (897, 320, 139, 139), -0.30)}
for name, (f, (x, y, w, h), back) in SIDES.items():
    cov = IN + f"covered-head-{name}.png"
    cx, cy, rx, ry = x + w * (0.5 + back), y + 0.35 * h, 1.00 * w, 1.05 * h
    oval = f"lte(pow((X-{cx:.0f})/{rx:.0f},2)+pow((Y-{cy:.0f})/{ry:.0f},2),1)"
    if not os.path.exists(cov):
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", ARIA + f, "-vf",
                        f"format=rgb24,geq=r='if({oval},232,r(X,Y))':g='if({oval},38,g(X,Y))':b='if({oval},30,b(X,Y))'", cov], check=True)
    url[name] = atlas.upload(cov)


def side(sd):
    edge = "left" if sd == "LEFT" else "right"
    return " ".join(f"""Image 1 is a full-body photograph of a woman standing side-on, whose whole head has been painted
    over with a flat red oval. KEEP EVERYTHING BELOW THE HEAD EXACTLY AS IT IS: her body, her very large breasts, her
    build and her height, her white bra and thong, the long straight dark hair falling down her back, her pose, the
    framing, the light and the plain background. Change only two things. One: draw her head again in that place, in
    profile, facing the {edge} edge of the picture like the rest of her body, and make it the head of the woman in image 2
    (her profile, close up) and image 3 (the same woman, full body from the front): the same soft forehead, small nose
    with a rounded tip, full lips, soft short chin and rounded cheek, the same winged liner, the same long, straight, very
    dark hair falling down and joining the hair on her back. She is an adult woman in her early twenties. Two: her skin,
    over the whole body, takes the fair, slightly pale tone of image 3. Nothing of the red cover may remain. A real
    photograph with natural skin texture. No tattoos. No text, no watermark, one single picture.""".split())


KEEPFACE = ("Image 1 is the approved portrait of this woman. Make the same portrait again and keep everything: the same "
            "person, the same age (an adult in her early twenties), the same face shape, eyes, winged liner, lashes, "
            "brows, nose, full lips, freckles and fair skin, the same long, straight, very dark hair with a middle part, "
            "the same close-up framing from the top of her head to her collarbones, the same thin white straps, the same "
            "soft light and plain light background. Image 2 shows the same woman twice more; use it only to keep her "
            "consistent. One single face, not a grid.")
MILD = ("The change is natural and mild, only a small step away from her relaxed neutral face; nothing exaggerated, no "
        "raised eyebrows, no wide eyes.")
REAL = ("A real photograph taken with a portrait lens: natural skin texture with visible pores and fine detail, "
        "true-to-life colour, the eyes in sharp focus. No tattoos. No text, no watermark, no border, one single picture.")
FACES = [
    ("expr-soft-smile", "Change one thing: a soft closed-lip smile, the corners of her mouth lifting slightly, her eyes relaxed and on the camera."),
    ("expr-eyes-left", "Change one thing: her head stays still and faces the camera, but she is NOT looking at the camera: her eyes glance sideways toward the left edge of the picture, the irises sitting in the left-hand corners of both eyes. Neutral relaxed mouth, lips closed."),
    ("expr-eyes-right", "Change one thing: her head stays still and faces the camera, but she is NOT looking at the camera: her eyes glance sideways toward the right edge of the picture, the irises sitting in the right-hand corners of both eyes. Neutral relaxed mouth, lips closed."),
    ("expr-eyes-down", "Change one thing: her chin is lowered a little and her eyes look down, eyelids half lowered, a calm soft expression, lips closed."),
    ("expr-look-up-away", "Change one thing: her eyes look up and to one side, away from the camera, as if thinking; her head stays facing the camera; lips closed, relaxed."),
    ("face-from-above", "Change the angle only: the camera is a little above her eye level and she looks up into it, her chin slightly lowered; neutral soft expression, lips closed."),
    ("face-from-below", "Change the angle only: the camera is a little below her eye level, her chin slightly raised, and she looks down into it; neutral confident expression, lips closed."),
]
S = "bytedance/seedream-v5.5/edit"
def job(refs, prompt):
    return {"model": S, "size": "1776*2368", "output_format": "png", "background": "opaque",
            "reference_images": [url[r] for r in refs], "prompt": " ".join(prompt.split())}
names = [(n, job(["A", "sheet"], f"{KEEPFACE} {change} {MILD} {REAL}")) for n, change in FACES] + [
    ("body-left-side", job(["left-side", "pleft", "front"], side("LEFT"))),
    ("body-right-side", job(["right-side", "pright", "front"], side("RIGHT"))),
    # the first left side kept Aria's warmer skin: say the tone again, first
    ("body-left-side-v2", job(["left-side", "pleft", "front"], "Her skin in the result is FAIR AND SLIGHTLY PALE over the whole body, exactly the tone of image 3, clearly lighter than the tanned skin in image 1. " + side("LEFT"))),
]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = sum(atlas.quote(b) for n, b in names)
print(f"Katzu round 5: {len(names)} pictures, ${total:.3f}; all the reference work ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r5-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/katzu-r5", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
