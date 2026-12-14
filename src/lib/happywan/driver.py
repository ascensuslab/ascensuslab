# HW1 (2026-12-12): the HappyWan swap engine's free steps on the worker — the round-3 recipe the owner approved
# (/mnt/project-files/happywan-test/scripts/: points.py + skel5.py, the same numbers), written out readably. MediaPipe
# Tasks 1.3.0 (pose heavy · face · hands) + OpenCV, in the worker image's own venv (trigger.config.ts poseLayer).
#
#   python driver.py points <clip>
#       MediaPipe pose (heavy, IMAGE mode, one pose) on the clip's first frame → SAM 3's click points on her: the nose,
#       both shoulders, both hips (each only when visibility > 0.6 and inside the frame) and a chest point (the shoulders'
#       middle, 0.06·H lower). Prints {"width", "height", "points": [[x, y], …]} (pixels of the clip); no pose = [].
#
#   python driver.py driver <clip> <mask> <out> [grow]
#       The driver video HappyWan follows. Per frame: SAM 3's mask of her (white = her) cleaned (components ≥ 5 % of the
#       largest kept, closed with a 31 px ellipse), grown by `grow` px (10: the owner's "only ~10 px") and feathered
#       (Gaussian σ = max(2, 0.6·grow), × 1.6, clipped) — her area goes dark with a soft edge, the real room stays
#       around it — then her skeleton drawn inside: the body in OpenPose colours, the face as thin white lines (jaw,
#       brows, nose, eyes, lips), the hands in orange. OF1 (2026-12-14, the owner: "dw pose is better we will use dw pose
#       from now on"): her points come from DWPose on her box in the mask (so only she is drawn), steadied over time with
#       a One Euro filter (body hardest, face least) — MediaPipe lost her arms and jumped. Writes `out` (mp4v, the clip's
#       size and fps, no sound: the worker re-encodes it with the clip's audio). Prints {"frames": n, "found": n}.
#
#   python driver.py face <clip> <depth> <out>
#       HFD1 (2026-12-13): Motion control's "Depth map + face" driver — the HappyWan test thread's depth + face recipe
#       (/mnt/project-files/happywan-test/depth-face/scripts/facedrv.py, the owner's "pretty good" 12-12). `depth` is the
#       depth video already fitted to the clip (its size, 30 fps). Per depth frame, the clip's frame at that moment goes
#       through MediaPipe's face landmarker (VIDEO mode, the largest face) and only sparse marks are drawn on the depth
#       frame: the lips' outer and inner lines in red, the inside of an open mouth filled black (a real mouth opening is
#       "far" in depth), the eyelids and brows as green lines and the pupils as green dots — no face outline, no nose, no
#       mesh, so the reel girl's face shape never carries over. A frame with no face stays plain depth. Line widths follow
#       the mouth's width. Writes `out` (mp4v, the depth video's size and fps, no sound). Prints {"frames", "faces"}.
#
#   python driver.py still <picture> <mask> <out.png> [grow] [base]
#       Pose control's Skeleton (2026-12-14, the owner: Character swap "like motion control" with Skeleton · Previs · Depth
#       map): the driver's look on one picture. SAM 3's image mask of her, cleaned the same way, DWPose on her box, her
#       area dark (grown `grow` px, feathered), her skeleton inside (body, face lines, hands), the room around it. Writes
#       a PNG at the picture's size. Prints {"width", "height", "found", "face", "hands"} (points seen per part).
#       PC4 (the owner, 12-14: "instead of skeleton we will use depthmap blurr + skeleton", "blurred depthmap just as
#       before + skeleton"): with `base` (the picture's depth map), her area of the depth map is blurred (SAM 3's mask
#       grown BLUR_GROW of the long side, a Gaussian blur of BLUR_SIGMA, feathered BLUR_FEATHER) and the skeleton is
#       drawn on that, at the picture's size; nothing is darkened; DWPose still reads the picture. PC5 (the owner, 12-14:
#       "why is it so dark? It's supposed to be just a depth map and blurred … remove the black thing"): the map was Room
#       only's (her place FILLED from the room, near-black where the room behind her is far); now her own depth stays,
#       only blurred.
#
# Models: $POSE_MODELS (the image's /opt/pose/models): MediaPipe's from storage.googleapis.com/mediapipe-models, DWPose's
# from huggingface.co/yzd-v/DWPose (onnxruntime runs it).
import json
import os
import sys

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mpt
from mediapipe.tasks.python import vision as V

