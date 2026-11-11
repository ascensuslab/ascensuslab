"""Elena, round 6 (2026-11-10): a more neutral standing pose for the full-body front. Daniel: "it looks fine but still
not what i want, she needs to have a more neutral standing pose". Her saved sheet's figure stands with her feet wide
apart, her arms held away from her body and her head tilted. Step A changes the pose only (image 1 = round 5's front,
image 2 = her face pick); step B redraws her face at full size and sets it back in, as in round 5.
Seedream 5.5. The cap is $25.00."""
import os, sys, subprocess, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "elena", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
OUT, IN = HERE + "/out/elena-r6/", HERE + "/in-elena/"
os.makedirs(OUT, exist_ok=True)
S = "bytedance/seedream-v5.5/edit"
face_u = atlas.upload(HERE + "/out/elena-r1/r1-face-neutral-real-1.png")
front_u = atlas.upload(HERE + "/out/elena-r5/r5-body-front-real-1-face.png")


def job(refs, prompt):
    return {"model": S, "size": "1776*2368", "output_format": "png", "background": "opaque", "reference_images": refs,
            "prompt": " ".join(prompt.split())}


def run(names, sub):
    total = sum(atlas.quote(b) for n, b in names)
    print(f"Elena round 6{sub}: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
    ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r6-" + n, b, BUDGET)] if pid]
    atlas.wait(ids, OUT, limit=1200)


POSE = """Image 1 is a full-body studio photograph of a woman. Make the same photograph again and KEEP HER: her body with
every proportion (her very large breasts with exactly that size and shape, her narrow waist, her wide hips, her full
thighs), her face (image 2 is her face close up), her straight copper-brown hair, her necklace, her white bra and thong,
the real skin, the light, the plain white background and the framing from head to feet with a little space above and
below. Change ONE thing, her pose: she stands in a plain, neutral standing pose, like a reference photo. She stands upright
and still, seen straight from the front, her weight even on both feet, her feet {feet}, her legs straight, her shoulders
level and relaxed, her arms hanging straight down close to her sides with relaxed hands, her head level and upright (not
tilted), looking straight into the camera with a calm neutral face and closed lips. Nothing is posed: no tilt, no lean, no
hip pushed out, no arms held away from the body. She is an adult woman in her early twenties. No tattoos. No text, no
watermark, one single picture of one woman."""
run([("body-front-neutral-1", job([front_u, face_u], POSE.format(feet="close together, heels almost touching"))),
     ("body-front-neutral-2", job([front_u, face_u], POSE.format(feet="a little apart, under her hips, toes pointing forward")))], " A")

todo = []
for name in ("body-front-neutral-1", "body-front-neutral-2"):
    src = OUT + f"r6-{name}.png"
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
    EVERYTHING EXACTLY WHERE IT IS: the position, size and angle of her head, her hair, her neck, her shoulders, her
    necklace, the straps of her white bra, the light and the background. Change ONE thing: redraw her face in full, sharp,
    real detail so that it is EXACTLY the face of image 2, the same woman close up: the same eyes, brows, nose, full lips,
    cheeks, freckles and rosy cheeks. Her face is seen from the front, looking at the camera, calm and neutral with her
    lips closed. Real skin with pores and freckles, no smoothing. She is an adult woman in her early twenties. No text, no
    watermark, one single picture."""
    todo.append((name, (x, y, w, h, cw, ch, x0, y0), ("head-" + name, job([atlas.upload(crop), face_u], prompt))))
if todo:
    run([t[2] for t in todo], " B")
    for name, (x, y, w, h, cw, ch, x0, y0), _ in todo:
        det = OUT + f"r6-head-{name}.png"
        if not os.path.exists(det):
            continue
        cx, cy, rx, ry = x + w / 2 - x0, y + 0.45 * h - y0, 0.60 * w, 0.82 * h
        final = OUT + f"r6-{name}-face.png"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", OUT + f"r6-{name}.png", "-i", det, "-filter_complex",
                        f"[1:v]scale={cw}:{ch}:flags=lanczos,format=rgba[d];"
                        f"color=black:s={cw}x{ch}:d=1,format=gray,geq=lum='255*lte(pow((X-{cx:.0f})/{rx:.0f},2)+pow((Y-{cy:.0f})/{ry:.0f},2),1)',boxblur=12:2[m];"
                        f"[d][m]alphamerge[dm];[0:v][dm]overlay={x0}:{y0}[o]", "-map", "[o]", "-frames:v", "1", final], check=True)
        L = json.load(open(atlas.LEDGER))
        L.append({"tag": TAG, "slot": f"r6-{name}-face", "model": "local composite", "usd": 0, "sent": False, "id": None,
                  "status": "done", "at": "2026-11-10", "files": [final], "refs": [],
                  "prompt": "the redrawn face set back into the body picture (ffmpeg, soft oval)"})
        json.dump(L, open(atlas.LEDGER, "w"), ensure_ascii=False, indent=1)
        print("composited", os.path.basename(final))
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
