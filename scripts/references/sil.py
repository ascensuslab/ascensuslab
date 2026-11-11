"""Placeholder silhouettes for the 18 reference slots, drawn from a finished set's no-background pictures (Elena's):
the subject's outline smoothed into one flat shape, in the slot's own framing, with the eyes and the mouth marked on
the face slots (where the pupils sit is what tells "eyes to the left" from "eyes down"). Two styles: s/ solid, o/ line.
White on transparent, 480x640 (3:4), to be tinted in CSS with mask-image."""
import json, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFilter, ImageChops

B = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/"
WHO = sys.argv[1] if len(sys.argv) > 1 else "Elena"
HERE = os.path.dirname(os.path.abspath(__file__))
W, H, SS = 480, 640, 2
FACE_MARKS = {1, 4, 5, 6, 7, 14, 15, 16, 17, 18}
os.makedirs("site/s", exist_ok=True); os.makedirs("site/o", exist_ok=True)
src_dir = B + f"{WHO}-reference-set-2026-11-10/"
names = {int(f[:2]): f for f in os.listdir(src_dir) if f[:2].isdigit() and f.endswith(".png")}
for n in range(1, 19):
    a = Image.open(B + f"{WHO}-no-background/{n:02d}.png").getchannel("A")
    k = min(W * SS / a.width, H * SS / a.height)
    w, h = round(a.width * k), round(a.height * k)
    ox, oy = (W * SS - w) // 2, (H * SS - h) // 2
    m = Image.new("L", (W * SS, H * SS), 0)
    m.paste(a.resize((w, h), Image.LANCZOS), (ox, oy))
    m = m.filter(ImageFilter.GaussianBlur(5)).point(lambda v: 255 if v > 128 else 0)      # one smooth shape, no stray hairs
    solid = m.copy()
    line = ImageChops.subtract(m.filter(ImageFilter.MaxFilter(3)), m.filter(ImageFilter.MinFilter(9)))
    if n in FACE_MARKS:
        d = json.loads(subprocess.run([HERE + "/marks", src_dir + names[n]], capture_output=True, text=True).stdout.strip().splitlines()[-1] or "{}")
        if d.get("leftEye"):
            P = lambda pts: [(ox + x * k, oy + y * k) for x, y in pts]
            fw = d["box"][2] * k
            ds, dl = ImageDraw.Draw(solid), ImageDraw.Draw(line)
            for eye, pupil in (("leftEye", "leftPupil"), ("rightEye", "rightPupil")):
                e = P(d[eye]); cx = sum(p[0] for p in e) / len(e); cy = sum(p[1] for p in e) / len(e)
                big = [(cx + (x - cx) * 1.25, cy + (y - cy) * 1.7) for x, y in e]          # a readable almond
                ds.polygon(big, fill=0)
                dl.line(big + [big[0]], fill=255, width=max(3, int(fw * 0.012)), joint="curve")
                if d.get(pupil):
                    px, py = P(d[pupil])[0]; r = fw * 0.030
                    ds.ellipse([px - r, py - r, px + r, py + r], fill=255)
                    dl.ellipse([px - r, py - r, px + r, py + r], fill=255)
            jaw = P(d.get("jaw") or [])
            if len(jaw) > 4:                                   # the line of the face under the hair: cheek, jaw, chin
                ds.line(jaw, fill=0, width=max(3, int(fw * 0.014)), joint="curve")
                dl.line(jaw, fill=255, width=max(3, int(fw * 0.012)), joint="curve")
            nose = P(d.get("nose") or [])
            if len(nose) > 3:
                tip = nose[len(nose) * 2 // 3:]
                ds.line(tip, fill=0, width=max(3, int(fw * 0.014)), joint="curve")
                dl.line(tip, fill=255, width=max(3, int(fw * 0.012)), joint="curve")
            lips = P(d["outerLips"])
            left = min(lips, key=lambda p: p[0]); right = max(lips, key=lambda p: p[0])
            inner = P(d.get("innerLips") or [])
            midy = sum(p[1] for p in inner) / len(inner) if inner else (left[1] + right[1]) / 2
            mid = ((left[0] + right[0]) / 2, midy)
            mouth = [left, ((left[0] + mid[0]) / 2, (left[1] + mid[1]) / 2 + (mid[1] - left[1]) * 0.25), mid,
                     ((right[0] + mid[0]) / 2, (right[1] + mid[1]) / 2 + (mid[1] - right[1]) * 0.25), right]
            ds.line(mouth, fill=0, width=max(4, int(fw * 0.022)), joint="curve")
            dl.line(mouth, fill=255, width=max(3, int(fw * 0.012)), joint="curve")
    ImageDraw.Draw(line).rectangle([0, H * SS - 14, W * SS, H * SS], fill=0)      # no stubs where the frame cuts her
    for sub, im in (("s", solid), ("o", line)):
        im = im.resize((W, H), Image.LANCZOS)
        out = Image.new("RGBA", (W, H), (255, 255, 255, 0)); out.putalpha(im)
        out.save(f"site/{sub}/{n:02d}.png", optimize=True)
print("made 36 silhouettes from", WHO)
