"""Elena, round 10 (2026-11-10): more variations of the soft smile. Daniel: "looks good, try the soft smile more
variations". Image 1 = her exact front face (no top, no necklace, white straps). Each take changes the expression only;
then only the face oval is taken from the edit and set into the original, so hair, straps, framing and background are
the original's pixels. Seedream 5.5. The cap is $25.00."""
import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas, inpaint

TAG, CAP = "elena", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
O = HERE + "/out/"
OUT = O + "elena-r10/"
os.makedirs(OUT, exist_ok=True)
ORIG = O + "elena-r9/r9-face-front--seedream-exact.png"
u = atlas.upload(ORIG)
KEEP = """Edit this photograph and change as little as possible. Do not move, resize, crop, reframe or redraw anything:
her head stays in exactly the same place at the same size and angle, and her hair, her neck, her bare shoulders with the
thin white straps, the light, the background and the framing stay exactly as they are. She is the same woman with the same
face, the same real skin and freckles. Change ONLY her expression: {how} The expression is natural and mild, not posed and
not exaggerated. She is an adult woman in her early twenties. No jewellery, no other clothing. An unretouched photograph of
a real person."""
SMILES = [
    ("smile-closed-wider", "Soft smile, a little wider", "a closed-lip smile a little wider than a hint: the corners of her mouth clearly lifted, her cheeks slightly raised, her eyes on the camera."),
    ("smile-eyes", "Soft smile, smiling eyes", "a soft closed-lip smile that reaches her eyes: her lower eyelids lift a little and her eyes narrow slightly and warmly, her cheeks raised, her eyes on the camera."),
    ("smile-hint-teeth", "Smile, a little teeth", "a gentle natural smile with her lips parted just enough to show a little of her upper teeth, relaxed and friendly, not a laugh, her eyes on the camera."),
    ("smile-one-corner", "Half smile, one corner", "a small half smile: one corner of her closed lips lifts a little more than the other, a hint of amusement, her eyes on the camera."),
    ("smile-shy-down", "Shy smile, eyes down", "a small shy closed-lip smile while her eyes look down, her eyelids half lowered; her head does not move."),
    ("smile-glance-aside", "Soft smile, glancing aside", "a soft closed-lip smile while her eyes glance to one side, away from the camera; her head does not move."),
]
done = {e["slot"] for e in json.load(open(atlas.LEDGER)) if e["tag"] == TAG and e.get("status") == "done"}
names = [(n, {"model": "bytedance/seedream-v5.5/edit", "size": "1776*2368", "output_format": "png", "background": "opaque",
              "reference_images": [u], "prompt": " ".join(KEEP.format(how=how).split())})
         for n, label, how in SMILES if "r10-" + n not in done]
total = sum(atlas.quote(b) for n, b in names)
print(f"Elena round 10: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r10-" + n, b, BUDGET)] if pid]
atlas.wait(ids, OUT, limit=1500)
L = json.load(open(atlas.LEDGER))
x, y, w, h = inpaint.facebox(HERE, ORIG)
c = inpaint.chin(HERE, ORIG)
top = y + 0.04 * h
cx, cy, rx, ry = x + w / 2, (top + c) / 2 + 10, 0.37 * w, (c - top) / 2 + 30
for n, label, how in SMILES:
    e = next((e for e in L if e["tag"] == TAG and e["slot"] == "r10-" + n), None)
    if not e or e.get("status") != "done":
        print(n, "NO OUTPUT:", (e or {}).get("status")); continue
    d = inpaint.drift(ORIG, e["files"][0], (int(cx - rx), int(top), int(2 * rx), int(0.25 * (c - top))))   # the forehead band
    final = OUT + f"r10-{n}-exact.png"
    inpaint.composite_oval(ORIG, e["files"][0], final, cx, cy, rx, ry)
    print(f"{n:20s} forehead drift {d:4.1f}")
    if not any(v["tag"] == TAG and v["slot"] == f"r10-{n}-exact" for v in L):
        L.append({"tag": TAG, "slot": f"r10-{n}-exact", "model": "local", "usd": 0, "sent": False, "id": None, "status": "done",
                  "at": "2026-11-10", "files": [final], "refs": [], "drift": round(d, 1), "label": label,
                  "prompt": "her exact front picture with only the face oval taken from the Seedream expression edit"})
json.dump(L, open(atlas.LEDGER, "w"), ensure_ascii=False, indent=1)
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
