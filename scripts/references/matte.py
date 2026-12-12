"""No-background versions of the set pictures (2026-11-10: "we need all pics to be no background images so we can easily
construct character sheets with them"). Local and free: two macOS Vision masks (the foreground subject and the person)
give where she is for certain; in the uncertain band (her outline, and the gaps between an arm and her body that the
masks leave filled) the pixel's distance from the studio background's colour decides. The source is only read; the
result is a PNG with a transparent background, same size and position."""
import os, subprocess, sys, tempfile
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
# the built Swift helpers (cutout, personmask): beside this file, or where REF_BIN says (scripts/character-covers.mts)
BIN = os.environ.get("REF_BIN") or HERE


def box(a, r):
    """Box blur of a 2-D float array, radius r (cumulative sums)."""
    for ax in (0, 1):
        c = np.cumsum(np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in (0, 1)], mode="edge"), axis=ax)
        n = a.shape[ax]
        a = (np.take(c, range(2 * r + 1, 2 * r + 1 + n), axis=ax) - np.take(c, range(0, n), axis=ax)) / (2 * r + 1)
    return a


def matte(src, dst, tmp):
    fgp, pmp = os.path.join(tmp, "fg.png"), os.path.join(tmp, "pm.png")
    subprocess.run([BIN + "/cutout", src, fgp], check=True, capture_output=True)
    subprocess.run([BIN + "/personmask", src, pmp], check=True, capture_output=True)
    im = Image.open(src).convert("RGB")
    rgb = np.asarray(im, dtype=np.float32)
    fg = np.asarray(Image.open(fgp).getchannel("A"), dtype=np.float32) / 255
    pm = np.asarray(Image.open(pmp).convert("L").resize(im.size, Image.BICUBIC), dtype=np.float32) / 255
    m = np.minimum(fg, pm)
    # the background's colour everywhere, from the pixels both masks call background (normalised blur, two scales)
    bgw = ((fg < 0.02) & (pm < 0.02)).astype(np.float32)
    med = np.median(rgb[bgw > 0].reshape(-1, 3), axis=0) if bgw.sum() > 1000 else np.array([240, 240, 240], np.float32)
    est = np.empty_like(rgb)
    w1, w2 = box(box(bgw, 40), 40), box(box(bgw, 160), 160)
    for c in range(3):
        n1, n2 = box(box(rgb[..., c] * bgw, 40), 40), box(box(rgb[..., c] * bgw, 160), 160)
        far = np.where(w2 > 0.02, n2 / np.maximum(w2, 1e-6), med[c])
        est[..., c] = np.where(w1 > 0.05, n1 / np.maximum(w1, 1e-6), far)
    # how far a pixel is from the background towards "something": darker than it, or more coloured than it. A pixel
    # that is only LIGHTER than the background (the bright rim around hair) counts as background.
    darker = np.clip(est.mean(axis=2) - rgb.mean(axis=2), 0, None)
    chroma = np.clip((rgb.max(axis=2) - rgb.min(axis=2)) - (est.max(axis=2) - est.min(axis=2)), 0, None)
    by_colour = np.clip((darker + 1.5 * chroma - 8) / 22, 0, 1)
    # 'for certain' stops 5 px inside the masks' outline: the masks run a little wide and carry a rim of background
    sure = np.asarray(Image.fromarray(((m >= 0.94) * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(11))) > 127
    # outside her outline the masks fade out, and the colour test may not let anything back in there (no specks, no rim)
    inside = np.clip((np.maximum(fg, pm) - 0.2) / 0.5, 0, 1)
    alpha = np.where(sure, 1.0, by_colour * inside)
    a8 = (Image.fromarray((alpha * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5))
          .filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7)))
    out = im.copy(); out.putalpha(a8)
    out.save(dst, optimize=False, compress_level=6)
    unsure = float(((m > 0.03) & ~sure).mean())
    return unsure


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        for i in range(1, len(sys.argv), 2):
            print(f"{matte(sys.argv[i], sys.argv[i + 1], tmp):.3f} uncertain", sys.argv[i + 1])
