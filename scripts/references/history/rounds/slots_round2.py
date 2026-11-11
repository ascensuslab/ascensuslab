"""Slot silhouettes, round 2 (2026-11-11). Daniel on the flat bun silhouettes: "she needs to have long hair, maybe work
with shadows a little bit too ... idk why back is missing the neck ... make her silhouette attractive, similar to the
body shape of isa". So: Isa's own set pictures give the pose and the SHAPE (her curves, her long straight hair worn
down), and the figure is no longer flat black: a smooth dark figure with soft shading that shows the form, still with
no face at all. ONLY=1,2,8 picks slots; TAKE=b names a re-take. Seedream 5.5 at 864x1152. The cap is $25.00."""
import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "slots", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
SET = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/Isa-reference-set-2026-11-10/"
files = {int(f[:2]): SET + f for f in os.listdir(SET) if f[:2].isdigit() and f.endswith(".png")}

BASE = """Image 1 is a photograph of a woman. Redraw her as a monochrome figure study, a placeholder silhouette with soft
shading: exactly the same pose and the same camera angle as image 1, and exactly her shape: the same outline, the same
proportions and curves, and the same long straight hair worn down. She is one smooth dark figure in greys: her hair is
the darkest tone, her skin a slightly lighter charcoal grey, and soft light from one side lays gentle lighter-grey
highlights along her curves while soft shadows show her form. She has NO face: the face is a smooth blank surface like
a mannequin's, with no eyes, no eyebrows, no nose line, no lips. Her body is smooth and seamless like a mannequin, with
no anatomical detail, no clothing lines, no jewellery, no skin texture, no outline strokes. Greyscale only, charcoal to
mid grey, on a pure white background with no ground shadow and no text. Minimal and elegant, like a matte 3D mannequin
in soft studio light. One single figure."""
FRAME = {
    "face": "A close-up from the top of her head to her collarbones, with a little white space above her head. Her face is completely blank: one smooth, gently rounded surface with no eye sockets, no eyelids, no nose, no nostrils, no mouth and no ears showing, like an unfinished mannequin head; only her long hair, her jawline, her neck and her shoulders give her shape.",
    "bust": "A bust-up: from a little above the top of her head to just under her bust, with white space above her head.",
    "half": "A half body: from the top of her head to her hips, with a little white space above her head.",
    "full": "Her whole body from head to feet, standing, with white space above her head and below her feet.",
}
EXTRA = {
    1: FRAME["face"], 4: FRAME["face"], 5: FRAME["face"], 6: FRAME["bust"], 7: FRAME["half"],
    2: FRAME["face"] + " A strict side profile facing the left edge: her forehead, nose, lips and chin show only as the outline of the profile, and her long hair falls down behind her shoulder.",
    8: FRAME["full"], 12: FRAME["full"], 13: FRAME["full"],
    10: FRAME["full"] + " A strict side view.",
    11: FRAME["full"] + " She is seen from behind: her long hair falls straight down the middle of her back, and her neck, shoulders and back are one continuous smooth shape.",
}
only = [int(s) for s in os.environ.get("ONLY", "").split(",") if s] or sorted(EXTRA)
take = os.environ.get("TAKE", "")
names = [(f"{n:02d}{take}", {"model": "bytedance/seedream-v5.5/edit", "size": "864*1152", "output_format": "png", "background": "opaque",
                             "reference_images": [atlas.upload(files[n])], "prompt": " ".join((BASE + " " + EXTRA[n]).split())}) for n in only]
done = {e["slot"] for e in json.load(open(atlas.LEDGER)) if e["tag"] == TAG and e.get("status") == "done"}
names = [(n, b) for n, b in names if "s2-" + n not in done]
total = sum(atlas.quote(b) for n, b in names)
print(f"slots round 2: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "s2-" + n, b, BUDGET)] if pid]
got = atlas.wait(ids, HERE + "/out/slots-r2", limit=1200)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"ledger now ${atlas.spent():.3f} of ${CAP:.2f}")
