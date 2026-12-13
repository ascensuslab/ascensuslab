# MQ2 (2026-12-13): the mannequin's renders, one per drawing (03 = 02 mirrored, 09 = 10 mirrored by the page's CSS), posed
# and framed like her pictures in those slots (docs: the slot's name + mark — 14 ⌣ smile, 15 ← eyes left, 16 → eyes right,
# 17 ↓ eyes down, 18 ↗ up and away). Read by human.py inside Blender (build.py / turn.py write them to a JSON file).
#
# Pose: "rot" = [bone, world axis, degrees] turned about the bone's head, parents first — x = nod (+ down), z = turn
# (+ toward her left = the picture's right; she faces the camera at yaw 0), y = roll; lx/ly/lz = about the bone's own
# axis (the fingers); move = [dx, dy, dz] m. "keys" = shape keys (the smile; "tuck" = the hair behind her cheeks).
# Camera: target [x, y, z] m, yaw (+90 = on her left: her nose points left in the picture), pitch (+ = from above),
# dist m, fh = the frame's height at the target (m).

# her arms down from the rig's A pose, the legs a little closer
BASE = [["upperarm01.L", "y", 36], ["upperarm01.R", "y", -36], ["lowerarm01.L", "y", 6], ["lowerarm01.R", "y", -6],
        ["lowerarm01.L", "z", 10], ["lowerarm01.R", "z", -10],
        # the arms a little back, the palms turned toward the thighs
        ["upperarm01.L", "x", 8], ["upperarm01.R", "x", 8], ["lowerarm01.L", "ly", 70], ["lowerarm01.R", "ly", -70],
        ["upperleg01.L", "y", 3], ["upperleg01.R", "y", -3], ["foot.L", "y", -3], ["foot.R", "y", 3],
        # the fingers eased in (relaxed, not splayed)
        *[[f"finger{i}-{j}.{s}", "lx", 14] for s in "LR" for i in range(2, 6) for j in (1, 2, 3)]]

FACE = [0, 0, 1.485]


def head(rot=(), keys=None, w=480, h=630, samples=96, **cam):
    return {"w": w, "h": h, "samples": samples, "pose": {"rot": [list(r) for r in rot], **({"keys": keys} if keys else {})},
            "cam": {"target": FACE, "dist": 1.15, "fh": 0.36, "yaw": 0, "pitch": 0, **cam}}


def eyes(x=0, z=0):  # both eyes: x + down, z + to the picture's right
    out = []
    if x: out += [["eye.L", "x", x], ["eye.R", "x", x]]
    if z: out += [["eye.L", "z", z], ["eye.R", "z", z]]
    return out


def body(rot=(), keys=None, w=300, h=640, samples=96, **cam):
    return {"w": w, "h": h, "samples": samples, "pose": {"rot": [list(r) for r in rot], **({"keys": keys} if keys else {})},
            "cam": {"target": [0, 0, 0.845], "dist": 6.5, "fh": 1.82, "yaw": 0, "pitch": 2, **cam}}


# a relaxed stance: her weight on her left leg, the right knee eased forward, the hips tilted
EASE = [["root", "y", 2.5], ["spine04", "y", -2.0], ["spine02", "y", -1.5], ["upperleg01.R", "x", -7], ["lowerleg01.R", "x", 12],
        ["foot.R", "x", -5], ["upperleg01.L", "y", 2]]

STILLS = {
    # the heads row: her head turning, then the expressions
    "01": head(),
    "02": head(yaw=90, keys={"tuck": 1}, target=[0, -0.045, 1.485], fh=0.37),
    "04": head(rot=[["neck01", "x", -8], ["head", "x", -16], *eyes(x=-24)], pitch=42, dist=0.85, target=[0, -0.01, 1.50]),
    "05": head(rot=[["neck01", "x", 5], ["head", "x", 8], *eyes(x=14)], pitch=-32, dist=0.85, target=[0, -0.01, 1.47]),
    "14": head(rot=[["head", "y", 4], ["risorius03.L", "move", [0.009, 0.005, 0.009]], ["risorius03.R", "move", [-0.009, 0.005, 0.009]],
                    ["levator05.L", "move", [0.003, 0.003, 0.006]], ["levator05.R", "move", [-0.003, 0.003, 0.006]],
                    ["orbicularis04.L", "move", [0, 0, 0.0025]], ["orbicularis04.R", "move", [0, 0, 0.0025]]],
               keys={"mouth-angles-up": 1.0, "mouth-dimples-in": 0.8}),
    "15": head(rot=[["neck01", "z", -6], ["head", "z", -16], *eyes(z=-34)]),
    "16": head(rot=[["neck01", "z", 6], ["head", "z", 16], *eyes(z=34)]),
    "17": head(rot=[["neck01", "x", 7], ["head", "x", 16], *eyes(x=30),
                    ["orbicularis03.L", "x", 12], ["orbicularis03.R", "x", 12]]),
    "18": head(rot=[["neck01", "z", 8], ["neck01", "x", -5], ["head", "z", 18], ["head", "x", -14], *eyes(x=-14, z=18)]),
    # the floor row
    "06": {**body(w=476, h=628, dist=3.0, fh=0.60, pitch=0, target=[0, 0, 1.38])},
    "07": {**body(w=362, h=626, dist=4.0, fh=0.98, pitch=0, target=[0, 0, 1.215])},
    "08": body(),
    "10": body(yaw=-90, keys={"tuck": 1}),
    "11": body(yaw=180),
    "12": body(rot=[*EASE, ["lowerarm01.R", "ly", 70], ["upperarm01.R", "y", 30], ["upperarm01.R", "z", 14], ["lowerarm01.R", "y", -78],
                    ["wrist.R", "y", -12], ["head", "y", -4]]),
    "13": body(rot=[*EASE, ["neck01", "z", -12], ["head", "z", -30], *eyes(z=-14)]),
}

# the empty 360° panels' examples: 120 frames, 3:4 like hers; she turns, the lights stay
TURNS = {
    "full-body": {"w": 624, "h": 832, "frames": 120, "samples": 40, "floor": {"disc": 0.3}, "pose": {"keys": {"tuck": 1}},
                  "cam": {"target": [0, 0, 0.87], "dist": 7, "fh": 2.05, "yaw": 0, "pitch": 6}},
    "face": {"w": 624, "h": 832, "frames": 120, "samples": 40, "pose": {"keys": {"tuck": 1}},
             "cam": {"target": [0, 0, 1.47], "dist": 1.6, "fh": 0.52, "yaw": 0, "pitch": 0}},
}


def stills_jobs(only=None):
    return [{"base": BASE}] + [{"name": k, **v} for k, v in STILLS.items() if not only or k in only]


def turn_jobs(which, start=0, end=None):
    return [{"base": BASE}, {"name": which, **TURNS[which], "from": start, "to": end or TURNS[which]["frames"]}]
