"""Aria, round 12 (2026-11-10): the exact face on the kept straight half body. Daniel kept "Half body, straight · take 2"
(r10-half-straight-2) and asked: "face needs to match exactly to what i liked, maybe blur the face or draw over the face
with the body pic i liked and then use as reference the face i liked". So the kept picture's face is covered here on
the Mac (a flat red oval, or a blur; derived copies, the kept file is untouched) and the model fills in the face from
a face he kept. Budget $10.00 for all experiments. DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG = "aria"
BUDGET = round(10.00 - atlas.spent("anna"), 3)
IN = HERE + "/in-aria/"
KEPT = HERE + "/out/aria-r10/r10-half-straight-2.png"
OVAL = "lte(pow((X-897)/215,2)+pow((Y-440)/312,2),1)"      # her face in the kept picture, forehead to chin; hair left alone
red, blur = IN + "kept-face-red.png", IN + "kept-face-blur.png"
if not os.path.exists(red):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", KEPT, "-vf",
                    f"format=rgb24,geq=r='if({OVAL},232,r(X,Y))':g='if({OVAL},38,g(X,Y))':b='if({OVAL},30,b(X,Y))'", red], check=True)
if not os.path.exists(blur):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", KEPT, "-filter_complex",
                    f"[0:v]format=gbrp,split=3[a][b][c];[b]boxblur=48:4[bl];"
                    f"[c]geq=r='255*{OVAL}':g='255*{OVAL}':b='255*{OVAL}'[m];"
                    f"[a][bl][m]maskedmerge[o]", "-map", "[o]", blur], check=True)
url = {"red": atlas.upload(red), "blur": atlas.upload(blur),
       "defined": atlas.upload(HERE + "/out/aria-r4/r4-pick-defined.png"),
       "black": atlas.upload(HERE + "/out/aria-r4/r4-pick-black-hair.png")}


def ask(cover):
    return " ".join(f"""Image 1 is a photograph of a woman whose face has been {cover}. KEEP EVERYTHING ELSE IN IMAGE 1
    EXACTLY AS IT IS: her body, her very large breasts with exactly that size and shape, her white bra and thong, her
    long straight jet-black hair, her necklace, her straight-on pose, the framing, the light and the plain background.
    Change ONE thing: put her face back, in exactly that place and at exactly that size, and make it EXACTLY the face of
    image 2, a close-up of this same woman: copy it feature for feature, the same eyes and lashes, the same brows, the
    same nose, the same lips, the same cheeks, jaw and chin, the same skin and the same make-up, looking straight into
    the camera with the same calm neutral expression, lit like the rest of image 1. She is an adult in her early
    twenties. Nothing of the cover may remain. A real photograph with natural skin texture. No text, no watermark,
    one single picture.""".split())


RED = "painted over with a flat red oval"
BLUR = "blurred out"
S = "bytedance/seedream-v5.5/edit"
def seedream(a, b, prompt):
    return {"model": S, "size": "1776*2368", "output_format": "png", "background": "opaque",
            "reference_images": [url[a], url[b]], "prompt": prompt}
names = [
    ("fill-red-defined-1", seedream("red", "defined", ask(RED))),
    ("fill-red-defined-2", seedream("red", "defined", ask(RED))),
    ("fill-blur-defined", seedream("blur", "defined", ask(BLUR))),
    ("fill-red-blackhair", seedream("red", "black", ask(RED))),
    ("fill-red-defined--wan27pro", {"model": "alibaba/wan-2.7-pro/image-edit", "images": [url["red"], url["defined"]],
                                    "size": "2K", "n": 1, "prompt": ask(RED)}),
]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = 0.0
for n, b in names:
    q = atlas.quote(b)
    total += q
    print(f"  quote {n:28s} ${q:.3f}")
print(f"Aria round 12: {len(names)} pictures, ${total:.3f}; all experiments ${atlas.spent():.3f} of $10.00 (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r12-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/aria-r12", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $10.00 (ledger)")
