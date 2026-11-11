"""Katzu, round 4 (2026-11-10): the bust-up and the half body again, and her profiles. Daniel kept the full-body
pictures (front, back, three relaxed) and said: "bust up doesnt look like katzu". Seen close, the first fill-in kept
Aria's long face outline, because only the inside of the face was covered and Aria's hair framed it. This time the
WHOLE HEAD is covered (face, hairline and the hair beside the face), so the model draws Katzu's own rounder face shape.
Also: close-up profiles of Katzu from face A, which she never had, for the side views later.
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
BODIES = {"half-body": ("r12-fill-red-defined-1.png", (631, 250, 522, 522)),
          "bust-up": ("r13-bust-tight.png", (723, 288, 605, 605))}
url = {"A": atlas.upload(HERE + "/out/katzu-r2/r2-face-from-defined-further.png"),
       "saved": atlas.upload(ORIG + "1792497041770-46728cba.png"),
       "sheet": atlas.upload(ORIG + "1792497037975-52ce10e1.png")}
sizes = {}
for name, (f, (x, y, w, h)) in BODIES.items():
    cov = IN + f"covered-head-{name}.png"
    cx, cy, rx, ry = x + w / 2, y + 0.30 * h, 0.80 * w, 0.98 * h      # the whole head: face, hairline, hair beside the face
    oval = f"lte(pow((X-{cx:.0f})/{rx:.0f},2)+pow((Y-{cy:.0f})/{ry:.0f},2),1)"
    if not os.path.exists(cov):
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", ARIA + f, "-vf",
                        f"format=rgb24,geq=r='if({oval},232,r(X,Y))':g='if({oval},38,g(X,Y))':b='if({oval},30,b(X,Y))'", cov], check=True)
    url[name] = atlas.upload(cov)
    o = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                        "-of", "csv=p=0", cov], capture_output=True, text=True).stdout.strip().split(",")
    sizes[name] = f"{o[0]}*{o[1]}"

FILL = " ".join("""Image 1 is a photograph of a woman whose whole head has been painted over with a flat red oval. KEEP
EVERYTHING BELOW THE HEAD EXACTLY AS IT IS: her body, her very large breasts with exactly that size and shape, her white
bra, her shoulders and arms, the long straight dark hair falling over her shoulders and chest, her pose, the framing, the
light and the plain background. Change only two things. One: draw her head again in that place, facing the camera straight
on, and make it the head of the woman in image 2 (image 3 is the same woman): her face EXACTLY, feature for feature, and
above all her FACE SHAPE, soft and rounded with full cheeks and a short, soft jaw and chin, not long and not narrow; the
same dark almond eyes with winged liner and long lashes, the same straight dark brows, the same nose, the same full soft
lips, the same light freckles; her long, straight, very dark hair with a middle part frames the face as in image 2 and
joins the hair already on her shoulders. She is an adult woman in her early twenties with a calm neutral expression. Two:
her skin, over the whole body, takes the fair, slightly pale tone of image 2. Nothing of the red cover may remain. A real
photograph with natural skin texture. No tattoos. No text, no watermark, one single picture.""".split())

KEEPFACE = ("She is the woman of image 1, an approved front portrait: the same person, the same age (an adult in her "
            "early twenties), the same fair skin with light freckles, the same winged liner, lashes and brows, the same "
            "full soft lips, the same long, straight, very dark hair with a middle part, the same thin white straps, the "
            "same soft light and plain light background. Image 2 shows the same woman twice more, once looking to the "
            "side; use it to keep her consistent.")
REAL = ("A real photograph taken with a portrait lens: natural skin texture with visible pores and fine detail, "
        "true-to-life colour, sharp focus. No tattoos. No text, no watermark, no border, one single picture.")


def profile(side):
    edge = "left" if side == "LEFT" else "right"
    return " ".join(f"""A close-up side profile portrait, from the top of her head to her collarbones. She is turned a
    full 90 degrees: her {side} side faces the camera and her face points to the {edge} edge of the picture; only one eye
    is visible. She looks straight ahead with a calm neutral expression, lips closed, chin level. {KEEPFACE} Her profile
    follows her front face: a soft forehead, a small straight nose with a rounded tip, full lips, a soft short chin and a
    rounded cheek. Her sleek hair falls straight down and covers her ear. {REAL}""".split())


S = "bytedance/seedream-v5.5/edit"
def job(size, refs, prompt):
    return {"model": S, "size": size, "output_format": "png", "background": "opaque",
            "reference_images": [url[r] for r in refs], "prompt": prompt}
names = [
    ("bust-up-head-1", job(sizes["bust-up"], ["bust-up", "A", "saved"], FILL)),
    ("bust-up-head-2", job(sizes["bust-up"], ["bust-up", "A", "saved"], FILL)),
    ("half-body-head-1", job(sizes["half-body"], ["half-body", "A", "saved"], FILL)),
    ("half-body-head-2", job(sizes["half-body"], ["half-body", "A", "saved"], FILL)),
    ("profile-left-1", job("1776*2368", ["A", "sheet"], profile("LEFT"))),
    ("profile-left-2", job("1776*2368", ["A", "sheet"], profile("LEFT"))),
    ("profile-right-1", job("1776*2368", ["A", "sheet"], profile("RIGHT"))),
    ("profile-right-2", job("1776*2368", ["A", "sheet"], profile("RIGHT"))),
]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = sum(atlas.quote(b) for n, b in names)
print(f"Katzu round 4: {len(names)} pictures, ${total:.3f}; all the reference work ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r4-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/katzu-r4", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
