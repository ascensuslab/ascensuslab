// CT1 (2026-12-05, docs/changes/2026-12-05-ct1-export-rules.md) — "Export to Content Tracker": the PURE rules (client-safe,
// no I/O; `npm run ct:golden`). Content made in the Lab goes to the agency's Content Tracker (the CRM) only when it is
// SAVED for a model: one of the account's saved_items pointers names the output and sits in a folder whose top-level
// ancestor is a character's folder (saved_folders.character_id — CF1 "her folder"). Everything else is refused in words.
//   labIdOf / readLabId          `<generation uuid>:<media index>` (index 0 for a single file) — the CRM's key
//   filenameOfUrl / kindOfUrl    what the CRM is told about the file
//   eligibilityOf                the rule above → { ok, characterIds } | { ok: false, reason }
//   modelChoiceOf                the CRM's model for a character: settings.ct_model, else her agency_names as `names`
//   importResultOf / statusOf    the CRM's answers → the route's per-item result
//   read*Body                    the routes' bodies

import { kindOfUrl as studioKindOfUrl } from "@/lib/studio/play";
import { readNativeExportRequest, type NativeExportRequest, type NativeExportSettings } from "@/lib/nativeExport/profiles";

/** at most this many outputs per export call / per status call */
export const CT_EXPORT_MAX = 50;
export const CT_STATUS_MAX = 200;
/** a CT model name as stored in characters.settings.ct_model */
export const CT_MODEL_MAX = 120;

/** why an output can't be exported (the UI offers "save it for her, then send" on not_saved / saved_without_model) */
export type CtReason = "not_saved" | "saved_without_model" | "trashed" | "not_an_output";
/** what went wrong at or around the CRM (or in picking her model) */
export type CtError =
  | "character_ambiguous" // saved in several characters' folders and no character_id sent — `characterIds` lists them
  | "character_mismatch" // the character_id sent is not one this output is saved for — `characterIds` lists those
  | "model_not_found" // the CRM knows no model by her names (or she has none) — `models` = the CRM's list (the picker)
  | "model_ambiguous" // her names match several CRM models — `models` lists them
  | "bad_url" // the file is not on our storage (or the CRM refused the URL)
  | "bad_request"
  | "ct_unreachable" // the CRM (or the CT behind it) did not answer
  | "ct_refused" // the CRM refused our key (401 / 403)
  | "relay_refused" // CT8: the CT refused the CRM's own signature (the CRM's 502 { error: "relay_refused" }) — the agency's fix
  | "ct_error" // any other answer
  // CT7: the Lab's own refusals (the client's reading of a route's HTTP answer — never a CRM answer)
  | "lab_session" // 401: the Lab session ended
  | "lab_refused" // 403: the Lab refused this account (not on the agency gate, deactivated)
  | "lab_error"; // 500 / 503 / no answer from the Lab itself

export type CtState = "queued" | "running" | "done" | "failed";
export type CtKind = "image" | "video";

/** one output as the client names it. `item_id` = a saved agency reel / post (Trending): accepted so the answer can say
 *  "not_an_output" for it (generation_id "" then) */
export type CtTarget = { generation_id: string; media_index: number; item_id?: string; /** CT7: the character asked for THIS file (else the call's) */ character_id?: string };

/** the labId a target is answered under (an agency item: its own id) */
export const labIdOfTarget = (t: CtTarget): string => (t.item_id ? t.item_id : labIdOf(t.generation_id, t.media_index));

/** POST /api/ct-export — one per item, in the items' order */
export type CtExportItemResult = {
  labId: string;
  ok: boolean;
  state?: CtState;
  /** the CRM's model name the file went to */
  model?: string;
  /** the CRM already had this labId (nothing sent twice) */
  already?: boolean;
  fileId?: string;
  error?: CtError;
  reason?: CtReason;
  /** model_not_found / model_ambiguous: the CRM's model names (the picker) */
  models?: string[];
  /** character_ambiguous / character_mismatch: the characters this output is saved for */
  characterIds?: string[];
  /** CT2a: model_not_found / model_ambiguous — the character whose model it is (the picker names her); CT4: a dry pass —
   *  the character it would go for (the question before the send names her) */
  characterId?: string;
  /** CT2a: a dry check (`dry: true`) — the item would go (nothing was sent) */
  dry?: boolean;
  /** CT8: an `already` answer whose state is `done` — where the file opens in the CT (an https URL, ctOpenUrlOf) */
  openUrl?: string;
  /** NE1: on a dry check, the character's saved Native Export settings (null = none saved yet) */
  nativeExport?: NativeExportSettings | null;
};

