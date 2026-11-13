#!/usr/bin/env python3
"""The reference kit: the three templates a character has in the app since 2026-11-13 (Daniel: "a template that consist
of just the 3 bodies, front, side back and then a full face pic just one, and then an expression 2x2 sheet with side
profiles on bottom, a smile face on top left and the 3/4 view on top right" → "now remove all other templates and just
add these 3"). Three pictures on white, put together from her NO-BACKGROUND pictures; nothing is generated and no source
is changed.

  body close (front · side · back).png              slots 08 · 09 · 11: every figure the same height (head top to feet),
                                                    heads level, cut just above the knee, 10 px apart, cut to her own width
  face front.png                                    slot 01 on white
  faces 2x2 (smile · three-quarter · profiles).png  14 Soft smile · her three-quarter view / 02 Left profile · 03 Right
                                                    profile: every cut-out scaled to one height, heads level

  kit.py --nobg DIR --three-quarter FILE --out DIR [--front FILE]
    DIR (nobg)      her no-background slot pictures, named "01 Face front.png", "02 Left profile.png", "03 Right profile.png",
                    "08 Body front.png", "09 Body left side.png", "11 Body back.png", "14 Soft smile.png"
                    (character_assets.nobg_url, downloaded)
    FILE            her picked three-quarter view with its background removed (a transparent PNG)
    --front FILE    another no-background picture as the front body (Anna, Elena: slot 12, "switch the front body with n12")
import-kit.mts puts the three into the app. (compose.py made the eight 16:9 sheets the app showed before.)
"""
import argparse
import os
from PIL import Image

FIG, CUT, TOP, GAP = 2900, 0.70, 40, 10      # the body strip: figure height px, where it ends, white above, between figures
W, H, HEAD = 1000, 1250, 1180                # one face panel; every cut-out is scaled to HEAD px high


def trimmed(path):
    im = Image.open(path).convert("RGBA")
    return im.crop(im.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox())


def bodies(paths):
    panels = []
    for p in paths:
        im = trimmed(p)
        im = im.resize((round(im.width * FIG / im.height), FIG), Image.LANCZOS)
        im = im.crop((0, 0, im.width, round(CUT * FIG)))
        box = im.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()   # her width inside the cut
        panels.append(im.crop((box[0], 0, box[2], im.height)))
    sheet = Image.new("RGB", (sum(p.width for p in panels) + GAP * (len(panels) + 1), TOP + round(CUT * FIG)), "white")
    x = GAP
    for p in panels:
        sheet.paste(p, (x, TOP), p)
        x += p.width + GAP
    return sheet


def panel(path):
    im = trimmed(path)
    im = im.resize((round(im.width * HEAD / im.height), HEAD), Image.LANCZOS)
    if im.width > W:                                   # keep the head centred, trim the shoulders' sides
        x0 = (im.width - W) // 2
        im = im.crop((x0, 0, x0 + W, im.height))
    p = Image.new("RGB", (W, H), "white")
    p.paste(im, ((W - im.width) // 2, H - im.height), im)   # bottom-aligned: heads level
    return p


def faces(paths):
    sheet = Image.new("RGB", (W * 2 + GAP * 3, H * 2 + GAP * 3), "white")
    for i, p in enumerate(paths):
        sheet.paste(panel(p), (GAP + (i % 2) * (W + GAP), GAP + (i // 2) * (H + GAP)))
    return sheet


def face_front(path):
    im = trimmed(path)
    sheet = Image.new("RGB", (im.width + 2 * TOP, im.height + TOP), "white")
    sheet.paste(im, (TOP, TOP), im)
    return sheet


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--nobg", required=True); ap.add_argument("--three-quarter", required=True)
    ap.add_argument("--out", required=True); ap.add_argument("--front")
    a = ap.parse_args()
    n = lambda s: os.path.join(a.nobg, s)
    os.makedirs(a.out, exist_ok=True)
    for name, im in (
        ("body close (front · side · back).png", bodies([a.front or n("08 Body front.png"), n("09 Body left side.png"), n("11 Body back.png")])),
        ("face front.png", face_front(n("01 Face front.png"))),
        ("faces 2x2 (smile · three-quarter · profiles).png", faces([n("14 Soft smile.png"), a.three_quarter, n("02 Left profile.png"), n("03 Right profile.png")])),
    ):
        im.save(os.path.join(a.out, name))
        print(name, im.size)
