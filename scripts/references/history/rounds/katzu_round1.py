"""Katzu, round 1 (2026-11-10): her face first, at higher quality. Daniel: "first we need to start with the face for
katzu, we need higher quality"; her body will be Aria's exactly, by putting Katzu's face onto Aria's body pictures.
Four close-up front portraits from her saved face (1254x1254) and her saved expressions sheet, on Seedream 5.5, framed
like Aria's face (head to collarbones, 1776x2368). The cap is $10.00 for all experiments. DRY_RUN=1 quotes only."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG = "katzu"
BUDGET = round(10.00 - atlas.spent("anna") - atlas.spent("aria"), 3)
ORIG = HERE + "/../refs/orig/d280a78b-e435-49f6-85c1-67c5633ce1b1_"
url = {"face": atlas.upload(ORIG + "1792497041770-46728cba.png"),
       "sheet": atlas.upload(ORIG + "1792497037975-52ce10e1.png")}
refs = [url["face"], url["sheet"]]

FRAME = ("A close-up portrait of a woman's face, from the top of her head to her collarbones, the face filling most of "
         "the picture. She faces the camera straight on, head level, her eyes on the camera, a calm neutral expression, "
         "lips closed. Below the neck only bare shoulders and the thin white straps of her top. One single face, not a "
         "grid.")
WHO = ("She is the woman of image 1; image 2 shows the same woman twice more. Make this portrait unmistakably her: the "
       "same face shape, the same dark almond eyes with winged liner and long lashes, the same straight dark brows, the "
       "same nose, the same full soft lips, the same light freckles across her nose and cheeks, the same fair warm skin, "
       "and the same long, straight, very dark hair with a middle part. She is an adult woman in her early twenties.")
REAL = ("A real photograph taken with a portrait lens: soft, flattering light from the front, a plain seamless white "
        "background, natural skin texture with visible pores and fine detail, true-to-life colour, the eyes in sharp "
        "focus. No tattoos. No text, no watermark, no border, one single picture of one woman.")
takes = [
    ("face-1", "Keep her make-up exactly as in image 1."),
    ("face-2", "Keep her make-up exactly as in image 1."),
    ("face-defined", "Give her a touch more definition than in image 1: slightly more defined lashes and brows, a little more shape in the cheekbones, a soft gloss on the lips. Everything else stays."),
    ("face-fresher", "Make her a touch fresher than in image 1: clear bright skin with her freckles showing, lighter make-up, a soft natural lip. Everything else stays."),
]
names = [(n, {"model": "bytedance/seedream-v5.5/edit", "size": "1776*2368", "output_format": "png", "background": "opaque",
              "reference_images": refs, "prompt": " ".join(f"{FRAME} {WHO} {extra} {REAL}".split())}) for n, extra in takes]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = sum(atlas.quote(b) for n, b in names)
print(f"Katzu round 1: {len(names)} pictures, ${total:.3f}; all experiments ${atlas.spent():.3f} of $10.00 (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r1-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/katzu-r1", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $10.00 (ledger)")
