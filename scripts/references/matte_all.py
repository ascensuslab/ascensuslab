import os, re, sys, tempfile, time
from concurrent.futures import ProcessPoolExecutor
import matte
B = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/"
def one(job):
    src, dst = job
    with tempfile.TemporaryDirectory() as tmp:
        return dst, matte.matte(src, dst, tmp)
if __name__ == "__main__":
    jobs = []
    for who in ["Anna-Lush", "Aria", "Katzu", "Elena", "Isa"]:
        src, dst = B + f"{who}-reference-set-2026-11-10/", B + f"{who}-no-background/"
        os.makedirs(dst, exist_ok=True)
        for f in sorted(x for x in os.listdir(src) if re.match(r"\d\d_.*\.png$", x)):
            jobs.append((src + f, dst + f[:2] + ".png"))
    t0 = time.time()
    with ProcessPoolExecutor(4) as ex:
        res = list(ex.map(one, jobs))
    worst = sorted(res, key=lambda r: -r[1])[:6]
    print(len(res), "done in", round(time.time() - t0), "s; most uncertain:", [(os.path.relpath(d, B), round(u, 3)) for d, u in worst])
