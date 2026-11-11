"""18 main slots (Daniel, 2026-11-10): Aria's 08 (front) and 13 (relaxed, hands at thighs) trade places; then slot 13
leaves the main set for every character and becomes extra 19. So old 14-19 -> 13-18, old 13 -> 19, 20+ unchanged.
Renames only; every picture's hash must still be in the folder afterwards."""
import os, re, shutil, hashlib, sys
B = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/"
sha = lambda p: hashlib.sha256(open(p, "rb").read()).hexdigest()
for who in ["Anna-Lush", "Aria", "Katzu", "Elena", "Isa"]:
    d = B + f"{who}-reference-set-2026-11-10/"
    old = {int(f[:2]): f for f in sorted(os.listdir(d)) if re.match(r"\d\d_.*\.png$", f)}
    assert re.search("hands-at-thighs", old[13]) and old[8].endswith("body_front.png"), (who, old[8], old[13])
    plan = []
    for n, f in old.items():
        name = f[3:]
        if who == "Aria" and n == 8:
            new, name = 19, "body_front-earlier.png"          # her former front leaves the main set
        elif who == "Aria" and n == 13:
            new, name = 8, "body_front.png"                   # the hands-at-thighs picture is her front now
        elif n == 13:
            new = 19
        elif 14 <= n <= 19:
            new = n - 1
        else:
            new = n
        plan.append((f, f"{new:02d}_{name}"))
    assert len({b for _, b in plan}) == len(plan) and len({b[:2] for _, b in plan}) == len(plan)
    print(who, [f"{a[:2]}>{b[:2]}" for a, b in plan if a[:2] != b[:2]], "| 08:", next(b for a, b in plan if b[:2] == "08"), "| 19:", next(b for a, b in plan if b[:2] == "19"))
    if os.environ.get("DRY"):
        continue
    before = {sha(d + f) for f in old.values()}
    tmp = d.rstrip("/") + ".new/"
    shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
    for a, b in plan:
        shutil.move(d + a, tmp + b)
    for a, b in plan:
        shutil.move(tmp + b, d + b)
    os.rmdir(tmp)
    after = {sha(d + f) for f in os.listdir(d) if re.match(r"\d\d_.*\.png$", f)}
    assert before == after, who
    c = B + f"{who}-clean-numbered/"
    for f in os.listdir(c):
        if re.match(r"\d\d\.png$", f) or f.endswith("-numbered.jpg"):
            os.remove(c + f)
