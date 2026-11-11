"""Isa, round 3 (2026-11-10). Daniel locked the face "Eyes as in her angle sheet, more lashes" (r2-face-rested-like-sheet;
the earlier studio pick stays as a no-make-up look) and said: "we still need better side body; you can now make
profiles, more profiles, and expressions". None of round 2's profiles or sides was ticked.
  profiles: four takes re-taken from her own sheet's profile panel (and its mirror for the left), with the locked face
            for make-up; hair tucked behind the ear as in her sheet, and hair covering the ear.
  angles:   three-quarter left and right, from above, from below.
  expressions: six mild ones from the locked face.
  side body: two takes re-taken from her SAVED default side figure turned strictly side-on, two from the kept front and
             back with her shape spelled out.
Seedream 5.5. The cap is $25.00."""
import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "isa", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
R1, R2, OUT = HERE + "/out/isa-r1/", HERE + "/out/isa-r2/", HERE + "/out/isa-r3/"
os.makedirs(OUT, exist_ok=True)
S = "bytedance/seedream-v5.5/edit"
O = HERE + "/../refs/orig/074243ff-364a-41ea-ba00-142b52f75acf_"
url = {"face": atlas.upload(R2 + "r2-face-rested-like-sheet.png"), "E": atlas.upload(O + "1792930533615-139897ec.png"),
       "pR": atlas.upload(HERE + "/in-isa/E-bottom-right.png"), "pL": atlas.upload(HERE + "/in-isa/E-profile-left.png"),
       "front": atlas.upload(R1 + "r1-body-front-kept.png"), "back": atlas.upload(R1 + "r1-body-back-kept.png"),
       "side_saved": atlas.upload(O + "1792986578715-39051850.png")}


def job(refs, prompt, size="1776*2368"):
    return {"model": S, "size": size, "output_format": "png", "background": "opaque",
            "reference_images": [url[r] for r in refs], "prompt": " ".join(prompt.split())}


ADULT = "She is an adult woman in her early twenties. No tattoos. No text, no watermark, no border, one single picture of one woman."
WEAR = "Bare shoulders with one thin plain white strap over each and no other clothing; no jewellery at all, no earrings, no stud on her cheek."


def profile(edge, hair):
    return f"""Image 1 is a profile photograph of a woman, facing the {edge} edge of the picture. It is exactly how she looks
    from the side: KEEP her profile line (forehead, nose, lips, chin, jaw), her eye, the strict side-on angle and the
    close-up framing from the top of her head to her collarbones. Re-take it as a real, high-quality photograph on a plain
    light background: real skin with pores, real hair in separate strands, the eye in sharp focus. Image 2 is the same
    woman from the front: match her to it, the same skin, the same eye make-up with long lashes, the same soft blush and
    lip colour, the same long straight honey-blonde hair. {hair} {WEAR} Her lips are closed and relaxed. {ADULT}"""


