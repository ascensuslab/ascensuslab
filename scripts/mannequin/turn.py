# MQ2 (2026-12-13): the empty 360° panels' examples — the mannequin turning once (120 frames, 24 fps, 5 s), rendered in
# Blender on a transparent film (the full body's shadow on a shadow catcher), laid on the light-grey studio gradient, then
# encoded H.264 (yuv420p, faststart) with its first frame as the poster:
#   python3 scripts/mannequin/turn.py <out> full-body|face   → <out>/<which>-360-example.mp4 + .jpg
# (copy both to public/figures/mannequin/). One Blender at a time (the Mac has 16 GB).
import sys, os, json, subprocess, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
from jobs import turn_jobs, TURNS
OUT = os.path.abspath(sys.argv[1]); which = sys.argv[2]
raw = os.path.join(OUT, "raw-" + which); os.makedirs(raw, exist_ok=True)
human = os.path.join(os.path.dirname(os.path.abspath(__file__)), "human.py")
n = TURNS[which]["frames"]
a0, b0 = map(int, os.environ.get("FRAMES", f"0:{n}").split(":"))  # FRAMES=0:1 for a quick look
# 20 frames per Blender (a crash costs a chunk; frames already rendered are kept)
for a in range(a0, b0, 20):
    b = min(a + 20, b0)
    if all(os.path.exists(f"{raw}/{which}/{f:04d}.png") for f in range(a, b)): continue
    jobs = turn_jobs(which, a, b)
    if os.environ.get("SAMPLES"): jobs[-1]["samples"] = int(os.environ["SAMPLES"])
    jf = os.path.join(raw, f"jobs-{a:04d}.json"); json.dump(jobs, open(jf, "w"))
    for attempt in (1, 2):
        if subprocess.run(["blender", "-b", "-P", human, "--", jf, raw], stdout=subprocess.DEVNULL).returncode == 0: break
    else:
        raise SystemExit(f"render failed: {which} {a}-{b}")
    print(which, b, flush=True)
# the studio: a soft vertical gradient (sRGB), lighter at the top for the body, at the bottom for the face (as MQ1's)
TOP, BOTTOM = {"full-body": ((222, 223, 218), (203, 204, 199)), "face": ((214, 215, 217), (226, 225, 221))}[which]
w, h = TURNS[which]["w"], TURNS[which]["h"]
bg = Image.new("RGB", (w, h))
for y in range(h):
    t = y / (h - 1)
    c = tuple(round(TOP[i] + (BOTTOM[i] - TOP[i]) * t) for i in range(3))
    bg.paste(c, (0, y, w, y + 1))
frames = sorted(glob.glob(f"{raw}/{which}/*.png"))
comp = os.path.join(OUT, "comp-" + which); os.makedirs(comp, exist_ok=True)
for f in frames:
    im = Image.open(f).convert("RGBA")
    o = bg.convert("RGBA"); o.alpha_composite(im); o.convert("RGB").save(os.path.join(comp, os.path.basename(f)))
Image.open(os.path.join(comp, os.path.basename(frames[0]))).save(f"{OUT}/{which}-360-example.jpg", quality=84, optimize=True, progressive=True)
if len(frames) == TURNS[which]["frames"]:
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "24", "-i", f"{comp}/%04d.png", "-c:v", "libx264", "-profile:v", "high",
                    "-preset", "veryslow", "-crf", "27", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an",
                    f"{OUT}/{which}-360-example.mp4"], check=True)
for f in (f"{OUT}/{which}-360-example.jpg", f"{OUT}/{which}-360-example.mp4"):
    if os.path.exists(f): print(f, os.path.getsize(f))
