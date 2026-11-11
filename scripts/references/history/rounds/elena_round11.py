"""Elena, round 11 (2026-11-10): more face angles and a better bust-up. Daniel: "we need more variations from above and
like angles, and we need better bust up too; i like the old smile variation" (so the six new smiles are dropped).
  A. eight face angles from her exact front face (no top, no necklace, white straps); her two exact profiles ride along
     so the turned views keep her real profile.
  B. three bust-up takes from her neutral full-body front + her exact front face, no necklace; then her face is redrawn
     at full size on each and set back in.
Seedream 5.5. The cap is $25.00. STEP=A|B (default both)."""
import os, sys, subprocess, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas, inpaint

TAG, CAP = "elena", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
O = HERE + "/out/"
OUT, IN = O + "elena-r11/", HERE + "/in-elena/"
os.makedirs(OUT, exist_ok=True)
S = "bytedance/seedream-v5.5/edit"
face_u = atlas.upload(O + "elena-r9/r9-face-front--seedream-exact.png")
pl_u = atlas.upload(O + "elena-r9/r9-profile-left--seedream-exact.png")
pr_u = atlas.upload(O + "elena-r9/r9-profile-right--seedream-exact.png")
front_u = atlas.upload(O + "elena-r6/r6-body-front-neutral-1-face.png")
steps = os.environ.get("STEP", "AB")
done = {e["slot"] for e in json.load(open(atlas.LEDGER)) if e["tag"] == TAG and e.get("status") == "done"}


def job(refs, prompt, size="1776*2368"):
    return {"model": S, "size": size, "output_format": "png", "background": "opaque", "reference_images": refs,
            "prompt": " ".join(prompt.split())}