/** POST /api/ct-export/status — one per item, in the items' order; `state` absent = the CT has never seen it */
export type CtStatusItemResult = {
  labId: string;
  ok: boolean;
  state?: CtState;
  model?: string;
  fileId?: string;
  duplicate?: boolean;
  error?: string;
  /** when the CT took it (an ISO string — the CT may answer a ms number) */
  at?: string;
  /** CT3: who sent it (the CT's own words for the person, ≤ 120 chars) */
  by?: string;
  reason?: "not_an_output";
  /** CT8: where the file opens in the CT — an https URL, on a `done` item only (ctOpenUrlOf) */
  openUrl?: string;
  /** CT10: the card's file is a Native Export one (true), not (false); absent / null = unknown (an older card or CT) */
  nativeExport?: boolean | null;
  /** CT10: the CT's code when replacing the card's file by its Native Export version failed (the card is intact) */
  replaceError?: string;
  /** CT10 (the Lab's own, never the CT's): a `done` card not Native Export yet whose Native Export re-export runs on
   *  the Lab's worker (queued / running) or failed there before reaching the CT — statusOfOutputs fills it */
  nativePending?: "queued" | "running" | "failed";
  /** CT11: the card's current file name in the CT (it renames a replaced file `IMG_XXXX.jpeg`) — trimmed, ≤ 180 chars */
  name?: string;
};

export const CT_REASON_WORDS: Readonly<Record<CtReason, string>> = {
  not_saved: "Not saved yet: save it in her folder first.",
  saved_without_model: "Saved, but not in a character's folder: save it in her folder first.",
  trashed: "In the Trash: restore it first.",
  not_an_output: "Only your own generations can go to the Content Tracker.",
};

