"""Keeps a picture exactly and takes from an edited copy ONLY what changed below a line (here: under the chin).
The edit model returns a whole picture; this sets just its changed region into the original through a soft mask, so
every other pixel is the original's. Also measures how well the edit lines up with the original (face region)."""
import subprocess


def size(p):
    o = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                        "-of", "csv=p=0", p], capture_output=True, text=True).stdout.strip().split(",")
    return int(o[0]), int(o[1])


def facebox(here, p):
    o = subprocess.run([here + "/facebox", p], capture_output=True, text=True).stdout.strip().split("\t")
    return None if len(o) < 3 or "no face" in o[2] else tuple(map(int, o[2].split()))


def drift(orig, edit, box):
    """Mean absolute difference inside the face box, 0..255 (small = the edit kept the face where it was)."""
    W, H = size(orig)
    x, y, w, h = box
    def sig(p, pre):
        return subprocess.run(["ffmpeg", "-loglevel", "error", "-i", p, "-frames:v", "1", "-vf",
                               f"{pre}crop={w}:{h}:{x}:{y},scale=48:48:flags=area,format=gray", "-f", "rawvideo", "-"],
                              capture_output=True, check=True).stdout
    a, b = sig(orig, ""), sig(edit, f"scale={W}:{H}:flags=lanczos,")
    return sum(abs(p - q) for p, q in zip(a, b)) / len(a)


def chin(here, p):
    o = subprocess.run([here + "/chin", p], capture_output=True, text=True).stdout.strip().split("\n")[-1]
    return int(o) if o.isdigit() else None


def composite(orig, edit, out, yline, thresh=16):
    W, H = size(orig)
    fc = (f"[1:v]scale={W}:{H}:flags=lanczos,format=gbrp[e];[0:v]format=gbrp,split[o1][o2];[e]split[e1][e2];"
          f"[o1][e1]blend=all_mode=difference,format=gray,lut=y='if(gt(val,{thresh}),255,0)',boxblur=26:1,"
          f"lut=y='if(gt(val,12),255,0)',geq=lum='if(gt(Y,{int(yline)}),lum(X,Y),0)',boxblur=14:1,format=gbrp[m];"
          f"[o2][e2][m]maskedmerge[o]")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", orig, "-i", edit, "-filter_complex", fc, "-map", "[o]",
                    "-frames:v", "1", out], check=True)
    return out


def untouched(orig, out, yline):
    """Share of the pixels above the line that are byte-identical to the original (should be 1.0)."""
    W, H = size(orig)
    def raw(p):
        return subprocess.run(["ffmpeg", "-loglevel", "error", "-i", p, "-frames:v", "1", "-vf",
                               f"crop={W}:{int(yline) - 40}:0:0,format=rgb24", "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
    a, b = raw(orig), raw(out)
    same = sum(1 for i in range(0, len(a), 3 * 97) if a[i:i + 3] == b[i:i + 3])
    return same / len(range(0, len(a), 3 * 97))


def composite_oval(orig, edit, out, cx, cy, rx, ry, feather=18):
    """The original picture with only a soft-edged oval (the face) taken from the edit."""
    W, H = size(orig)
    oval = f"lte(pow((X-{cx:.0f})/{rx:.0f},2)+pow((Y-{cy:.0f})/{ry:.0f},2),1)"
    fc = (f"[1:v]scale={W}:{H}:flags=lanczos,format=gbrp[e];[0:v]format=gbrp[o];"
          f"color=black:s={W}x{H}:d=1,format=gbrp,geq=r='255*{oval}':g='255*{oval}':b='255*{oval}',boxblur={feather}:2[m];"
          f"[o][e][m]maskedmerge[x]")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", orig, "-i", edit, "-filter_complex", fc, "-map", "[x]",
                    "-frames:v", "1", out], check=True)
    return out