TUCK = "Her hair is tucked behind her ear, as in image 1, so the ear shows."
COVER = "Her hair falls straight down beside her face and covers her ear."
KEEPFACE = f"""Image 1 is the approved portrait of this woman. Make the same portrait again and keep everything that is not
named below: the same person, the same face, the same eye make-up with long lashes, the same blush and lips, the same real
skin, the same long straight honey-blonde hair with a middle part, the same close-up framing from the top of her head to
her collarbones, the same soft light and plain light background. Image 2 shows the same woman from four angles; use it for
the shape of her face when her head is turned. {WEAR}"""
REAL = f"An unretouched photograph of a real person with real skin texture, the eyes in sharp focus. {ADULT}"
MILD = "The change is natural and mild, only a small step away from her relaxed neutral face; nothing exaggerated, no pout, no wide eyes."
ANGLES = [
    ("angle-34-left", "Change the angle only: a three-quarter view, her head and shoulders turned about 45 degrees toward the left edge of the picture; her eyes come back to look into the camera; calm neutral face, lips closed."),
    ("angle-34-right", "Change the angle only: a three-quarter view turned the other way: her nose points toward the RIGHT edge of the picture, her head and shoulders turned about 45 degrees to the right; her eyes come back to look into the camera; calm neutral face, lips closed."),
    ("angle-above", "Change the angle only: the camera is raised well above her eye level and points down at her, so we see more of the top of her head and her forehead; her head is upright, NOT tilted to either side, and she looks up into the camera; calm neutral face, lips closed."),
    ("angle-below", "Change the angle only: the camera is lowered to the height of her chest and points up at her, so we see the underside of her chin and jaw; her head is upright, NOT tilted to either side, and she looks down into the camera; calm neutral face, lips closed."),
]
EXPR = [
    ("expr-soft-smile", "Change one thing: a soft closed-lip smile, the corners of her mouth lifting slightly, her eyes relaxed and on the camera."),
    ("expr-smile-parted", "Change one thing: a gentle natural smile with her lips slightly parted, showing a little of her upper teeth, relaxed and friendly, not a laugh; her eyes on the camera."),
    ("expr-eyes-left", "Change one thing: her head stays still and faces the camera, but she is NOT looking at the camera: her eyes glance sideways toward the left edge of the picture, the irises sitting in the left-hand corners of both eyes. Relaxed mouth, lips closed."),
    ("expr-eyes-right", "Change one thing: her head stays still and faces the camera, but she is NOT looking at the camera: her eyes glance sideways toward the right edge of the picture, the irises sitting in the right-hand corners of both eyes. Relaxed mouth, lips closed."),
    ("expr-eyes-down", "Change one thing: her chin is lowered a little and her eyes look down, eyelids half lowered, a calm soft expression, lips closed."),
    ("expr-look-up-away", "Change one thing: her eyes look up and to one side, away from the camera, as if thinking; her head stays facing the camera; lips closed, relaxed."),
]
SHAPE = """Her body is exactly the body of the reference pictures, every proportion: seen from the side her bust is large
and projects well forward, her waist is narrow with a clear arch in her lower back, her bottom is very full, round and
lifted and projects well behind her, her thighs are full; her belly is flat. Do not slim her, do not flatten her curves,
do not make her bust or her bottom smaller."""
STUDIO = f"""She wears basic plain white underwear, a simple smooth white bra with thin straps and a simple white thong, and
no jewellery at all. A real, high-quality studio photograph: soft even light, a plain seamless white background with a soft
contact shadow under her feet, real skin over the whole body, real hair in separate strands, sharp focus from head to feet.
{ADULT}"""
STRICT = """a STRICT side view: she stands upright with her RIGHT side to the camera, her whole body turned exactly 90
degrees and facing the right edge of the picture, her feet together, her legs straight, her arm hanging naturally at her
side, her head in profile looking straight ahead, her long straight honey-blonde hair falling down her back. Framed from
head to feet with a little space above and below."""
names = [
    ("profile-right-tucked", job(["pR", "face"], profile("right", TUCK))),
    ("profile-right-covered", job(["pR", "face"], profile("right", COVER))),
    # re-runs: the first right-tucked take came back as a front view; the first from-below take was not from below
    ("profile-right-tucked-v2", job(["pR", "face"], "The result is a strict SIDE PROFILE facing the right edge of the picture, never a front view: only one eye is visible. " + profile("right", TUCK))),
    ("angle-below-v2", job(["face", "E"], f"{KEEPFACE} Change the angle only: a low camera angle. The camera is well below her face, at the height of her chest, pointing up at her; her chin is raised. We see the underside of her chin and jaw and a little of her nostrils, and her forehead looks smaller than her jaw. Her head is NOT tilted to either side; she looks down into the camera; calm neutral face, lips closed. {REAL}")),
    ("profile-left-tucked", job(["pL", "face"], profile("left", TUCK))),
    ("profile-left-covered", job(["pL", "face"], profile("left", COVER))),
] + [(n, job(["face", "E"], f"{KEEPFACE} {how} {REAL}")) for n, how in ANGLES] + [
    (n, job(["face", "E"], f"{KEEPFACE} {how} {MILD} {REAL}")) for n, how in EXPR] + [
    ("side-from-saved-1", job(["side_saved", "front", "back"], f"Image 1 is a full-body picture of a woman, cut out on black, standing turned to the side and looking over her shoulder. Image 2 and image 3 show the same woman from the front and from behind. Make a full-body picture of her in {STRICT} KEEP HER BODY EXACTLY as it is in image 1. {SHAPE} Her face in profile and her hair are those of image 1 and image 2. {STUDIO}", "1584*2816")),
    ("side-from-saved-2", job(["side_saved", "front", "back"], f"Image 1 is a full-body picture of a woman, cut out on black, standing turned to the side and looking over her shoulder. Image 2 and image 3 show the same woman from the front and from behind. Make a full-body picture of her in {STRICT} KEEP HER BODY EXACTLY as it is in image 1. {SHAPE} Her face in profile and her hair are those of image 1 and image 2. {STUDIO}", "1584*2816")),
    ("side-from-kept-1", job(["front", "back", "side_saved"], f"Image 1 shows this woman from the front and image 2 from behind; image 3 shows her turned to the side. Make a full-body picture of her in {STRICT} {SHAPE} {STUDIO}", "1584*2816")),
    ("side-from-kept-2", job(["front", "back", "side_saved"], f"Image 1 shows this woman from the front and image 2 from behind; image 3 shows her turned to the side. Make a full-body picture of her in {STRICT} {SHAPE} {STUDIO}", "1584*2816")),
]
done = {e["slot"] for e in json.load(open(atlas.LEDGER)) if e["tag"] == TAG and e.get("status") == "done"}
names = [(n, b) for n, b in names if "r3-" + n not in done]
total = sum(atlas.quote(b) for n, b in names)
print(f"Isa round 3: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r3-" + n, b, BUDGET)] if pid]
atlas.wait(ids, OUT, limit=1800)
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
