// Runs an external binary (ffmpeg, ffprobe) with a REAL timeout (Lab, 2026-12-05 — VENDORED.md "Lab changes").
// `execFile`'s `timeout` only sends SIGTERM: ffmpeg 6.0 frozen in a deadlock never reads it (the parity bench's line 10
// had to be killed by hand). Here the binary runs in its own process group (POSIX) and, at the deadline, the WHOLE group
// gets SIGKILL (its child processes too) and the promise is rejected at once with a `ProcessTimeoutError` — it never
// waits for the process to agree to die. stdout / stderr are captured up to a cap (never an unbounded buffer).
import { spawn } from "node:child_process";
import { basename } from "node:path";

export class ProcessTimeoutError extends Error {
  constructor(readonly command: string, readonly timeoutMs: number) {
    super(`${command} timed out after ${Math.round(timeoutMs / 100) / 10} s (killed)`);
    this.name = "ProcessTimeoutError";
  }
}

export interface RunResult { code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string }

export interface RunOptions {
  timeoutMs: number;
  /** Bytes kept of each stream (default 64 KB; the rest is read and dropped). */
  maxOutput?: number;
}

/** Spawns `cmd args` and resolves with its exit code and (capped) output, whatever the code — the caller decides what a
 *  non-zero code means. Rejects only when it cannot start, or at the timeout (after SIGKILL of the process group). */
export function runBounded(cmd: string, args: string[], o: RunOptions): Promise<RunResult> {
  const cap = o.maxOutput ?? 65536;
  const group = process.platform !== "win32";
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], detached: group, windowsHide: true });
    let out = "";
    let err = "";
    let settled = false;
    p.stdout?.on("data", (d: Buffer) => { if (out.length < cap) out += d.toString().slice(0, cap - out.length); });
    p.stderr?.on("data", (d: Buffer) => { if (err.length < cap) err += d.toString().slice(0, cap - err.length); });
    const kill = () => {
      try {
        if (group && p.pid) process.kill(-p.pid, "SIGKILL");
        else p.kill("SIGKILL");
      } catch {
        try { p.kill("SIGKILL"); } catch { /* already gone */ }
      }
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      kill();
      p.stdout?.destroy();
      p.stderr?.destroy();
      reject(new ProcessTimeoutError(basename(cmd), o.timeoutMs));
    }, o.timeoutMs);
    p.on("error", (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(e);
    });
    p.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, signal, stdout: out, stderr: err });
    });
  });
}

/** The last non-empty line of a stderr (for an error message; never the whole log). */
export function lastLine(stderr: string): string {
  const lines = stderr.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return (lines[lines.length - 1] ?? "").slice(0, 300);
}
