// HW1 (2026-12-12): the HappyWan swap's free steps as files — the media node's `points`, `driver` and (HFD1, 2026-12-13)
// `face` ops on the worker. lib/happywan/driver.py runs in the worker image's own Python (trigger.config.ts poseLayer: MediaPipe 1.3.0 +
// OpenCV + the three model files, OF1: onnxruntime + DWPose's model for the skeleton; POSE_PYTHON / POSE_MODELS point at them), on files this task downloaded itself. Its
// last stdout line is its JSON answer; a failure gives its last useful stderr line. SERVER ONLY.
import { spawn } from "node:child_process";

/** the script, copied into the image beside the bundle (trigger.config.ts additionalFiles: /app/src/lib/happywan/) and
 *  the venv's Python — both named by the image's env (poseLayer); a machine without them has no driver step */
const setUp = (): { python: string; script: string } => {
  const python = process.env.POSE_PYTHON?.trim(), script = process.env.HAPPYWAN_DRIVER_PY?.trim();
  if (!python || !script) throw new Error("The skeleton step is not set up on this machine (POSE_PYTHON / HAPPYWAN_DRIVER_PY).");
  return { python, script };
};
/** a 10 s 720×1280 clip took 57 s on one CPU (12-12); a 1080×1920 one ≈ 2.5 min — far under this */
const DRIVER_MS = 12 * 60_000;
const POINTS_MS = 3 * 60_000;

type Out = { json: Record<string, unknown> };

function runPy(args: string[], timeoutMs: number, what: string): Promise<Out> {
  return new Promise((resolve, reject) => {
    // MediaPipe's C++ logs (glog / TFLite) to stderr: quiet them, so a failure's last line is the script's
    const env = { ...process.env, GLOG_minloglevel: "2", TF_CPP_MIN_LOG_LEVEL: "2", PYTHONUNBUFFERED: "1", PYTHONDONTWRITEBYTECODE: "1" };
    let run: { python: string; script: string };
    try {
      run = setUp();
    } catch (e) {
      return reject(e);
    }
    const p = spawn(run.python, ["-I", run.script, ...args], { stdio: ["ignore", "pipe", "pipe"], env });
    let out = "", err = "";
    let timedOut = false;
    p.stdout.on("data", (d) => {
      if (out.length < 65536) out += d.toString();
    });
    p.stderr.on("data", (d) => {
      err = (err + d.toString()).slice(-16384);
    });
    const killer = setTimeout(() => {
      timedOut = true;
      p.kill("SIGKILL");
    }, timeoutMs);
    p.on("error", (e) => {
      clearTimeout(killer);
      reject(new Error(`${what} could not start: ${e.message}`));
    });
    p.on("close", (code) => {
      clearTimeout(killer);
      if (timedOut) return reject(new Error(`${what} took more than ${Math.round(timeoutMs / 60_000)} minutes.`));
      const line = out.trim().split("\n").pop() ?? "";
      if (code === 0) {
        try {
          const json = JSON.parse(line) as Record<string, unknown>;
          if (json && typeof json === "object") return resolve({ json });
        } catch {
          /* falls through */
        }
        return reject(new Error(`${what} gave no answer.`));
      }
      const why = err.trim().split("\n").filter((l) => l.trim() && !/^[IWE]\d{4} |^INFO:|^WARNING:/.test(l)).pop() ?? `exit ${code}`;
      reject(new Error(`${what} failed: ${why.slice(0, 300)}`));
    });
  });
}

/** SAM 3's click points on her in the clip's first frame (MediaPipe pose; [] = no pose found — SAM then gets its words
 *  alone), as SAM 3's point_prompts (label 1 = on her) */
export async function herPoints(clipPath: string): Promise<{ x: number; y: number; label: 1 }[]> {
  const { json } = await runPy(["points", clipPath], POINTS_MS, "Finding her on the first frame");
  const pts = Array.isArray(json.points) ? json.points : [];
  return pts
    .filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && Number.isFinite(n)))
    .map(([x, y]) => ({ x: Math.round(x), y: Math.round(y), label: 1 as const }));
}

/** the driver video (no sound) at `outPath`: her area of `maskPath` darkened, grown by `grow` px with a soft edge, her
 *  skeleton inside, the room around it as it is. Returns the frames written. */
export async function driverVideo(clipPath: string, maskPath: string, outPath: string, grow: number): Promise<number> {
  const g = Math.max(0, Math.min(60, Math.round(grow)));
  const { json } = await runPy(["driver", clipPath, maskPath, outPath, String(g)], DRIVER_MS, "Drawing her skeleton");
  const n = typeof json.frames === "number" ? json.frames : 0;
  if (!(n > 0)) throw new Error("The driver video has no frames.");
  return n;
}

/** HFD1: Motion control's "Depth map + face" driver (no sound) at `outPath`: the fitted depth video with her face marks
 *  from the clip drawn on it (red lips, the open mouth black, green eyelids, brows and pupils; a frame with no face
 *  stays plain depth). Returns the frames written and how many had a face. */
export async function faceMarksVideo(clipPath: string, depthPath: string, outPath: string): Promise<{ frames: number; faces: number }> {
  const { json } = await runPy(["face", clipPath, depthPath, outPath], DRIVER_MS, "Drawing her face marks");
  const frames = typeof json.frames === "number" ? json.frames : 0;
  if (!(frames > 0)) throw new Error("The face-marks video has no frames.");
  return { frames, faces: typeof json.faces === "number" ? json.faces : 0 };
}

/** PC1 (2026-12-14): Pose control's Skeleton map at `outPath` (PNG, the picture's size): her area of `maskPath` (SAM 3's
 *  mask, white = her) dark, grown by `grow` px with a soft edge, her DWPose skeleton inside, the room as it is — the
 *  driver's look on one picture. Both files are PNGs this task wrote itself (sharp decoded them first). Returns the
 *  body points DWPose saw (0 = none: the dark area alone). */
export async function skeletonPicture(picturePath: string, maskPath: string, outPath: string, grow: number, basePath?: string | null): Promise<{ found: number; width: number; height: number }> {
  const g = Math.max(0, Math.min(60, Math.round(grow)));
  // PC4/PC5: `basePath` = the depth map: her area of it is blurred and the skeleton drawn on that, nothing darkened
  const { json } = await runPy(["still", picturePath, maskPath, outPath, String(g), ...(basePath ? [basePath] : [])], POINTS_MS, "Drawing her skeleton");
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return { found: n(json.found), width: n(json.width), height: n(json.height) };
}

