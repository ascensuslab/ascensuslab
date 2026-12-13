import sys, os, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from run import render
OUT = sys.argv[1]; which = sys.argv[2]; FR = 120
JOBS = {
  "full-body": {"w": 624, "h": 832, "turn": True, "frames": FR, "disc": [0, 0, 0.24, 0.035], "bg": [[0.865, 0.865, 0.855], [0.80, 0.80, 0.79]],
                "cam": {"target": [0, 0.86, 0], "yaw": 0, "pitch": 4, "dist": 12, "fh": 2.25}},
  "face": {"w": 624, "h": 832, "turn": True, "frames": FR, "bg": [[0.84, 0.845, 0.85], [0.80, 0.805, 0.81]],
           "cam": {"target": [0, 1.5, 0], "yaw": 0, "pitch": 0, "dist": 7, "fh": 0.5}},
}
d = f"{OUT}/frames-{which}"; os.makedirs(d, exist_ok=True)
for a in range(0, FR, 20):
    ims = render({**JOBS[which], "from": a, "to": a + 20})
    for i, im in enumerate(ims): im.convert("RGB").save(f"{d}/{a + i:04d}.png")
    print(which, a + len(ims), flush=True)