MODELS = os.environ.get("POSE_MODELS", "/opt/pose/models")


def opts(name):
    return mpt.BaseOptions(model_asset_path=os.path.join(MODELS, name))


def points(clip):
    pose = V.PoseLandmarker.create_from_options(V.PoseLandmarkerOptions(base_options=opts("pose_landmarker_heavy.task")))
    cap = cv2.VideoCapture(clip)
    ok, fr = cap.read()
    if not ok:
        raise SystemExit("The clip's first frame could not be read.")
    H, W = fr.shape[:2]
    found = pose.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(fr, cv2.COLOR_BGR2RGB))).pose_landmarks
    pts = []
    if found:
        L = found[0]
        pts = [(int(L[i].x * W), int(L[i].y * H)) for i in (0, 11, 12, 23, 24) if L[i].visibility > 0.6 and 0 < L[i].x < 1 and 0 < L[i].y < 1]
        cx = int((L[11].x + L[12].x) / 2 * W)
        cy = int(((L[11].y + L[12].y) / 2 + 0.06) * H)
        if 0 < cx < W and 0 < cy < H:
            pts.append((cx, cy))
    print(json.dumps({"width": W, "height": H, "points": [[x, y] for x, y in pts]}))


# OpenPose-style body: "n" = the neck (the shoulders' middle), "h" = the hips' middle
LIMBS = [("n", 0), ("n", 11), ("n", 12), (11, 13), (13, 15), (12, 14), (14, 16), ("n", "h"), ("h", 23), ("h", 24), (23, 25), (25, 27),
         (24, 26), (26, 28), (27, 31), (28, 32), (0, 2), (0, 5), (2, 7), (5, 8)]
COLOURS = [(255, 0, 0), (255, 85, 0), (255, 170, 0), (255, 255, 0), (170, 255, 0), (85, 255, 0), (0, 255, 0), (0, 255, 85), (0, 255, 170),
           (0, 255, 255), (0, 170, 255), (0, 85, 255), (0, 0, 255), (85, 0, 255), (170, 0, 255), (255, 0, 255), (255, 0, 170), (255, 0, 85),
           (200, 200, 200), (200, 200, 200)]
NO_DOT = (1, 3, 4, 6, 9, 10, 17, 18, 19, 20, 21, 22, 29, 30)


