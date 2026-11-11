"""Aria, round 3 (2026-11-10): the front face with Daniel's two extra starting pictures. He pointed at two of her
on-disk 2x2 sheets ("take these 2 as reference too they look so good ... not perfect but better ... as the starting
point"): E = the angles sheet (also in his final folder), F = the expressions sheet. With B, C and D they give three
blends. Seedream 5.5. The experiments' budget is $5.00 in all. DRY_RUN=1 quotes only; ONLY=a,b picks jobs."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG = "aria"
BUDGET = round(5.00 - atlas.spent("anna"), 3)
A7 = "/Volumes/SSD 1TB/downloads/New Folder With Items 7/"
AD = "/Users/daniel/Desktop/Aria/"
url = {"B": atlas.upload(A7 + "ChatGPT Image 14. sep. 2026, 17_54_00 1.png"),
       "C": atlas.upload(A7 + "file_000000002734720caf6d1959c979e4dc.png"),
       "D": atlas.upload(A7 + "file_00000000532871fda51e7a28617a62ab.png"),
       "E": atlas.upload(AD + "ChatGPT Image 28. sep. 2026, 12_00_22.png"),
       "F": atlas.upload(AD + "ChatGPT Image 26. sep. 2026, 19_40_31.png")}

FRAME = ("A close-up portrait of a woman's face, from the top of her head to her collarbones, the face filling most of "
         "the picture. She faces the camera straight on, head level, eyes on the camera, a calm, soft, confident look, "
         "lips closed. One single face, not a grid: the reference sheets hold several small faces, the result holds one.")
REAL = ("A real photograph taken with a portrait lens: soft, flattering light from the front, a plain light studio "
        "background, natural skin texture with visible pores and fine detail, true-to-life colour, the eyes in sharp "
        "focus. Long, sleek, straight, very dark hair with a middle part. An adult woman in her early twenties. No "
        "tattoos. No text, no watermark, no border, one single picture of one woman.")
WHITE_TOP = "Below the neck only bare shoulders, the thin white halter straps and the thin necklace with a small pendant of image 1."
BLACK_TOP = "Below the neck only bare shoulders and two thin black straps, no jewellery."

names = [
    ("face-blend", ["E", "F", "B", "C", "D"],
     f"{FRAME} All five reference pictures show the same woman. Image 1 and image 2 show her at the right age, with the "
     f"right softness and freshness, from the front and in profile. Image 3, image 4 and image 5 show her features at "
     f"their most defined: the almond-shaped eyes and long lashes, the dark lifted eyebrows, the nose in profile, the "
     f"high cheekbones, the full lips, the jaw. Make her front portrait where the two meet: the age, softness and "
     f"natural look of images 1 and 2, with the eye shape, brows, cheekbones and lips of images 3 to 5. {WHITE_TOP} {REAL}"),
    ("face-toward-sheets", ["E", "F", "B"],
     f"{FRAME} She is the woman of image 1 and image 2: keep her face exactly as it is there, the same age, the same "
     f"soft natural look, the same proportions, seen straight from the front as in the top-left face of image 1. From "
     f"image 3, the same woman, take only a little more definition in the eyes, brows and lips. {WHITE_TOP} {REAL}"),
    ("face-toward-bcd", ["B", "C", "D", "E"],
     f"{FRAME} She is the woman of image 1, image 2 and image 3: keep her eye shape, brows, nose, cheekbones, lips and "
     f"jaw exactly as they are there, seen straight from the front. From image 4, the same woman, take her age and "
     f"softness: slightly fuller cheeks, fresher skin, lighter and more natural make-up. {BLACK_TOP} {REAL}"),
]
names = [(slot, {"model": "bytedance/seedream-v5.5/edit", "size": "1776*2368", "output_format": "png",
                 "background": "opaque", "reference_images": [url[r] for r in refs], "prompt": prompt})
         for slot, refs, prompt in names]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = 0.0
for n, b in names:
    q = atlas.quote(b)
    total += q
    print(f"  quote {n:20s} ${q:.3f}  {len(b['reference_images'])} refs  {len(b['prompt'].split())} words")
print(f"Aria round 3: {len(names)} pictures, ${total:.3f}; Aria has spent ${atlas.spent(TAG):.3f}, "
      f"all experiments ${atlas.spent():.3f} of $5.00")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r3-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/aria-r3", limit=900)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $5.00")
