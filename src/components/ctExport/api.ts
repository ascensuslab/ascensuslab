"use client";

// CT2a (2026-12-05, docs/changes/2026-12-05-ct2a-export-ui.md) — "Send to Content Tracker": the calls, the gate's one read
// per page load, and the page-wide bus (a send's answers and a poll's states reach every mark on the page). The transport
// is swappable (`setCtTransport`) for the demo page only; the app always uses fetch.

import { CT_EXPORT_MAX, CT_STATUS_MAX, type CtExportItemResult, type CtStatusItemResult, type CtTarget } from "@/lib/ctExport/model";
import type { NativeExportRequest } from "@/lib/nativeExport/profiles";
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
/** CT7: a file with the character asked for it (an answer for some files of a batch, not all) */
const withCharacter = (t: CtTarget, c: string | null | undefined) => ({ ...plain(t), ...(c ? { character_id: c } : {}) });

/** POST /api/ct-export in batches of 50 — one answer per target, in order (a refused call → each target its error).
 *  CT7: `dry` → POST /api/ct-export/check (the activity log leaves it out); `characterOf` = the character asked per file.
 *  NE1: `nativeExport` is forwarded on non-dry sends so the server runs Native Export before CRM import when enabled. */
export async function postExport(
  targets: readonly CtTarget[],
  o: {
    characterId?: string | null;
    dry?: boolean;
    characterOf?: (labId: string) => string | null | undefined;
    nativeExport?: NativeExportRequest | null;
    /** CT10: re-export done cards not Native Export yet (sent on non-dry sends only, with Native Export on) */
    replace?: boolean;
  } = {},
): Promise<CtExportItemResult[]> {
  const out: CtExportItemResult[] = [];
  for (const c of chunksOf(targets, CT_EXPORT_MAX)) {
    const body = c.map((t) => withCharacter(t, o.characterOf?.(labIdOfSend(t))));
    const a = await call(o.dry ? "/api/ct-export/check" : "/api/ct-export", {
      method: "POST",
      body: {
        items: body,
        ...(o.characterId ? { character_id: o.characterId } : {}),
        ...(!o.dry && o.nativeExport ? { native_export: o.nativeExport } : {}),
        ...(!o.dry && o.replace ? { replace: true } : {}),
      },
    });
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

// ── the gate: GET /api/ct-export/gate (OP5b, CT-5: env + the session, no CRM call), kept for the page load once it is an
// answer — 200 { connected } either way. Anything else (the Lab's 500, a 401, no network) is not kept — not connected for
// now (`final` false), read again at the next need (a new mark on screen, the tab coming back). An older deploy's
// GET /api/ct-export/models answers (200 { models } / 403 not_connected) still read the same. ──
export type CtGate = { ready: boolean; connected: boolean; models: string[]; final?: boolean };
let gate: Promise<CtGate> | null = null;
/** an answer of GET /api/ct-export/gate (or the older /models) → the gate (pure; the golden reads it) */
export function gateOfAnswer(a: CtAnswer): CtGate {
  const d = a.data as { connected?: unknown; models?: unknown } | null;
  if (a.status === 200 && typeof d?.connected === "boolean") return { ready: true, connected: d.connected, models: [], final: true };
  if (a.status === 200 && Array.isArray(d?.models)) return { ready: true, connected: true, models: d.models.filter((m): m is string => typeof m === "string"), final: true };
  const refused = a.status === 403 && (a.data as { error?: unknown } | null)?.error === "not_connected";
  return { ready: true, connected: false, models: [], final: refused };
}
export function readCtGate(): Promise<CtGate> {
  const p = (gate ??= call("/api/ct-export/gate", { method: "GET" }).then((a) => {
    const g = gateOfAnswer(a);
    if (!g.final && gate === p) gate = null;
    return g;
  }));
  return p;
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
