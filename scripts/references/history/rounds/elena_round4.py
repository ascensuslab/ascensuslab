"""Elena, round 4 (2026-11-10): her body from the body that is already done, and her profiles again. Daniel: "the body
is not good, we need to make her breasts bigger and her more curvy, look at body that is already done, something like
that but way higher quality with the face i picked; the side profiles look bad so we need to do that again".
  body: her SAVED body sheet (front, side, back; very large bust, narrow waist, wide hips) is the body. Each figure is
  cut out of the sheet (copies) and re-photographed: the body kept exactly, the black bikini swapped for plain white
  underwear, real-photo quality. The front figure's pouting face is covered and replaced with the face he picked.
  profiles: her saved profile panels (Frame 44) are kept as they are and re-taken at high quality, instead of being
  invented from the front face as in round 3.
Seedream 5.5. The cap is $25.00. DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "elena", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
IN = HERE + "/in-elena/"
x, y, w, h = 848, 209, 266, 266                     # the face in sheet-front.png (Vision)
cov = IN + "sheet-front-covered.png"
if not os.path.exists(cov):
    oval = f"lte(pow((X-{x + w / 2:.0f})/{0.47 * w:.0f},2)+pow((Y-{y + 0.42 * h:.0f})/{0.66 * h:.0f},2),1)"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", IN + "sheet-front.png", "-vf",
                    f"format=rgb24,geq=r='if({oval},232,r(X,Y))':g='if({oval},38,g(X,Y))':b='if({oval},30,b(X,Y))'", cov], check=True)
url = {"face": atlas.upload(HERE + "/out/elena-r1/r1-face-neutral-real-1.png"),
       "front": atlas.upload(cov), "side": atlas.upload(IN + "sheet-side.png"), "back": atlas.upload(IN + "sheet-back.png"),
       "pl": atlas.upload(IN + "f44-profile-left.png"), "pr": atlas.upload(IN + "f44-profile-right.png")}

BODY = ("KEEP HER BODY EXACTLY AS IT IS in image 1, every proportion: her very large, full, heavy, natural breasts with "
        "exactly that size and shape, her narrow waist, her wide round hips, her full round bottom and full thighs, her "
        "arms, her height, her pose and the framing from head to feet. Do not make her breasts smaller and do not slim "
        "her curves.")
WHITE = ("Replace the black bikini with basic plain white underwear, a simple smooth white bra with thin straps and a "
         "simple white thong, covering her the same way and keeping the size and shape of her breasts. No other "
         "clothing.")
PHOTO = ("Re-take it as a real, high-quality studio photograph: soft even light, a plain seamless white background, "
         "natural skin texture with pores, freckles and fine detail instead of smooth plastic skin, real hair in "
         "separate strands, true-to-life colour, sharp focus from head to feet. She is an adult woman in her early "
         "twenties. No tattoos. No text, no watermark, no border, one single picture of one woman.")
front = " ".join(f"""Image 1 is a full-body picture of a woman seen from the front, whose face has been painted over with
a flat red oval. {BODY} Change only three things. One: put her face back in that place and at that size, EXACTLY the face
of image 2 (the same woman, close up): the same eyes, brows, nose, full lips, freckles and rosy cheeks, with a calm
neutral closed mouth (no pout) and her eyes on the camera; her hair is the straight copper-brown hair of image 2, and she
wears her small white bead necklace. Two: {WHITE} Three: {PHOTO} Nothing of the red cover may remain.""".split())
side = " ".join(f"""Image 1 is a full-body picture of a woman standing side-on, facing the left edge of the picture.
{BODY} Keep her head, her face in profile and her hair as they are; image 2 is the same woman from the front, for her
skin, her freckles and her hair colour. Change only two things. One: {WHITE} Two: {PHOTO}""".split())
back = " ".join(f"""Image 1 is a full-body picture of a woman seen from behind. {BODY} Keep her hair as it is; image 2 is
the same woman from the front, for her skin tone and hair colour. Change only two things. One: {WHITE} Two:
{PHOTO}""".split())


def profile(edge):
    return " ".join(f"""Image 1 is a profile photograph of a woman, facing the {edge} edge of the picture. It is exactly
    how she looks from the side: KEEP IT, the same profile line (forehead, nose, lips, chin, jaw), the same eye and
    lashes, the same hair falling the same way over and around her ear, the same angle and the same close-up framing with
    bare shoulders and thin black straps. Re-take it as a real, high-quality photograph on a plain light background: soft
    even light, natural skin texture with pores and her freckles, real hair in separate strands, true-to-life colour, the
    eye in sharp focus. Image 2 is the same woman from the front: match her age (an adult in her early twenties), her
    skin, her rosy cheeks and her copper-brown hair colour to it. Her lips are closed and relaxed. No tattoos. No text, no
    watermark, no border, one single picture.""".split())


S = "bytedance/seedream-v5.5/edit"
def job(refs, prompt):
    return {"model": S, "size": "1776*2368", "output_format": "png", "background": "opaque",
            "reference_images": [url[r] for r in refs], "prompt": prompt}
names = [
    ("body-front-1", job(["front", "face"], front)), ("body-front-2", job(["front", "face"], front)),
    ("body-side", job(["side", "face"], side)), ("body-back", job(["back", "face"], back)),
    ("profile-left-1", job(["pl", "face"], profile("left"))), ("profile-left-2", job(["pl", "face"], profile("left"))),
    # left again: take 1 came back as a front view, take 2 tucked her hair behind the ear (in her picture it covers the ear)
    ("profile-left-3", job(["pl", "face"], "The result is a SIDE PROFILE, never a front view. Her hair hangs straight down over her ear and hides the ear completely, exactly as in image 1. " + profile("left"))),
    ("profile-left-4", job(["pl", "face"], "The result is a SIDE PROFILE, never a front view. Her hair hangs straight down over her ear and hides the ear completely, exactly as in image 1. " + profile("left"))),
    ("profile-right-1", job(["pr", "face"], profile("right"))), ("profile-right-2", job(["pr", "face"], profile("right"))),
]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = sum(atlas.quote(b) for n, b in names)
print(f"Elena round 4: {len(names)} pictures, ${total:.3f}; all the reference work ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r4-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/elena-r4", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
