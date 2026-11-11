"""Elena, round 7 (2026-11-10): the rest of her set. Daniel ticked the neutral front (feet together), the left side, the
back and both profiles: "the body looks amazing, now we gotta make the rest".
  A. from the neutral front + her face pick: a tight bust-up, a half body, three relaxed fronts.
  B. the relaxed fronts get her face redrawn at full size and set back in (as for the front).
  C. from her face pick: five mild expressions (the ones kept for Aria and Katzu) and the face from above and below.
  D. the right side = the kept left side mirrored (exact and free; she has no tattoos, so nothing flips wrongly).
Seedream 5.5. The cap is $25.00. STEP=A|B|C|D (default all)."""
import os, sys, subprocess, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "elena", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
OUT, IN = HERE + "/out/elena-r7/", HERE + "/in-elena/"
os.makedirs(OUT, exist_ok=True)
S = "bytedance/seedream-v5.5/edit"
ORIG = HERE + "/../refs/orig/b990f6fe-fa50-4ce7-a401-861e0102e6e4_"
face_u = atlas.upload(HERE + "/out/elena-r1/r1-face-neutral-real-1.png")
front_u = atlas.upload(HERE + "/out/elena-r6/r6-body-front-neutral-1-face.png")
sheet_u = atlas.upload(ORIG + "1790430653410-ab1b76e7.png")
steps = os.environ.get("STEP", "ABCD")


def job(refs, prompt, size="1776*2368"):
    return {"model": S, "size": size, "output_format": "png", "background": "opaque", "reference_images": refs,
            "prompt": " ".join(prompt.split())}


def run(names, sub):
    total = sum(atlas.quote(b) for n, b in names)
    print(f"Elena round 7{sub}: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
    ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r7-" + n, b, BUDGET)] if pid]
    atlas.wait(ids, OUT, limit=1500)


def local(slot, path, what):
    L = json.load(open(atlas.LEDGER))
    if not any(e["tag"] == TAG and e["slot"] == slot for e in L):
        L.append({"tag": TAG, "slot": slot, "model": "local", "usd": 0, "sent": False, "id": None, "status": "done",
                  "at": "2026-11-10", "files": [path], "refs": [], "prompt": what})
        json.dump(L, open(atlas.LEDGER, "w"), ensure_ascii=False, indent=1)


HER = ("Image 1 is the approved full-body photograph of this woman: it is exactly how she looks. KEEP HER EXACTLY: her "
       "very large, full, heavy, natural breasts with exactly that size and shape, her narrow waist, her wide hips, her "
       "full thighs, her real skin, her straight copper-brown hair, her small white bead necklace, her plain white bra "
       "and white thong. Do not make her breasts smaller and do not slim her curves. Her face is the face of image 2, "
       "the same woman close up: keep it identical, an adult in her early twenties.")
LOOK = ("A real studio photograph: soft even light, plain seamless white background, natural skin texture with pores and "
        "freckles, true-to-life colour, sharp focus. No tattoos. No text, no watermark, no border, one single picture of "
        "one woman.")
STRAIGHT = ("She faces the camera straight on, shoulders square, head level, arms relaxed at her sides, looking into the "
            "camera with a calm neutral face and closed lips.")
EASY = ("The stance is relaxed and natural, the way a person stands when nobody is posing her: soft shoulders, loose "
        "arms. Nothing stiff, no fashion pose.")
FULL = "A full-body picture from head to feet, framed like image 1, with a little space above her head and below her feet."
if "A" in steps:
    run([
        ("bust-up", job([front_u, face_u], f"A tight bust-up portrait: the picture starts just above the top of her head and ENDS just under the band of her bra; her waist and hips are NOT in the picture. {STRAIGHT} {HER} Her breasts fill the lower half of the picture, exactly as large as in image 1. {LOOK}", "2048*2048")),
        ("half-body", job([front_u, face_u], f"A half-body picture from the top of her head to her hips. {STRAIGHT} {HER} {LOOK}")),
        ("relaxed-hip", job([front_u, face_u], f"{FULL} Seen from the front: her weight on one leg, her right hand resting lightly on her hip, her other arm hanging loosely, a soft closed-lip smile, her eyes on the camera. {EASY} {HER} {LOOK}")),
        ("relaxed-thighs", job([front_u, face_u], f"{FULL} Seen from the front: her feet a little apart, her arms loose with the hands resting lightly against the front of her thighs, her head tilted a little, a calm relaxed face, her eyes on the camera. {EASY} {HER} {LOOK}")),
        ("relaxed-aside", job([front_u, face_u], f"{FULL} Seen from the front: her weight on one leg, her arms hanging loosely, her head turned a little to one side and her eyes looking off to that side. {EASY} {HER} {LOOK}")),
    ], " A")

if "B" in steps:
    todo = []
    for name in ("relaxed-hip", "relaxed-thighs", "relaxed-aside"):
        src = OUT + f"r7-{name}.png"
        if not os.path.exists(src):
            continue
        o = subprocess.run([HERE + "/facebox", src], capture_output=True, text=True).stdout.strip().split("\t")
        if len(o) < 3 or "no face" in o[2]:
            print("no face found in", name); continue
        x, y, w, h = map(int, o[2].split())
        cw = int(3.0 * w) // 2 * 2
        ch = cw * 4 // 3 // 2 * 2
        x0 = max(0, min(1776 - cw, int(x + w / 2 - cw / 2)))
        y0 = max(0, int(y - 0.75 * h))
        crop = IN + f"head-{name}.png"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-vf", f"crop={cw}:{ch}:{x0}:{y0},scale=1776:2368:flags=lanczos", crop], check=True)
        prompt = """Image 1 is a close crop from a full-body photograph, enlarged, so her face is soft and lacks detail. KEEP
        EVERYTHING EXACTLY WHERE IT IS: the position, size, turn and tilt of her head, her expression and where her eyes
        look, her hair, her neck, her shoulders, her necklace, the straps of her white bra, the light and the background.
        Change ONE thing: redraw her face in full, sharp, real detail so that it is EXACTLY the face of image 2, the same
        woman close up: the same eyes, brows, nose, full lips, cheeks, freckles and rosy cheeks, with the head angle and
        the expression of image 1. Real skin with pores and freckles, no smoothing. She is an adult woman in her early
        twenties. No text, no watermark, one single picture."""
        todo.append((name, (x, y, w, h, cw, ch, x0, y0), ("head-" + name, job([atlas.upload(crop), face_u], prompt))))
    if todo:
        run([t[2] for t in todo], " B")
        for name, (x, y, w, h, cw, ch, x0, y0), _ in todo:
            det = OUT + f"r7-head-{name}.png"
            if not os.path.exists(det):
                continue
            cx, cy, rx, ry = x + w / 2 - x0, y + 0.45 * h - y0, 0.60 * w, 0.82 * h
            final = OUT + f"r7-{name}-face.png"
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", OUT + f"r7-{name}.png", "-i", det, "-filter_complex",
                            f"[1:v]scale={cw}:{ch}:flags=lanczos,format=rgba[d];"
                            f"color=black:s={cw}x{ch}:d=1,format=gray,geq=lum='255*lte(pow((X-{cx:.0f})/{rx:.0f},2)+pow((Y-{cy:.0f})/{ry:.0f},2),1)',boxblur=12:2[m];"
                            f"[d][m]alphamerge[dm];[0:v][dm]overlay={x0}:{y0}[o]", "-map", "[o]", "-frames:v", "1", final], check=True)
            local(f"r7-{name}-face", final, "the redrawn face set back into the body picture (ffmpeg, soft oval)")

