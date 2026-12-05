// CT1 (2026-12-05) — Export to Content Tracker, the server side. SERVER-ONLY. The routes (src/app/api/ct-export/**) call
// these with the ACCOUNT's id (every read scoped to it, as the Saved routes do) and a CRM caller (crm.ts). The database is
// an interface (CtDb) so scripts/ct-export-golden.mts runs every rule in memory; dbCt(admin) is the real one. Reads only,
// except setCtModel (characters.settings.ct_model — merged into the stored object, nothing else touched).
// The gate (ctAllowed): the same as the Trending Hub's agency feed — the agency's API configured on this deploy
// (TRENDING_API_URL + TRENDING_API_KEY, trending/source.ts getSource) — and, as for the agency's voices
// (api/trending/voices), never a client account (@clients.ascensuslab.com / the brand's client domain).

import type { SupabaseClient } from "@supabase/supabase-js";
import { parallel } from "@/lib/parallel";
import { isOwnStorageUrl } from "@/lib/media";
import { HUB_CLIENT_EMAIL_DOMAIN, isClientEmail } from "@/lib/trending/hubAuto";
import { ctConfigured, type CtCaller } from "@/lib/ctExport/crm";
import {
  characterChoiceOf,
  ctModelOnList,
  eligibilityOf,
  filenameOfUrl,
  importResultOf,
  kindOfUrl,
  labIdOf,
  labIdOfTarget,
  modelChoiceOf,
  modelsOfAnswer,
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

/** what the owner check found (CT7b: reported, never enforced): "ok" (agency owner, or the owner acting for themself),
 *  "owner_missing" (no such login / no e-mail), "owner_client" (the owner's e-mail on a client domain), "unchecked" (the
 *  lookup threw, or was skipped). Never an e-mail, never an id. */
export type CtOwnerCheck = "ok" | "owner_missing" | "owner_client" | "unchecked";

/** CT7 → CT7b: the person's e-mail is the gate ("refused" → 403 not_connected), exactly as before CT7. The ACCOUNT owner's
 *  e-mail check (a manager on a CLIENT account) is DIAGNOSTIC ONLY since CT7b: in production it refused the agency's own
 *  team (cause unknown), so it never refuses nor 503s; it only says what it found, until production's answer is known and
 *  it is enforced again. An owner acting for themself → "ok", no lookup; `ownerEmailOf` null → no lookup, "unchecked". */
export async function ctAccountGate(
  u: { id: string; actorId: string; email: string | null },
  ownerEmailOf: ((accountId: string) => Promise<string | null>) | null,
  env: Record<string, string | undefined> = process.env,
  brandClientDomain?: string | null,
): Promise<"refused" | CtOwnerCheck> {
  if (!ctAllowed(u.email, env, brandClientDomain)) return "refused";
  if (u.id === u.actorId) return "ok";
  if (!ownerEmailOf) return "unchecked";
  let owner: string | null;
  try {
    owner = await ownerEmailOf(u.id);
  } catch {
    return "unchecked";
  }
  if (!owner) return "owner_missing";
  return ctAllowed(owner, env, brandClientDomain) ? "ok" : "owner_client";
}

/** the account owner's auth e-mail (null = no such login / no e-mail); throws when the auth service fails */
export async function ownerEmailOf(admin: SupabaseClient, accountId: string): Promise<string | null> {
  const { data, error } = await admin.auth.admin.getUserById(accountId);
  if (error) {
    if (error.status === 404 || /not found/i.test(error.message ?? "")) return null;
    throw new Error("ct-export: the owner read failed");
  }
  const e = data?.user?.email;
  return typeof e === "string" && e ? e : null;
}

/** CT7: "Added by" — the person's name; with none, the part of the e-mail before "@" (never the whole address) */
export function byOfPerson(name: string | null | undefined, email: string | null | undefined): string | null {
  const n = name?.trim();
  if (n) return n.slice(0, 120);
  const local = (email ?? "").split("@")[0]?.trim();
  return local ? local.slice(0, 120) : null;
}

/** the CRM's model list; null = it could not be read */
export async function ctModels(call: CtCaller): Promise<string[] | null> {
  const a = await call({ action: "models" });
  return modelsOfAnswer(a.status, a.data);
}

/** POST /api/ct-export: each output re-checked here (never the client's word), her character and model resolved, the
 *  CRM's import asked — one result per item, in order. After a call that got no answer (or refused our key) the rest
 *  are answered the same without calling. `by` = the acting person's name (byOfPerson: never a full e-mail). An item's own
 *  character_id (CT7) wins over the call's `characterId`. */
export async function exportOutputs(
  db: CtDb,
  call: CtCaller,
  accountId: string,
  items: readonly CtTarget[],
  opts: { characterId?: string | null; by?: string | null; ownUrl?: (u: string) => boolean; dry?: boolean } = {},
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
  let models: Promise<string[] | null> | null = null;
  const modelList = () => (models ??= ctModels(call));
  let down: CtExportItemResult["error"] | null = null;

  await parallel(items, 4, async (t, n) => {
    const labId = labIdOfTarget(t);
    try {
      const el = eligibilityOf({ target: t, row: t.item_id ? null : (rowById.get(t.generation_id) ?? null), saves, folders, liveCharacters: live });
      if (!el.ok) return void (out[n] = { labId, ok: false, reason: el.reason });
      const pick = characterChoiceOf(el.characterIds, t.character_id ?? opts.characterId);
      if (!pick.ok) return void (out[n] = { labId, ok: false, error: pick.error, characterIds: el.characterIds });
      const row = rowById.get(t.generation_id)!;
      const url = row.urls[t.media_index];
      if (!ownUrl(url)) return void (out[n] = { labId, ok: false, error: "bad_url" });
      const choice = modelChoiceOf(charById.get(pick.characterId)!);
      if (!choice) {
        const list = await modelList();
        // CT7: the CT's list unreadable → the CT didn't answer (not "no model by her names" with nothing to pick)
        return void (out[n] = list ? { labId, ok: false, error: "model_not_found", models: list, characterId: pick.characterId } : { labId, ok: false, error: "ct_unreachable" });
      }
      if (opts.dry) return void (out[n] = { labId, ok: true, dry: true, characterId: pick.characterId }); // CT4: whose CT it goes to (the question names her)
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
      if (r.error === "ct_unreachable" || r.error === "ct_refused") down = r.error;
      out[n] = r;
    } catch (e) {
      console.warn(`ct-export: ${labId} failed (${e instanceof Error ? e.name : "error"})`);
      out[n] = { labId, ok: false, error: "ct_error" };
    }
  });
  return out;
}

/** POST /api/ct-export/status: the CT's state of the account's own outputs (anything else → not_an_output, never asked) */
export async function statusOfOutputs(db: CtDb, call: CtCaller, accountId: string, items: readonly CtTarget[]): Promise<{ ok: true; items: CtStatusItemResult[] } | { ok: false; error: "ct_unreachable" | "ct_refused" | "ct_error" }> {
  const genIds = [...new Set(items.filter((t) => !t.item_id).map((t) => t.generation_id))];
  const rowById = new Map((genIds.length ? await db.outputs(accountId, genIds) : []).map((r) => [r.id, r]));
  const own = items.filter((t) => !t.item_id && t.media_index >= 0 && t.media_index < (rowById.get(t.generation_id)?.urls.length ?? 0));
  const labIds = [...new Set(own.map((t) => labIdOf(t.generation_id, t.media_index)))];
  const known = new Map<string, CtStatusItemResult>();
  if (labIds.length) {
    const a = await call({ action: "status", labIds });
    if (a.status !== 200 || (a.data as { ok?: unknown } | null)?.ok !== true) {
      return { ok: false, error: a.status === 0 || a.status >= 500 ? "ct_unreachable" : a.status === 401 || a.status === 403 ? "ct_refused" : "ct_error" };
    }
    for (const r of statusResultsOf(labIds, a.data)) known.set(r.labId, r);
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
    const list = await ctModels(call);
    if (!list) return { ok: false, status: 502, error: "ct_unreachable" };
    value = ctModelOnList(ctModel, list);
    if (!value) return { ok: false, status: 400, error: "model_not_found", models: list };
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
