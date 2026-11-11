"""Katzu, round 3 (2026-11-10): her face on Aria's body. Daniel ticked two new faces ("From the more defined one,
further" = face A, "From take 1" = face B) and said: "now we just need to make that face be on aria body".
Each of Aria's kept body pictures gets its face covered here on the Mac with a flat red oval (the face box comes from
macOS Vision, gen/facebox.swift; derived copies, Aria's files are untouched) and Seedream 5.5 fills in Katzu's face.
Everything below the face is Aria's picture. STEP=1: the half body and the bust-up, with face A and with face B.
STEP=2: the other body pictures with the face given in FACE (A by default). The cap is $25.00. DRY_RUN=1 quotes only."""
import os, sys, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "katzu", 25.00
BUDGET = round(CAP - atlas.spent("anna") - atlas.spent("aria"), 3)
ARIA = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/aria/"
IN = HERE + "/in-katzu/"
os.makedirs(IN, exist_ok=True)
# Aria's kept body pictures and the face box Vision found in each (x, y, w, h from the top-left)
BODIES = {
    "half-body": ("r12-fill-red-defined-1.png", (631, 250, 522, 522)),
    "bust-up": ("r13-bust-tight.png", (723, 288, 605, 605)),
    "front": ("r13-full-front-1.png", (771, 305, 230, 230)),
    "left-side": ("r15-body-left-1.png", (741, 355, 120, 120)),
    "right-side": ("r15-body-right-1.png", (897, 320, 139, 139)),
    "relaxed-hip": ("r14-body-front-relaxed-hip.png", (774, 324, 215, 215)),
    "relaxed-thighs": ("r14-body-front-relaxed-thighs.png", (763, 349, 215, 215)),
    "relaxed-aside": ("r14-body-front-relaxed-aside.png", (809, 308, 220, 220)),
}
url = {"A": atlas.upload(HERE + "/out/katzu-r2/r2-face-from-defined-further.png"),
       "B": atlas.upload(HERE + "/out/katzu-r2/r2-face-from-take1.png")}
sizes = {}
for name, (f, (x, y, w, h)) in BODIES.items():
    cov = IN + f"covered-{name}.png"
    cx, cy, rx, ry = x + w / 2, y + 0.40 * h, 0.45 * w, 0.64 * h     # forehead to chin; the hair is left alone
    oval = f"lte(pow((X-{cx:.0f})/{rx:.0f},2)+pow((Y-{cy:.0f})/{ry:.0f},2),1)"
    if not os.path.exists(cov):
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", ARIA + f, "-vf",
                        f"format=rgb24,geq=r='if({oval},232,r(X,Y))':g='if({oval},38,g(X,Y))':b='if({oval},30,b(X,Y))'", cov], check=True)
    url[name] = atlas.upload(cov)
    o = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                        "-of", "csv=p=0", cov], capture_output=True, text=True).stdout.strip().split(",")
    sizes[name] = f"{o[0]}*{o[1]}"


def ask(view):
    profile = ("In this picture her head is seen from the side, so give her face in profile: the profile of the woman "
               "of image 2, the same nose, lips, chin and brow seen from the side." if view in ("left-side", "right-side") else
               "Her face looks the way it did in image 1's pose, turned and tilted the same way, with a calm neutral "
               "expression.")
    return " ".join(f"""Image 1 is a photograph of a woman whose face has been painted over with a flat red oval. KEEP
    EVERYTHING ELSE IN IMAGE 1 EXACTLY AS IT IS: her body, her very large breasts with exactly that size and shape, her
    build and her height, her white bra and thong, her long straight dark hair, her pose, the framing, the light and the
    plain background. Change only two things. One: put a face back in exactly that place and at exactly that size, and
    make it EXACTLY the face of image 2, a close-up of a different woman who is the one this picture must show: copy her
    feature for feature, the same dark almond eyes with winged liner and long lashes, the same straight dark brows, the
    same nose, the same full soft lips, the same light freckles, the same face shape, an adult woman in her early
    twenties. {profile} Two: her skin, over the whole body, takes the fair, slightly pale tone of the face in image 2, so
    face and body are one person. Nothing of the red cover may remain. A real photograph with natural skin texture. No
    tattoos. No text, no watermark, one single picture.""".split())


step, face = os.environ.get("STEP", "1"), os.environ.get("FACE", "A")
todo = ([(f"{v}--face-{f}", v, f) for v in ("half-body", "bust-up") for f in ("A", "B")] if step == "1" else
        [(f"{v}--face-{face}", v, face) for v in ("front", "left-side", "right-side", "relaxed-hip", "relaxed-thighs", "relaxed-aside")])
names = [(n, {"model": "bytedance/seedream-v5.5/edit", "size": sizes[v], "output_format": "png", "background": "opaque",
              "reference_images": [url[v], url[f]], "prompt": ask(v)}) for n, v, f in todo]
if step == "2":   # the back has no face: Aria's back picture, with only the skin matched to Katzu's new half body
    url["aria_back"] = atlas.upload(ARIA + "r15-body-back-2.png")
    url["katzu_half"] = atlas.upload(HERE + f"/out/katzu-r3/r3-half-body--face-{face}.png")
    names.append((f"back--face-{face}", {"model": "bytedance/seedream-v5.5/edit", "size": "1776*2368", "output_format": "png",
                  "background": "opaque", "reference_images": [url["aria_back"], url["katzu_half"]], "prompt": " ".join("""
                  Image 1 is a photograph of a woman seen from behind. KEEP EVERYTHING IN IMAGE 1 EXACTLY AS IT IS: her
                  body, her build and her height, her white bra band and thong, her long straight dark hair, her pose,
                  the framing, the light and the plain background. Change ONE thing: her skin takes the fair, slightly
                  pale tone of the woman in image 2, who is the same person seen from the front. A real photograph with
                  natural skin texture. No tattoos. No text, no watermark, one single picture.""".split())}))
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = sum(atlas.quote(b) for n, b in names)
print(f"Katzu round 3 step {step}: {len(names)} pictures, ${total:.3f}; all the reference work ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r3-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/katzu-r3", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
