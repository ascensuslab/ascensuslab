"""Fill round 1 (2026-11-10): the slots that four of the five sets have and one lacks. Daniel: "do the missing ones
for the four of five for all please".
  Anna  : bust-up x2, half body x2, face from above, face from below, looking up and away   (her round-1/4/5 recipe)
  Isa   : relaxed hand on hip x2, relaxed hands at thighs x2, eyes down x2; the left side is the mirror made in round 5
  Katzu : eyes to the right (one generated, one = her kept eyes-left mirrored)
  Elena : eyes to the left  (one generated from her kept exact front, one = her kept eyes-right mirrored)
STEP=A the paid pictures · B Isa's face redrawn at full size and set back · C the free local pieces.
Seedream 5.5. The cap is $25.00. DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys, subprocess, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas, inpaint

CAP = 25.00
O = HERE + "/out/"
OUT, IN = O + "fill-r1/", HERE + "/in-fill/"
os.makedirs(OUT, exist_ok=True); os.makedirs(IN, exist_ok=True)
S = "bytedance/seedream-v5.5/edit"
steps = os.environ.get("STEP", "ABC")
only = [s for s in os.environ.get("ONLY", "").split(",") if s]


def job(refs, prompt, size="1776*2368"):
    return {"model": S, "size": size, "output_format": "png", "background": "opaque", "reference_images": refs,
            "prompt": " ".join(prompt.split())}


def run(tag, names, sub=""):
    done = {e["slot"] for e in json.load(open(atlas.LEDGER)) if e["tag"] == tag and e.get("status") == "done"}   # never pay twice
    names = [(n, b) for n, b in names if "f1-" + n not in done and (not only or n in only)]
    total = sum(atlas.quote(b) for n, b in names)
    print(f"fill {tag}{sub}: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
    if os.environ.get("DRY_RUN") or not names:
        return []
    budget = round(CAP - atlas.spent() + atlas.spent(tag), 3)
    return [pid for n, b in names for pid in [atlas.submit(tag, "f1-" + n, b, budget)] if pid]


def local(tag, slot, path, what):
    L = json.load(open(atlas.LEDGER))
    if not any(e["tag"] == tag and e["slot"] == slot for e in L):
        L.append({"tag": tag, "slot": slot, "model": "local", "usd": 0, "sent": False, "id": None, "status": "done",
                  "at": "2026-11-10", "files": [path], "refs": [], "prompt": what})
        json.dump(L, open(atlas.LEDGER, "w"), ensure_ascii=False, indent=1)


# ---------------------------------------------------------------- Isa: the pieces both steps need
I_FACE = O + "isa-r2/r2-face-rested-like-sheet.png"
I_FRONT, I_ASIDE = O + "isa-r5/r5-front-face.png", O + "isa-r5/r5-relaxed-aside-face.png"
ISA_BODY = ["relaxed-hip-1", "relaxed-hip-2", "relaxed-thighs-1", "relaxed-thighs-2"]

if "A" in steps:
    ids = []
    # ------------------------------------------------------------ Anna
    A = {"__file__": HERE + "/anna_round1.py", "__name__": "anna_round1"}
    os.environ["DRY"] = "1"
    exec(open(HERE + "/anna_round1.py").read().split("\nbodies = ")[0], A)   # her references, HEAD / WHO / SLEEVE_OUTER / LOOK
    u = A["url"]
    u["r1_front"] = atlas.upload(O + "anna-r1/r1-body-front.png")            # her approved body
    u["r1_face"] = atlas.upload(O + "anna-r1/r1-face-front.png")             # her approved neutral face
    SUBTLE = ("The expression is subtle and natural, only a small step away from a relaxed neutral face; nothing "
              "exaggerated, no raised eyebrows, no wide eyes.")
    faces = [
        ("face-from-above", "The camera is raised above her eye level and points down at her, so we see a little more of "
                            "the top of her head and her forehead; her head is upright, NOT tilted to either side, and she "
                            "looks up into the camera. Calm neutral face, lips closed, no smile."),
        ("face-from-below", "A low camera angle: the camera is below her face, at the height of her chest, pointing up at "
                            "her, and her chin is slightly raised, so we see a little of the underside of her chin and jaw. "
                            "Her head is NOT tilted to either side; she looks down into the camera. Calm neutral face, lips "
                            "closed, no smile."),
        # the first from-below take turned her shoulder to the camera: a second one, square
        ("face-from-below-2", "A low camera angle: the camera is a little below her face and points up at her, and her "
                              "chin is slightly raised, so we see a little of the underside of her chin and jaw. Her "
                              "shoulders stay SQUARE to the camera and her body is not turned; her head is NOT tilted to "
                              "either side; she looks down into the camera. Calm neutral face, lips closed, no smile."),
        ("expr-look-up-away", "Her head faces the camera straight on and stays still; she is NOT looking at the camera: her "
                              "eyes look up and to one side, away from the camera, as if thinking. Neutral relaxed mouth, "
                              "lips closed, no smile."),
    ]
    anna = [(n, job([u["bench_front"], u["bench_aside"], u["tat_sleeve"]],
                    f"{A['HEAD']} {how} {SUBTLE} {A['WHO']} {A['SLEEVE_OUTER']} The tattoo reference is image 3; only the "
                    f"part of the sleeve that is in frame shows. No other tattoos. {A['LOOK']}", "2048*2048")) for n, how in faces]
    KEEP = ("She is the woman of image 1, with the face of image 2: keep exactly her body shape, proportions and weight, "
            "her bust with exactly that size and shape, her long dark wavy hair with a middle part, rosy blush, glossy red "
            "lips and winged eyeliner; do not slim or reshape her. She wears the plain white bra of image 1.")
    END = ("A real studio photograph: soft even light, plain seamless white background, natural skin texture, true-to-life "
           "colour, sharp focus, the photographic quality of image 2. No text, no watermark, one single picture of one woman.")
    TAT = (f"{A['SLEEVE_OUTER']} The tattoo references are image 3 and image 4, and the sleeve is on the same arm as in "
           f"image 1; only the part of the sleeve that is in frame shows. No other tattoos.")
    BUST = (f"A tight bust-up portrait: the picture starts just above the top of her head and ENDS just under the band of "
            f"her bra; both breasts are fully in the picture, and her waist, navel and hips are NOT. She faces the camera "
            f"straight on, shoulders square, head level, arms down at her sides, a calm neutral face with closed lips, her "
            f"eyes on the camera. {KEEP} {TAT} {END}")
    HALF = (f"A half-body picture from the top of her head to her hips: the picture ENDS at the widest part of her hips, "
            f"the waistband of her plain white thong just in frame; her thighs are NOT in the picture. She faces the "
            f"camera straight on, shoulders square, head level, both arms relaxed at her sides with the hands in frame, a "
            f"calm neutral face with closed lips, her eyes on the camera. {KEEP} {TAT} {END}")
    body_refs = [u["r1_front"], u["bench_front"], u["tat_forearm"], u["tat_sleeve"]]
    anna += [("bust-up-1", job(body_refs, BUST, "2048*2048")), ("bust-up-2", job(body_refs, BUST, "2048*2048")),
             ("half-body-1", job(body_refs, HALF)), ("half-body-2", job(body_refs, HALF))]
    ids += run("anna", anna)

    # ------------------------------------------------------------ Isa
    OI = HERE + "/../refs/orig/074243ff-364a-41ea-ba00-142b52f75acf_"
    face_u, sheet_u = atlas.upload(I_FACE), atlas.upload(OI + "1792930533615-139897ec.png")
    front_u, aside_u = atlas.upload(I_FRONT), atlas.upload(I_ASIDE)
    HER = """Image 1 is the approved full-body photograph of this woman: it is exactly how she looks. KEEP HER EXACTLY, every
    proportion: her large bust with exactly that size and shape, her narrow waist, her wide round hips, her full thighs,
    her warm lightly tanned skin with exactly that tone, her long straight honey-blonde hair, her plain white bra with thin
    straps and her white thong; no jewellery. Do not slim her, do not make her bust or her hips smaller, do not make her
    skin paler. Her face is the face of image 2, the same woman close up: the same eyes with long lashes, the same soft
    blush and lips. She is an adult woman in her early twenties. A real studio photograph on the same plain white
    background, soft even light, real skin texture, sharp focus. No tattoos. No text, no watermark, one single picture of
    one woman."""
    FULL = "A full-body picture from head to feet, framed like image 1, with a little space above her head and below her feet."
    EASY = "Change ONE thing, her pose; it is relaxed and natural, the way a person stands when nobody is posing her. Nothing stiff, no fashion pose."
    HIP = "her weight on one leg, her right hand resting lightly on her hip, her other arm hanging loosely, a soft closed-lip smile, her head facing the camera and her eyes on the camera."
    THIGHS = "her feet a little apart, her arms loose with the hands resting lightly against the front of her thighs, a calm relaxed face, her head facing the camera and her eyes on the camera."
    FROM_ASIDE = ("Image 1 is the approved full-body photograph of this woman in a relaxed stance. Make the same picture "
                  "again: the same framing, the same body, the same stance of her legs. Change ONLY this: ")
    ADULT = "She is an adult woman in her early twenties. No tattoos. No text, no watermark, no border, one single picture of one woman."
    WEAR = "Bare shoulders with one thin plain white strap over each and no other clothing; no jewellery at all, no earrings, no stud on her cheek."
    KEEPFACE = f"""Image 1 is the approved portrait of this woman. Make the same portrait again and keep everything that is not
    named below: the same person, the same face, the same eye make-up with long lashes, the same blush and lips, the same real
    skin, the same long straight honey-blonde hair with a middle part, the same close-up framing from the top of her head to
    her collarbones, the same soft light and plain light background. Image 2 shows the same woman from four angles; use it
    only to keep her consistent. {WEAR}"""
    DOWN = ("Change one thing: her head stays upright and level and still faces the camera, the chin NOT lowered; only her "
            "eyes look down toward the bottom edge of the picture, her upper eyelids lowered so that we see her lashes. "
            "Her brows stay smooth and relaxed exactly as in image 1, no frown, no tension between the brows; a calm, soft, "
            "peaceful face, lips closed and relaxed.")
    REAL = f"An unretouched photograph of a real person with real skin texture, the eyes in sharp focus. {ADULT}"
    isa = [
        ("relaxed-hip-1", job([front_u, face_u], f"{FULL} {EASY} Seen from the front: {HIP} {HER}", "1584*2816")),
        ("relaxed-hip-2", job([aside_u, face_u], f"{FROM_ASIDE} {HIP} {HER}", "1584*2816")),
        ("relaxed-thighs-1", job([front_u, face_u], f"{FULL} {EASY} Seen from the front: {THIGHS} {HER}", "1584*2816")),
        ("relaxed-thighs-2", job([aside_u, face_u], f"{FROM_ASIDE} {THIGHS} {HER}", "1584*2816")),
        ("expr-eyes-down-1", job([face_u, sheet_u], f"{KEEPFACE} {DOWN} {REAL}")),
        ("expr-eyes-down-2", job([face_u, sheet_u], f"{KEEPFACE} {DOWN} {REAL}")),
    ]
    ids += run("isa", isa)

    # ------------------------------------------------------------ Katzu
    OK = HERE + "/../refs/orig/d280a78b-e435-49f6-85c1-67c5633ce1b1_"
    kA, kSheet = atlas.upload(O + "katzu-r2/r2-face-from-defined-further.png"), atlas.upload(OK + "1792497037975-52ce10e1.png")
    K_KEEP = ("Image 1 is the approved portrait of this woman. Make the same portrait again and keep everything: the same "
              "person, the same age (an adult in her early twenties), the same face shape, eyes, winged liner, lashes, "
              "brows, nose, full lips, freckles and fair skin, the same long, straight, very dark hair with a middle part, "
              "the same close-up framing from the top of her head to her collarbones, the same thin white straps, the same "
              "soft light and plain light background. Image 2 shows the same woman twice more; use it only to keep her "
              "consistent. One single face, not a grid.")
    K_RIGHT = ("Change one thing: her head stays exactly as in image 1, upright, level and facing the camera, NOT turned and "
               "NOT tilted; but she is NOT looking at the camera: her eyes glance sideways toward the right edge of the "
               "picture, the irises sitting in the right-hand corners of both eyes. Neutral relaxed mouth, lips closed.")
    MILD = ("The change is natural and mild, only a small step away from her relaxed neutral face; nothing exaggerated, no "
            "raised eyebrows, no wide eyes.")
    K_REAL = ("A real photograph taken with a portrait lens: natural skin texture with visible pores and fine detail, "
              "true-to-life colour, the eyes in sharp focus. No tattoos. No text, no watermark, no border, one single picture.")
    ids += run("katzu", [("expr-eyes-right", job([kA, kSheet], f"{K_KEEP} {K_RIGHT} {MILD} {K_REAL}"))])

    # ------------------------------------------------------------ Elena
    eFront = atlas.upload(O + "elena-r9/r9-face-front--seedream-exact.png")
    eRight = atlas.upload(O + "elena-r9/r9-expr-eyes-right--seedream-exact.png")
    E_LEFT = """Edit this photograph (image 1) and change as little as possible. Do not move, resize, crop, reframe or redraw
    anything: her face, her head, her hair, her neck, her bare shoulders with one thin white strap over each, the light,
    the background and the framing stay exactly as they are. Change ONE thing, her eyes: she is NOT looking at the camera;
    her eyes glance sideways toward the LEFT edge of the picture, the irises sitting in the left-hand corners of both eyes.
    Image 2 is the same woman glancing toward the right edge: make the same calm glance, to the opposite side. Her brows and
    her relaxed closed mouth do not change. No jewellery, no necklace, no clothing other than the two thin white straps.
    She is an adult woman in her early twenties. A real photograph with real skin texture. No text, no watermark, one
    single picture."""
    ids += run("elena", [("expr-eyes-left", job([eFront, eRight], E_LEFT))])

    if ids:
        print("submitted:", len(ids))
        got = atlas.wait(ids, OUT, limit=1800)
        for pid, fs in got.items():
            print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")

if "B" in steps:
    face_u = atlas.upload(I_FACE)
    todo = []
    for name in ISA_BODY:
        src = OUT + f"f1-{name}.png"
        if not os.path.exists(src) or (only and name not in only):
            continue
        W, H = inpaint.size(src)
        box = inpaint.facebox(HERE, src)
        if not box:
            print("no face found in", name); continue
        x, y, w, h = box
        k = 3.0
        cw = min(W, int(k * w) // 2 * 2)
        ch = min(H, cw * 4 // 3 // 2 * 2)
        x0 = max(0, min(W - cw, int(x + w / 2 - cw / 2)))
        y0 = max(0, min(H - ch, int(y - 0.75 * h)))
        crop = IN + f"head-{name}.png"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-vf", f"crop={cw}:{ch}:{x0}:{y0},scale=1776:2368:flags=lanczos", crop], check=True)
        prompt = """Image 1 is a close crop from a photograph, enlarged, so her face is soft and lacks detail. KEEP EVERYTHING
        EXACTLY WHERE IT IS: the position, size and angle of her head, her hair, her neck, her shoulders, the straps of her
        white bra, the light and the background. Change ONE thing: redraw her face in full, sharp, real detail so that it is
        EXACTLY the face of image 2, the same woman close up: the same eyes with long lashes, brows, nose, full lips, cheeks
        with soft blush. Her face keeps the angle, the turn of the head, the expression and the direction of her eyes it has
        in image 1. Real skin with pores, no smoothing. No jewellery. She is an adult woman in her early twenties. No text,
        no watermark, one single picture."""
        todo.append((name, src, (x, y, w, h, cw, ch, x0, y0), ("head-" + name, job([atlas.upload(crop), face_u], prompt))))
    ids = run("isa", [t[3] for t in todo], " B")
    if ids:
        atlas.wait(ids, OUT, limit=1500)
    for name, src, (x, y, w, h, cw, ch, x0, y0), _ in todo:
        det = OUT + f"f1-head-{name}.png"
        if not os.path.exists(det):
            continue
        c = inpaint.chin(HERE, src) or int(y + 0.92 * h)
        top = y + 0.04 * h
        cx, cy, rx, ry = x + w / 2 - x0, (top + c) / 2 + 4 - y0, 0.40 * w, (c - top) / 2 + 0.10 * h
        final = OUT + f"f1-{name}-face.png"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-i", det, "-filter_complex",
                        f"[1:v]scale={cw}:{ch}:flags=lanczos,format=rgba[d];"
                        f"color=black:s={cw}x{ch}:d=1,format=gray,geq=lum='255*lte(pow((X-{cx:.0f})/{rx:.0f},2)+pow((Y-{cy:.0f})/{ry:.0f},2),1)',boxblur={max(4, int(w / 22))}:2[m];"
                        f"[d][m]alphamerge[dm];[0:v][dm]overlay={x0}:{y0}[o]", "-map", "[o]", "-frames:v", "1", final], check=True)
        local("isa", f"f1-{name}-face", final, "her locked face redrawn at full size and set back into the picture (ffmpeg, soft oval)")
        print("set back:", os.path.basename(final))

if "C" in steps:
    for tag, src, name, what in [
        ("katzu", O + "katzu-r5/r5-expr-eyes-left.png", "f1-expr-eyes-right-mirror", "her kept eyes-to-the-left picture, flipped"),
        ("elena", O + "elena-r9/r9-expr-eyes-right--seedream-exact.png", "f1-expr-eyes-left-mirror", "her kept eyes-to-the-right picture, flipped"),
    ]:
        dst = OUT + name + ".png"
        if not os.path.exists(dst):
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-vf", "hflip", dst], check=True)
        local(tag, name, dst, what)
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
