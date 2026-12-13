# MQ1 (2026-12-13): renders scripts/mannequin/mannequin.html (the procedural mannequin — original geometry, no third-party
# model; see public/figures/mannequin/SOURCE.txt) in Playwright's headless Chromium and returns the frames as PIL images.
# The browser path is the local Playwright cache's chrome-headless-shell (CHROME_HEADLESS overrides it).
import json, sys, subprocess, base64, io, urllib.parse, os
from PIL import Image
H = os.environ.get("CHROME_HEADLESS") or os.path.expanduser("~/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell")
HTML = os.path.join(os.path.dirname(os.path.abspath(__file__)), "mannequin.html")
def render(job):
    url = "file://" + HTML + "#" + urllib.parse.quote(json.dumps(job))
    r = subprocess.run([H, "--headless", "--use-angle=metal", "--enable-webgl", "--ignore-gpu-blocklist", "--virtual-time-budget=600000", "--dump-dom", url],
                       capture_output=True, text=True, timeout=1800)
    dom = r.stdout
    a = dom.find('<pre id="o">'); b = dom.find("</pre>", a)
    body = dom[a + 12:b].strip()
    if not body.startswith("data:"):
        sys.stderr.write(r.stderr[-3000:]); raise SystemExit("render failed: " + body[:300])
    ss = job.get("ss", 2); out = []
    for line in body.split("\n"):
        im = Image.open(io.BytesIO(base64.b64decode(line.split(",", 1)[1]))).convert("RGBA")
        if ss != 1:
            im = im.convert("RGBa").resize((job["w"], job["h"]), Image.LANCZOS).convert("RGBA")
        out.append(im)
    return out
if __name__ == "__main__":
    job = json.loads(sys.argv[1]); ims = render(job); ims[0].save(sys.argv[2]); print("saved", sys.argv[2], ims[0].size)
