"""One numbering for all five sets (2026-11-10, after the gaps were filled): 01-19 are the same slot for every
character (Aria's order, which already was exactly these 19); a character's extras follow from 20. Pictures are only
renamed / added, never changed; every old picture must still be in the new folder (checked by hash) before the old
names go. DRY=1 prints the plan."""
import os, re, shutil, hashlib, sys
B = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/"
CORE = ["face_front", "face_left-profile", "face_right-profile", "face_from-above", "face_from-below",
        "body_bust-up", "body_half-body", "body_front", "body_left-side", "body_right-side", "body_back",
        "body_relaxed-hand-on-hip", "body_relaxed-hands-at-thighs", "body_relaxed-looking-aside",
        "expression_soft-smile", "expression_eyes-left", "expression_eyes-right", "expression_eyes-down",
        "expression_looking-up-and-away"]
# slot -> where it comes from when the old folder has no file of exactly that name: an old name, or a new original
SETS = {
 "Anna-Lush": dict(src={"face_from-above": "anna/f1-face-from-above.png", "face_from-below": "anna/f1-face-from-below.png",
                        "body_bust-up": "anna/f1-bust-up-2.png", "body_half-body": "anna/f1-half-body-2.png",
                        "expression_looking-up-and-away": "anna/f1-expr-look-up-away.png"},
                   extras=["expression_smile-lips-parted", "expression_neutral-second-take", "expression_head-turned-left",
                           "expression_head-turned-right", "expression_head-tilted-lips-parted", "tattoo_outer-arm",
                           "tattoo_from-the-front", "tattoo_from-behind", "tattoo_forearm-and-hand", "tattoo_inner-arm-with-script"]),
 "Katzu": dict(src={"body_bust-up": "old:body_bust-up-1", "body_half-body": "old:body_half-body-1",
                    "expression_eyes-right": "katzu/f1-expr-eyes-right-mirror.png"},
               extras=["body_bust-up-2", "body_half-body-2"]),
 "Elena": dict(src={"expression_eyes-left": "elena/f1-expr-eyes-left-mirror.png", "expression_looking-up-and-away": "old:expression_looking-away"},
               extras=[], name={"expression_looking-up-and-away": "expression_looking-away"}),
 "Isa": dict(src={"face_left-profile": "old:face_left-profile-1", "body_left-side": "isa/r5-left-side-mirror.png",
                  "body_relaxed-hand-on-hip": "isa/f1-relaxed-hip-1-face.png",
                  "body_relaxed-hands-at-thighs": "isa/f1-relaxed-thighs-2-face.png",
                  "expression_eyes-down": "isa/f1-expr-eyes-down-2.png"},
             extras=["face_front-no-make-up", "face_left-profile-2", "face_left-profile-3", "face_three-quarter-left"]),
}
sha = lambda p: hashlib.sha256(open(p, "rb").read()).hexdigest()
for who, cfg in SETS.items():
    d = B + f"{who}-reference-set-2026-11-10/"
    old = {re.sub(r"^\d\d_", "", f)[:-4]: d + f for f in sorted(os.listdir(d)) if re.match(r"\d\d_.*\.png$", f)}
    plan, used = [], set()
    for i, slot in enumerate(CORE + cfg["extras"], 1):
        s = cfg["src"].get(slot, "old:" + slot)
        p = old[s[4:]] if s.startswith("old:") else B + s
        if s.startswith("old:"):
            used.add(s[4:])
        plan.append((f"{i:02d}_{cfg.get('name', {}).get(slot, slot)}.png", p))
    left = set(old) - used
    assert not left, (who, "old pictures with no place:", left)
    assert all(os.path.exists(p) for _, p in plan)
    print(who, len(old), "->", len(plan))
    for n, p in plan:
        print("   ", n, "<-", os.path.relpath(p, B))
    if os.environ.get("DRY"):
        continue
    tmp = d.rstrip("/") + ".new/"
    shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
    for n, p in plan:
        shutil.copy2(p, tmp + n)
    new_hashes = {sha(tmp + n) for n, _ in plan}
    assert all(sha(p) in new_hashes for p in old.values()), "an old picture is missing from the new set"
    for p in old.values():
        os.remove(p)
    for n, _ in plan:
        shutil.move(tmp + n, d + n)
    os.rmdir(tmp)
    c = B + f"{who}-clean-numbered/"
    for f in os.listdir(c):                     # the number-only copies and the sheet are rebuilt from the set folder
        if re.match(r"\d\d\.png$", f) or f.endswith("-numbered.jpg"):
            os.remove(c + f)
