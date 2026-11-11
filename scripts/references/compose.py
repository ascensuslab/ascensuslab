"""Character sheets from the no-background set pictures (2026-11-10: "from those 18 pics we should be able to create some
basic templates already: just body; body + face + profiles in one; just face and the 2 profiles; expressions; angles").
Each template is a list of rows of slot numbers; the pictures are trimmed to the subject, scaled to one height per row
and set on a plain ground. No text. 3840x2160."""
import os, sys
from PIL import Image

B = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/"
W, H, M, GAP = 3840, 2160, 110, 70
# slot numbers: 01 front 02 left profile 03 right profile 04 above 05 below 06 bust-up 07 half body 08 body front
# 09 left side 10 right side 11 back 12 hand on hip 13 looking aside 14 soft smile 15 eyes left 16 eyes right
# 17 eyes down 18 looking up and away
TEMPLATES = [
    ("1_face", [[2, 1, 3]]),
    ("2_angles", [[4, 1, 5], [2, 3]]),
    ("3_expressions", [[1, 14, 18], [15, 17, 16]]),
    ("4_body", [[8, 9, 11, 10]]),
    ("5_poses", [[8, 12, 13]]),
    ("6_upper-body", [[1, 6, 7]]),
    ("7_character", "character"),
    ("8_everything", [[1, 2, 3, 4, 5, 14, 15, 16, 17, 18], [6, 7, 8, 9, 10, 11, 12, 13]]),
]


def cut(d, n):
    im = Image.open(f"{d}{n:02d}.png").convert("RGBA")
    box = im.getchannel("A").point(lambda v: 255 if v > 16 else 0).getbbox()
    return im.crop(box)


def row(canvas, ims, x0, y0, w, h, align="bottom"):
    """One row of pictures at one common height, as large as fits w x h, centred, bottoms on one line."""
    k = min(h / max(i.height for i in ims), (w - GAP * (len(ims) - 1)) / sum(i.width * (max(j.height for j in ims) / i.height) for i in ims) * 1.0)
    hh = max(i.height for i in ims)
    sized = [i.resize((max(1, round(i.width * hh / i.height * k)), max(1, round(hh * k))), Image.LANCZOS) for i in ims]
    total = sum(s.width for s in sized) + GAP * (len(sized) - 1)
    x = x0 + (w - total) // 2
    for s in sized:
        y = y0 + (h - s.height if align == "bottom" else (h - s.height) // 2)
        canvas.alpha_composite(s, (x, y))
        x += s.width + GAP


def sheet(d, spec, ground):
    c = Image.new("RGBA", (W, H), ground)
    if spec == "character":
        # the body from the front, the side and behind on the left; the face large with both profiles under it on the right
        bw = int((W - 2 * M) * 0.60)
        row(c, [cut(d, n) for n in (8, 9, 11)], M, M, bw, H - 2 * M)
        fx, fw = M + bw + GAP, W - 2 * M - bw - GAP
        fh = int((H - 2 * M - GAP) * 0.58)
        row(c, [cut(d, 1)], fx, M, fw, fh)
        row(c, [cut(d, 2), cut(d, 3)], fx, M + fh + GAP, fw, H - 2 * M - GAP - fh)
        return c
    rh = (H - 2 * M - GAP * (len(spec) - 1)) // len(spec)
    for r, nums in enumerate(spec):
        row(c, [cut(d, n) for n in nums], M, M + r * (rh + GAP), W - 2 * M, rh)
    return c


if __name__ == "__main__":
    for who in (sys.argv[1:] or ["Anna-Lush", "Aria", "Katzu", "Elena", "Isa"]):
        d, out = B + f"{who}-no-background/", B + f"{who}-templates/"
        os.makedirs(out, exist_ok=True)
        for name, spec in TEMPLATES:
            sheet(d, spec, (255, 255, 255, 255)).convert("RGB").save(out + name + ".png", compress_level=6)
        print(who, len(TEMPLATES), "sheets")
