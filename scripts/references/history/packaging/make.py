"""Clean, numbered, no text (Daniel, 2026-11-10): for a character's reference set, a folder of the pictures named by
number only (01.png ...), untouched, and ONE sheet of them with nothing on it but a number in each picture's corner.
Reads the numbered folder made earlier (NN_name.png); the order and the numbers are the same."""
import os, re, shutil, subprocess, sys

BASE = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/"
BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
TILE_H, GAP, MAXW = 1184, 16, 7600


def size(p):
    o = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                        "-of", "csv=p=0", p], capture_output=True, text=True).stdout.strip().split(",")
    return int(o[0]), int(o[1])


def build(src_folder, out_folder, sheet_name):
    src, out = BASE + src_folder + "/", BASE + out_folder + "/"
    os.makedirs(out, exist_ok=True)
    files = sorted(f for f in os.listdir(src) if re.match(r"\d\d_.*\.png$", f))
    tiles = []
    for f in files:
        n = int(f[:2])
        dst = f"{out}{n:02d}.png"
        if not os.path.exists(dst):
            shutil.copy2(src + f, dst)                 # the picture itself, nothing drawn on it
        w, h = size(dst)
        tiles.append((n, dst, round(TILE_H * w / h / 2) * 2))
    rows, cur, curw = [], [], 0
    for t in tiles:
        if cur and curw + GAP + t[2] > MAXW:
            rows.append(cur); cur, curw = [], 0
        curw += (GAP if cur else 0) + t[2]
        cur.append(t)
    rows.append(cur)
    W = max(sum(t[2] for t in r) + GAP * (len(r) - 1) for r in rows) + 2 * GAP
    H = len(rows) * TILE_H + (len(rows) + 1) * GAP
    W += W % 2; H += H % 2
    inputs, fc, k = [], [f"color=c=white:s={W}x{H}:d=1,format=rgb24[c0]"], 0
    for ri, r in enumerate(rows):
        x = GAP
        for n, path, tw in r:
            inputs += ["-i", path]
            fc.append(f"[{k}:v]format=rgb24,scale={tw}:{TILE_H}:flags=lanczos,"
                      f"drawbox=x=0:y=0:w=150:h=110:color=black:t=fill,"
                      f"drawtext=fontfile='{BOLD}':text='{n}':fontsize=84:fontcolor=white:x=(150-tw)/2:y=(110-th)/2[t{k}]")
            fc.append(f"[c{k}][t{k}]overlay={x}:{GAP + ri * (TILE_H + GAP)}[c{k + 1}]")
            x += tw + GAP
            k += 1
    sheet = out + sheet_name
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y"] + inputs + ["-filter_complex", ";".join(fc), "-map", f"[c{k}]",
                    "-frames:v", "1", "-pix_fmt", "yuvj444p", "-q:v", "2", sheet], check=True)
    print(sheet, f"{W}x{H}", os.path.getsize(sheet), "·", len(tiles), "pictures,", len(rows), "rows")


SETS = {"aria": ("Aria-reference-set-2026-11-10", "Aria-clean-numbered", "Aria-numbered.jpg"),
        "anna": ("Anna-Lush-reference-set-2026-11-10", "Anna-Lush-clean-numbered", "Anna-Lush-numbered.jpg"),
        "katzu": ("Katzu-reference-set-2026-11-10", "Katzu-clean-numbered", "Katzu-numbered.jpg"),
        "elena": ("Elena-reference-set-2026-11-10", "Elena-clean-numbered", "Elena-numbered.jpg"),
        "isa": ("Isa-reference-set-2026-11-10", "Isa-clean-numbered", "Isa-numbered.jpg")}
for who in (sys.argv[1:] or list(SETS)):
    build(*SETS[who])
