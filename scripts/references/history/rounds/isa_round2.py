"""Isa, round 2 (2026-11-10). Daniel ticked the "Studio look" face, the front in her own pose and the back in her own
pose: "that one looks the most like her ... but she looks like she has dark eyes or tired ... only the ones i picked
look good".
  face: four takes from his pick, each fixing the tired, dark look around her eyes (in the pick her brows sit low and
        slightly drawn together and the eye area is shadowed); two new profiles from her larger angle sheet's profile
        panel, with the pick for likeness.
  body: a strict side view (two takes) made from the kept front and back, and one front with only her legs uncrossed.
Seedream 5.5. The cap is $25.00."""
import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "isa", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
R1, OUT = HERE + "/out/isa-r1/", HERE + "/out/isa-r2/"
os.makedirs(OUT, exist_ok=True)
S = "bytedance/seedream-v5.5/edit"
O = HERE + "/../refs/orig/074243ff-364a-41ea-ba00-142b52f75acf_"
url = {"pick": atlas.upload(R1 + "r1-face-studio.png"), "E": atlas.upload(O + "1792930533615-139897ec.png"),
       "Eprof": atlas.upload(HERE + "/in-isa/E-bottom-right.png"),
       "front": atlas.upload(R1 + "r1-body-front-kept.png"), "back": atlas.upload(R1 + "r1-body-back-kept.png"),
       "side": atlas.upload(R1 + "r1-body-side-kept.png"), "prof1": atlas.upload(R1 + "r1-profile-right.png")}


def job(refs, prompt, size="1776*2368"):
    return {"model": S, "size": size, "output_format": "png", "background": "opaque",
            "reference_images": [url[r] for r in refs], "prompt": " ".join(prompt.split())}


KEEP = """Image 1 is an approved portrait of this woman. Make the same portrait again and keep everything that is not
named below: the same person, the same face shape, nose, full lips and skin, the same long straight honey-blonde hair with
a middle part, the same close-up framing from the top of her head to her collarbones, the same straight-on view, the same
bare shoulders with thin white straps and no jewellery, the same plain light background. Image 2 shows the same woman from
four angles; use it to keep her consistent."""
END = """She is an adult woman in her early twenties. An unretouched photograph of a real person with real skin texture.
No tattoos. No text, no watermark, no border, one single picture of one woman."""
EYES = [
    ("face-rested", "Change ONE thing: she looks rested and awake, not tired. Her brows are relaxed and level, not lowered and not drawn together; the skin under and around her eyes is as light and even as the rest of her face, with no dark circles and no shadow in the eye sockets; her eyes are open and clear with bright natural catchlights. Her make-up stays as in image 1."),
    ("face-rested-brighter-light", "Change ONE thing: the tired, dark look around her eyes is gone. Soft light from the front fills her eye sockets, so there is no shadow under her brows or under her eyes; her brows are relaxed and level, not drawn together; her eyes are open, bright and clear with catchlights. Her make-up stays as in image 1."),
    ("face-rested-softer-makeup", "Change ONE thing, her eye area: she looks fresh and awake. Her brows are relaxed, a little lighter and level, not drawn together; her eye make-up is lighter than in image 1, long natural lashes and only a thin soft line, with no dark shadow on the lids and no dark circles under the eyes; her eyes are open and bright."),
    ("face-rested-like-sheet", "Change ONE thing, her eye area, to match the top-left face of image 2: the same open, bright eyes with long lashes and the same relaxed, lifted brows, the skin under her eyes light and even. She looks awake and fresh, not tired. Everything else, the blush and lips included, stays as in image 1."),
]
PROFILE = """Image 1 is a profile photograph of a woman, facing the right edge of the picture. It is exactly how she looks
from the side: KEEP her profile line (forehead, nose, lips, chin, jaw), her eye and lashes, the angle and the close-up
framing. Re-take it as a real, high-quality photograph on a plain light background, real skin with pores, real hair in
separate strands, the eye in sharp focus. Change these things: her long straight honey-blonde hair falls straight down and
covers her ear; she wears no earring and no jewellery; her cheek has no stud and no mark; her blush is light and natural as
in image 2; bare shoulder with one thin plain white strap and no other clothing. Image 2 is the same woman from the front:
match her skin, make-up and hair colour to it. Her lips are closed and relaxed. She is an adult woman in her early
twenties. No text, no watermark, one single picture."""
BODYKEEP = """KEEP HER BODY EXACTLY as in image 1 and image 2, every proportion: her bust with exactly that size and shape,
her narrow waist, her wide round hips, her full round bottom, her full thighs, her height, her real skin, her long
straight honey-blonde hair, her plain white bra with thin straps and white thong, no jewellery. Do not slim her and do not
make her bust smaller. A real studio photograph on the same plain white background with a soft contact shadow under her
feet. She is an adult woman in her early twenties. No tattoos. No text, no watermark, one single picture of one woman."""
names = [(n, job(["pick", "E"], f"{KEEP} {how} {END}")) for n, how in EYES] + [
    ("profile-right-a", job(["Eprof", "pick"], PROFILE, "2048*2048")),
    ("profile-right-b", job(["Eprof", "pick"], PROFILE, "1776*2368")),
    ("body-side-strict-1", job(["front", "back", "side", "prof1"], f"Image 1 shows this woman from the front, image 2 from behind and image 3 in a three-quarter view. Make a full-body picture of her in a STRICT side view: she stands upright with her RIGHT side to the camera, her whole body turned exactly 90 degrees and facing the right edge of the picture, her feet together, her arm hanging naturally at her side, her head in profile as in image 4, looking straight ahead. From the side her bust projects forward as far as images 1 and 3 show and her bottom is as full and round as in image 2 and image 3. Framed from head to feet like image 1. {BODYKEEP}", "1584*2816")),
    ("body-side-strict-2", job(["front", "back", "side", "prof1"], f"Image 1 shows this woman from the front, image 2 from behind and image 3 in a three-quarter view. Make a full-body picture of her in a STRICT side view: she stands upright with her RIGHT side to the camera, her whole body turned exactly 90 degrees and facing the right edge of the picture, her feet together, her arm hanging naturally at her side, her head in profile as in image 4, looking straight ahead. From the side her bust projects forward as far as images 1 and 3 show and her bottom is as full and round as in image 2 and image 3. Framed from head to feet like image 1. {BODYKEEP}", "1584*2816")),
    ("body-front-uncrossed", job(["front", "back"], f"Image 1 is the approved full-body photograph of this woman from the front. Make the same photograph again and change ONE thing: her legs are not crossed; she stands with her feet side by side, a hand's width apart, her legs straight, her weight even. Her upper body, her arms, her head, her face and the framing stay exactly as in image 1. Image 2 is the same woman from behind. {BODYKEEP}", "1584*2816")),
]
done = {e["slot"] for e in json.load(open(atlas.LEDGER)) if e["tag"] == TAG and e.get("status") == "done"}
names = [(n, b) for n, b in names if "r2-" + n not in done]
total = sum(atlas.quote(b) for n, b in names)
print(f"Isa round 2: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r2-" + n, b, BUDGET)] if pid]
atlas.wait(ids, OUT, limit=1500)
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
