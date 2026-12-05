"use client";

// CT2a (2026-12-05, docs/changes/2026-12-05-ct2a-export-ui.md) — "Send to Content Tracker": the calls, the gate's one read
// per page load, and the page-wide bus (a send's answers and a poll's states reach every mark on the page). The transport
// is swappable (`setCtTransport`) for the demo page only; the app always uses fetch.

import { CT_EXPORT_MAX, CT_STATUS_MAX, type CtExportItemResult, type CtStatusItemResult, type CtTarget } from "@/lib/ctExport/model";
import { chunksOf, errorOfAnswer, labIdOfSend } from "@/lib/ctExport/ui";

export type CtAnswer = { status: number; data: unknown };
export type CtTransport = (path: string, init: { method: "GET" | "POST"; body?: unknown }) => Promise<CtAnswer>;

const realFetch: CtTransport = async (path, init) => {
  const r = await fetch(path, {
    method: init.method,
    ...(init.body !== undefined ? { body: JSON.stringify(init.body), headers: { "Content-Type": "application/json" } } : {}),
  });
  return { status: r.status, data: await r.json().catch(() => null) };
};
let transport: CtTransport = realFetch;

/** the demo page's fake answers (null = fetch again); resets the gate's read */
export function setCtTransport(t: CtTransport | null) {
  transport = t ?? realFetch;
  gate = null;
}

const call = (path: string, init: { method: "GET" | "POST"; body?: unknown }): Promise<CtAnswer> =>
  transport(path, init).catch(() => ({ status: 0, data: null }));

const plain = (t: CtTarget) => ({ generation_id: t.generation_id, media_index: t.media_index });

/** POST /api/ct-export in batches of 50 — one answer per target, in order (a refused call → each target its error) */
export async function postExport(targets: readonly CtTarget[], o: { characterId?: string | null; dry?: boolean } = {}): Promise<CtExportItemResult[]> {
  const out: CtExportItemResult[] = [];
  for (const c of chunksOf(targets, CT_EXPORT_MAX)) {
    const a = await call("/api/ct-export", { method: "POST", body: { items: c.map(plain), ...(o.characterId ? { character_id: o.characterId } : {}), ...(o.dry ? { dry: true } : {}) } });
    const items = (a.data as { items?: unknown } | null)?.items;
    if (a.status === 200 && Array.isArray(items) && items.length === c.length) out.push(...(items as CtExportItemResult[]));
    else {
      const error = errorOfAnswer(a.status, a.data);
      out.push(...c.map((t) => ({ labId: labIdOfSend(t), ok: false, error })));
    }
  }
  return out;
}

/** POST /api/ct-export/status in batches of 200 — the ones answered (a failed batch: none of its own) */
export async function postStatus(targets: readonly CtTarget[]): Promise<CtStatusItemResult[]> {
  const out: CtStatusItemResult[] = [];
  for (const c of chunksOf(targets, CT_STATUS_MAX)) {
    const a = await call("/api/ct-export/status", { method: "POST", body: { items: c.map(plain) } });
    const items = (a.data as { items?: unknown } | null)?.items;
    if (a.status === 200 && Array.isArray(items)) out.push(...(items as CtStatusItemResult[]));
  }
  return out;
}

/** POST /api/ct-export/model — her CT model, picked once → ok, or the error's code */
export async function postModel(characterId: string, model: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const a = await call("/api/ct-export/model", { method: "POST", body: { character_id: characterId, ct_model: model } });
  if (a.status === 200 && (a.data as { ok?: unknown } | null)?.ok === true) return { ok: true };
  return { ok: false, error: errorOfAnswer(a.status, a.data) };
}

// ── the gate: one GET /api/ct-export/models per page load (a 403 not_connected, or any failure → not connected) ──
export type CtGate = { ready: boolean; connected: boolean; models: string[] };
let gate: Promise<CtGate> | null = null;
export function readCtGate(): Promise<CtGate> {
  gate ??= call("/api/ct-export/models", { method: "GET" }).then((a) => {
    const models = (a.data as { models?: unknown } | null)?.models;
    return a.status === 200 && Array.isArray(models) ? { ready: true, connected: true, models: models.filter((m): m is string => typeof m === "string") } : { ready: true, connected: false, models: [] };
  });
  return gate;
}

// ── the bus: states known anywhere on the page (a send's answers, a poll's) → every useCtStatus; a send → their re-read ──
type StatesFn = (list: readonly CtStatusItemResult[]) => void;
const statesSubs = new Set<StatesFn>();
const sentSubs = new Set<() => void>();
export function onCtStates(fn: StatesFn): () => void {
  statesSubs.add(fn);
  return () => void statesSubs.delete(fn);
}
export const emitCtStates = (list: readonly CtStatusItemResult[]) => list.length && statesSubs.forEach((f) => f(list));
export function onCtSent(fn: () => void): () => void {
  sentSubs.add(fn);
  return () => void sentSubs.delete(fn);
}
export const emitCtSent = () => sentSubs.forEach((f) => f());
