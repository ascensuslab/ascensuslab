"""Isa, round 5 (2026-11-10): the rest of her set ("do remaining isa please").
  A. from her kept front + the locked face: a tight bust-up, a half body, three relaxed fronts (pose is the ONE change,
     since changing more made her proportions drift in round 1).
  B. her locked face redrawn at full size and set back into: the kept front, the kept right side (her picked right
     profile as the guide), the half body, the bust-up and the three relaxed fronts.
  C. the left side = the right side (with the redrawn face) mirrored.
Seedream 5.5. The cap is $25.00. STEP=A|B|C (default all)."""
import os, sys, subprocess, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas, inpaint

TAG, CAP = "isa", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
O = HERE + "/out/"
OUT, IN = O + "isa-r5/", HERE + "/in-isa/"
os.makedirs(OUT, exist_ok=True)
S = "bytedance/seedream-v5.5/edit"
FACE, PROF = O + "isa-r2/r2-face-rested-like-sheet.png", O + "isa-r3/r3-profile-right-tucked-v2.png"
FRONT, SIDE = O + "isa-r1/r1-body-front-kept.png", O + "isa-r3/r3-side-from-kept-2.png"
face_u, prof_u, front_u = atlas.upload(FACE), atlas.upload(PROF), atlas.upload(FRONT)
steps = os.environ.get("STEP", "ABC")


def job(refs, prompt, size):
    return {"model": S, "size": size, "output_format": "png", "background": "opaque", "reference_images": refs,
            "prompt": " ".join(prompt.split())}


