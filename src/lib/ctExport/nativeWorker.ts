// NE1 (2026-12-05) — Trigger.dev worker executor for Content Tracker Native Export (WORKER-ONLY).
// Kept separate from nativeDispatch.ts so Next.js API routes never trace fs / child_process / engine.ts during build.

import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Upload } from "@aws-sdk/lib-storage";
import { isOwnStorageUrl } from "@/lib/media";
import { IMMUTABLE_CACHE, R2_BUCKET, R2_PUBLIC, r2Client, storableTypeOrThrow } from "@/lib/r2";
import { ctCaller, type CtCaller } from "@/lib/ctExport/crm";
import { importResultOf, type CtKind } from "@/lib/ctExport/model";
import type { CtNativeExportPayload } from "@/lib/ctExport/nativeDispatch";
import { runNativeExport } from "@/lib/nativeExport/engine";

const safeKeySegment = (raw: string, fallback: string): string => raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || fallback;

async function downloadToFile(url: string, destPath: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok || !res.body) {
    throw new Error(`download original failed: HTTP ${res.status}`);
  }
  const nodeStream = Readable.fromWeb(res.body as unknown as import("node:stream/web").ReadableStream);
  await pipeline(nodeStream, fs.createWriteStream(destPath));
}

async function uploadFileToR2(localPath: string, key: string, contentType: string): Promise<{ url: string }> {
  const type = storableTypeOrThrow(contentType, key);
  const upload = new Upload({
    client: r2Client(),
    params: {
      Bucket: R2_BUCKET(),
      Key: key,
      Body: fs.createReadStream(localPath),
      ContentType: type,
      CacheControl: IMMUTABLE_CACHE,
    },
  });
  await upload.done();
  return { url: `${R2_PUBLIC()}/${key}` };
}

function sourceExt(url: string, kind: CtKind): string {
  try {
    const base = new URL(url).pathname.split("/").pop() ?? "";
    const m = /\.([a-z0-9]{1,5})$/i.exec(base);
    if (m) return m[1].toLowerCase();
  } catch {
    // ignore
  }
  return kind === "video" ? "mp4" : "png";
}

export type WorkerProcessResult = {
  labId: string;
  exportedUrl: string;
  filename: string;
  crmState?: string;
  model?: string;
  already?: boolean;
  city: string;
  device: string;
  nonRetryableError?: string;
};

/** Execute one Native Export → R2 upload → CRM import inside the Trigger.dev worker. */
export async function processCtNativeExport(
  payload: CtNativeExportPayload,
  runId: string,
  call: CtCaller = ctCaller(),
  /** NE3: ffmpeg threads for a video (nativeExportThreadsOf the run's machine) */
  opts: { threads?: number } = {},
): Promise<WorkerProcessResult> {
  if (!isOwnStorageUrl(payload.sourceUrl)) {
    return {
      labId: payload.labId,
      exportedUrl: "",
      filename: "",
      city: "",
      device: "",
      nonRetryableError: "Source URL is not on our storage.",
    };
  }

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "ct-ne-"));
  const outDir = path.join(tmpDir, "out");
  const inputPath = path.join(tmpDir, `source.${sourceExt(payload.sourceUrl, payload.kind)}`);

  try {
    await downloadToFile(payload.sourceUrl, inputPath);
    const result = await runNativeExport(inputPath, outDir, payload.kind, payload.settings, Math.random, { threads: opts.threads });

    const safeAccount = safeKeySegment(payload.accountId, "account");
    const safeRun = safeKeySegment(runId, "run");
    const key = `ct-native-exports/${safeAccount}/${safeRun}/${result.filename}`;
    const uploaded = await uploadFileToR2(result.outputPath, key, result.contentType);

    const ans = await call({
      action: "import",
      labId: payload.labId,
      url: uploaded.url,
      kind: payload.kind,
      filename: result.filename,
      ...payload.modelChoice,
      ...(payload.by ? { by: payload.by } : {}),
    });
    const parsed = importResultOf(payload.labId, ans.status, ans.data);
    if (!parsed.ok) {
      if (parsed.error === "ct_unreachable") {
        throw new Error("The Content Tracker didn't answer (retryable).");
      }
      return {
        labId: payload.labId,
        exportedUrl: uploaded.url,
        filename: result.filename,
        city: result.identity.loc.city,
        device: result.identity.device.model,
        nonRetryableError: `Content Tracker refused import (${parsed.error ?? "ct_error"}).`,
      };
    }

    return {
      labId: payload.labId,
      exportedUrl: uploaded.url,
      filename: result.filename,
      crmState: parsed.state,
      model: parsed.model,
      already: parsed.already,
      city: result.identity.loc.city,
      device: result.identity.device.model,
    };
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