def run(names, sub):
    names = [(n, b) for n, b in names if "r11-" + n not in done]
    total = sum(atlas.quote(b) for n, b in names)
    print(f"Elena round 11{sub}: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
    ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r11-" + n, b, BUDGET)] if pid]
    atlas.wait(ids, OUT, limit=1500)


if "A" in steps:
    WHO = """She is the woman of image 1, the approved front portrait: the same person, the same age (an adult in her early
    twenties), the same face, the same real skin with freckles and rosy cheeks, the same straight copper-brown hair with a
    middle part, the same bare shoulders with thin white straps and nothing else (no necklace, no jewellery, no other
    clothing), the same soft light and plain light background. Image 2 and image 3 show the same woman in profile from
    each side: use them for the shape of her nose, lips, chin and jaw when her head is turned. A close-up from the top of
    her head to her collarbones. A calm neutral face with closed lips, no pout. An unretouched photograph of a real person.
    No text, no watermark, one single picture."""
    ANGLES = [
        ("angle-above-1", "The camera is raised well above her eye level and points down at her: we see more of the top of her head and her forehead, her chin looks smaller. Her head is upright, NOT tilted to either side, and she looks up into the camera with her eyes."),
        ("angle-above-2", "The camera is raised a little above her eye level and points down at her. Her chin is slightly lowered and her head is upright, NOT tilted to either side; she looks up into the camera from under her brows."),
        ("angle-below-1", "The camera is lowered to the height of her chest and points up at her: we see the underside of her chin and jaw and a little of her nostrils, her forehead looks smaller. Her head is upright, NOT tilted to either side, and she looks down into the camera."),
        ("angle-below-2", "The camera is a little below her eye level and points up at her. Her chin is slightly raised, her head upright and NOT tilted to either side; she looks down into the camera."),
        ("angle-34-left", "A three-quarter view: her head and shoulders are turned about 45 degrees toward the left edge of the picture, so we see her right cheek and both eyes; her eyes come back to look into the camera."),
        ("angle-34-right", "A three-quarter view: her head and shoulders are turned about 45 degrees toward the right edge of the picture, so her nose points to the right and we see her left cheek and both eyes; her eyes come back to look into the camera."),
        ("angle-34-left-away", "A three-quarter view: her head is turned about 45 degrees toward the left edge of the picture and her eyes look where her head points, past the camera."),
        ("angle-turn-slight", "Her head is turned only slightly, about 20 degrees, toward the right edge of the picture, her shoulders square to the camera; her eyes look into the camera."),
    ]
    run([(n, job([face_u, pl_u, pr_u], f"{how} {WHO}")) for n, how in ANGLES], " A")

if "B" in steps:
    HER = """Image 1 is the approved full-body photograph of this woman and image 2 is her face close up. KEEP HER EXACTLY:
    her very large, full, heavy, natural breasts with exactly the size and shape of image 1, her soft shoulders and arms,
    her real skin, her straight copper-brown hair, her plain white bra. Her face is EXACTLY the face of image 2. She wears no
    necklace and no jewellery at all: her neck and collarbones are bare. She faces the camera straight on, shoulders
    square, head level and upright, arms down at her sides, a calm neutral face with closed lips, her eyes on the camera.
    She is an adult woman in her early twenties. A real studio photograph: soft even light, plain seamless white
    background, natural skin texture with pores and freckles, sharp focus. No tattoos. No text, no watermark, one single
    picture of one woman."""
    run([
        ("bust-tight", job([front_u, face_u], f"A bust-up portrait: the picture starts just above the top of her head and ENDS just under the band of her bra, so both breasts are fully in the picture and her waist is not. Her head takes up about a third of the picture's height. {HER}", "2048*2048")),
        ("bust-wide", job([front_u, face_u], f"A bust-up portrait: the picture starts a little above the top of her head and ends at the bottom of her ribcage, just below her bra, with a little space on both sides of her shoulders. {HER}", "2048*2048")),
        ("bust-tall", job([front_u, face_u], f"A bust-up portrait in a tall picture: from just above the top of her head to just under the band of her bra, her shoulders filling the width. {HER}", "1776*2368")),
    ], " B")
    L = json.load(open(atlas.LEDGER))
    done = {e["slot"] for e in L if e["tag"] == TAG and e.get("status") == "done"}
    todo = []
    for name in ("bust-tight", "bust-wide", "bust-tall"):
        src = OUT + f"r11-{name}.png"
        if not os.path.exists(src):
            continue
        W, H = inpaint.size(src)
        box = inpaint.facebox(HERE, src)
        if not box:
            print("no face found in", name); continue
        x, y, w, h = box
        cw = min(W, int(1.9 * w) // 2 * 2)
        ch = min(H, cw * 4 // 3 // 2 * 2)
        x0 = max(0, min(W - cw, int(x + w / 2 - cw / 2)))
        y0 = max(0, min(H - ch, int(y - 0.35 * h)))
        crop = IN + f"head-r11-{name}.png"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-vf", f"crop={cw}:{ch}:{x0}:{y0},scale=1776:2368:flags=lanczos", crop], check=True)
        prompt = """Image 1 is a close crop from a photograph, enlarged, so her face is a little soft. KEEP EVERYTHING EXACTLY
        WHERE IT IS: the position, size and angle of her head, her hair, her neck, her bare shoulders, the straps, the light
        and the background. Change ONE thing: redraw her face in full, sharp, real detail so that it is EXACTLY the face of
        image 2, the same woman close up: the same eyes, brows, nose, full lips, cheeks, freckles and rosy cheeks, looking at
        the camera, calm and neutral with her lips closed. Real skin with pores and freckles, no smoothing. No necklace. She
        is an adult woman in her early twenties. No text, no watermark, one single picture."""
        todo.append((name, (x, y, w, h, cw, ch, x0, y0), ("head-" + name, job([atlas.upload(crop), face_u], prompt))))
    if todo:
        run([t[2] for t in todo], " B (faces)")
        L = json.load(open(atlas.LEDGER))
        for name, (x, y, w, h, cw, ch, x0, y0), _ in todo:
            det = OUT + f"r11-head-{name}.png"
            if not os.path.exists(det):
                continue
            c = inpaint.chin(HERE, OUT + f"r11-{name}.png") or int(y + 0.9 * h)
            top = y + 0.04 * h
            cx, cy, rx, ry = x + w / 2 - x0, (top + c) / 2 + 6 - y0, 0.36 * w, (c - top) / 2 + 18
            final = OUT + f"r11-{name}-face.png"
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", OUT + f"r11-{name}.png", "-i", det, "-filter_complex",
                            f"[1:v]scale={cw}:{ch}:flags=lanczos,format=rgba[d];"
                            f"color=black:s={cw}x{ch}:d=1,format=gray,geq=lum='255*lte(pow((X-{cx:.0f})/{rx:.0f},2)+pow((Y-{cy:.0f})/{ry:.0f},2),1)',boxblur=12:2[m];"
                            f"[d][m]alphamerge[dm];[0:v][dm]overlay={x0}:{y0}[o]", "-map", "[o]", "-frames:v", "1", final], check=True)
            if not any(v["tag"] == TAG and v["slot"] == f"r11-{name}-face" for v in L):
                L.append({"tag": TAG, "slot": f"r11-{name}-face", "model": "local", "usd": 0, "sent": False, "id": None,
                          "status": "done", "at": "2026-11-10", "files": [final], "refs": [],
                          "prompt": "the redrawn face set back into the bust-up (ffmpeg, soft oval)"})
        json.dump(L, open(atlas.LEDGER, "w"), ensure_ascii=False, indent=1)
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
