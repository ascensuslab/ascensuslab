"""Elena, round 9 (2026-11-10): the same face pictures, EXACTLY, minus the black top and the necklace, plus thin white
straps. Daniel: "dont mention the white bra cause then it also adds the covers; i just wanna remove the black shirt and
accessory and add the white strips; the framing and pic must stay EXACTLY the same ... maybe a model like qwen or wan is
better here, or maybe some inpainting". So: an edit model makes the change, and inpaint.py sets ONLY the changed region
below the chin into the ORIGINAL picture. Everything else is the original, pixel for pixel.
TEST=1: the front face on three models (Seedream 5.5, Qwen Image 3.0 Pro, Wan 2.7). Otherwise MODEL=<key> on all ten."""
import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas, inpaint

TAG, CAP = "elena", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
O = HERE + "/out/"
OUT = O + "elena-r9/"
os.makedirs(OUT, exist_ok=True)
PROMPT = " ".join("""Edit this photograph and change as little as possible. Do not move, resize, crop, reframe or redraw
anything: her face, her expression, her hair, her neck, the light, the background and the framing stay exactly as they
are, pixel for pixel. Make only these changes below her chin: remove the necklace, leaving bare skin where it was; remove
the black top completely, so that where the black fabric was there is her bare skin (shoulders, collarbones and upper
chest) continuing naturally to the edge of the picture; add one thin plain white strap over each shoulder, running straight
down toward the bottom edge. No other clothing appears: no cups, no fabric, no neckline, nothing black, no jewellery.""".split())
NEG = "necklace, jewellery, black top, black fabric, bra cups, lace, changed face, changed framing, zoom"
ITEMS = [("face-front", "elena-r1/r1-face-neutral-real-1.png"), ("profile-left", "elena-r4/r4-profile-left-3.png"),
         ("profile-right", "elena-r5/r5-profile-right-retake.png"), ("expr-soft-smile", "elena-r7/r7-expr-soft-smile.png"),
         ("expr-eyes-left", "elena-r7/r7-expr-eyes-left.png"), ("expr-eyes-right", "elena-r7/r7-expr-eyes-right.png"),
         ("expr-eyes-down", "elena-r7/r7-expr-eyes-down.png"), ("expr-look-away", "elena-r7/r7-expr-look-up-away.png"),
         ("face-tilted-1", "elena-r7/r7-face-from-above.png"), ("face-tilted-2", "elena-r7/r7-face-from-below.png")]


def body(model, u):
    if model == "seedream":
        return {"model": "bytedance/seedream-v5.5/edit", "size": "1776*2368", "output_format": "png", "background": "opaque",
                "reference_images": [u], "prompt": PROMPT}
    if model == "qwen":
        return {"model": "qwen-image-3.0-pro/edit", "reference_image_urls": [u], "size": "1776*2368", "n": 1,
                "negative_prompt": NEG, "prompt_extend": False, "prompt": PROMPT}
    if model == "wan":
        return {"model": "alibaba/wan-2.7/image-edit", "images": [u], "size": "2K", "n": 1, "prompt": PROMPT}
    if model == "kontext":
        return {"model": "black-forest-labs/flux-kontext-dev", "image": u, "num_images": 1, "prompt": PROMPT}
    raise SystemExit(model)


test = os.environ.get("TEST")
todo = ([("face-front", ITEMS[0][1], m) for m in ("seedream", "qwen", "wan")] if test else
        [(n, f, os.environ["MODEL"]) for n, f in ITEMS])
done = {e["slot"] for e in json.load(open(atlas.LEDGER)) if e["tag"] == TAG and e.get("status") == "done"}   # never pay twice
names = [(f"{n}--{m}", body(m, atlas.upload(O + f))) for n, f, m in todo if f"r9-{n}--{m}" not in done]
total = sum(atlas.quote(b) for n, b in names)
print(f"Elena round 9: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r9-" + n, b, BUDGET)] if pid]
atlas.wait(ids, OUT, limit=1500)
L = json.load(open(atlas.LEDGER))
for n, f, m in todo:
    e = next((e for e in L if e["tag"] == TAG and e["slot"] == f"r9-{n}--{m}"), None)
    if not e or e.get("status") != "done":
        print(n, m, "NO OUTPUT:", (e or {}).get("status")); continue
    edit, orig = e["files"][0], O + f
    c = inpaint.chin(HERE, orig)
    W, H = inpaint.size(orig)
    box = inpaint.facebox(HERE, orig) or (int(W * 0.2), max(0, c - 800), int(W * 0.6), 640)   # profiles: no face box
    yline = c + 10                     # just under the chin; the necklace and the top are below it
    d = inpaint.drift(orig, edit, box)
    final = OUT + f"r9-{n}--{m}-exact.png"
    inpaint.composite(orig, edit, final, yline)
    print(f"{n:16s} {m:9s} edit {inpaint.size(edit)}  face drift {d:5.1f}  untouched above the chin {inpaint.untouched(orig, final, yline):.3f}")
    if not any(x["tag"] == TAG and x["slot"] == f"r9-{n}--{m}-exact" for x in L):
        L.append({"tag": TAG, "slot": f"r9-{n}--{m}-exact", "model": "local", "usd": 0, "sent": False, "id": None,
                  "status": "done", "at": "2026-11-10", "files": [final], "refs": [], "drift": round(d, 1),
                  "prompt": f"the original picture with only the changed region below the chin taken from the {m} edit"})
json.dump(L, open(atlas.LEDGER, "w"), ensure_ascii=False, indent=1)
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
