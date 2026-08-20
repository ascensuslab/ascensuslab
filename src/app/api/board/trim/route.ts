import { NextRequest, NextResponse } from "next/server";
import { spawn } from "node:child_process";
import { readFile, stat, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { r2Client, R2_BUCKET, R2_PUBLIC } from "@/lib/r2";

// MotionBoard (Phase Z7) — frame-accurate video trim on the server, the same
// ffmpeg command the local tool runs. ffmpeg reads the source DIRECTLY from
// its R2 URL (the https demuxer seeks with range requests, so a 400MB source
// never downloads whole); the small trimmed mp4 lands in uploads/{userId}/
// and the card repoints to it — the original is never touched (undo-safe).
// Vercel: Fluid Compute allows the ~80MB ffmpeg-static binary in the bundle
// (see next.config outputFileTracingIncludes).

export const maxDuration = 120;

const MAX_TRIM_SECONDS = 60; // driving clips are ≤20s; must finish well inside maxDuration
const MAX_OUT_BYTES = 200 * 1024 * 1024; // sanity cap on the re-encoded clip

// Force the demuxer from the file extension — NEVER let ffmpeg auto-probe.
// Auto-probe would honor playlist formats (m3u8/concat) whose entries make
// ffmpeg fetch attacker-chosen URLs server-side (SSRF), even though the input
// itself lives on our storage.
const DEMUXER_BY_EXT: Record<string, string> = {
  mp4: "mov,mp4,m4a,3gp,3g2,mj2",
  mov: "mov,mp4,m4a,3gp,3g2,mj2",
  webm: "matroska,webm",
};

export async function POST(req: NextRequest) {
  let out: string | null = null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const body = (await req.json()) as { url?: string; start?: number; end?: number };
    const publicBase = R2_PUBLIC();
    const url = typeof body.url === "string" ? body.url.trim() : "";
    // Own-storage only: never let this route fetch arbitrary hosts.
    if (!url.startsWith(publicBase + "/") || url.length > 600 || url.includes("..")) {
      return NextResponse.json({ error: "url must be one of your storage files" }, { status: 400 });
    }
    const start = Number(body.start);
    const end = Number(body.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
      return NextResponse.json({ error: "bad trim range" }, { status: 400 });
    }
    const dur = end - start;
    if (dur < 0.05 || dur > MAX_TRIM_SECONDS) {
      return NextResponse.json(
        { error: `trim must be 0.05–${MAX_TRIM_SECONDS} seconds` },
        { status: 400 },
      );
    }
    if (!ffmpegPath) {
      return NextResponse.json({ error: "ffmpeg binary unavailable" }, { status: 501 });
    }
    const ext = (url.split("?")[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();
    const demuxer = DEMUXER_BY_EXT[ext];
    if (!demuxer) {
      return NextResponse.json({ error: "only mp4 / mov / webm can be trimmed" }, { status: 400 });
    }

    out = join(tmpdir(), `trim-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.mp4`);
    // -ss before -i + re-encode = frame-accurate; identical to the local tool.
    const args = [
      "-y",
      "-ss", start.toFixed(3),
      "-f", demuxer,
      "-i", url,
      "-t", dur.toFixed(3),
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "18",
      // dense keyframes (~1s): x264's default GOP (~250 frames) makes every
      // later scrub/seek decode seconds of frames — trimmed clips feed the
      // bulk frame-picker, where seek latency is the whole UX
      "-g", "30",
      "-keyint_min", "30",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-movflags", "+faststart",
      out,
    ];
    const result = await new Promise<{ code: number | null; tail: string; timedOut: boolean }>(
      (resolve, reject) => {
        const p = spawn(ffmpegPath as string, args, { stdio: ["ignore", "ignore", "pipe"] });
        let buf = "";
        let timedOut = false;
        p.stderr.on("data", (d) => {
          buf = (buf + d.toString()).slice(-4000);
        });
        const killer = setTimeout(() => {
          timedOut = true;
          p.kill("SIGKILL");
        }, (maxDuration - 15) * 1000);
        p.on("error", (e) => {
          clearTimeout(killer);
          reject(e);
        });
        p.on("close", (code) => {
          clearTimeout(killer);
          resolve({ code, tail: buf, timedOut });
        });
      },
    );
    if (result.timedOut) {
      return NextResponse.json(
        { error: "trim took too long — try a shorter range or lower-resolution clip" },
        { status: 500 },
      );
    }
    if (result.code !== 0) {
      const lines = result.tail.trim().split("\n");
      return NextResponse.json(
        { error: `ffmpeg failed: ${lines[lines.length - 1] ?? "unknown"}` },
        { status: 500 },
      );
    }

    const info = await stat(out).catch(() => null);
    if (!info || info.size === 0) {
      return NextResponse.json({ error: "ffmpeg produced no output" }, { status: 500 });
    }
    if (info.size > MAX_OUT_BYTES) {
      return NextResponse.json({ error: "trimmed clip too large" }, { status: 500 });
    }
    const bytes = await readFile(out);
    const key = `uploads/${user.id}/trim-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.mp4`;
    await r2Client().send(
      new PutObjectCommand({
        Bucket: R2_BUCKET(),
        Key: key,
        Body: bytes,
        ContentType: "video/mp4",
      }),
    );
    // admin client only pulled in to keep the auth pattern symmetric with the
    // other board routes (no DB write here — the client saves the board doc)
    void createAdminClient;
    return NextResponse.json({ url: `${publicBase}/${key}`, seconds: dur });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    if (out) unlink(out).catch(() => {});
  }
}
