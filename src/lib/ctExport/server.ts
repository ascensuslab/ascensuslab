// CT1 (2026-12-05) — Export to Content Tracker, the server side. SERVER-ONLY. The routes (src/app/api/ct-export/**) call
// these with the ACCOUNT's id (every read scoped to it, as the Saved routes do) and a CRM caller (crm.ts). The database is
// an interface (CtDb) so scripts/ct-export-golden.mts runs every rule in memory; dbCt(admin) is the real one. Reads only,
// except setCtModel (characters.settings.ct_model — merged into the stored object, nothing else touched).
// The gate (ctAllowed): the same as the Trending Hub's agency feed — the agency's API configured on this deploy
// (TRENDING_API_URL + TRENDING_API_KEY, trending/source.ts getSource) — and, as for the agency's voices
// (api/trending/voices), never a client account (@clients.ascensuslab.com / the brand's client domain). CT7c: + the
// account allow-list (CT_EXPORT_ACCOUNT_IDS, ctAccountGate); OP5b: it fails closed (unset = nobody), `*` opens it.

import type { SupabaseClient } from "@supabase/supabase-js";
import { parallel } from "@/lib/parallel";
import { isOwnStorageUrl } from "@/lib/media";
import { HUB_CLIENT_EMAIL_DOMAIN, isClientEmail } from "@/lib/trending/hubAuto";
import { ctConfigured, type CtCaller } from "@/lib/ctExport/crm";
import type { EnqueueNativeExportFn, PendingNativeStatusFn } from "@/lib/ctExport/nativeDispatch";
import { syncReportOf, type CtFailureReport } from "@/lib/ctExport/report";
import {
  nativeExportOfSettings,
  normalizeNativeExportSettings,
  type NativeExportRequest,
  type NativeExportSettings,
} from "@/lib/nativeExport/profiles";
import {
  characterChoiceOf,
  crmErrorOf,
  ctModelOnList,
  eligibilityOf,
  filenameOfUrl,
  importResultOf,
  kindOfUrl,
  labIdOf,
  labIdOfTarget,
  modelChoiceOf,
  modelsErrorOf,
  modelsOfAnswer,
  nativeSkipOf,
  statusResultsOf,
  type CtExportItemResult,
  type CtFolder,
  type CtOutputRow,
  type CtSaveRow,
  type CtStatusItemResult,
  type CtTarget,
} from "@/lib/ctExport/model";

/** the account's character as the export reads it */
export type CtCharacter = { id: string; settings: unknown; agency_names: string[] | null };

export interface CtDb {
  /** the account's generation rows among the ids (archived ones left out) */
  outputs(accountId: string, ids: readonly string[]): Promise<CtOutputRow[]>;
  /** the account's saved_items pointers naming these generations */
  saves(accountId: string, generationIds: readonly string[]): Promise<CtSaveRow[]>;
  /** every saved_folders row of the account (the system Trash included — the rule leaves it out) */
  folders(accountId: string): Promise<CtFolder[]>;
  /** the account's characters (deleted ones are absent) */
  characters(accountId: string): Promise<CtCharacter[]>;
  /** characters.settings, raw (null = not the account's character) */
  rawSettings(accountId: string, characterId: string): Promise<Record<string, unknown> | null>;
  /** writes characters.settings (the whole object, as given) on the account's character */
  writeSettings(accountId: string, characterId: string, settings: Record<string, unknown>): Promise<void>;
}

/** who may use the export at all (see the header) */
export function ctAllowed(email: string | null | undefined, env: Record<string, string | undefined> = process.env, brandClientDomain?: string | null): boolean {
  if (!ctConfigured(env)) return false;
  return !isClientEmail(email ?? "", [HUB_CLIENT_EMAIL_DOMAIN, ...(brandClientDomain ? [brandClientDomain] : [])]);
}

/** CT7c: the account allow-list — CT_EXPORT_ACCOUNT_IDS, account ids (uuids) separated by commas and/or spaces, trimmed
 *  and lower-cased. OP5b (CT-4, 2026-12-07): the list FAILS CLOSED — unset, empty or with no valid uuid → an empty set
 *  (nobody passes). `*` (alone, or among the ids) is the explicit open switch → null (the person check only). An entry that
 *  is neither a uuid nor `*` is ignored, with one log line per process (never the value). */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
