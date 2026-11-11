"""Isa (Ember in Ascensus), round 1 (2026-11-10). Daniel: "use her body from default ... her body type and proportions,
it needs to look exactly like that, maybe we just need higher quality skin; for face we still need a nice portrait and
angles and profiles; go generate some stuff and we will go from there".
  body: the three single figures of her DEFAULT body (front v2, side v2, back v2, 1440x2560 each, cut out on black) are
        re-taken as photographs: body kept exactly, real skin, plain white underwear, no jewellery, white studio. The
        front also in a neutral standing pose (two takes), since the saved one stands with crossed legs.
  face: five clean close-up portraits from different mixes of her saved faces, for him to pick; one profile re-taken
        from her saved sheet's profile panel (the other side comes by mirroring).
Seedream 5.5. The cap is $25.00."""
import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "isa", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
O = HERE + "/../refs/orig/074243ff-364a-41ea-ba00-142b52f75acf_"
OUT = HERE + "/out/isa-r1/"
os.makedirs(OUT, exist_ok=True)
S = "bytedance/seedream-v5.5/edit"
up = lambda f: atlas.upload(O + f)
url = {"A": up("1792928577774-0a4d7de5.png"), "B": up("1792928580008-35d6173a.png"), "C": up("1792928587998-bcc627f3.png"),
       "D": up("1792987356590-fee0f935.png"), "E": up("1792930533615-139897ec.png"),
       "front": up("1792986573254-1f23491f.png"), "side": up("1792986578715-39051850.png"), "back": up("1792986585391-d5e10461.png"),
       "prof": atlas.upload(HERE + "/in-isa/sheet-profile-right.png")}


def job(refs, prompt, size):
    return {"model": S, "size": size, "output_format": "png", "background": "opaque",
            "reference_images": [url[r] for r in refs], "prompt": " ".join(prompt.split())}


