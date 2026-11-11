"""Slot silhouettes, round 1 (2026-11-11). Daniel on the second mockup: "its not good ... we should just generate them
and dont use eyes in them, its just a silhouette ... it should be a woman silhouette ... be creative". So each slot's
placeholder is GENERATED: the slot's real picture (Elena's set) gives the pose, the angle and the framing, and the model
turns it into one flat black paper-cut silhouette of a woman with her hair in a low bun (so head, neck and shoulders
read cleanly). No face, no inner lines. Then the black shape is taken as a mask in code.
ONLY=1,2,8 picks slots. Seedream 5.5 at 864x1152. The cap is $25.00. DRY_RUN=1 quotes only."""
import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "slots", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
SET = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/Elena-reference-set-2026-11-10/"
files = {int(f[:2]): SET + f for f in os.listdir(SET) if f[:2].isdigit() and f.endswith(".png")}
STYLE = os.environ.get("STYLE")          # an approved silhouette, as image 2, keeps the set in one hand
style_u = atlas.upload(STYLE) if STYLE else None

BASE = """Image 1 is a photograph of a woman. Turn it into a flat graphic SILHOUETTE of her, in exactly the same pose, the
same camera angle and the same framing as image 1: her whole shape filled with one solid pure black, on a pure white
background. It is a silhouette only: no face, no eyes, no nose or mouth drawn inside, no clothing lines, no inner
details of any kind, no shading, no gradient, no grey, no outline stroke, no drop shadow, no ground, no text. Change one
thing about her shape: her hair is tied back in a neat low bun at the nape, so the outline of her head, her neck and
her shoulders is clean. Smooth, simple, elegant contours, like a paper cut-out or a museum cameo. One single figure."""
EXTRA = {
    2: "It is a strict side profile: the outline shows her forehead, nose, lips and chin clearly, and the bun at the back of her head.",
    3: "It is a strict side profile: the outline shows her forehead, nose, lips and chin clearly, and the bun at the back of her head.",
    6: "Bust-up framing with headroom: there is clear empty white space above the top of her head; the picture ends just under her bust; her arms run off the bottom edge.",
    8: "Her arms hang a little away from her body, so the waist and the arms read as separate shapes.",
    11: "She is seen from behind: the bun sits in the middle of the back of her head.",
}
MATCH = " Image 2 is another silhouette from the same set: match its drawing style exactly, the same flat black, the same smoothness, the same hair in a low bun."
only = [int(s) for s in os.environ.get("ONLY", "").split(",") if s] or sorted(files)
take = os.environ.get("TAKE", "")
names = []
for n in only:
    refs = [atlas.upload(files[n])] + ([style_u] if style_u else [])
    names.append((f"{n:02d}{take}", {"model": "bytedance/seedream-v5.5/edit", "size": "864*1152", "output_format": "png", "background": "opaque",
                                     "reference_images": refs, "prompt": " ".join((BASE + " " + EXTRA.get(n, "") + (MATCH if style_u else "")).split())}))
done = {e["slot"] for e in json.load(open(atlas.LEDGER)) if e["tag"] == TAG and e.get("status") == "done"}
names = [(n, b) for n, b in names if "s1-" + n not in done]
total = sum(atlas.quote(b) for n, b in names)
print(f"slots round 1: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "s1-" + n, b, BUDGET)] if pid]
got = atlas.wait(ids, HERE + "/out/slots-r1", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"ledger now ${atlas.spent():.3f} of ${CAP:.2f}")
