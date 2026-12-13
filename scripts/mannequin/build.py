# MQ2 (2026-12-13): renders the mannequin stills in Blender and writes them cut to their bounding box (transparent):
#   python3 scripts/mannequin/build.py <out> [NN …]   → <out>/stills/NN.png + NN.webp (copy the .webp to public/figures/mannequin/)
# Needs Blender (brew install --cask blender) with the MPFB extension and MakeHuman's CC0 system assets (SOURCE.txt).
# SAMPLES=16 for a quick look. One Blender at a time (the Mac has 16 GB).
import sys, os, json, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
from jobs import stills_jobs
OUT = os.path.abspath(sys.argv[1]); only = sys.argv[2:]
raw = os.path.join(OUT, "raw"); os.makedirs(raw, exist_ok=True); os.makedirs(OUT + "/stills", exist_ok=True)
jobs = stills_jobs(only)
if os.environ.get("SAMPLES"):
    for j in jobs:
        if "samples" in j: j["samples"] = int(os.environ["SAMPLES"])
# rendered at twice the size, then downscaled (cleaner hair edges and eyes)
for j in jobs:
    if "w" in j: j["w"] *= 2; j["h"] *= 2
human = os.path.join(os.path.dirname(os.path.abspath(__file__)), "human.py")
# one Blender per still (a crash costs one render, not the batch; a still already rendered is kept unless FORCE=1)
for j in jobs:
    if "name" not in j or (os.path.exists(f"{raw}/{j['name']}.png") and not os.environ.get("FORCE")): continue
    jf = os.path.join(raw, f"job-{j['name']}.json"); json.dump([jobs[0], j], open(jf, "w"))
    for attempt in (1, 2):
        if subprocess.run(["blender", "-b", "-P", human, "--", jf, raw], stdout=subprocess.DEVNULL).returncode == 0: break
    else:
        raise SystemExit("render failed: " + j["name"])
for j in jobs:
    if "name" not in j: continue
    k = j["name"]
    im = Image.open(f"{raw}/{k}.png").convert("RGBa").resize((j["w"] // 2, j["h"] // 2), Image.LANCZOS).convert("RGBA")
    bb = im.getchannel("A").point(lambda a: 255 if a > 6 else 0).getbbox()
    im = im.crop(bb)
    im.save(f"{OUT}/stills/{k}.png"); im.save(f"{OUT}/stills/{k}.webp", "WEBP", quality=84, method=6)
    print(k, im.size, os.path.getsize(f"{OUT}/stills/{k}.webp"))