if "C" in steps:
    KEEPFACE = ("Image 1 is the approved portrait of this woman. Make the same portrait again and keep everything: the "
                "same person, the same age (an adult in her early twenties), the same face shape, eyes, brows, nose, "
                "full lips, freckles, rosy cheeks and real skin, the same straight copper-brown hair with a middle part, "
                "the same close-up framing from the top of her head to her collarbones, the same black neckline and white "
                "bead necklace, the same soft light and plain light background. Image 2 shows the same woman twice more; "
                "use it only to keep her consistent. One single face, not a grid.")
    MILD = ("The change is natural and mild, only a small step away from her relaxed neutral face; nothing exaggerated, "
            "no pout, no raised eyebrows, no wide eyes.")
    REAL = ("An unretouched photograph of a real person: natural skin texture with pores and freckles, true-to-life "
            "colour, the eyes in sharp focus. No tattoos. No text, no watermark, no border, one single picture.")
    FACES = [
        ("expr-soft-smile", "Change one thing: a soft closed-lip smile, the corners of her mouth lifting slightly, her eyes relaxed and on the camera."),
        ("expr-eyes-left", "Change one thing: her head stays still and faces the camera, but she is NOT looking at the camera: her eyes glance sideways toward the left edge of the picture, the irises sitting in the left-hand corners of both eyes. Neutral relaxed mouth, lips closed."),
        ("expr-eyes-right", "Change one thing: her head stays still and faces the camera, but she is NOT looking at the camera: her eyes glance sideways toward the right edge of the picture, the irises sitting in the right-hand corners of both eyes. Neutral relaxed mouth, lips closed."),
        ("expr-eyes-down", "Change one thing: her chin is lowered a little and her eyes look down, eyelids half lowered, a calm soft expression, lips closed."),
        ("expr-look-up-away", "Change one thing: her eyes look up and to one side, away from the camera, as if thinking; her head stays facing the camera; lips closed, relaxed."),
        ("face-from-above", "Change the angle only: the camera is a little above her eye level and she looks up into it, her chin slightly lowered; neutral soft expression, lips closed."),
        ("face-from-below", "Change the angle only: the camera is a little below her eye level, her chin slightly raised, and she looks down into it; neutral confident expression, lips closed."),
    ]
    run([(n, job([face_u, sheet_u], f"{KEEPFACE} {change} {MILD} {REAL}")) for n, change in FACES], " C")

if "D" in steps:
    mirror = OUT + "r7-body-right-side-mirror.png"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", HERE + "/out/elena-r5/r5-body-side-real-face.png", "-vf", "hflip", mirror], check=True)
    local("r7-body-right-side-mirror", mirror, "the kept left side, flipped")
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
