"""Aria, round 4 (2026-11-10): iterate on Daniel's pick, "Blend · mostly E and F" (r3-face-toward-sheets). The pick is
image 1 in every job; each take changes ONE thing so he can steer. Seedream 5.5. The experiments' budget is $5.00 in
all. DRY_RUN=1 quotes only; ONLY=a,b picks jobs."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG = "aria"
BUDGET = round(5.00 - atlas.spent("anna"), 3)
A7 = "/Volumes/SSD 1TB/downloads/New Folder With Items 7/"
AD = "/Users/daniel/Desktop/Aria/"
url = {"pick": atlas.upload(HERE + "/out/aria-r3/r3-face-toward-sheets.png"),
       "B": atlas.upload(A7 + "ChatGPT Image 14. sep. 2026, 17_54_00 1.png"),
       "E": atlas.upload(AD + "ChatGPT Image 28. sep. 2026, 12_00_22.png"),
       "F": atlas.upload(AD + "ChatGPT Image 26. sep. 2026, 19_40_31.png")}

KEEP = ("Image 1 is the approved portrait of this woman. Make the same portrait again: the same person, the same age "
        "(an adult in her early twenties), the same face shape, eyes, brows, nose, lips and skin, the same long straight "
        "dark hair with a middle part, the same close-up framing from the top of her head to her collarbones, the same "
        "straight-on view with her eyes on the camera, the same white halter straps and thin necklace, the same soft "
        "light and plain light background. Image 2 and image 3 are sheets of the same woman from other angles; use "
        "them only to keep her face consistent. One single face, not a grid.")
REAL = ("A real photograph taken with a portrait lens: natural skin texture with visible pores and fine detail, "
        "true-to-life colour, the eyes in sharp focus. No tattoos. No text, no watermark, no border.")
takes = [
    ("pick-again", ["pick", "E", "F"], "Change nothing about her. Only render it at the highest natural detail."),
    ("pick-defined", ["pick", "E", "F", "B"],
     "Change one thing only: give her a touch more definition, as in image 4 (the same woman): slightly more defined "
     "lashes and brows, a little more shape in the cheekbones, a soft gloss on the lips. Everything else stays."),
    ("pick-fresher", ["pick", "E", "F"],
     "Change one thing only: make her look a touch fresher: slightly softer cheeks, clear bright skin, barely any "
     "make-up. She remains clearly an adult in her early twenties. Everything else stays."),
    ("pick-hint-smile", ["pick", "E", "F"],
     "Change one thing only: the faintest hint of a smile, the corners of her closed lips lifting slightly and her "
     "eyes softening, as in the bottom-right face of image 3. Everything else stays."),
    ("pick-black-hair", ["pick", "E", "F", "B"],
     "Change one thing only: her hair is sleeker, glossier and jet black, as in image 4 (the same woman), still long, "
     "straight and parted in the middle. Everything else stays."),
]
names = [(slot, {"model": "bytedance/seedream-v5.5/edit", "size": "1776*2368", "output_format": "png",
                 "background": "opaque", "reference_images": [url[r] for r in refs],
                 "prompt": f"{KEEP} {change} {REAL}"}) for slot, refs, change in takes]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = 0.0
for n, b in names:
    q = atlas.quote(b)
    total += q
    print(f"  quote {n:18s} ${q:.3f}  {len(b['reference_images'])} refs")
print(f"Aria round 4: {len(names)} pictures, ${total:.3f}; Aria has spent ${atlas.spent(TAG):.3f}, "
      f"all experiments ${atlas.spent():.3f} of $5.00")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r4-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/aria-r4", limit=900)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all experiments have now spent ${atlas.spent():.3f} of $5.00")
