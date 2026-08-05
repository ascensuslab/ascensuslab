// Direct-upload engine (drop 9's "you can leave the page — uploads continue").
// Module-level like batchEngineCore: the queue lives outside React, pages
// subscribe via useSyncExternalStore, SPA navigation never aborts a PUT.
// (A hard reload still does — that's the browser, not us.)
//
// Flow per file: POST /api/models/upload (presign) → XHR PUT to R2 (progress)
// → optional poster capture for videos → POST /api/models/upload/complete.

export type UploadJob = {
  id: string;
  modelId: string;
  filename: string;
  status: "queued" | "uploading" | "done" | "failed";
  pct: number; // 0..100
  error?: string;
};

type Listener = () => void;

const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime"]);
const MAX_BYTES = 200 * 1024 * 1024;
const CONCURRENCY = 2;

let jobs: UploadJob[] = [];
let snapshot: UploadJob[] = [];
const files = new Map<string, File>();
const xhrs = new Map<string, XMLHttpRequest>();
const listeners = new Set<Listener>();
let running = 0;
let nextId = 1;

function emit() {
  snapshot = jobs.map((j) => ({ ...j }));
  listeners.forEach((l) => l());
}

export function subscribeUploads(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function uploadsSnapshot(): UploadJob[] {
  return snapshot;
}
// SSR snapshot must be referentially stable — a fresh [] per call makes React
// think the store changed every render ("getServerSnapshot should be cached").
const EMPTY: UploadJob[] = [];
export function uploadsServerSnapshot(): UploadJob[] {
  return EMPTY;
}

/** Queue files for a model. Returns per-file rejection reasons (type/size). */
export function enqueueUploads(modelId: string, list: File[]): string[] {
  const rejected: string[] = [];
  for (const f of list) {
    const type = (f.type || "").toLowerCase();
    if (!ALLOWED.has(type)) {
      rejected.push(`${f.name}: JPG, PNG, WEBP, MP4 or MOV only`);
      continue;
    }
    if (f.size <= 0 || f.size > MAX_BYTES) {
      rejected.push(`${f.name}: up to 200 MB each`);
      continue;
    }
    const id = `u${nextId++}`;
    files.set(id, f);
    jobs.push({ id, modelId, filename: f.name, status: "queued", pct: 0 });
  }
  emit();
  pump();
  return rejected;
}

/** Cancel everything still queued/uploading for a model. */
export function cancelUploads(modelId: string) {
  for (const j of jobs) {
    if (j.modelId !== modelId || j.status === "done" || j.status === "failed") continue;
    xhrs.get(j.id)?.abort();
    j.status = "failed";
    j.error = "cancelled";
    files.delete(j.id);
  }
  emit();
}

/** Drop finished/failed rows for a model (called when the panel is dismissed). */
export function clearFinished(modelId: string) {
  jobs = jobs.filter((j) => j.modelId !== modelId || (j.status !== "done" && j.status !== "failed"));
  emit();
}

function pump() {
  while (running < CONCURRENCY) {
    const job = jobs.find((j) => j.status === "queued");
    if (!job) return;
    job.status = "uploading";
    running++;
    emit();
    run(job).finally(() => {
      running--;
      pump();
    });
  }
}

async function run(job: UploadJob) {
  const file = files.get(job.id);
  try {
    if (!file) throw new Error("file lost");
    const presign = await fetch("/api/models/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename: file.name, type: file.type, size: file.size }),
    });
    const p = (await presign.json()) as {
      uploadUrl?: string;
      key?: string;
      posterUploadUrl?: string;
      posterKey?: string;
      error?: string;
    };
    if (!presign.ok || !p.uploadUrl || !p.key) throw new Error(p.error ?? "presign failed");

    await putWithProgress(job, p.uploadUrl, file, file.type);

    // Video poster: best-effort client-side frame grab (canvas). Failure is
    // fine — the tile just lazy-loads without one.
    let posterKey: string | undefined;
    let dims: { width?: number; height?: number } = {};
    if (file.type.startsWith("video/")) {
      try {
        const frame = await captureFrame(file);
        dims = { width: frame.width, height: frame.height };
        if (p.posterUploadUrl && p.posterKey && frame.blob) {
          const put = await fetch(p.posterUploadUrl, {
            method: "PUT",
            headers: { "Content-Type": "image/jpeg" },
            body: frame.blob,
          });
          if (put.ok) posterKey = p.posterKey;
        }
      } catch {}
    } else {
      try {
        dims = await imageDims(file);
      } catch {}
    }

    const done = await fetch("/api/models/upload/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        modelId: job.modelId,
        key: p.key,
        posterKey,
        filename: file.name,
        ...dims,
      }),
    });
    const d = (await done.json()) as { error?: string };
    if (!done.ok) throw new Error(d.error ?? "complete failed");

    job.status = "done";
    job.pct = 100;
  } catch (e) {
    if (job.error !== "cancelled") {
      job.status = "failed";
      job.error = e instanceof Error ? e.message : String(e);
    }
  } finally {
    files.delete(job.id);
    xhrs.delete(job.id);
    emit();
  }
}

function putWithProgress(job: UploadJob, url: string, file: File, type: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhrs.set(job.id, xhr);
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        job.pct = Math.round((e.loaded / e.total) * 100);
        emit();
      }
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`PUT ${xhr.status}`));
    xhr.onerror = () => reject(new Error("network error"));
    xhr.onabort = () => reject(new Error("cancelled"));
    xhr.send(file);
  });
}

function imageDims(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("bad image"));
    };
    img.src = url;
  });
}

function captureFrame(
  file: File,
): Promise<{ blob: Blob | null; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    const fail = () => {
      URL.revokeObjectURL(url);
      reject(new Error("no frame"));
    };
    video.onerror = fail;
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(0.1, video.duration || 0.1);
    };
    video.onseeked = () => {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx || !canvas.width) return fail();
      ctx.drawImage(video, 0, 0);
      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(url);
          resolve({ blob, width: video.videoWidth, height: video.videoHeight });
        },
        "image/jpeg",
        0.82,
      );
    };
    video.src = url;
  });
}