def run(names, sub):
    done = {e["slot"] for e in json.load(open(atlas.LEDGER)) if e["tag"] == TAG and e.get("status") == "done"}
    names = [(n, b) for n, b in names if "r5-" + n not in done]
    total = sum(atlas.quote(b) for n, b in names)
    print(f"Isa round 5{sub}: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
    ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r5-" + n, b, BUDGET)] if pid]
    atlas.wait(ids, OUT, limit=1500)


def local(slot, path, what):
    L = json.load(open(atlas.LEDGER))
    if not any(e["tag"] == TAG and e["slot"] == slot for e in L):
        L.append({"tag": TAG, "slot": slot, "model": "local", "usd": 0, "sent": False, "id": None, "status": "done",
                  "at": "2026-11-10", "files": [path], "refs": [], "prompt": what})
        json.dump(L, open(atlas.LEDGER, "w"), ensure_ascii=False, indent=1)


HER = """Image 1 is the approved full-body photograph of this woman: it is exactly how she looks. KEEP HER EXACTLY, every
proportion: her bust with exactly that size and shape, her narrow waist, her wide round hips, her full thighs, her real
skin, her long straight honey-blonde hair, her plain white bra with thin straps and her white thong; no jewellery. Do not
slim her and do not make her bust or her hips smaller. Her face is the face of image 2, the same woman close up: the same
eyes with long lashes, the same soft blush and lips. She is an adult woman in her early twenties. A real studio photograph
on the same plain white background, soft even light, real skin texture, sharp focus. No tattoos. No text, no watermark, one
single picture of one woman."""
FULL = "A full-body picture from head to feet, framed like image 1, with a little space above her head and below her feet."
EASY = "Change ONE thing, her pose; it is relaxed and natural, the way a person stands when nobody is posing her. Nothing stiff, no fashion pose."
if "A" in steps:
    run([
        ("bust-up", job([front_u, face_u], f"A tight bust-up portrait: the picture starts just above the top of her head and ENDS just under the band of her bra; both breasts are fully in the picture and her waist is not. She faces the camera straight on, shoulders square, head level, arms down at her sides, a calm neutral face with closed lips, her eyes on the camera. {HER}", "2048*2048")),
        ("half-body", job([front_u, face_u], f"A half-body picture from the top of her head to her hips. She faces the camera straight on, shoulders square, head level, arms relaxed at her sides, a calm neutral face with closed lips, her eyes on the camera. {HER}", "1776*2368")),
        ("relaxed-hip", job([front_u, face_u], f"{FULL} {EASY} Seen from the front: her weight on one leg, her right hand resting lightly on her hip, her other arm hanging loosely, a soft closed-lip smile, her eyes on the camera. {HER}", "1584*2816")),
        ("relaxed-thighs", job([front_u, face_u], f"{FULL} {EASY} Seen from the front: her feet a little apart, her arms loose with the hands resting lightly against the front of her thighs, her head tilted a little, a calm relaxed face, her eyes on the camera. {HER}", "1584*2816")),
        ("relaxed-aside", job([front_u, face_u], f"{FULL} {EASY} Seen from the front: her weight on one leg, her arms hanging loosely, her head turned a little to one side and her eyes looking off to that side. {HER}", "1584*2816")),
    ], " A")

if "B" in steps:
    SRC = {"front": (FRONT, face_u, "front", 3.0), "side": (SIDE, prof_u, "side", 3.0),
           "half-body": (OUT + "r5-half-body.png", face_u, "front", 2.4), "bust-up": (OUT + "r5-bust-up.png", face_u, "front", 1.9),
           "relaxed-hip": (OUT + "r5-relaxed-hip.png", face_u, "front", 3.0),
           "relaxed-thighs": (OUT + "r5-relaxed-thighs.png", face_u, "front", 3.0),
           "relaxed-aside": (OUT + "r5-relaxed-aside.png", face_u, "front", 3.0)}
    todo = []
    for name, (src, ref, what, k) in SRC.items():
        if not os.path.exists(src):
            continue
        W, H = inpaint.size(src)
        box = inpaint.facebox(HERE, src)
        if not box:
            print("no face found in", name); continue
        x, y, w, h = box
        cw = min(W, int(k * w) // 2 * 2)
        ch = min(H, cw * 4 // 3 // 2 * 2)
        x0 = max(0, min(W - cw, int(x + w / 2 - cw / 2)))
        y0 = max(0, min(H - ch, int(y - (0.75 if k > 2 else 0.35) * h)))
        crop = IN + f"head-{name}.png"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-vf", f"crop={cw}:{ch}:{x0}:{y0},scale=1776:2368:flags=lanczos", crop], check=True)
        view = ("Her face keeps the angle, the turn of the head, the expression and the direction of her eyes it has in image 1."
                if what == "front" else "Her face is in profile, facing the same way as in image 1.")
        prompt = f"""Image 1 is a close crop from a photograph, enlarged, so her face is soft and lacks detail. KEEP EVERYTHING
        EXACTLY WHERE IT IS: the position, size and angle of her head, her hair, her neck, her shoulders, the straps of her
        white bra, the light and the background. Change ONE thing: redraw her face in full, sharp, real detail so that it is
        EXACTLY the face of image 2, the same woman close up: the same eyes with long lashes, brows, nose, full lips, cheeks
        with soft blush. {view} Real skin with pores, no smoothing. No jewellery. She is an adult woman in her early
        twenties. No text, no watermark, one single picture."""
        todo.append((name, src, (x, y, w, h, cw, ch, x0, y0), ("head-" + name, job([atlas.upload(crop), ref], prompt, "1776*2368"))))
    run([t[3] for t in todo], " B")
    for name, src, (x, y, w, h, cw, ch, x0, y0), _ in todo:
        det = OUT + f"r5-head-{name}.png"
        if not os.path.exists(det):
            continue
        c = inpaint.chin(HERE, src) or int(y + 0.92 * h)
        top = y + 0.04 * h
        cx, cy, rx, ry = x + w / 2 - x0, (top + c) / 2 + 4 - y0, 0.40 * w, (c - top) / 2 + 0.10 * h
        final = OUT + f"r5-{name}-face.png"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-i", det, "-filter_complex",
                        f"[1:v]scale={cw}:{ch}:flags=lanczos,format=rgba[d];"
                        f"color=black:s={cw}x{ch}:d=1,format=gray,geq=lum='255*lte(pow((X-{cx:.0f})/{rx:.0f},2)+pow((Y-{cy:.0f})/{ry:.0f},2),1)',boxblur={max(4, int(w / 22))}:2[m];"
                        f"[d][m]alphamerge[dm];[0:v][dm]overlay={x0}:{y0}[o]", "-map", "[o]", "-frames:v", "1", final], check=True)
        local(f"r5-{name}-face", final, "her locked face redrawn at full size and set back into the picture (ffmpeg, soft oval)")

if "C" in steps and os.path.exists(OUT + "r5-side-face.png"):
    mirror = OUT + "r5-left-side-mirror.png"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", OUT + "r5-side-face.png", "-vf", "hflip", mirror], check=True)
    local("r5-left-side-mirror", mirror, "the right side (with the redrawn face), flipped")
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
