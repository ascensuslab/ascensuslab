"""Anna Lush, round 2 (2026-11-10): the SAME two pieces on the models Daniel named, to compare them with Seedream 5.5.
Pieces: the surprise face (4 references) and the left-side body (5 references, the whole sleeve in view).
Budget: $5.00 for the experiments (Daniel, 2026-11-10). DRY=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ["DRY"] = "1"
src = open(HERE + "/anna_round1.py").read().split("\nbodies = ")[0]   # the references, the wording, the jobs
dry = os.environ.pop("DRY_RUN", "")
exec(src)
import atlas

TAG, BUDGET = "anna", 5.00
piece = {slot: (size, refs, prompt) for slot, size, refs, prompt in jobs}

# Wan takes the output shape from its first picture: the narrow pose cut padded to 3:4 (a derived copy, black like the cut)
pad = IN + "body-left-3x4.png"
if not os.path.exists(pad):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", IN + "body-left.png", "-vf",
                    "pad=1473:1964:(ow-iw)/2:0:color=black", pad], check=True)
url["body_left_3x4"] = atlas.upload(pad)


def body_for(model_key, slot):
    size, refs, prompt = piece[slot]
    imgs = [url[r] for r in refs]
    tall = slot.startswith("body")
    if model_key in ("nb2-2k", "nb2-4k"):
        return {"model": "google/nano-banana-2/edit-developer", "prompt": prompt, "images": imgs,
                "aspect_ratio": "3:4" if tall else "1:1", "resolution": model_key[-2:]}
    if model_key in ("gpt-sunburst", "gpt-flare"):
        return {"model": f"openai/gpt-image-2.6-{model_key[4:]}/edit", "prompt": prompt, "images": imgs,
                "size": "2160x2880" if tall else "2048x2048", "quality": "high", "output_format": "png",
                "background": "opaque", "moderation": "low", "n": 1}
    if model_key == "wan27pro":
        if tall:
            imgs = [url["body_left_3x4"]] + imgs[1:]
        return {"model": "alibaba/wan-2.7-pro/image-edit", "prompt": prompt, "images": imgs, "size": "2K", "n": 1}
    raise SystemExit(model_key)


names = [(f"{slot}--{mk}", body_for(mk, slot)) for slot in ("expr-surprise-v2", "body-left")
         for mk in ("nb2-2k", "nb2-4k", "gpt-sunburst", "gpt-flare", "wan27pro")]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = 0.0
for n, b in names:
    q = atlas.quote(b)
    total += q
    print(f"  quote {n:34s} ${q:.3f}  {b.get('size') or b.get('resolution')}")
print(f"round 2: {len(names)} pictures, ${total:.3f}; Anna has spent ${atlas.spent(TAG):.3f} of ${BUDGET:.2f}")
if dry:
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r2-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/anna-r2", limit=900)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"Anna has now spent ${atlas.spent(TAG):.3f} of ${BUDGET:.2f}")
