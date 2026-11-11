"""Elena, round 5 (2026-11-10). Daniel: "the body is good but the face still doesnt look like her on the full body, we
might need to up the res; also make the body more realistic; make the right profile more similar to the left profile".
  A. realism pass on the kept body figures (front x2, side, back): everything kept, the photo made more real.
  B. face at higher resolution: the model's largest picture is about 1776x2368, and in a full body the face is only
     ~250 px of it. So the head is cut out of the full-body picture, enlarged to a whole 1776x2368 picture, her face is
     redrawn there from the close-up he picked (front) or his picked left profile (side), and the result is shrunk and
     set back into the body picture here on the Mac through a soft-edged oval. The body pixels are not touched.
  C. right profile: his picked left profile mirrored (exact, free), and one re-take of that mirror.
Seedream 5.5. The cap is $25.00. STEP=A|B|C (default: all, in order)."""
import os, sys, subprocess, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "elena", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
R4, OUT, IN = HERE + "/out/elena-r4/", HERE + "/out/elena-r5/", HERE + "/in-elena/"
os.makedirs(OUT, exist_ok=True)
S = "bytedance/seedream-v5.5/edit"
face_u = atlas.upload(HERE + "/out/elena-r1/r1-face-neutral-real-1.png")
pleft_u = atlas.upload(R4 + "r4-profile-left-3.png")


def run(names, sub):
    total = sum(atlas.quote(b) for n, b in names)
    print(f"Elena round 5{sub}: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
    ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r5-" + n, b, BUDGET)] if pid]
    got = atlas.wait(ids, OUT, limit=1200)
    return [f for fs in got.values() for f in fs]


def job(refs, prompt, size="1776*2368"):
    return {"model": S, "size": size, "output_format": "png", "background": "opaque", "reference_images": refs,
            "prompt": " ".join(prompt.split())}


steps = os.environ.get("STEP", "ABC")
REALISM = """Image 1 is a full-body studio picture of a woman. Make the same picture again and KEEP EVERYTHING: her
body with every proportion (her very large breasts with exactly that size and shape, her narrow waist, her wide hips, her
full thighs), her face, her hair, her white bra and thong, her pose, the framing from head to feet and the plain white
background. Change ONE thing: it must look like a real photograph of a real woman, not a render. Real skin over the whole
body: fine pores, slight natural variation in tone, faint freckles and small moles, soft natural creases at the waist and
under the bust, a little natural texture on the thighs, knees and elbows that look real; her breasts hang with natural
weight; the fabric of the underwear shows real seams and slight tension; soft, real studio light with gentle shadows on
her body and a soft contact shadow under her feet. No airbrushing, no plastic or waxy skin. She is an adult woman in her
early twenties. No tattoos. No text, no watermark, one single picture of one woman."""
if "A" in steps:
    run([("body-front-real-1", job([atlas.upload(R4 + "r4-body-front-1.png"), face_u], REALISM + " Image 2 is her face close up, for likeness.")),
         ("body-front-real-2", job([atlas.upload(R4 + "r4-body-front-2.png"), face_u], REALISM + " Image 2 is her face close up, for likeness.")),
         ("body-side-real", job([atlas.upload(R4 + "r4-body-side.png"), pleft_u], REALISM + " Image 2 is her profile close up, for likeness.")),
         ("body-back-real", job([atlas.upload(R4 + "r4-body-back.png")], REALISM))], " A")

if "B" in steps:
    todo = []
    for name, ref, what in (("body-front-real-1", face_u, "front"), ("body-front-real-2", face_u, "front"), ("body-side-real", pleft_u, "side")):
        src = OUT + f"r5-{name}.png"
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
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-vf",
                        f"crop={cw}:{ch}:{x0}:{y0},scale=1776:2368:flags=lanczos", crop], check=True)
        view = ("Her face is seen from the front, looking at the camera, calm and neutral with her lips closed."
                if what == "front" else "Her face is in profile, facing the left edge of the picture, as in image 1.")
        prompt = f"""Image 1 is a close crop from a full-body photograph, enlarged, so her face is soft and lacks detail.
        KEEP EVERYTHING EXACTLY WHERE IT IS: the position, size and angle of her head, her hair, her neck, her shoulders,
        her necklace, the straps of her white bra, the light and the background. Change ONE thing: redraw her face in full,
        sharp, real detail so that it is EXACTLY the face of image 2, the same woman close up: the same eyes, brows, nose,
        full lips, cheeks, freckles and rosy cheeks. {view} Real skin with pores and freckles, no smoothing. She is an adult
        woman in her early twenties. No text, no watermark, one single picture."""
        todo.append((name, (x, y, w, h, cw, ch, x0, y0), ("head-" + name, job([atlas.upload(crop), ref], prompt))))
    if todo:
        run([t[2] for t in todo], " B")
        for name, (x, y, w, h, cw, ch, x0, y0), _ in todo:
            det = OUT + f"r5-head-{name}.png"
            if not os.path.exists(det):
                continue
            cx, cy, rx, ry = x + w / 2 - x0, y + 0.45 * h - y0, 0.60 * w, 0.82 * h
            final = OUT + f"r5-{name}-face.png"
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", OUT + f"r5-{name}.png", "-i", det, "-filter_complex",
                            f"[1:v]scale={cw}:{ch}:flags=lanczos,format=rgba[d];"
                            f"color=black:s={cw}x{ch}:d=1,format=gray,geq=lum='255*lte(pow((X-{cx:.0f})/{rx:.0f},2)+pow((Y-{cy:.0f})/{ry:.0f},2),1)',boxblur=12:2[m];"
                            f"[d][m]alphamerge[dm];[0:v][dm]overlay={x0}:{y0}[o]", "-map", "[o]", "-frames:v", "1", final], check=True)
            L = json.load(open(atlas.LEDGER))
            L.append({"tag": TAG, "slot": f"r5-{name}-face", "model": "local composite", "usd": 0, "sent": False, "id": None,
                      "status": "done", "at": "2026-11-10", "files": [final], "refs": [], "prompt": "the redrawn face set back into the body picture (ffmpeg, soft oval)"})
            json.dump(L, open(atlas.LEDGER, "w"), ensure_ascii=False, indent=1)
            print("composited", os.path.basename(final))

if "C" in steps:
    mirror = OUT + "r5-profile-right-mirror.png"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", R4 + "r4-profile-left-3.png", "-vf", "hflip", mirror], check=True)
    L = json.load(open(atlas.LEDGER))
    if not any(e["slot"] == "r5-profile-right-mirror" for e in L):
        L.append({"tag": TAG, "slot": "r5-profile-right-mirror", "model": "local mirror", "usd": 0, "sent": False, "id": None,
                  "status": "done", "at": "2026-11-10", "files": [mirror], "refs": [], "prompt": "the picked left profile, flipped"})
        json.dump(L, open(atlas.LEDGER, "w"), ensure_ascii=False, indent=1)
    run([("profile-right-retake", job([atlas.upload(mirror), face_u], """Image 1 is a profile photograph of a woman facing
    the right edge of the picture. It is exactly how she looks from this side: make the same photograph again and keep it,
    the same profile line, the same eye, the same hair falling over and hiding her ear, the same angle, framing, bare
    shoulder, thin black strap and plain light background. Only the fine detail may differ, as in a second shot taken a
    moment later. Image 2 is the same woman from the front, for likeness. A real photograph with natural skin texture.
    No text, no watermark, one single picture."""))], " C")
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
