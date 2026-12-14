/**
 * Trigger.dev — the worker host: the task that advances workflow runs with no clock lives here, off Vercel's request
 * lifetime. This file is NOT part of the Next app (no route, never imported by it).
 *
 * Dev:     `npx trigger.dev@latest dev` (or `npm run trigger:dev`) with TRIGGER_SECRET_KEY in the environment.
 * Deploy:  by the GitHub Action (.github/workflows/deploy.yml) on a push to `main` when worker files changed.
 */
import { defineConfig } from "@trigger.dev/sdk";
import { additionalFiles, aptGet, ffmpeg } from "@trigger.dev/build/extensions/core";
import type { BuildExtension } from "@trigger.dev/build";

/** HW1 (2026-12-12): the HappyWan swap's free steps (src/lib/happywan/driver.py — SAM 3's click points and the skeleton
 *  driver; OF1: the skeleton from DWPose on onnxruntime) need MediaPipe 1.3.0 + OpenCV in their own venv, and the three MediaPipe models (the versioned files the
 *  owner's round 3 used, checked by sha256). Built once into the image (root, before the app); the task finds them by
 *  POSE_PYTHON / POSE_MODELS. The Debian Python is bookworm's 3.11 (wheels for cp311 manylinux x86_64). */
const POSE_MODELS = [
  ["pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task", "64437af838a65d18e5ba7a0d39b465540069bc8aae8308de3e318aad31fcbc7b"],
  ["face_landmarker/face_landmarker/float16/1/face_landmarker.task", "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff"],
  ["hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task", "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1"],
] as const;
/** OF1 (2026-12-14, the owner: "dw pose is better we will use dw pose from now on"): the skeleton driver's DWPose model
 *  (IDEA-Research, Apache-2.0), pinned to the Hugging Face commit the owner's Isa compare used, checked by sha256 */
const DWPOSE_MODEL = ["https://huggingface.co/yzd-v/DWPose/resolve/1a7144101628d69ee7a3768d1ee3a094070dc388/dw-ll_ucoco_384.onnx", "724f4ff2439ed61afb86fb8a1951ec39c6220682803b4a8bd4f598cd913b1843"] as const;
function poseLayer(): BuildExtension {
  return {
    name: "pose",
    onBuildComplete(context) {
      if (context.target === "dev") return;
      const models = POSE_MODELS.map(([path, sha]) => {
        const file = `/opt/pose/models/${path.split("/").pop()}`;
        return `curl -fsSL -o ${file} https://storage.googleapis.com/mediapipe-models/${path} && echo "${sha}  ${file}" | sha256sum -c -`;
      }).concat(`curl -fsSL -o /opt/pose/models/dw-ll_ucoco_384.onnx ${DWPOSE_MODEL[0]} && echo "${DWPOSE_MODEL[1]}  /opt/pose/models/dw-ll_ucoco_384.onnx" | sha256sum -c -`).join(" && \\\n  ");
      context.addLayer({
        id: "pose",
        image: {
          instructions: [
            `RUN apt-get update && \\
  apt-get install -y --no-install-recommends python3 python3-venv libegl1 libgles2 libgl1 libglib2.0-0 ca-certificates curl && \\
  apt-get clean && rm -rf /var/lib/apt/lists/* && \\
  python3 -m venv /opt/pose && \\
  /opt/pose/bin/pip install --no-cache-dir mediapipe==1.3.0 opencv-contrib-python==5.1.0.95 numpy==2.4.6 onnxruntime==1.32.0 && \\
  mkdir -p /opt/pose/models && \\
  ${models} && \\
  chmod -R a+rX /opt/pose`,
          ],
        },
        deploy: { env: { POSE_PYTHON: "/opt/pose/bin/python", POSE_MODELS: "/opt/pose/models", HAPPYWAN_DRIVER_PY: "/app/src/lib/happywan/driver.py" }, override: true },
      });
    },
  };
}

export default defineConfig({
  // a copy names its own Trigger.dev project in TRIGGER_PROJECT_REF (read by the CLI at dev / deploy time; docs/BRAND.md)
  project: process.env.TRIGGER_PROJECT_REF ?? "proj_qrsspcmbaidrfrpulkuu",
  dirs: ["./src/trigger"],
  runtime: "node",
  // The ceiling for one run's compute, in seconds. A run that waits on a provider sleeps with `wait.*`
  // (checkpointed, not counted), so it never holds this.
  maxDuration: 3600,
  retries: {
    enabledInDev: false,
    default: {
      maxAttempts: 3,
      minTimeoutInMs: 1000,
      maxTimeoutInMs: 10000,
      factor: 2,
      randomize: true,
    },
  },
  build: {
    // the engine runs ffmpeg (frames for the llm node, the clip measure, the poster at settle, native export) and
    // exiftool (native export image EXIF + Apple MakerNote) and sharp inside the task:
    // ffmpeg + exiftool from the extensions (FFMPEG_PATH / FFPROBE_PATH + /usr/bin/exiftool), sharp + ffmpeg-static external (E5)
    external: ["sharp", "ffmpeg-static"],
    // HW1: + MediaPipe for the HappyWan swap's driver (poseLayer) and its script beside the bundle (/app/src/lib/happywan/)
    extensions: [ffmpeg(), aptGet({ packages: ["libimage-exiftool-perl"] }), poseLayer(), additionalFiles({ files: ["./src/lib/happywan/driver.py"] })],
  },
});
