"""Elena, round 3 (2026-11-10): her profiles, and her body's first step. Daniel: "you can continue with making the bust
up or like side profiles first for the face of elena". Face = his pick (r1-face-neutral-real-1).
  profiles: two per side; her saved face sheet (Frame 44) carries her real profile line.
  body, step 1 (the recipe that worked for Aria): take a REAL photo of the model, cover the face (red oval, on the Mac,
  a derived copy), and have the model change only three things: her face (the pick, neutral), her clothes (plain white
  bra / white briefs, as in the other sets) and the room (white studio). The body in the result is the real one, in
  the photo's own pose; straightening comes after he picks. Two photos, two takes each.
Seedream 5.5. The cap is $25.00. DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "elena", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
ORIG = HERE + "/../refs/orig/b990f6fe-fa50-4ce7-a401-861e0102e6e4_"
REAL = "/Volumes/SSD 1TB/AIOFM/ADAM_OF/MODEL AI 3 - elena:valentine/pictures_only/New Folder With Items/"
IN = HERE + "/in-elena/"
os.makedirs(IN, exist_ok=True)
url = {"face": atlas.upload(HERE + "/out/elena-r1/r1-face-neutral-real-1.png"),
       "sheet": atlas.upload(ORIG + "1790416959441-3545467b.png")}
PHOTOS = {"white-top": ("IMG_0994.JPG", (198, 260, 350, 350)), "grey-top": ("IMG_0984.JPG", (185, 204, 284, 284))}
for name, (f, (x, y, w, h)) in PHOTOS.items():
    cov = IN + f"covered-{name}.png"
    cx, cy, rx, ry = x + w / 2, y + 0.42 * h, 0.47 * w, 0.66 * h
    oval = f"lte(pow((X-{cx:.0f})/{rx:.0f},2)+pow((Y-{cy:.0f})/{ry:.0f},2),1)"
    if not os.path.exists(cov):
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", REAL + f, "-vf",
                        f"format=rgb24,geq=r='if({oval},232,r(X,Y))':g='if({oval},38,g(X,Y))':b='if({oval},30,b(X,Y))'", cov], check=True)
    url[name] = atlas.upload(cov)

WHO = ("She is the woman of image 1, the approved front portrait: the same person, the same age (an adult in her early "
       "twenties), the same warm fair skin with freckles and rosy cheeks, the same light brows, the same full lips, the "
       "same straight copper-brown hair to her shoulders with a middle part, the same black neckline and white bead "
       "necklace, the same soft light and plain light background.")
REALP = ("An unretouched photograph of a real person: natural skin texture with pores and freckles, a few flyaway hairs, "
         "true-to-life colour, sharp focus. No tattoos. No text, no watermark, no border, one single picture.")


def profile(side):
    edge = "left" if side == "LEFT" else "right"
    return " ".join(f"""A close-up side profile portrait, from the top of her head to her collarbones. She is turned a
    full 90 degrees: her {side} side faces the camera and her face points to the {edge} edge of the picture; only one eye
    is visible. She looks straight ahead with a calm neutral expression, lips closed and relaxed (no pout), chin level.
    {WHO} Image 2 is a sheet of this same woman; its bottom row shows her in profile from both sides: take her profile
    line from it exactly, the forehead, the small nose, the full lips, the soft chin and the jaw. Her hair falls straight
    down past her ear to her shoulder. {REALP}""".split())


def fill(lower):
    return " ".join(f"""Image 1 is a real phone photograph of a woman whose face has been painted over with a flat red
    oval. KEEP HER BODY EXACTLY AS IT IS in image 1, every proportion: her bust with exactly that size and shape, her
    shoulders and arms, her waist and belly, her pose and the framing. Change only three things. One: put her face back in
    that place and at that size, EXACTLY the face of image 2 (the same woman): the same eyes, brows, nose, full lips,
    freckles and rosy cheeks, with a calm neutral closed mouth (no pout) and her eyes on the camera, turned the way her
    head is turned in image 1; her hair stays copper-brown and straight as in image 2. Two: replace her clothes with basic
    plain white underwear, a simple smooth white bra with thin straps{lower}, covering her the same way and keeping the
    size and shape of her bust; no other clothing, no jewellery except her small white bead necklace. Three: replace the
    room with a plain seamless white studio background and soft even studio light. Nothing of the red cover may remain.
    She is an adult woman in her early twenties. An unretouched photograph of a real person with natural skin texture. No
    tattoos. No text, no watermark, one single picture.""".split())


S = "bytedance/seedream-v5.5/edit"
def job(size, refs, prompt):
    return {"model": S, "size": size, "output_format": "png", "background": "opaque",
            "reference_images": [url[r] for r in refs], "prompt": prompt}
names = [
    ("profile-left-1", job("1776*2368", ["face", "sheet"], profile("LEFT"))),
    ("profile-left-2", job("1776*2368", ["face", "sheet"], profile("LEFT"))),
    ("profile-right-1", job("1776*2368", ["face", "sheet"], profile("RIGHT"))),
    ("profile-right-2", job("1776*2368", ["face", "sheet"], profile("RIGHT"))),
    ("body-white-top-1", job("1584*2816", ["white-top", "face"], fill(""))),
    ("body-white-top-2", job("1584*2816", ["white-top", "face"], fill(""))),
    ("body-grey-top-1", job("1584*2816", ["grey-top", "face"], fill(" and, where her trousers are, simple white briefs"))),
    ("body-grey-top-2", job("1584*2816", ["grey-top", "face"], fill(" and, where her trousers are, simple white briefs"))),
]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = sum(atlas.quote(b) for n, b in names)
print(f"Elena round 3: {len(names)} pictures, ${total:.3f}; all the reference work ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r3-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/elena-r3", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
