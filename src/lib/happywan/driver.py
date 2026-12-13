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
#       around it — then her skeleton drawn inside: the body in OpenPose colours, the face as thin white lines (lips,
#       eyes, brows, irises, nose, oval), the hands in orange; only the pose / face / hands that fall inside her mask
#       (so the right person is drawn). Writes `out` (mp4v, the clip's size and fps, no sound: the worker re-encodes it
#       with the clip's audio). Prints {"frames": n}.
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
# Models: $POSE_MODELS (the image's /opt/pose/models), from storage.googleapis.com/mediapipe-models.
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


def driver(clip, mask, out, grow):
    pose = V.PoseLandmarker.create_from_options(V.PoseLandmarkerOptions(base_options=opts("pose_landmarker_heavy.task"), running_mode=V.RunningMode.VIDEO, num_poses=3))
    face = V.FaceLandmarker.create_from_options(V.FaceLandmarkerOptions(base_options=opts("face_landmarker.task"), running_mode=V.RunningMode.VIDEO, num_faces=3))
    hand = V.HandLandmarker.create_from_options(V.HandLandmarkerOptions(base_options=opts("hand_landmarker.task"), running_mode=V.RunningMode.VIDEO, num_hands=4))
    FC = V.FaceLandmarksConnections
    face_sets = [FC.FACE_LANDMARKS_LIPS, FC.FACE_LANDMARKS_LEFT_EYE, FC.FACE_LANDMARKS_RIGHT_EYE, FC.FACE_LANDMARKS_LEFT_EYEBROW, FC.FACE_LANDMARKS_RIGHT_EYEBROW,
                 FC.FACE_LANDMARKS_FACE_OVAL, FC.FACE_LANDMARKS_LEFT_IRIS, FC.FACE_LANDMARKS_RIGHT_IRIS, FC.FACE_LANDMARKS_NOSE]
    hand_lines = V.HandLandmarksConnections.HAND_CONNECTIONS

    cap = cv2.VideoCapture(clip)
    masks = cv2.VideoCapture(mask)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    W = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    H = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    writer = cv2.VideoWriter(out, cv2.VideoWriter_fourcc(*"mp4v"), fps, (W, H))
    close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))
    widen = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * grow + 1, 2 * grow + 1))
    sigma = max(2, grow * 0.6)
    th = max(2, W // 180)
    i = 0
    last = None
    while True:
        ok, fr = cap.read()
        if not ok:
            break
        t = int(i * 1000 / fps)
        i += 1
        img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(fr, cv2.COLOR_BGR2RGB))
        # SAM's mask of this frame; past the mask video's end its last frame holds (round 3: the whole frame)
        okm, mf = masks.read()
        if okm:
            M = cv2.cvtColor(mf, cv2.COLOR_BGR2GRAY) > 127
            if M.shape != (H, W):
                M = cv2.resize(M.astype(np.uint8), (W, H)) > 0
            last = M
        else:
            M = last if last is not None else np.ones((H, W), bool)

        def inside(x, y):
            return 0 <= int(y) < H and 0 <= int(x) < W and M[int(y), int(x)]

        # her area: the mask cleaned, grown a little and feathered, laid dark over the frame
        m8 = M.astype(np.uint8)
        n, lab, st, _ = cv2.connectedComponentsWithStats(m8, 8)
        if n > 1:
            keep = [k for k in range(1, n) if st[k, 4] >= 0.05 * st[1:, 4].max()]
            m8 = np.isin(lab, keep).astype(np.uint8)
        m8 = cv2.morphologyEx(m8, cv2.MORPH_CLOSE, close)
        m8 = cv2.dilate(m8, widen)
        alpha = np.clip(cv2.GaussianBlur(m8.astype(np.float32), (0, 0), sigma) * 1.6, 0, 1)[..., None]
        c = (fr.astype(np.float32) * (1 - alpha)).astype(np.uint8)

        # her body: the pose whose chest or hips are inside her mask
        p = pose.detect_for_video(img, t)
        hers = [L for L in p.pose_landmarks
                if inside((L[11].x + L[12].x) / 2 * W, (L[11].y + L[12].y) / 2 * H + 0.05 * H) or inside((L[23].x + L[24].x) / 2 * W, (L[23].y + L[24].y) / 2 * H)]
        if hers:
            L = hers[0]
            P = {k: (L[k].x * W, L[k].y * H, L[k].visibility) for k in range(33)}
            P["n"] = ((P[11][0] + P[12][0]) / 2, (P[11][1] + P[12][1]) / 2, min(P[11][2], P[12][2]))
            P["h"] = ((P[23][0] + P[24][0]) / 2, (P[23][1] + P[24][1]) / 2, min(P[23][2], P[24][2]))
            for (a, b), col in zip(LIMBS, COLOURS):
                if P[a][2] > 0.4 and P[b][2] > 0.4:
                    cv2.line(c, (int(P[a][0]), int(P[a][1])), (int(P[b][0]), int(P[b][1])), col[::-1], th * 2, cv2.LINE_AA)
            for k, v in P.items():
                if v[2] > 0.4 and k not in NO_DOT:
                    cv2.circle(c, (int(v[0]), int(v[1])), th * 2, (0, 0, 255), -1, cv2.LINE_AA)

        # her face: the one whose nose is inside her mask
        for L in face.detect_for_video(img, t).face_landmarks:
            if not inside(L[1].x * W, L[1].y * H):
                continue
            for S in face_sets:
                for e in S:
                    a, b = L[e.start], L[e.end]
                    cv2.line(c, (int(a.x * W), int(a.y * H)), (int(b.x * W), int(b.y * H)), (255, 255, 255), max(1, th // 2), cv2.LINE_AA)

        # her hands: those whose wrist or middle base is inside her mask
        for L in hand.detect_for_video(img, t).hand_landmarks:
            if not inside(L[0].x * W, L[0].y * H) and not inside(L[9].x * W, L[9].y * H):
                continue
            for e in hand_lines:
                a, b = L[e.start], L[e.end]
                cv2.line(c, (int(a.x * W), int(a.y * H)), (int(b.x * W), int(b.y * H)), (0, 200, 255), th, cv2.LINE_AA)
            for q in L:
                cv2.circle(c, (int(q.x * W), int(q.y * H)), th, (255, 80, 0), -1)
        writer.write(c)
    writer.release()
    if not i:
        raise SystemExit("The clip has no frames.")
    print(json.dumps({"frames": i}))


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
    else:
        raise SystemExit("usage: driver.py points <clip> | driver <clip> <mask> <out> [grow] | face <clip> <depth> <out>")
