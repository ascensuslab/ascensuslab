"""Elena (and Valentine: one face), round 1 (2026-11-10): her face first. Daniel: "we got already almost good references
but not good enough, first we will need face pic clean high quality". Six close-up front portraits on Seedream 5.5
(head to collarbones, 1776x2368) from her saved face, her face sheet (front + both profiles) and her expression sheet;
two also get a real photo of the model for skin and realism. Her saved face pouts with wide eyes, so most takes ask
for a relaxed neutral mouth; one keeps the soft pout. The cap is $25.00. DRY_RUN=1 quotes only."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "elena", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
ORIG = HERE + "/../refs/orig/b990f6fe-fa50-4ce7-a401-861e0102e6e4_"
REAL = "/Volumes/SSD 1TB/AIOFM/ADAM_OF/MODEL AI 3 - elena:valentine/pictures_only/New Folder With Items/"
url = {"face": atlas.upload(ORIG + "1790417001810-5925d96b.png"),      # the saved default face (cut out on black)
       "sheet": atlas.upload(ORIG + "1790416959441-3545467b.png"),     # Frame 44: front + both profiles
       "expr": atlas.upload(ORIG + "1790430653410-ab1b76e7.png"),      # Frame 46: soft smile + side glance
       "real": atlas.upload(REAL + "IMG_0994.JPG")}                    # the model herself, close

FRAME = ("A close-up portrait of a woman's face, from the top of her head to her collarbones, the face filling most of "
         "the picture. She faces the camera straight on, head level, her eyes on the camera, relaxed eyes (not wide "
         "open). Below the neck only her collarbones, the neckline of a black top and her small white bead necklace. "
         "One single face, not a grid.")
WHO = ("She is the woman of image 1; image 2 and image 3 show the same woman again. Make this portrait unmistakably "
       "her: the same soft round face with full cheeks, the same large brown eyes, the same light natural brows, the "
       "same small nose, the same full lips, the same freckles and rosy cheeks, the same warm fair skin, and the same "
       "straight copper-brown hair to her shoulders with a middle part and a few loose strands at the front. She is an "
       "adult woman in her early twenties.")
NEUTRAL = "Her mouth is relaxed and closed in a calm neutral expression: no pout, no kiss shape, no smile."
POUT = "Her lips make the same soft small pout as in image 1, gently, with relaxed eyes."
HINT = "Her closed lips carry the faintest hint of a smile, as in the left face of image 3."
PHOTO = ("A real photograph taken with a portrait lens: soft, flattering light from the front, a plain seamless light "
         "background, natural skin texture with visible pores, her freckles and fine detail, a few flyaway hairs, "
         "true-to-life colour, the eyes in sharp focus. No beauty-filter smoothness. No tattoos. No text, no watermark, "
         "no border, one single picture of one woman.")
REALREF = ("Image 4 is a casual phone photo of the same woman: take from it only how real her skin, hair and face look, "
           "not its pose, pout, clothes or room.")
jobs = [
    ("face-neutral-1", ["face", "sheet", "expr"], f"{FRAME} {WHO} {NEUTRAL} {PHOTO}"),
    ("face-neutral-2", ["face", "sheet", "expr"], f"{FRAME} {WHO} {NEUTRAL} {PHOTO}"),
    ("face-hint-smile", ["face", "sheet", "expr"], f"{FRAME} {WHO} {HINT} {PHOTO}"),
    ("face-soft-pout", ["face", "sheet", "expr"], f"{FRAME} {WHO} {POUT} {PHOTO}"),
    ("face-neutral-real-1", ["face", "sheet", "expr", "real"], f"{FRAME} {WHO} {NEUTRAL} {REALREF} {PHOTO}"),
    ("face-neutral-real-2", ["face", "sheet", "expr", "real"], f"{FRAME} {WHO} {NEUTRAL} {REALREF} {PHOTO}"),
]
names = [(n, {"model": "bytedance/seedream-v5.5/edit", "size": "1776*2368", "output_format": "png", "background": "opaque",
              "reference_images": [url[r] for r in refs], "prompt": " ".join(p.split())}) for n, refs, p in jobs]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = sum(atlas.quote(b) for n, b in names)
print(f"Elena round 1: {len(names)} pictures, ${total:.3f}; all the reference work ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r1-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/elena-r1", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
