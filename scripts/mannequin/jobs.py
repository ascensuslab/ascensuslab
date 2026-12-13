# MQ1 (2026-12-13): the mannequin stills, one per drawing (03 = 02 mirrored, 09 = 10 mirrored by the page's CSS; 14 = 01),
# posed and framed like her pictures in those slots. python3 scripts/mannequin/build.py <out> renders them all.
HEAD = dict(target=[0, 1.53, 0], dist=6, fh=0.36)
def head(w=480, h=630, **cam): return {"w": w, "h": h, "cam": {**HEAD, "yaw": 0, "pitch": 0, **cam}}
CONTRA = {"pelvis": [0, 0, -3], "spine": [0, 0, 2], "chest": [0, 0, 2], "hipL": [-5, 0, 0], "kneeL": [10, 0, 0], "ankleL": [-5, 0, -1],
          "hipR": [0, 0, -1], "ankleR": [0, 0, 1]}
STILLS = {
  "01": head(),
  "02": {**head(), "yaw": -90},
  "04": {**head(pitch=26), "pose": {"head": [-10, 0, 0]}},
  "05": {**head(pitch=-16), "pose": {"head": [-10, -22, 0]}},
  "06": {"w": 476, "h": 628, "cam": {"target": [0, 1.39, 0], "yaw": 0, "pitch": 0, "dist": 7, "fh": 0.66}},
  "07": {"w": 362, "h": 626, "cam": {"target": [0, 1.235, 0], "yaw": 0, "pitch": 0, "dist": 8, "fh": 1.0}},
  "08": {"w": 300, "h": 640, "cam": {"target": [0, 0.86, 0], "yaw": 0, "pitch": 2, "dist": 10, "fh": 1.8}},
  "10": {"w": 300, "h": 640, "yaw": 90, "cam": {"target": [0, 0.86, 0], "yaw": 0, "pitch": 2, "dist": 10, "fh": 1.8},
         "pose": {"shoulderL": [-4, 0, 3], "shoulderR": [-4, 0, -3]}},
  "11": {"w": 300, "h": 640, "yaw": 180, "cam": {"target": [0, 0.86, 0], "yaw": 0, "pitch": 2, "dist": 10, "fh": 1.8}},
  "12": {"w": 300, "h": 640, "cam": {"target": [0, 0.86, 0], "yaw": 0, "pitch": 2, "dist": 10, "fh": 1.8},
         "pose": {**CONTRA, "shoulderR": [8, 0, -42], "elbowR": [-10, 0, 88], "wristR": [0, 0, 10], "head": [0, 0, 4]}},
  "13": {"w": 300, "h": 640, "cam": {"target": [0, 0.86, 0], "yaw": 0, "pitch": 2, "dist": 10, "fh": 1.8},
         "pose": {**CONTRA, "neck": [0, 12, 0], "head": [0, 24, 3]}},
  "15": {**head(), "pose": {"head": [0, -12, 0]}},
  "16": {**head(), "pose": {"head": [0, 12, 0]}},
  "17": {**head(), "pose": {"head": [14, 0, 0]}},
  "18": {**head(), "pose": {"neck": [-6, 8, 0], "head": [-12, 14, 0]}},
}