export const CT_ERROR_WORDS: Readonly<Record<CtError, string>> = {
  character_ambiguous: "Saved for several characters: pick which one.",
  character_mismatch: "Not saved for that character.",
  model_not_found: "The Content Tracker has no model by her names: pick hers.",
  model_ambiguous: "Her names match several Content Tracker models: pick hers.",
  bad_url: "This file can't be sent.",
  bad_request: "The Content Tracker refused the request.",
  ct_unreachable: "The Content Tracker didn't answer: try again.",
  ct_refused: "The agency's CRM refused the Lab's key.",
  relay_refused: "The agency's relay was refused by the Content Tracker: the agency has to fix it.",
  ct_error: "The Content Tracker failed: try again.",
  lab_session: "Your session ended: sign in again.",
  lab_refused: "This account can't send to the Content Tracker.",
  lab_error: "The Lab hit an error: try again.",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

/** `<generation uuid>:<media index>` — the CRM's key for one output (index 0 for a single file) */
export const labIdOf = (generationId: string, index: number): string => `${generationId.toLowerCase()}:${index}`;

/** a labId → its parts (null when it is not one) */
export function readLabId(v: unknown): CtTarget | null {
  if (typeof v !== "string") return null;
  const m = /^([0-9a-f-]{36}):(\d{1,4})$/i.exec(v);
  if (!m || !isUuid(m[1])) return null;
  return { generation_id: m[1].toLowerCase(), media_index: Number(m[2]) };
}

/** the file's kind, from its extension (the Studio's rule) */
export const kindOfUrl = (url: string): CtKind => studioKindOfUrl(url);

/** CT7: the file's name in the CT — unique and readable, ASCII only:
 *  `lab-<YYYYMMDD of the generation (UTC), when known>-<the generation id's first 8>-<file number from 1>.<ext>`; the ext
 *  is the URL's own (lower-cased, letters / digits, ≤ 5), else mp4 / jpg by kind. ("output_0.png" for every file before.) */
export function filenameOfUrl(url: string, labId: string, createdAt?: string | null): string {
  let path = "";
  try {
    path = new URL(url).pathname;
  } catch {
    path = "";
  }
  const ext = /\.([a-z0-9]{1,5})$/i.exec(path.split("/").pop() ?? "")?.[1]?.toLowerCase() ?? (kindOfUrl(url) === "video" ? "mp4" : "jpg");
  const m = /^([0-9a-f-]+):(\d+)$/i.exec(labId);
  const gen = (m ? m[1] : labId).replace(/[^0-9a-z]/gi, "").slice(0, 8).toLowerCase() || "file";
  const n = m ? Number(m[2]) + 1 : 1;
  const t = createdAt ? Date.parse(createdAt) : NaN;
  const day = Number.isNaN(t) ? "" : `${new Date(t).toISOString().slice(0, 10).replace(/-/g, "")}-`;
  return `lab-${day}${gen}-${n}.${ext}`;
}

// ── eligibility ──

/** one saved_items pointer of the account (either kind: a reel / post — item_id — or an output — generation_id) */
export type CtSaveRow = { folder_id: string; generation_id: string | null; item_id: string | null; media_index: number };
/** one saved_folders row of the account (`system` = 'trash' for the owner's Trash) */
export type CtFolder = { id: string; parent_id: string | null; character_id: string | null; system?: string | null };
/** the generation row the output belongs to — the account's, not archived (null = none of that) */
export type CtOutputRow = { id: string; urls: readonly string[]; trashed: boolean; /** CT7: the generation's created_at (the file's name) */ createdAt?: string | null };

export type CtEligibility = { ok: true; characterIds: string[] } | { ok: false; reason: CtReason };

/** a folder's top-level ancestor (the folder itself at the top); null on a broken or cyclic chain */
export function topFolderOf(folderId: string, byId: ReadonlyMap<string, CtFolder>): CtFolder | null {
  let f = byId.get(folderId) ?? null;
  for (let hops = 0; f && f.parent_id; hops++) {
    if (hops > 16) return null;
    f = byId.get(f.parent_id) ?? null;
  }
  return f;
}

/** THE RULE. An output (generation G, file i) may go to the CT only if it is the account's own (not archived; i is one of
 *  its files) and not in the Trash, and at least one of the account's pointers names it — `generation_id = G` with
 *  `media_index` -1 (the whole row: every pointer to an output is -1, SO1 / PI1) or exactly i — in a folder (never the
 *  system Trash) whose top-level ancestor is a character's folder (`character_id`; with `liveCharacters` given, one of the
 *  account's characters). A pointer naming a reel / post (`item_id`) is never an output. Several characters → all of them
 *  (first seen first), so the caller can ask which. */
export function eligibilityOf(i: {
  target: { generation_id?: string | null; item_id?: string | null; media_index: number };
  row: CtOutputRow | null;
  saves: readonly CtSaveRow[];
  folders: readonly CtFolder[];
  liveCharacters?: ReadonlySet<string>;
}): CtEligibility {
  const g = i.target.generation_id ?? null;
  if (i.target.item_id || !g || !i.row || i.row.id !== g) return { ok: false, reason: "not_an_output" };
  const idx = i.target.media_index;
  if (!Number.isInteger(idx) || idx < 0 || idx >= i.row.urls.length) return { ok: false, reason: "not_an_output" };
  if (i.row.trashed) return { ok: false, reason: "trashed" };
  const byId = new Map(i.folders.map((f) => [f.id, f]));
  const covering = i.saves.filter((s) => s.generation_id === g && !s.item_id && (s.media_index === -1 || s.media_index === idx));
  const inOwnFolders = covering.filter((s) => {
    const f = byId.get(s.folder_id);
    return !!f && !f.system;
  });
  if (!inOwnFolders.length) return { ok: false, reason: "not_saved" };
  const ids: string[] = [];
  for (const s of inOwnFolders) {
    const top = topFolderOf(s.folder_id, byId);
    const c = top && !top.system ? top.character_id : null;
    if (!c || (i.liveCharacters && !i.liveCharacters.has(c)) || ids.includes(c)) continue;
    ids.push(c);
  }
  return ids.length ? { ok: true, characterIds: ids } : { ok: false, reason: "saved_without_model" };
}

/** the character to export for: the one sent when it is among the eligible; else the only one (CT7: a batch's answer
 *  "Isa" never stops a file saved for Anna alone); else an error (several, the one sent not among them → mismatch) */
export function characterChoiceOf(eligible: readonly string[], asked: string | null | undefined): { ok: true; characterId: string } | { ok: false; error: "character_ambiguous" | "character_mismatch" } {
  if (asked && eligible.includes(asked)) return { ok: true, characterId: asked };
  if (eligible.length === 1) return { ok: true, characterId: eligible[0] };
  if (asked) return { ok: false, error: "character_mismatch" };
  return { ok: false, error: "character_ambiguous" };
}

// ── the model ──

/** her stored exact CT model name (characters.settings.ct_model), or null */
export function ctModelOfSettings(settings: unknown): string | null {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return null;
  const v = (settings as Record<string, unknown>).ct_model;
  return typeof v === "string" && v.trim() ? v.trim().slice(0, CT_MODEL_MAX) : null;
}

/** what the CRM's import is told about her model: `model` (her stored ct_model) or `names` (her agency names, trimmed,
 *  case-insensitive repeats dropped); null = neither (nothing to send — the caller answers model_not_found) */
export function modelChoiceOf(c: { settings?: unknown; agency_names?: readonly string[] | null }): { model: string } | { names: string[] } | null {
  const m = ctModelOfSettings(c.settings);
  if (m) return { model: m };
  const seen = new Set<string>();
  const names: string[] = [];
  for (const n of c.agency_names ?? []) {
    const t = typeof n === "string" ? n.trim() : "";
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    names.push(t);
  }
  return names.length ? { names } : null;
}

/** a ct_model the owner picked → the CRM's own spelling from its list (case aside); null = not on the list */
export function ctModelOnList(picked: string, models: readonly string[]): string | null {
  const p = picked.trim().toLowerCase();
  return models.find((m) => m.trim().toLowerCase() === p) ?? null;
}

// ── the CRM's answers ──

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
const STATES: readonly CtState[] = ["queued", "running", "done", "failed"];
/** CT3: a time the CT answered — an ISO string (kept as written) or a ms number (→ ISO); anything else → undefined */
export function ctAtOf(v: unknown): string | undefined {
  if (typeof v === "number" && Number.isFinite(v) && v > 0) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
  }
  const s = typeof v === "string" ? v.trim() : "";
  return s && s.length <= 40 && !Number.isNaN(Date.parse(s)) ? s : undefined;
}
/** CT3: who sent it — trimmed, ≤ 120 chars */
const byOf = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : undefined);
/** CT11: the card's file name in the CT — trimmed, ≤ 180 chars */
const ctNameOf = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, 180) : undefined);
const stateOf = (v: unknown): CtState | undefined => (STATES.includes(v as CtState) ? (v as CtState) : undefined);
/** CT8: a link the CT answered — kept only when it parses as a URL with protocol https: (≤ 2000 chars); else undefined */
export function ctOpenUrlOf(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  if (!s || s.length > 2000) return undefined;
  try {
    const u = new URL(s);
    return u.protocol === "https:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}
/** CT8: the CRM's 502 { error: "relay_refused" } — the CT refused the CRM's own signature (the agency's side) */
export const isRelayRefused = (status: number, data: unknown): boolean => status === 502 && obj(data).error === "relay_refused";
/** CT8: a CRM answer that is not a success, as the status / models calls read it: relay_refused first, then no answer or
 *  5xx → ct_unreachable, 401 / 403 → ct_refused, else ct_error */
export function crmErrorOf(status: number, data: unknown): "relay_refused" | "ct_unreachable" | "ct_refused" | "ct_error" {
  if (isRelayRefused(status, data)) return "relay_refused";
  if (status === 0 || status >= 500) return "ct_unreachable";
  if (status === 401 || status === 403) return "ct_refused";
  return "ct_error";
}
/** CT8: `{action:"models"}` not readable → why: relay_refused, else ct_unreachable (as before) */
export const modelsErrorOf = (status: number, data: unknown): "relay_refused" | "ct_unreachable" => (isRelayRefused(status, data) ? "relay_refused" : "ct_unreachable");

/** a list of names from an answer (strings only, capped) */
export const namesOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 500) : []);