let ignoredLogged = false;
export function ctAccountIds(env: Record<string, string | undefined> = process.env): Set<string> | null {
  const parts = (env.CT_EXPORT_ACCOUNT_IDS ?? "")
    .split(/[\s,]+/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  if (parts.includes("*")) return null;
  const ids = parts.filter((x) => UUID_RE.test(x));
  const ignored = parts.length - ids.length;
  if (ignored && !ignoredLogged) {
    ignoredLogged = true;
    console.warn(`ct-export: CT_EXPORT_ACCOUNT_IDS has ${ignored} entr${ignored === 1 ? "y" : "ies"} that is neither an account id nor "*" (ignored)`);
  }
  return new Set(ids);
}

/** is the allow-list active on this deploy (a plain word, never an id): "on" = a list (an empty one refuses everyone),
 *  "off" = the explicit `*` */
export function ctAccountLock(env: Record<string, string | undefined> = process.env): "on" | "off" {
  return ctAccountIds(env) ? "on" : "off";
}

/** CT7 → CT7c → OP5b: the gate of every /api/ct-export/* route (false → 403 not_connected) and of GET /api/ct-export/gate.
 *  The PERSON's e-mail never on a client domain (ctAllowed), AND the ACCOUNT (`id` = user.id, the content's owner) on
 *  CT_EXPORT_ACCOUNT_IDS — a client account's manager with a normal e-mail is refused. The owner-e-mail check (CT7/CT7b)
 *  is gone: the agency's own account owner has an address on the brand's client domain, so an e-mail cannot tell agency
 *  from client. A pure function of env + the user: no lookup. Unset / empty / no valid id → refused (CT-4: a missing
 *  variable on a new deploy must not open the feature); `*` → the person check only. */
export function ctAccountGate(
  u: { id: string; email: string | null },
  env: Record<string, string | undefined> = process.env,
  brandClientDomain?: string | null,
): boolean {
  if (!ctAllowed(u.email, env, brandClientDomain)) return false;
  const ids = ctAccountIds(env);
  return !ids || ids.has(u.id.trim().toLowerCase());
}

/** CT7: "Added by" — the person's name; with none, the part of the e-mail before "@" (never the whole address) */
export function byOfPerson(name: string | null | undefined, email: string | null | undefined): string | null {
  const n = name?.trim();
  if (n) return n.slice(0, 120);
  const local = (email ?? "").split("@")[0]?.trim();
  return local ? local.slice(0, 120) : null;
}

/** the CRM's model list, or why it could not be read (CT8: relay_refused, else ct_unreachable) */
export async function ctModelsAnswer(call: CtCaller): Promise<{ ok: true; models: string[] } | { ok: false; error: "relay_refused" | "ct_unreachable" }> {
  const a = await call({ action: "models" });
  const models = modelsOfAnswer(a.status, a.data);
  return models ? { ok: true, models } : { ok: false, error: modelsErrorOf(a.status, a.data) };
}
/** the CRM's model list; null = it could not be read */
export async function ctModels(call: CtCaller): Promise<string[] | null> {
  const r = await ctModelsAnswer(call);
  return r.ok ? r.models : null;
}

function sameNativeSettings(a: NativeExportSettings | null, b: NativeExportSettings): boolean {
  if (!a) return false;
  return (
    a.country === b.country &&
    a.city === b.city &&
    a.device === b.device &&
    a.platform === b.platform &&
    a.advanced === b.advanced &&
    a.selfOverlay === b.selfOverlay &&
    a.removeAudio === b.removeAudio
  );
}

/** Persist a character's Native Export settings in characters.settings.native_export (merges into stored settings). */
export async function saveCharacterNativeExport(
  db: CtDb,
  accountId: string,
  characterId: string,
  settings: NativeExportSettings,
): Promise<void> {
  const stored = await db.rawSettings(accountId, characterId);
  if (!stored) return;
  const normalized = normalizeNativeExportSettings(settings);
  if (sameNativeSettings(nativeExportOfSettings(stored), normalized)) return;
  await db.writeSettings(accountId, characterId, { ...stored, native_export: normalized });
}

/** POST /api/ct-export: each output re-checked here (never the client's word), her character and model resolved, the
 *  CRM's import asked — one result per item, in order. After a call that got no answer (or refused our key) the rest
 *  are answered the same without calling. `by` = the acting person's name (byOfPerson: never a full e-mail). An item's own
 *  character_id (CT7) wins over the call's `characterId`.
 *  NE1: when `nativeExport.enabled` is true, ready items (not already in the CT) are enqueued on Trigger.dev
 *  (`ct-native-export`) which runs Native Export on a copy in R2 and then calls the CRM import.
 *  CT10: `replace` (native export on only — readExportBody refuses it otherwise): a card already done in the CT whose file
 *  is not Native Export yet is enqueued too (the CT then replaces the card's file in place); without it, as before. */
export async function exportOutputs(
  db: CtDb,
  call: CtCaller,
  accountId: string,
  items: readonly CtTarget[],
  opts: {
    characterId?: string | null;
    by?: string | null;
    ownUrl?: (u: string) => boolean;
    dry?: boolean;
    nativeExport?: NativeExportRequest | null;
    enqueueNativeExport?: EnqueueNativeExportFn;
    replace?: boolean;
    /** NE3: the items that ended in a real failure (report.ts CT_REPORTED_ERRORS), called once at the end when there is
     *  at least one (never on a dry check) — the route reports them to the CRM after its answer. Never awaited. */
    onFailed?: (reports: CtFailureReport[]) => void;
  } = {},
): Promise<CtExportItemResult[]> {
  const ownUrl = opts.ownUrl ?? isOwnStorageUrl;
  const genIds = [...new Set(items.filter((t) => !t.item_id).map((t) => t.generation_id))];
  const [rows, saves, folders, characters] = genIds.length
    ? await Promise.all([db.outputs(accountId, genIds), db.saves(accountId, genIds), db.folders(accountId), db.characters(accountId)])
    : [[], [], [], []];
  const rowById = new Map(rows.map((r) => [r.id, r]));
  const charById = new Map(characters.map((c) => [c.id, c]));
  const live = new Set(charById.keys());
  const out: CtExportItemResult[] = new Array(items.length);
  let models: ReturnType<typeof ctModelsAnswer> | null = null;
  const modelList = () => (models ??= ctModelsAnswer(call));
  let down: CtExportItemResult["error"] | null = null;
  const useNative = !opts.dry && opts.nativeExport?.enabled === true;
  const replace = useNative && opts.replace === true;

  type ReadyNative = {
    idx: number;
    labId: string;
    url: string;
    kind: "image" | "video";
    characterId: string;
    modelChoice: { model: string } | { names: string[] };
  };
  const readyForNative: ReadyNative[] = [];
  // NE3: what a failure report says about an item besides its error (its kind once its file is known, her CT model once
  // chosen)
  const reportCtx = new Map<number, { kind?: "image" | "video"; model?: string }>();

  await parallel(items, 4, async (t, n) => {
    const labId = labIdOfTarget(t);
    try {
      const el = eligibilityOf({ target: t, row: t.item_id ? null : (rowById.get(t.generation_id) ?? null), saves, folders, liveCharacters: live });
      if (!el.ok) return void (out[n] = { labId, ok: false, reason: el.reason });
      const pick = characterChoiceOf(el.characterIds, t.character_id ?? opts.characterId);
      if (!pick.ok) return void (out[n] = { labId, ok: false, error: pick.error, characterIds: el.characterIds });
      const row = rowById.get(t.generation_id)!;
      const url = row.urls[t.media_index];
      reportCtx.set(n, { kind: kindOfUrl(url) });
      if (!ownUrl(url)) return void (out[n] = { labId, ok: false, error: "bad_url" });
      const char = charById.get(pick.characterId)!;
      const choice = modelChoiceOf(char);
      if (choice && "model" in choice) reportCtx.set(n, { kind: kindOfUrl(url), model: choice.model });
      if (!choice) {
        const list = await modelList();
        // CT7: the CT's list unreadable → the CT didn't answer (not "no model by her names" with nothing to pick); CT8: or
        // the relay was refused (the agency's side)
        return void (out[n] = list.ok ? { labId, ok: false, error: "model_not_found", models: list.models, characterId: pick.characterId } : { labId, ok: false, error: list.error });
      }
      if (opts.dry) {
        return void (out[n] = {
          labId,
          ok: true,
          dry: true,
          characterId: pick.characterId,
          nativeExport: nativeExportOfSettings(char.settings),
        });
      }
      if (useNative) {
        let resolvedChoice: { model: string } | { names: string[] } = choice;
        if ("names" in choice) {
          const list = await modelList();
          if (!list.ok) return void (out[n] = { labId, ok: false, error: list.error });
          const matched = [...new Set(choice.names.map((nm) => ctModelOnList(nm, list.models)).filter((m): m is string => !!m))];
          if (matched.length === 0) {
            return void (out[n] = { labId, ok: false, error: "model_not_found", models: list.models, characterId: pick.characterId });
          }
          if (matched.length > 1) {
            return void (out[n] = { labId, ok: false, error: "model_ambiguous", models: matched, characterId: pick.characterId });
          }
          resolvedChoice = { model: matched[0] };
          reportCtx.set(n, { kind: kindOfUrl(url), model: matched[0] });
        }
        readyForNative.push({
          idx: n,
          labId,
          url,
          kind: kindOfUrl(url),
          characterId: pick.characterId,
          modelChoice: resolvedChoice,
        });
        return;
      }
      if (down) return void (out[n] = { labId, ok: false, error: down });
      const a = await call({
        action: "import",
        labId,
        url,
        kind: kindOfUrl(url),
        filename: filenameOfUrl(url, labId, row.createdAt),
        ...choice,
        ...(opts.by ? { by: opts.by } : {}),
      });
      const r = importResultOf(labId, a.status, a.data);
      if (r.error === "model_not_found" || r.error === "model_ambiguous") r.characterId = pick.characterId;
      if (r.error === "ct_unreachable" || r.error === "ct_refused" || r.error === "relay_refused") down = r.error;
      if (r.model) reportCtx.set(n, { kind: kindOfUrl(url), model: r.model });
      out[n] = r;
    } catch (e) {
      console.warn(`ct-export: ${labId} failed (${e instanceof Error ? e.name : "error"})`);
      out[n] = { labId, ok: false, error: "ct_error" };
    }
  });

  if (useNative && readyForNative.length) {
    const neSettings = normalizeNativeExportSettings(opts.nativeExport);
    // Persist the chosen Native Export settings on each resolved character (best-effort; never blocks the export).
    const charIds = [...new Set(readyForNative.map((x) => x.characterId))];
    await Promise.all(
      charIds.map((cid) =>
        saveCharacterNativeExport(db, accountId, cid, neSettings).catch((e) => {
          console.warn(`ct-export: save native_export settings failed for ${cid} (${e instanceof Error ? e.message : "error"})`);
        }),
      ),
    );

    // Avoid re-encoding items the CRM already has (done / queued / running).
    const existing = new Map<string, CtStatusItemResult>();
    const stAns = await call({ action: "status", labIds: readyForNative.map((x) => x.labId) });
    // OP5b: whether the CRM answered — the enqueue never re-encodes a finished file the CRM could not be asked about
    const crmAnswered = stAns.status === 200 && (stAns.data as { ok?: unknown } | null)?.ok === true;
    if (crmAnswered) {
      for (const r of statusResultsOf(readyForNative.map((x) => x.labId), stAns.data)) {
        if (nativeSkipOf(r, replace)) existing.set(r.labId, r);
      }
    }

    const enqueue = opts.enqueueNativeExport;
    await parallel(readyForNative, 4, async (item) => {
      const already = existing.get(item.labId);
      if (already) {
        out[item.idx] = {
          labId: item.labId,
          ok: true,
          state: already.state,
          already: true,
          ...(already.model ? { model: already.model } : {}),
          ...(already.fileId ? { fileId: already.fileId } : {}),
          ...(already.openUrl ? { openUrl: already.openUrl } : {}),
        };
        return;
      }
      if (!enqueue) {
        out[item.idx] = { labId: item.labId, ok: false, error: "lab_error" };
        return;
      }
      const enq = await enqueue({
        accountId,
        labId: item.labId,
        sourceUrl: item.url,
        kind: item.kind,
        modelChoice: item.modelChoice,
        by: opts.by,
        settings: neSettings,
      }, { ...(replace ? { replace: true } : {}), crmAnswered });
      if (!enq.ok) {
        out[item.idx] = { labId: item.labId, ok: false, error: "lab_error" };
        return;
      }
      const model = "model" in item.modelChoice ? item.modelChoice.model : item.modelChoice.names[0];
      out[item.idx] = { labId: item.labId, ok: true, state: "queued", ...(model ? { model } : {}) };
    });
  }

  if (opts.onFailed && !opts.dry) {
    const reports = out
      .map((r, n) => (r ? syncReportOf(r, { ...reportCtx.get(n), by: opts.by }) : null))
      .filter((r): r is CtFailureReport => !!r);
    if (reports.length) {
      try {
        opts.onFailed(reports);
      } catch {
        // a report never changes the send's answer
      }
    }
  }

  return out;
}

/** CT10: a CT state whose Native Export re-export the worker may hold: done, not Native Export (false or unknown), no
 *  replaceError from the CT (the CT has already answered that attempt) */
export const nativePendingAsked = (k: CtStatusItemResult | undefined): boolean => k?.state === "done" && k.nativeExport !== true && !k.replaceError;
/** CT10: the worker's run for such a card → the card with `nativePending` (its own state untouched: the marks and the
 *  ordinary watch read it as before); null = nothing to add */
export function nativePendingOf(k: CtStatusItemResult, run: Pick<CtStatusItemResult, "state">): CtStatusItemResult | null {
  if (!nativePendingAsked(k)) return null;
  if (run.state === "queued" || run.state === "running" || run.state === "failed") return { ...k, nativePending: run.state };
  return null;
}

/** POST /api/ct-export/status: the CT's state of the account's own outputs (anything else → not_an_output, never asked).
 *  NE1: for outputs the CRM hasn't seen yet, merges any in-flight or failed Trigger.dev Native Export state. */
export async function statusOfOutputs(
  db: CtDb,
  call: CtCaller,
  accountId: string,
  items: readonly CtTarget[],
  opts: { pendingNativeStatus?: PendingNativeStatusFn } = {},
): Promise<{ ok: true; items: CtStatusItemResult[] } | { ok: false; error: "ct_unreachable" | "ct_refused" | "relay_refused" | "ct_error" }> {
  const genIds = [...new Set(items.filter((t) => !t.item_id).map((t) => t.generation_id))];
  const rowById = new Map((genIds.length ? await db.outputs(accountId, genIds) : []).map((r) => [r.id, r]));
  const own = items.filter((t) => !t.item_id && t.media_index >= 0 && t.media_index < (rowById.get(t.generation_id)?.urls.length ?? 0));
  const labIds = [...new Set(own.map((t) => labIdOf(t.generation_id, t.media_index)))];
  const known = new Map<string, CtStatusItemResult>();
  if (labIds.length) {
    const a = await call({ action: "status", labIds });
    if (a.status !== 200 || (a.data as { ok?: unknown } | null)?.ok !== true) {
      return { ok: false, error: crmErrorOf(a.status, a.data) };
    }
    for (const r of statusResultsOf(labIds, a.data)) known.set(r.labId, r);
    const unseen = labIds.filter((id) => !known.get(id)?.state);
    // CT10: a done card not Native Export yet — its re-export may be on the worker (one lookup with the unseen ones)
    const notNative = labIds.filter((id) => nativePendingAsked(known.get(id)));
    if ((unseen.length || notNative.length) && opts.pendingNativeStatus) {
      const pending = await opts.pendingNativeStatus(accountId, [...unseen, ...notNative]);
      for (const [id, st] of pending.entries()) {
        const k = known.get(id);
        if (!k?.state) known.set(id, st);
        else {
          const over = nativePendingOf(k, st);
          if (over) known.set(id, over);
        }
      }
    }
  }
  return {
    ok: true,
    items: items.map((t) => {
      const labId = labIdOfTarget(t);
      return known.get(labId) ?? { labId, ok: false, reason: "not_an_output" as const };
    }),
  };
}

/** POST /api/ct-export/model: her CT model stored (the CRM's own spelling, checked against its list) or cleared (null) */
export async function setCtModel(
  db: CtDb,
  call: CtCaller,
  accountId: string,
  characterId: string,
  ctModel: string | null,
): Promise<{ ok: true; ct_model: string | null } | { ok: false; status: number; error: string; models?: string[] }> {
  const stored = await db.rawSettings(accountId, characterId);
  if (!stored) return { ok: false, status: 404, error: "character not found" };
  let value: string | null = null;
  if (ctModel !== null) {
    const list = await ctModelsAnswer(call);
    if (!list.ok) return { ok: false, status: 502, error: list.error };
    value = ctModelOnList(ctModel, list.models);
    if (!value) return { ok: false, status: 400, error: "model_not_found", models: list.models };
  }
  const next: Record<string, unknown> = { ...stored };
  if (value === null) delete next.ct_model;
  else next.ct_model = value;
  await db.writeSettings(accountId, characterId, next);
  return { ok: true, ct_model: value };
}

// ── the real database ──

const chunk = <T,>(a: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const asObj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? { ...(v as Record<string, unknown>) } : {});
function check(error: { message?: string } | null, what: string): void {
  if (error) throw new Error(`ct-export: ${what} failed (${error.message ?? "database error"})`);
}

export function dbCt(admin: SupabaseClient): CtDb {
  return {
    async outputs(accountId, ids) {
      const out: CtOutputRow[] = [];
      for (const part of chunk(ids, 100)) {
        const { data, error } = await admin.from("generations").select("id, image_urls, trashed_at, created_at").eq("user_id", accountId).is("archived_at", null).in("id", part);
        check(error, "the outputs read");
        for (const r of (data ?? []) as { id: string; image_urls: unknown; trashed_at: unknown; created_at: unknown }[]) {
          out.push({ id: r.id, urls: Array.isArray(r.image_urls) ? r.image_urls.filter((u): u is string => typeof u === "string") : [], trashed: !!r.trashed_at, createdAt: typeof r.created_at === "string" ? r.created_at : null });
        }
      }
      return out;
    },
    async saves(accountId, generationIds) {
      const out: CtSaveRow[] = [];
      for (const part of chunk(generationIds, 100)) {
        const { data, error } = await admin.from("saved_items").select("folder_id, generation_id, item_id, media_index").eq("user_id", accountId).in("generation_id", part);
        check(error, "the saves read");
        for (const r of (data ?? []) as CtSaveRow[]) out.push({ folder_id: r.folder_id, generation_id: r.generation_id, item_id: r.item_id, media_index: typeof r.media_index === "number" ? r.media_index : -1 });
      }
      return out;
    },
    async folders(accountId) {
      const out: CtFolder[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await admin.from("saved_folders").select("id, parent_id, character_id, system").eq("user_id", accountId).order("id").range(from, from + 999);
        check(error, "the folders read");
        const page = (data ?? []) as CtFolder[];
        out.push(...page);
        if (page.length < 1000) break;
      }
      return out;
    },
    async characters(accountId) {
      const { data, error } = await admin.from("characters").select("id, settings, agency_names").eq("user_id", accountId);
      check(error, "the characters read");
      return ((data ?? []) as { id: string; settings: unknown; agency_names: unknown }[]).map((r) => ({
        id: r.id,
        settings: r.settings,
        agency_names: Array.isArray(r.agency_names) ? r.agency_names.filter((n): n is string => typeof n === "string") : null,
      }));
    },
    async rawSettings(accountId, characterId) {
      const { data, error } = await admin.from("characters").select("settings").eq("user_id", accountId).eq("id", characterId).maybeSingle();
      check(error, "the character read");
      return data ? asObj((data as { settings?: unknown }).settings) : null;
    },
    async writeSettings(accountId, characterId, settings) {
      const { error } = await admin.from("characters").update({ settings, updated_at: new Date().toISOString() }).eq("user_id", accountId).eq("id", characterId);
      check(error, "the character write");
    },
  };
}
