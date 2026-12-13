import sys, os, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
from run import render
from jobs import STILLS
OUT = sys.argv[1]
os.makedirs(OUT + "/stills", exist_ok=True)
for k, j in STILLS.items():
    im = render(j)[0]
    bb = im.getchannel("A").point(lambda a: 255 if a > 6 else 0).getbbox()
    im = im.crop(bb)
    im.save(f"{OUT}/stills/{k}.png"); im.save(f"{OUT}/stills/{k}.webp", "WEBP", quality=86, method=6)
    print(k, im.size, os.path.getsize(f"{OUT}/stills/{k}.webp"))