/** `{action:"models"}`'s answer → the names, or null when it isn't one */
export function modelsOfAnswer(status: number, data: unknown): string[] | null {
  const d = obj(data);
  if (status !== 200 || d.ok !== true || !Array.isArray(d.models)) return null;
  return namesOf(d.models);
}

/** `{action:"import"}`'s answer (status + JSON; `status` 0 = no answer at all) → the per-item result */
export function importResultOf(labId: string, status: number, data: unknown): CtExportItemResult {
  const d = obj(data);
  if ((status === 200 || status === 202) && d.ok === true) {
    const state = stateOf(d.state);
    if (state) {
      const openUrl = d.already === true && state === "done" ? ctOpenUrlOf(d.openUrl) : undefined;
      return {
        labId,
        ok: true,
        state,
        ...(str(d.model) ? { model: str(d.model) } : {}),
        ...(d.already === true ? { already: true } : {}),
        ...(str(d.fileId) ? { fileId: str(d.fileId) } : {}),
        ...(openUrl ? { openUrl } : {}),
      };
    }
    return { labId, ok: false, error: "ct_error" };
  }
  const e = typeof d.error === "string" ? d.error : "";
  if (status === 404 && e === "model_not_found") return { labId, ok: false, error: "model_not_found", models: namesOf(d.models) };
  if (status === 409 && e === "model_ambiguous") return { labId, ok: false, error: "model_ambiguous", models: namesOf(d.models) };
  if (status === 400) return { labId, ok: false, error: e === "bad_url" ? "bad_url" : "bad_request" };
  if (isRelayRefused(status, data)) return { labId, ok: false, error: "relay_refused" };
  if (status === 0 || status === 502 || status === 503 || status === 504) return { labId, ok: false, error: "ct_unreachable" };
  if (status === 401 || status === 403) return { labId, ok: false, error: "ct_refused" };
  return { labId, ok: false, error: "ct_error" };
}

