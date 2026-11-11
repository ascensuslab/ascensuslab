"""Isa, round 6 (2026-11-10): the bust-up again. Daniel ticked the half body and one relaxed front and said: "just bust
up now, everything is fine". The first bust-up had her head filling most of the frame and the bust cut small at the
bottom. Three new takes built from the half body he kept (+ her kept front and the locked face), with the head about a
third of the height so the whole bust is in the picture; then the locked face is redrawn at full size on each.
Seedream 5.5. The cap is $25.00."""
import os, sys, subprocess, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas, inpaint

TAG, CAP = "isa", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
O = HERE + "/out/"
OUT, IN = O + "isa-r6/", HERE + "/in-isa/"
os.makedirs(OUT, exist_ok=True)
S = "bytedance/seedream-v5.5/edit"
face_u = atlas.upload(O + "isa-r2/r2-face-rested-like-sheet.png")
half_u = atlas.upload(O + "isa-r5/r5-half-body-face.png")
front_u = atlas.upload(O + "isa-r1/r1-body-front-kept.png")


def job(refs, prompt, size):
    return {"model": S, "size": size, "output_format": "png", "background": "opaque", "reference_images": refs,
            "prompt": " ".join(prompt.split())}


def run(names, sub):
    done = {e["slot"] for e in json.load(open(atlas.LEDGER)) if e["tag"] == TAG and e.get("status") == "done"}
    names = [(n, b) for n, b in names if "r6-" + n not in done]
    total = sum(atlas.quote(b) for n, b in names)
    print(f"Isa round 6{sub}: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
    ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r6-" + n, b, BUDGET)] if pid]
    atlas.wait(ids, OUT, limit=1500)


HER = """Image 1 is the approved half-body photograph of this woman and image 2 is her approved full-body photograph: that
is exactly how she looks. KEEP HER EXACTLY: her bust with exactly the size and shape it has in image 1 and image 2, full
and round with clear cleavage, her shoulders and arms, her real skin, her long straight honey-blonde hair, her plain white
bra with thin straps; no jewellery. Do not make her bust smaller or flatter. Her face is EXACTLY the face of image 3, the
same woman close up. She faces the camera straight on, shoulders square, head level and upright, arms down at her sides, a
calm neutral face with closed lips, her eyes on the camera. She is an adult woman in her early twenties. A real studio
photograph: soft even light, plain seamless white background, real skin texture, sharp focus. No tattoos. No text, no
watermark, one single picture of one woman."""
refs = [half_u, front_u, face_u]
run([
    ("bust-tight", job(refs, f"A bust-up portrait, like the top part of image 1: the picture starts just above the top of her head and ENDS just under the band of her bra, so both breasts are completely in the picture and her waist is not. Her head takes up about a third of the picture's height, not more. {HER}", "2048*2048")),
    ("bust-wide", job(refs, f"A bust-up portrait, like the top part of image 1: from a little above the top of her head to the bottom of her ribcage, just below her bra, with some space on both sides of her shoulders. Her head takes up about a third of the picture's height. {HER}", "2048*2048")),
    ("bust-tall", job(refs, f"A bust-up portrait in a tall picture, like the top part of image 1: from just above the top of her head to just under the band of her bra, her shoulders filling the width, both breasts completely in the picture. {HER}", "1776*2368")),
], " A")
todo = []
for name in ("bust-tight", "bust-wide", "bust-tall"):
    src = OUT + f"r6-{name}.png"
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
    crop = IN + f"head-r6-{name}.png"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-vf", f"crop={cw}:{ch}:{x0}:{y0},scale=1776:2368:flags=lanczos", crop], check=True)
    prompt = """Image 1 is a close crop from a photograph, enlarged, so her face is a little soft. KEEP EVERYTHING EXACTLY
    WHERE IT IS: the position, size and angle of her head, her hair, her neck, her shoulders, the straps, the light and the
    background. Change ONE thing: redraw her face in full, sharp, real detail so that it is EXACTLY the face of image 2, the
    same woman close up: the same eyes with long lashes, brows, nose, full lips, cheeks with soft blush, looking at the
    camera, calm and neutral with her lips closed. Real skin with pores, no smoothing. No jewellery. She is an adult woman
    in her early twenties. No text, no watermark, one single picture."""
    todo.append((name, src, (x, y, w, h, cw, ch, x0, y0), ("head-" + name, job([atlas.upload(crop), face_u], prompt, "1776*2368"))))
run([t[3] for t in todo], " B")
L = json.load(open(atlas.LEDGER))
for name, src, (x, y, w, h, cw, ch, x0, y0), _ in todo:
    det = OUT + f"r6-head-{name}.png"
    if not os.path.exists(det):
        continue
    c = inpaint.chin(HERE, src) or int(y + 0.92 * h)
    top = y + 0.04 * h
    cx, cy, rx, ry = x + w / 2 - x0, (top + c) / 2 + 4 - y0, 0.40 * w, (c - top) / 2 + 0.10 * h
    final = OUT + f"r6-{name}-face.png"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-i", det, "-filter_complex",
                    f"[1:v]scale={cw}:{ch}:flags=lanczos,format=rgba[d];"
                    f"color=black:s={cw}x{ch}:d=1,format=gray,geq=lum='255*lte(pow((X-{cx:.0f})/{rx:.0f},2)+pow((Y-{cy:.0f})/{ry:.0f},2),1)',boxblur={max(4, int(w / 22))}:2[m];"
                    f"[d][m]alphamerge[dm];[0:v][dm]overlay={x0}:{y0}[o]", "-map", "[o]", "-frames:v", "1", final], check=True)
    if not any(v["tag"] == TAG and v["slot"] == f"r6-{name}-face" for v in L):
        L.append({"tag": TAG, "slot": f"r6-{name}-face", "model": "local", "usd": 0, "sent": False, "id": None, "status": "done",
                  "at": "2026-11-10", "files": [final], "refs": [], "prompt": "her locked face redrawn at full size and set back into the bust-up"})
json.dump(L, open(atlas.LEDGER, "w"), ensure_ascii=False, indent=1)
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
