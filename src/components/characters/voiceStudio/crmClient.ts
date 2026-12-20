"use client";

// CV1 (2026-12-20): the Voice tab's calls to Lab's own /api/crm-voices/* (which carries the CRM key server-side). Every
// call has a browser-side timeout too, so a hung network never leaves a card on "Loading…": it ends as an error with a
// Retry. Answers come back as { ok, status, data } — the tab needs the status and the CRM's `code` (not connected,
// daily limit, unsafe text), not only a message.

export type CrmResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: string; code: string | null; data: Record<string, unknown> | null };

export const CLIENT_TIMEOUTS = { read: 20_000, write: 25_000, transcribe: 70_000, generate: 130_000 } as const;

export async function crmVoices<T>(method: "GET" | "POST", path: string, body?: unknown, timeoutMs: number = CLIENT_TIMEOUTS.read): Promise<CrmResult<T>> {
  let res: Response;
  try {
    res = await fetch(`/api/crm-voices${path}`, {
      method,
      cache: "no-store",
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return { ok: false, status: 0, error: timeout ? "No answer in time. Try again." : "Lab could not be reached. Check your connection and try again.", code: timeout ? "timeout" : "offline", data: null };
  }
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  // the route answers "not connected" 200 { off: true, code } (no red console line): read as not connected
  const off = data?.off === true;
  if (!res.ok || !data || off) {
    const error = typeof data?.error === "string" && data.error ? data.error : `The voice studio request failed (HTTP ${res.status}).`;
    return { ok: false, status: off ? 503 : res.status, error, code: typeof data?.code === "string" ? data.code : off ? "not_connected" : null, data };
  }
  return { ok: true, status: res.status, data: data as T };
}

// ── recording: PCM float (mono) → WAV 16-bit at 16 kHz (the CRM's encodeWav: what its transcribe endpoint reads) ──

export const WAV_RATE = 16_000;

export function encodeWav(chunks: readonly Float32Array[], inputRate: number, targetRate = WAV_RATE): Blob {
  const rate = Math.min(targetRate, inputRate);
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const merged = new Float32Array(total);
  let o = 0;
  for (const c of chunks) {
    merged.set(c, o);
    o += c.length;
  }
  const ratio = inputRate / rate;
  const len = Math.floor(merged.length / ratio);
  const buf = new ArrayBuffer(44 + len * 2);
  const view = new DataView(buf);
  const w = (p: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(p + i, s.charCodeAt(i));
  };
  w(0, "RIFF");
  view.setUint32(4, 36 + len * 2, true);
  w(8, "WAVE");
  w(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  w(36, "data");
  view.setUint32(40, len * 2, true);
  for (let i = 0; i < len; i++) {
    // the window's average: a plain resample, no audible aliasing for a voice
    const a = Math.floor(i * ratio);
    const b = Math.min(merged.length, Math.floor((i + 1) * ratio));
    let s = 0;
    for (let k = a; k < b; k++) s += merged[k];
    const v = Math.max(-1, Math.min(1, s / Math.max(1, b - a)));
    view.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

export const blobBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** Save a file from the CRM's storage: fetched as a blob when the host allows it, else opened in a new tab. */
export async function saveAudio(url: string, name: string): Promise<void> {
  try {
    const res = await fetch(url, { mode: "cors", credentials: "omit" });
    if (!res.ok) throw new Error(String(res.status));
    const href = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 30_000);
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

/** "20 Dec, 10:00" (the CRM's history dates) */
export function whenText(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}