/** `{action:"status"}`'s items → one result per labId asked (absent from the answer = never seen: ok, no state) */
export function statusResultsOf(labIds: readonly string[], data: unknown): CtStatusItemResult[] {
  const items = obj(obj(data).items);
  return labIds.map((labId) => {
    const it = obj(items[labId]);
    const state = stateOf(it.state);
    if (!state) return { labId, ok: true };
    return {
      labId,
      ok: true,
      state,
      ...(str(it.model) ? { model: str(it.model) } : {}),
      ...(str(it.fileId) ? { fileId: str(it.fileId) } : {}),
      ...(it.duplicate === true ? { duplicate: true } : {}),
      ...(str(it.error) ? { error: str(it.error)!.slice(0, 300) } : {}),
      ...(ctAtOf(it.at) ? { at: ctAtOf(it.at) } : {}),
      ...(byOf(it.by) ? { by: byOf(it.by) } : {}),
      ...(state === "done" && ctOpenUrlOf(it.openUrl) ? { openUrl: ctOpenUrlOf(it.openUrl) } : {}),
      ...(typeof it.nativeExport === "boolean" ? { nativeExport: it.nativeExport } : {}),
      ...(str(it.replaceError) ? { replaceError: str(it.replaceError)!.slice(0, 120) } : {}),
      ...(ctNameOf(it.name) ? { name: ctNameOf(it.name) } : {}),
    };
  });
}

/** CT10: a CT state the native path's pre-check answers "already" for (nothing enqueued): queued / running, and done —
 *  except, on a `replace` send, a done card that is not Native Export yet (`nativeExport` false or unknown): that one is
 *  re-exported and its file replaced in place */