# DWPose (the owner 12-14 05:39Z: "dw pose is better we will use dw pose from now on"): IDEA-Research's whole-body model
# (dw-ll_ucoco_384.onnx, Apache-2.0, 133 points: body 0-16, feet 17-22, face 23-90, hands 91-132) on onnxruntime, top-down
# on her box from SAM 3's mask (no person detector: the mask already says where she is). Its pre/post-processing is
# RTMPose's (OpenMMLab, Apache-2.0): the box padded 1.25 and fitted to 288 x 384, ImageNet mean/std on RGB, SimCC decoded
# at a split ratio of 2.
DW_SIZE = (288, 384)
DW_MEAN = np.array([123.675, 116.28, 103.53], np.float32)
DW_STD = np.array([58.395, 57.12, 57.375], np.float32)
DW_MIN = 0.3
# MediaPipe's body ids (LIMBS above) from DWPose's COCO ids, so her skeleton is drawn as round 3's was
DW_BODY = {0: 0, 2: 1, 5: 2, 7: 3, 8: 4, 11: 5, 12: 6, 13: 7, 14: 8, 15: 9, 16: 10, 23: 11, 24: 12, 25: 13, 26: 14, 27: 15, 28: 16, 31: 17, 32: 20}
DW_HANDS = (91, 112)
HAND_LINES = [(0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (5, 6), (6, 7), (7, 8), (5, 9), (9, 10), (10, 11), (11, 12), (9, 13), (13, 14), (14, 15), (15, 16), (13, 17), (0, 17), (17, 18), (18, 19), (19, 20)]
# the face's 68 points (dlib order): jaw, brows, nose, eyes and lips as thin lines
FACE_LINES = [list(range(0, 17)), list(range(17, 22)), list(range(22, 27)), list(range(27, 31)), list(range(31, 36)),
              list(range(36, 42)) + [36], list(range(42, 48)) + [42], list(range(48, 60)) + [48], list(range(60, 68)) + [60]]


def cpus():
    """the CPUs this machine may use (the container's quota, else its CPUs): onnxruntime's threads"""
    try:
        quota, period = open("/sys/fs/cgroup/cpu.max").read().split()[:2]
        if quota != "max":
            return max(1, int(int(quota) / int(period)))
    except (OSError, ValueError):
        pass
    try:
        return max(1, len(os.sched_getaffinity(0)))
    except AttributeError:
        return os.cpu_count() or 1


def dw_session():
    import onnxruntime as ort
    so = ort.SessionOptions()
    so.intra_op_num_threads = cpus()
    return ort.InferenceSession(os.path.join(MODELS, "dw-ll_ucoco_384.onnx"), so, providers=["CPUExecutionProvider"])


def dw_pose(sess, rgb, box):
    """her 133 points (x, y in the frame) and their scores, from her box (x, y, w, h)"""
    x, y, w, h = box
    center = np.array([x + w / 2, y + h / 2], np.float32)
    sw, sh = w * 1.25, h * 1.25
    aspect = DW_SIZE[0] / DW_SIZE[1]
    sw, sh = (sw, sw / aspect) if sw > sh * aspect else (sh * aspect, sh)
    # the box (its centre and size) → the model's 288 x 384, upright
    src = np.array([center, center + [0, -sw / 2], center + [sw / 2, -sw / 2]], np.float32)
    dst = np.array([[DW_SIZE[0] / 2, DW_SIZE[1] / 2], [DW_SIZE[0] / 2, DW_SIZE[1] / 2 - DW_SIZE[0] / 2], [DW_SIZE[0], DW_SIZE[1] / 2 - DW_SIZE[0] / 2]], np.float32)
    crop = cv2.warpAffine(rgb, cv2.getAffineTransform(src, dst), DW_SIZE, flags=cv2.INTER_LINEAR)
    blob = ((crop.astype(np.float32) - DW_MEAN) / DW_STD).transpose(2, 0, 1)[None]
    sx, sy = sess.run(None, {sess.get_inputs()[0].name: blob})
    xs, ys = sx[0].argmax(1), sy[0].argmax(1)
    score = np.minimum(sx[0].max(1), sy[0].max(1))
    pts = np.stack([xs, ys], 1).astype(np.float32) / 2.0
    return pts / np.array(DW_SIZE, np.float32) * np.array([sw, sh], np.float32) + center - np.array([sw, sh], np.float32) / 2, score


def one_euro(pts, ok, fps, min_cut, beta=0.05, d_cut=1.0):
    """each point steadied over time (One Euro filter: slow moves smoothed hard, fast moves followed); a point not seen
    starts again fresh when it comes back"""
    out = pts.copy()
    a = lambda cut: 1.0 / (1.0 + fps / (2 * np.pi * cut))
    for k in range(pts.shape[1]):
        prev = None
        dx = np.zeros(2, np.float32)
        for t in range(pts.shape[0]):
            if not ok[t, k]:
                prev = None
                continue
            if prev is None:
                prev, dx = pts[t, k].copy(), np.zeros(2, np.float32)
                continue
            dx = dx + a(d_cut) * ((pts[t, k] - prev) * fps - dx)
            prev = prev + a(min_cut + beta * np.abs(dx)) * (pts[t, k] - prev)
            out[t, k] = prev
    return out


def driver(clip, mask, out, grow):
    sess = dw_session()
    close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))
    widen = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * grow + 1, 2 * grow + 1))
    sigma = max(2, grow * 0.6)

    def frames():
        """each frame with SAM's mask of her, cleaned (past the mask video's end its last frame holds; none = the whole frame)"""
        cap, masks, last = cv2.VideoCapture(clip), cv2.VideoCapture(mask), None
        while True:
            ok, fr = cap.read()
            if not ok:
                return
            H, W = fr.shape[:2]
            okm, mf = masks.read()
            if okm:
                M = cv2.cvtColor(mf, cv2.COLOR_BGR2GRAY) > 127
                if M.shape != (H, W):
                    M = cv2.resize(M.astype(np.uint8), (W, H)) > 0
                last = M
            else:
                M = last if last is not None else np.ones((H, W), bool)
            yield fr, clean_mask(M, close)

    # 1 · her points on every frame, from her box in the mask
    cap = cv2.VideoCapture(clip)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    W, H = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    cap.release()
    P, S = [], []
    for fr, m8 in frames():
        box = cv2.boundingRect(m8)
        if box[2] > 4 and box[3] > 4:
            pts, sc = dw_pose(sess, cv2.cvtColor(fr, cv2.COLOR_BGR2RGB), box)
        else:
            pts, sc = np.zeros((133, 2), np.float32), np.zeros(133, np.float32)
        P.append(pts)
        S.append(sc)
    if not P:
        raise SystemExit("The clip has no frames.")
    P, S = np.array(P), np.array(S)
    seen = S > DW_MIN
    # 2 · steadied: the body hardest, the hands less, the face least (her mouth keeps up with the speech)
    Q = P.copy()
    for idx, cut in ((list(range(0, 23)), 1.0), (list(range(91, 133)), 2.0), (list(range(23, 91)), 6.0)):
        Q[:, idx] = one_euro(P[:, idx], seen[:, idx], fps, cut)

    # 3 · drawn: her area dark over the real room, her skeleton inside it (round 3's colours and widths)
    writer = cv2.VideoWriter(out, cv2.VideoWriter_fourcc(*"mp4v"), fps, (W, H))
    for t, (fr, m8) in enumerate(frames()):
        writer.write(draw_her(fr, m8, Q[t], seen[t], widen, sigma, max(2, W // 180)))
    writer.release()
    print(json.dumps({"frames": len(P), "found": int((S[:, :17].max(1) > DW_MIN).sum())}))


def clean_mask(M, close):
    """SAM 3's mask of her (bool) cleaned: components ≥ 5 % of the largest kept, closed with `close` (uint8 0/1)"""
    m8 = M.astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m8, 8)
    if n > 1:
        keep = [k for k in range(1, n) if st[k, 4] >= 0.05 * st[1:, 4].max()]
        m8 = np.isin(lab, keep).astype(np.uint8)
    return cv2.morphologyEx(m8, cv2.MORPH_CLOSE, close)


def draw_her(fr, m8, q, ok, widen, sigma, th, dark=True):
    """her area dark over the real room (grown, feathered), her skeleton inside it (round 3's colours and widths): the body
    in OpenPose colours, the face as thin white lines, the hands in orange. `dark` False (PC4): the skeleton on `fr` as
    it is (the blurred depth map)"""
    if dark:
        alpha = np.clip(cv2.GaussianBlur(cv2.dilate(m8, widen).astype(np.float32), (0, 0), sigma) * 1.6, 0, 1)[..., None]
        c = (fr.astype(np.float32) * (1 - alpha)).astype(np.uint8)
    else:
        c = fr.copy()
    B = {mp_id: (q[dw][0], q[dw][1], ok[dw]) for mp_id, dw in DW_BODY.items()}
    B["n"] = ((q[5][0] + q[6][0]) / 2, (q[5][1] + q[6][1]) / 2, ok[5] and ok[6])
    B["h"] = ((q[11][0] + q[12][0]) / 2, (q[11][1] + q[12][1]) / 2, ok[11] and ok[12])
    for (a, b), col in zip(LIMBS, COLOURS):
        if B[a][2] and B[b][2]:
            cv2.line(c, (int(B[a][0]), int(B[a][1])), (int(B[b][0]), int(B[b][1])), col[::-1], th * 2, cv2.LINE_AA)
    for k, v in B.items():
        if v[2] and k not in NO_DOT:
            cv2.circle(c, (int(v[0]), int(v[1])), th * 2, (0, 0, 255), -1, cv2.LINE_AA)
    for line in FACE_LINES:
        for a, b in zip(line, line[1:]):
            if ok[23 + a] and ok[23 + b]:
                cv2.line(c, (int(q[23 + a][0]), int(q[23 + a][1])), (int(q[23 + b][0]), int(q[23 + b][1])), (255, 255, 255), max(1, th // 2), cv2.LINE_AA)
    for base in DW_HANDS:
        for a, b in HAND_LINES:
            if ok[base + a] and ok[base + b]:
                cv2.line(c, (int(q[base + a][0]), int(q[base + a][1])), (int(q[base + b][0]), int(q[base + b][1])), (0, 200, 255), th, cv2.LINE_AA)
        for k in range(21):
            if ok[base + k]:
                cv2.circle(c, (int(q[base + k][0]), int(q[base + k][1])), th, (255, 80, 0), -1)
    return c


# PC5: her area on the depth map — grown, blurred, feathered — as shares of the long side
BLUR_GROW, BLUR_SIGMA, BLUR_FEATHER = 0.025, 0.03, 0.01


def blur_her(d, m8):
    """PC5: the depth map `d` (BGR) with her area (`m8`, 0/1) blurred: grown BLUR_GROW, a Gaussian of BLUR_SIGMA (done at a
    quarter size), blended in over a BLUR_FEATHER edge; the rest of the map as it is"""
    H, W = d.shape[:2]
    L, s = max(W, H), 4
    w, h = max(1, W // s), max(1, H // s)
    g = max(1, int(BLUR_GROW * L))
    grown = cv2.dilate(m8.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * g + 1, 2 * g + 1)))
    blurred = cv2.resize(cv2.GaussianBlur(cv2.resize(d, (w, h), interpolation=cv2.INTER_AREA), (0, 0), BLUR_SIGMA * L / s), (W, H), interpolation=cv2.INTER_LINEAR)
    a = np.clip(cv2.resize(cv2.GaussianBlur(cv2.resize(grown.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA), (0, 0), BLUR_FEATHER * L / s), (W, H), interpolation=cv2.INTER_LINEAR), 0, 1)[..., None]
    return (d.astype(np.float32) * (1 - a) + blurred.astype(np.float32) * a).astype(np.uint8)


def still(picture, mask, out, grow, base=None):
    """Pose control's Skeleton (2026-12-14): the video driver's look on one picture — SAM 3's mask of her cleaned, DWPose
    on her box in it, her area dark (grown `grow` px, feathered), her skeleton inside, the room around it. PNG at the
    picture's size. PC4/PC5: with `base` (the depth map), her area of it blurred and the skeleton drawn on that, nothing
    darkened."""
    fr = cv2.imread(picture, cv2.IMREAD_COLOR)
    if fr is None:
        raise SystemExit("The picture could not be read.")
    H, W = fr.shape[:2]
    mk = cv2.imread(mask, cv2.IMREAD_GRAYSCALE)
    M = np.ones((H, W), bool) if mk is None else (cv2.resize(mk, (W, H)) if mk.shape != (H, W) else mk) > 127
    m8 = clean_mask(M, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)))
    box = cv2.boundingRect(m8)
    if box[2] > 4 and box[3] > 4:
        q, sc = dw_pose(dw_session(), cv2.cvtColor(fr, cv2.COLOR_BGR2RGB), box)
    else:
        q, sc = np.zeros((133, 2), np.float32), np.zeros(133, np.float32)
    widen = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * grow + 1, 2 * grow + 1))
    canvas = fr
    if base:
        b = cv2.imread(base, cv2.IMREAD_COLOR)
        if b is None:
            raise SystemExit("The depth map could not be read.")
        canvas = blur_her(cv2.resize(b, (W, H), interpolation=cv2.INTER_LINEAR) if b.shape[:2] != (H, W) else b, m8)
    if not cv2.imwrite(out, draw_her(canvas, m8, q, sc > DW_MIN, widen, max(2, grow * 0.6), max(2, W // 180), dark=not base)):
        raise SystemExit("The skeleton picture could not be written.")
    print(json.dumps({"width": W, "height": H, "found": int((sc[:17] > DW_MIN).sum()), "face": int((sc[23:91] > DW_MIN).sum()), "hands": int((sc[91:133] > DW_MIN).sum())}))


# the lips' rings (MediaPipe face mesh ids, in order around)
LIPS_OUT = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185]
LIPS_IN = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191]
IRIS = (468, 473)
RED, GREEN, BLACK = (0, 0, 255), (0, 255, 0), (0, 0, 0)


def face_marks(clip, depth, out):
    face = V.FaceLandmarker.create_from_options(V.FaceLandmarkerOptions(base_options=opts("face_landmarker.task"), running_mode=V.RunningMode.VIDEO, num_faces=3))
    FC = V.FaceLandmarksConnections
    eyes = list(FC.FACE_LANDMARKS_LEFT_EYE) + list(FC.FACE_LANDMARKS_RIGHT_EYE) + list(FC.FACE_LANDMARKS_LEFT_EYEBROW) + list(FC.FACE_LANDMARKS_RIGHT_EYEBROW)
    cap = cv2.VideoCapture(clip)
    dep = cv2.VideoCapture(depth)
    cfps = cap.get(cv2.CAP_PROP_FPS) or 30
    dfps = dep.get(cv2.CAP_PROP_FPS) or 30
    W = int(dep.get(cv2.CAP_PROP_FRAME_WIDTH))
    H = int(dep.get(cv2.CAP_PROP_FRAME_HEIGHT))
    writer = cv2.VideoWriter(out, cv2.VideoWriter_fourcc(*"mp4v"), dfps, (W, H))
    i = 0
    faces = 0
    j = -1  # the clip frame held (its index)
    fr = None
    while True:
        ok, d = dep.read()
        if not ok:
            break
        t = i / dfps
        # the clip's frame at this moment: read on while the next clip frame starts at or before t
        while fr is None or (j + 1) / cfps <= t + 1e-6:
            okc, nxt = cap.read()
            if not okc:
                break
            fr, j = nxt, j + 1
        if fr is not None:
            if fr.shape[:2] != (H, W):
                fr = cv2.resize(fr, (W, H))
            img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(fr, cv2.COLOR_BGR2RGB))
            found = face.detect_for_video(img, int(i * 1000 / dfps)).face_landmarks
            if found:
                faces += 1
                L = max(found, key=lambda F: max(q.x for q in F) - min(q.x for q in F))

                def P(k):
                    return (int(L[k].x * W), int(L[k].y * H))

                xs = [L[k].x * W for k in LIPS_OUT]
                th = max(2, int(round((max(xs) - min(xs)) / 22)))
                inner = np.array([P(k) for k in LIPS_IN], np.int32)
                cv2.fillPoly(d, [inner], BLACK, cv2.LINE_AA)
                cv2.polylines(d, [np.array([P(k) for k in LIPS_OUT], np.int32)], True, RED, th, cv2.LINE_AA)
                cv2.polylines(d, [inner], True, RED, max(1, th - 1), cv2.LINE_AA)
                for e in eyes:
                    cv2.line(d, P(e.start), P(e.end), GREEN, max(1, th - 1), cv2.LINE_AA)
                if len(L) > max(IRIS):
                    for k in IRIS:
                        cv2.circle(d, P(k), max(2, th), GREEN, -1, cv2.LINE_AA)
        writer.write(d)
        i += 1
    writer.release()
    if not i:
        raise SystemExit("The depth map has no frames.")
    print(json.dumps({"frames": i, "faces": faces}))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "points" and len(sys.argv) == 3:
        points(sys.argv[2])
    elif cmd == "driver" and len(sys.argv) in (5, 6):
        driver(sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5]) if len(sys.argv) == 6 else 10)
    elif cmd == "face" and len(sys.argv) == 5:
        face_marks(sys.argv[2], sys.argv[3], sys.argv[4])
    elif cmd == "still" and len(sys.argv) in (5, 6, 7):
        still(sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5]) if len(sys.argv) >= 6 else 10, sys.argv[6] if len(sys.argv) == 7 else None)
    else:
        raise SystemExit("usage: driver.py points <clip> | driver <clip> <mask> <out> [grow] | face <clip> <depth> <out> | still <picture> <mask> <out.png> [grow] [base]")
