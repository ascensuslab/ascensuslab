"""Elena, round 2 (2026-11-10): more of the take Daniel loved, "Neutral, with a real photo · take 1" ("really love the
neutral with real pic, go more with that"). Image 1 = that take; the real photos of the model carry the realism.
Six takes: two straight re-rolls with two real photos, one leaning further on the real photos, one sharper/cleaner,
one with each of the other real photos. Seedream 5.5. The cap is $25.00. DRY_RUN=1 quotes only.
(Later, for her body pieces: plain white underwear, as in the other sets.)"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "elena", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
ORIG = HERE + "/../refs/orig/b990f6fe-fa50-4ce7-a401-861e0102e6e4_"
REAL = "/Volumes/SSD 1TB/AIOFM/ADAM_OF/MODEL AI 3 - elena:valentine/pictures_only/New Folder With Items/"
url = {"pick": atlas.upload(HERE + "/out/elena-r1/r1-face-neutral-real-1.png"),
       "saved": atlas.upload(ORIG + "1790417001810-5925d96b.png"),
       "r994": atlas.upload(REAL + "IMG_0994.JPG"), "r984": atlas.upload(REAL + "IMG_0984.JPG"),
       "r930": atlas.upload(REAL + "IMG_0930.JPG")}

KEEP = ("Image 1 is an approved portrait of this woman. Make the same portrait again and keep it: the same person, the "
        "same soft round face, large brown eyes, light brows, small nose, full lips, freckles and rosy cheeks, the same "
        "straight copper-brown hair to her shoulders with a middle part and loose front strands, the same close-up "
        "framing from the top of her head to her collarbones, the same straight-on view with her eyes on the camera and "
        "a calm neutral closed mouth, the same black neckline and white bead necklace, the same plain light background. "
        "She is an adult woman in her early twenties. One single face, not a grid.")
REALS = ("The other images are casual phone photos of the same real woman. Take from them how real she looks, and "
         "nothing else: her real skin with its pores, freckles, small blemishes and natural redness, her real hair with "
         "its flyaways, the natural shape of her eyes and lips. Do not take their poses, pouts, clothes, rooms or light.")
PHOTO = ("It must look like an unretouched photograph of a real person taken in soft daylight: no beauty-filter "
         "smoothness, no airbrushing, no plastic or waxy skin, natural catchlights in the eyes, true-to-life colour, the "
         "eyes in sharp focus. No tattoos. No text, no watermark, no border, one single picture of one woman.")
FURTHER = ("Lean further toward the real photos than image 1 does: her face should be exactly as real, imperfect and "
           "natural as in them, with image 1 only fixing the pose, the framing and the neutral expression.")
SHARP = ("Render it with the highest natural detail: every lash, brow hair and freckle crisp, the skin texture fine "
         "and sharp, the hair in separate strands.")
jobs = [
    ("face-real-a", ["pick", "r994", "r984"], f"{KEEP} {REALS} {PHOTO}"),
    ("face-real-b", ["pick", "r994", "r984"], f"{KEEP} {REALS} {PHOTO}"),
    ("face-real-further", ["pick", "r994", "r984", "r930"], f"{KEEP} {REALS} {FURTHER} {PHOTO}"),
    ("face-real-sharp", ["pick", "r994", "r984"], f"{KEEP} {REALS} {SHARP} {PHOTO}"),
    ("face-real-984", ["pick", "r984", "saved"], f"{KEEP} {REALS} Image 3 is her saved face, for likeness only. {PHOTO}"),
    ("face-real-930", ["pick", "r930", "saved"], f"{KEEP} {REALS} Image 3 is her saved face, for likeness only. {PHOTO}"),
]
names = [(n, {"model": "bytedance/seedream-v5.5/edit", "size": "1776*2368", "output_format": "png", "background": "opaque",
              "reference_images": [url[r] for r in refs], "prompt": " ".join(p.split())}) for n, refs, p in jobs]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = sum(atlas.quote(b) for n, b in names)
print(f"Elena round 2: {len(names)} pictures, ${total:.3f}; all the reference work ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r2-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/elena-r2", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