BODY = """Image 1 is a full-body picture of a woman, cut out on a black background. Her body is exactly right: KEEP HER
BODY EXACTLY AS IT IS, every proportion: her bust with exactly that size and shape, her narrow waist, her wide round hips,
her full round bottom, her full thighs and her legs, her arms, her height. Do not slim her, do not enlarge her, do not
change her shape in any way. Keep her face and her long straight honey-blonde hair as they are."""
RETAKE = """Re-take it as a real, high-quality studio photograph: soft even light, a plain seamless white background with
a soft contact shadow under her feet, real skin over the whole body (fine pores, slight natural variation in tone, small
moles, natural creases, real knees and elbows) in place of smooth plastic skin, real hair in separate strands, true-to-life
colour, sharp focus from head to feet."""
WHITE = """She wears basic plain white underwear, a simple smooth white bra with thin straps and a simple white thong,
covering her the same way as the bikini and keeping the size and shape of her bust; no other clothing."""
BARE = "She wears no jewellery at all: no necklace, no earrings, no belly piercing, no bracelets, no rings."
END = "She is an adult woman in her early twenties. No tattoos. No text, no watermark, no border, one single picture of one woman."
POSE_KEEP = "Keep her pose and the framing from head to feet exactly as in image 1."
POSE_NEUTRAL = """Change her pose to a plain, neutral standing pose, like a reference photo: seen straight from the front,
upright and still, her weight even on both feet, her feet {feet}, her legs straight and not crossed, her shoulders level,
her arms hanging straight down close to her sides with relaxed hands, her head level and upright, looking straight into the
camera with a calm neutral face and closed lips. The framing stays head to feet with a little space above and below."""
FACE_FRAME = """A close-up portrait of a woman's face, from the top of her head to her collarbones, the face filling most
of the picture. She faces the camera straight on, head level, her eyes on the camera, a calm neutral face with relaxed
closed lips (no pout, no kiss shape). Below the neck only her bare shoulders and collarbones with one thin plain white
strap over each shoulder; no other clothing shows and she wears no jewellery at all, no earrings and no necklace. Long,
straight honey-blonde hair with a middle part. One single face, not a grid: the reference sheets hold several small faces,
the result holds one."""
FACE_REAL = """An unretouched photograph of a real person taken with a portrait lens: soft, flattering light from the front,
a plain seamless light background, real skin with pores and fine detail, no beauty filter, no heavy blush, true-to-life
colour, the eyes in sharp focus. She is an adult woman in her early twenties. No tattoos. No text, no watermark, no border,
one single picture of one woman."""
names = [
    ("body-front-kept", job(["front"], f"{BODY} {POSE_KEEP} Change only these things. {RETAKE} {WHITE} {BARE} {END}", "1584*2816")),
    ("body-front-neutral-1", job(["front"], f"{BODY} {POSE_NEUTRAL.format(feet='close together')} {RETAKE} {WHITE} {BARE} {END}", "1584*2816")),
    ("body-front-neutral-2", job(["front"], f"{BODY} {POSE_NEUTRAL.format(feet='a little apart, under her hips')} {RETAKE} {WHITE} {BARE} {END}", "1584*2816")),
    ("body-side-kept", job(["side"], f"{BODY} {POSE_KEEP} Change only these things. {RETAKE} {WHITE} {BARE} {END}", "1584*2816")),
    ("body-back-kept", job(["back"], f"{BODY} {POSE_KEEP} Change only these things. {RETAKE} {WHITE} {BARE} {END}", "1584*2816")),
    ("face-natural-1", job(["C", "E"], f"{FACE_FRAME} She is the woman of image 1; image 2 shows the same woman from four angles. Make this portrait unmistakably her, with the natural look of image 1: the same eyes, brows, nose, full lips, face shape and skin. {FACE_REAL}", "1776*2368")),
    ("face-natural-2", job(["C", "E"], f"{FACE_FRAME} She is the woman of image 1; image 2 shows the same woman from four angles. Make this portrait unmistakably her, with the natural look of image 1: the same eyes, brows, nose, full lips, face shape and skin. {FACE_REAL}", "1776*2368")),
    ("face-studio", job(["E", "D"], f"{FACE_FRAME} She is the woman shown from four angles in image 1 and again in image 2. Make this portrait unmistakably her, as she looks in the top-left face of image 1: the same eyes with their make-up, the same brows, nose, full lips and face shape. {FACE_REAL}", "1776*2368")),
    ("face-blend", job(["C", "E", "D", "A"], f"{FACE_FRAME} All four reference pictures show the same woman. Take her natural skin and softness from image 1 and her features at their most defined from image 2 and image 3: the eye shape and lashes, the brows, the nose, the full lips, the jaw. Image 4 is a phone selfie of her; ignore its filter and its heavy blush. {FACE_REAL}", "1776*2368")),
    ("face-selfie-look", job(["A", "B", "E"], f"{FACE_FRAME} She is the woman of image 1 and image 2, two phone selfies; image 3 shows the same woman from four angles. Make this portrait unmistakably her as she looks in the selfies, with the same eyes and eye make-up, brows, nose and full lips, but as a clean photograph without the phone filter and with only a light natural blush. {FACE_REAL}", "1776*2368")),
    ("profile-right", job(["prof", "C"], "Image 1 is a profile photograph of a woman, facing the right edge of the picture. It is exactly how she looks from the side: KEEP IT, the same profile line (forehead, nose, lips, chin, jaw), the same eye and lashes, the same hair, the same angle and close-up framing. Re-take it as a real, high-quality photograph on a plain light background: real skin with pores, real hair in separate strands, true-to-life colour, the eye in sharp focus. Change what she wears: bare shoulders with one thin plain white strap, no other clothing, and no jewellery at all, no earring. Image 2 is the same woman from the front, for her skin and hair colour. Her lips are closed and relaxed. She is an adult woman in her early twenties. No text, no watermark, one single picture.", "2048*2048")),
]
done = {e["slot"] for e in json.load(open(atlas.LEDGER)) if e["tag"] == TAG and e.get("status") == "done"}
names = [(n, b) for n, b in names if "r1-" + n not in done]
total = sum(atlas.quote(b) for n, b in names)
print(f"Isa round 1: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r1-" + n, b, BUDGET)] if pid]
atlas.wait(ids, OUT, limit=1500)
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
