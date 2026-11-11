"""Isa, round 4 (2026-11-10): more profiles with her hair down. Daniel: "do more left profile hair down, and like right
side maybe ... still lets have right side too". Four left and three right takes, re-taken from her sheet's profile panel
(mirrored for the left) with the locked face for make-up; plus one free exact left = the right "hair over the ear" take
from round 3, mirrored. Seedream 5.5. The cap is $25.00."""
import os, sys, json, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "isa", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
OUT = HERE + "/out/isa-r4/"
os.makedirs(OUT, exist_ok=True)
url = {"face": atlas.upload(HERE + "/out/isa-r2/r2-face-rested-like-sheet.png"),
       "pR": atlas.upload(HERE + "/in-isa/E-bottom-right.png"), "pL": atlas.upload(HERE + "/in-isa/E-profile-left.png")}


def profile(edge, hair):
    return " ".join(f"""The result is a strict SIDE PROFILE facing the {edge} edge of the picture: her head is turned
    exactly 90 degrees, only one eye is visible, and we do not see the back of her head or her far cheek. Image 1 is a
    profile photograph of this woman facing the {edge} edge: KEEP her profile line (forehead, nose, lips, chin, jaw), her
    eye and the close-up framing from the top of her head to her collarbones. Re-take it as a real, high-quality photograph
    on a plain light background: real skin with pores, real hair in separate strands, the eye in sharp focus. Image 2 is
    the same woman from the front: match her to it, the same skin, the same eye make-up with long lashes, the same soft
    blush and lip colour, the same long straight honey-blonde hair. {hair} Bare shoulders with one thin plain white strap
    over each and no other clothing; no jewellery at all, no earrings, no stud on her cheek. Her lips are closed and
    relaxed. She is an adult woman in her early twenties. No tattoos. No text, no watermark, no border, one single
    picture of one woman.""".split())


DOWN = ("Her hair is down: it hangs loose and straight from her middle part, falls beside her face and covers her ear "
        "completely; no hair is tucked behind the ear.")
DOWN_FRONT = ("Her hair is down: it hangs loose and straight from her middle part and covers her ear completely, with a "
              "soft front section falling along her cheek toward her jaw; no hair is tucked behind the ear.")
def job(ref, prompt, size="1776*2368"):
    return {"model": "bytedance/seedream-v5.5/edit", "size": size, "output_format": "png", "background": "opaque",
            "reference_images": [url[ref], url["face"]], "prompt": prompt}
names = [("profile-left-down-1", job("pL", profile("left", DOWN))), ("profile-left-down-2", job("pL", profile("left", DOWN))),
         ("profile-left-down-3", job("pL", profile("left", DOWN_FRONT))),
         ("profile-left-down-4", job("pL", profile("left", DOWN), "2048*2048")),
         ("profile-right-down-1", job("pR", profile("right", DOWN))), ("profile-right-down-2", job("pR", profile("right", DOWN_FRONT))),
         ("profile-right-down-3", job("pR", profile("right", DOWN), "2048*2048"))]
L = json.load(open(atlas.LEDGER))
done = {e["slot"] for e in L if e["tag"] == TAG and e.get("status") == "done"}
names = [(n, b) for n, b in names if "r4-" + n not in done]
total = sum(atlas.quote(b) for n, b in names)
print(f"Isa round 4: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r4-" + n, b, BUDGET)] if pid]
atlas.wait(ids, OUT, limit=1500)
mirror = OUT + "r4-profile-left-mirror.png"
subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", HERE + "/out/isa-r3/r3-profile-right-covered.png", "-vf", "hflip", mirror], check=True)
L = json.load(open(atlas.LEDGER))
if not any(e["tag"] == TAG and e["slot"] == "r4-profile-left-mirror" for e in L):
    L.append({"tag": TAG, "slot": "r4-profile-left-mirror", "model": "local", "usd": 0, "sent": False, "id": None, "status": "done",
              "at": "2026-11-10", "files": [mirror], "refs": [], "prompt": "the right profile with hair over the ear (round 3), flipped"})
    json.dump(L, open(atlas.LEDGER, "w"), ensure_ascii=False, indent=1)
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