export function nativeSkipOf(r: Pick<CtStatusItemResult, "state" | "nativeExport">, replace = false): boolean {
  if (r.state === "queued" || r.state === "running") return true;
  if (r.state !== "done") return false;
  return !(replace && r.nativeExport !== true);
}

// ── the routes' bodies ──

function readTargets(v: unknown, max: number): { ok: CtTarget[] } | { error: string } {
  const items = obj(v).items;
  if (!Array.isArray(items) || !items.length) return { error: "Send { items: [{ generation_id, media_index }] }." };
  if (items.length > max) return { error: `At most ${max} items at a time.` };
  const out: CtTarget[] = [];
  for (const it of items) {
    const o = obj(it);
    if (o.generation_id === undefined && typeof o.item_id === "string" && o.item_id.trim() && o.item_id.length <= 200) {
      out.push({ generation_id: "", media_index: -1, item_id: o.item_id.trim() });
      continue;
    }
    const g = o.generation_id;
    const n = o.media_index ?? 0;
    const c = o.character_id;
    if (!isUuid(g) || typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 9999 || (c !== undefined && c !== null && !isUuid(c))) {
      return { error: "Each item is { generation_id: a uuid, media_index: 0, 1, 2 …, character_id?: a uuid }." };
    }
    out.push({ generation_id: g.toLowerCase(), media_index: n, ...(isUuid(c) ? { character_id: c.toLowerCase() } : {}) });
  }
  return { ok: out };
}

/** POST /api/ct-export { items: [{ generation_id, media_index, character_id? }] (1–50), character_id?, dry?, native_export?, replace? } —
 *  CT10: `replace: true` (only with native_export.enabled) re-exports a done card that is not Native Export yet;
 *  `dry: true` (CT2a) checks the rules and her model only: nothing goes to the CRM's import (CT7: the client's dry check is
 *  POST /api/ct-export/check, which the activity log leaves out). An item's own character_id wins over the call's. */
export function readExportBody(
  v: unknown,
): { ok: { items: CtTarget[]; character_id: string | null; dry?: true; native_export?: NativeExportRequest | null; replace?: true } } | { error: string } {
  const t = readTargets(v, CT_EXPORT_MAX);
  if ("error" in t) return t;
  const o = obj(v);
  const c = o.character_id;
  if (c !== undefined && c !== null && !isUuid(c)) return { error: "character_id is one of your characters' ids." };
  const ne = readNativeExportRequest(o.native_export);
  if ("error" in ne) return ne;
  // CT10: `replace` (re-export a card's file with Native Export) only with Native Export on (a dry check ignores it)
  const replace = o.replace === true && o.dry !== true;
  if (replace && ne.ok?.enabled !== true) return { error: "replace needs native_export with enabled: true." };
  return {
    ok: {
      items: t.ok,
      character_id: isUuid(c) ? c.toLowerCase() : null,
      ...(o.dry === true ? { dry: true as const } : {}),
      ...(ne.ok !== null ? { native_export: ne.ok } : {}),
      ...(replace ? { replace: true as const } : {}),
    },
  };
}

/** POST /api/ct-export/status { items: [{ generation_id, media_index }] (1–200) } */
export const readStatusBody = (v: unknown): { ok: CtTarget[] } | { error: string } => readTargets(v, CT_STATUS_MAX);

/** POST /api/ct-export/model { character_id, ct_model: string | null } */
export function readModelBody(v: unknown): { ok: { character_id: string; ct_model: string | null } } | { error: string } {
  const o = obj(v);
  if (!isUuid(o.character_id)) return { error: "character_id is one of your characters' ids." };
  if (o.ct_model === null) return { ok: { character_id: o.character_id.toLowerCase(), ct_model: null } };
  if (typeof o.ct_model !== "string" || !o.ct_model.trim() || o.ct_model.trim().length > CT_MODEL_MAX) {
    return { error: "ct_model is one of the Content Tracker's model names, or null." };
  }
  return { ok: { character_id: o.character_id.toLowerCase(), ct_model: o.ct_model.trim() } };
}
