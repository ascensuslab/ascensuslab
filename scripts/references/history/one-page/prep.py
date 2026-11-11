"""Previews for the one-page view of all five sets: t/ = tile (440 px high), f/ = the lightbox (1600 px high)."""
import os, re, json, subprocess
from concurrent.futures import ThreadPoolExecutor
B = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/"
WHO = [("anna", "Anna Lush", "Anna-Lush"), ("aria", "Aria", "Aria"), ("katzu", "Katzu", "Katzu"),
       ("elena", "Elena", "Elena"), ("isa", "Isa", "Isa")]
NICE = {"face_front": "Face front", "face_left-profile": "Left profile", "face_right-profile": "Right profile",
        "face_from-above": "Face from above", "face_from-below": "Face from below", "body_bust-up": "Bust-up",
        "body_half-body": "Half body", "body_front": "Body front", "body_left-side": "Left side",
        "body_right-side": "Right side", "body_back": "Back", "body_relaxed-hand-on-hip": "Relaxed, hand on hip",
        "body_relaxed-hands-at-thighs": "Relaxed, hands at her thighs", "body_relaxed-looking-aside": "Relaxed, looking aside",
        "expression_soft-smile": "Soft smile", "expression_eyes-left": "Eyes to the left",
        "expression_eyes-right": "Eyes to the right", "expression_eyes-down": "Eyes down",
        "expression_looking-up-and-away": "Looking up and away", "expression_looking-away": "Looking away", "body_front-earlier": "Body front, earlier"}
def nice(s):
    if s in NICE: return NICE[s]
    g, n = s.split("_", 1)
    n = n.replace("-", " ")
    return {"tattoo": "Tattoo, ", "expression": "", "face": "", "body": ""}[g] + (n if g == "tattoo" else n[0].upper() + n[1:])
def size(p):
    o = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", p], capture_output=True, text=True).stdout.strip().split(",")
    return int(o[0]), int(o[1])
jobs, data = [], []
for key, name, folder in WHO:
    d = B + f"{folder}-reference-set-2026-11-10/"
    pics = []
    for f in sorted(x for x in os.listdir(d) if re.match(r"\d\d_.*\.png$", x)):
        n, slot = f[:2], f[3:-4]
        w, h = size(d + f)
        pics.append({"n": n, "slot": nice(slot), "w": w, "h": h})
        for sub, hh, q in (("t", 440, "4"), ("f", 1600, "4")):
            out = f"site/{sub}/{key}-{n}.jpg"
            jobs.append(["ffmpeg", "-loglevel", "error", "-y", "-i", d + f, "-frames:v", "1", "-vf", f"scale=-2:'min({hh},ih)':flags=lanczos", "-q:v", q, out])
    data.append({"key": key, "name": name, "pics": pics})
with ThreadPoolExecutor(6) as ex:
    list(ex.map(lambda j: subprocess.run(j, check=True), jobs))
json.dump(data, open("data.json", "w"), ensure_ascii=False)
print([(c["name"], len(c["pics"])) for c in data], len(jobs))
