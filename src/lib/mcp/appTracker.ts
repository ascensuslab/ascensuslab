// AO5 (2026-12-19 — Bartolic: "ok can we also send them to content tracker via mcp? … with native export on … yes i want
// the connector to be able to do that"): the connector's CONTENT TRACKER tools — the app's "Send to the Content Tracker"
// (lib/ctExport: the same rules, the same CRM calls, the same Native Export worker), from Claude.
//   send_to_content_tracker   the files (a Saved folder with its subfolders, or files by URL / id) → first a DRY CHECK
//                             (free, nothing sent): what would go, her Content Tracker model, the Native Export settings,
//                             what is already there, what can't go and why, and a confirm code; the send only with that
//                             code (the person's yes on what was shown — confirm.ts, the same rule as run's). The send =
//                             ctExport/server.ts exportOutputs: Native Export ON by default (her saved settings, else the
//                             app's defaults — the dialog's own start), each file queued on the worker (ct-native-export:
//                             the iPhone re-encode and metadata on a COPY, the original untouched) and then imported.
//   content_tracker_status    where those files are in the Content Tracker (read-only): in it, on their way, failed.
// The files a whole saved output stands for are the ones the app shows of it (jobs.ts rowToJob: a Qwen 2.1 / Krea 2 row's
// graded pictures, not their raw decodes) — what the Saved page's own send takes. The gate is the app's (ctPersonGate):
// the token's PERSON connected to the agency's CRM in Settings › Trend Hub. Nothing is generated or spent on a provider.
// SERVER ONLY.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ROW_COLUMNS, rowToJob, type GenRow } from "@/lib/jobs";
import { generationMediaId, pathOf, uuidsIn } from "@/lib/mediaIds";
import { isOwnStorageUrl } from "@/lib/media";
import {
  CT_ERROR_WORDS,
  CT_EXPORT_MAX,
  CT_REASON_WORDS,
  CT_STATUS_MAX,
  ctModelOnList,
  isUuid,
  kindOfUrl,
  labIdOf,
  modelChoiceOf,
  type CtExportItemResult,
  type CtStatusItemResult,
  type CtTarget,
} from "@/lib/ctExport/model";
import { ctCaller, type CtCaller } from "@/lib/ctExport/crm";
import { byOfPerson, ctModelsAnswer, ctPersonGate, dbCt, exportOutputs, setCtModel, statusOfOutputs, type CtDb } from "@/lib/ctExport/server";
import { enqueueCtNativeExport, readPendingCtNativeStatus } from "@/lib/ctExport/nativeDispatch";
import { reportCtFailuresAfter } from "@/lib/ctExport/route";
import { isHubConnected } from "@/lib/trending/hubConnections";
import {
  DEFAULT_NATIVE_EXPORT_SETTINGS,
  NATIVE_EXPORT_COUNTRY_LIST,
  NATIVE_EXPORT_DEVICE_LIST,
  NATIVE_EXPORT_DEVICES,
  NATIVE_EXPORT_PLATFORM_LIST,
  NATIVE_EXPORT_PLATFORMS,
  citiesForCountry,
  nativeExportOfSettings,
  readNativeExportRequest,
  type NativeExportRequest,
  type NativeExportSettings,
} from "@/lib/nativeExport/profiles";
import { CONFIRM_TTL_MIN, checkConfirm, confirmCodeOf, type ConfirmSend } from "@/lib/mcp/confirm";
import { CHARACTER_ARG, characterRef, jsonText } from "@/lib/mcp/appMedia";
import { flatFolders, foldersNamed, type FolderNode } from "@/lib/mcp/appRead";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";

/** the most files one call takes (the CRM's status call holds as many) */
export const CT_TOOL_MAX = CT_STATUS_MAX;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** a list filter's URLs ride in the query string (mediaIdsServer.ts URLS_PER_READ) */
const URLS_PER_READ = 20;

export const CT_TOOL_WORDS = {
  gate:
    "Sending to the Content Tracker needs the person this connector is for connected to the agency's CRM: in the app, Settings › Trend Hub › Connect. Nothing was sent.",
  oneWay: "Name the files one way: folder (a Saved folder's id), folder_name (its name or path) or files. Nothing was sent.",
  nothing: "There is nothing to send: none of these files is one of the account's own generations. Nothing was sent.",
  nothingToRead: "None of these files is one of the account's own generations: only those go to the Content Tracker.",
  tooMany: (n: number) => `That is ${n} files; at most ${CT_TOOL_MAX} go in one call: send a subfolder, or the files in parts. Nothing was sent.`,
  noFolder: "No Saved folder of the account has that id (find_media source saved lists them).",
  ref: "not a file of the account's: give its URL (find_media, get_run), its generation id, or <generation id>#<n> (the app's Copy ID).",
  notGeneration: "not one of the account's own generations.",
  noRow: "no generation of the account has that id.",
  noFile: (n: number, has: number) => `that generation has ${has} file${has === 1 ? "" : "s"}, not a #${n}.`,
  ctModelOne: "ct_model is her Content Tracker model: send one character's files at a time to set it. Nothing was sent.",
  replaceOff: "replace applies Native Export to files already in the Content Tracker: it needs native_export on. Nothing was sent.",
  confirm: (why: "missing" | "changed" | "expired"): string => {
    const how =
      "Call send_to_content_tracker with dry_run: true (free), show the person what it returns — the files (view_media shows them), the " +
      "character, her Content Tracker model and the Native Export settings — and wait for their yes in the chat. Then call it again with the " +
      "same request and confirm = the dry run's code.";
    if (why === "missing") return `Files go to the Content Tracker only after the person has seen them and said yes. ${how} Nothing was sent.`;
    if (why === "expired") return `That confirm code is older than ${CONFIRM_TTL_MIN} minutes. ${how} Nothing was sent.`;
    return `The send is not the one the person saw (the files, the character, her model, the Native Export settings or replace changed), or the code is not this tool's dry run's. ${how} Nothing was sent.`;
  },
} as const;

type Obj = Record<string, unknown>;
/** one file named: what the CRM is asked about, its URL and the app's id for it ("<generation>" or "<generation>#<n>") */
export type CtPicked = { target: CtTarget; url: string; id: string };
/** a file asked for that can't go, and why (in words) */
export type CtMissing = { file: string; why: string };

/** the files a generation row stands for in the app (rowToJob: a swap / Krea 2 row's graded pictures, else every file),
 *  each with its place on the row — the CRM's media_index. Pure. */
export function shownFilesOf(row: GenRow): { url: string; index: number }[] {
  const urls = row.image_urls ?? [];
  const shown = rowToJob(row).images ?? urls;
  const out: { url: string; index: number }[] = [];
  for (const url of shown) {
    const index = typeof url === "string" ? urls.indexOf(url) : -1;
    if (index >= 0 && !out.some((o) => o.index === index)) out.push({ url, index });
  }
  return out;
}

const pickedOfRow = (row: GenRow, f: { url: string; index: number }): CtPicked => ({
  target: { generation_id: row.id.toLowerCase(), media_index: f.index },
  url: f.url,
  id: generationMediaId(row.id, row.image_urls, f.url),
});

/** one per file, first kept (the CRM's key) */
export function uniquePicked(list: readonly CtPicked[]): CtPicked[] {
  const seen = new Set<string>();
  return list.filter((p) => {
    const k = labIdOf(p.target.generation_id, p.target.media_index);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** how a `files` entry names a file: a generation id (its shown files), "<id>#<n>" (its n-th file, 1-based), or a URL */
export type FileRef = { ref: string; row: string; n: number | null } | { ref: string; url: string } | { ref: string; bad: true };
export function readFileRef(ref: string): FileRef {
  const r = ref.trim();
  const m = /^([0-9a-f-]{36})(?:#(\d{1,4}))?$/i.exec(r);
  if (m && isUuid(m[1])) return { ref: r, row: m[1].toLowerCase(), n: m[2] ? Number(m[2]) : null };
  if (/^https:\/\//i.test(r)) return { ref: r, url: r.split("#")[0] };
  return { ref: r, bad: true };
}

async function rowsById(ctx: McpCtx, ids: readonly string[]): Promise<GenRow[]> {
  if (!ids.length) return [];
  const out: GenRow[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await ctx.admin.from("generations").select(ROW_COLUMNS).eq("user_id", ctx.userId).is("archived_at", null).in("id", ids.slice(i, i + 100));
    if (error) throw new Error(`generations read: ${error.message}`);
    out.push(...((data ?? []) as GenRow[]));
  }
  return out;
}

/** files named by URL or id → the account's generation files (what can't be found, in words; `noFiles` = a generation
 *  that shows no file). AO6: save_to_folder reads its files here too. */
export async function filesPicked(ctx: McpCtx, refs: readonly string[], noFiles: string = CT_REASON_WORDS.not_an_output): Promise<{ items: CtPicked[]; missing: CtMissing[] }> {
  const asked = [...new Set(refs.map((r) => r.trim()).filter(Boolean))].map(readFileRef);
  const missing: CtMissing[] = [];
  const urls = asked.flatMap((a) => ("url" in a ? [a.url] : []));
  // the rows named by id, and the ones a URL's path names (most files live under their row's id)
  const ids = [...new Set([...asked.flatMap((a) => ("row" in a ? [a.row] : [])), ...urls.flatMap(uuidsIn)])];
  const rows = new Map((await rowsById(ctx, ids)).map((r) => [r.id.toLowerCase(), r]));
  const rowOfUrl = (u: string): GenRow | null => {
    for (const r of rows.values()) if ((r.image_urls ?? []).some((f) => typeof f === "string" && pathOf(f) === pathOf(u))) return r;
    return null;
  };
  // the rest by the file itself (the image_urls index), our own storage only
  const rest = [...new Set(urls.filter((u) => !rowOfUrl(u) && isOwnStorageUrl(u) && !/[,{}"\\\s]/.test(u)))];
  for (let i = 0; i < rest.length; i += URLS_PER_READ) {
    const { data, error } = await ctx.admin.from("generations").select(ROW_COLUMNS).eq("user_id", ctx.userId).is("archived_at", null).overlaps("image_urls", rest.slice(i, i + URLS_PER_READ));
    if (error) throw new Error(`generations read: ${error.message}`);
    for (const r of (data ?? []) as GenRow[]) rows.set(r.id.toLowerCase(), r);
  }
  const items: CtPicked[] = [];
  for (const a of asked) {
    if ("bad" in a) {
      missing.push({ file: a.ref, why: CT_TOOL_WORDS.ref });
      continue;
    }
    if ("url" in a) {
      const r = rowOfUrl(a.url);
      const urlsOfRow = r?.image_urls ?? [];
      const index = r ? urlsOfRow.findIndex((f) => typeof f === "string" && pathOf(f) === pathOf(a.url)) : -1;
      if (!r || index < 0) missing.push({ file: a.ref, why: CT_TOOL_WORDS.notGeneration });
      else items.push(pickedOfRow(r, { url: urlsOfRow[index], index }));
      continue;
    }
    const r = rows.get(a.row);
    if (!r) {
      missing.push({ file: a.ref, why: CT_TOOL_WORDS.noRow });
      continue;
    }
    if (a.n === null) {
      const shown = shownFilesOf(r);
      if (!shown.length) missing.push({ file: a.ref, why: noFiles });
      for (const f of shown) items.push(pickedOfRow(r, f));
      continue;
    }
    const urlsOfRow = r.image_urls ?? [];
    const url = urlsOfRow[a.n - 1];
    if (a.n < 1 || typeof url !== "string" || !url) missing.push({ file: a.ref, why: CT_TOOL_WORDS.noFile(a.n, urlsOfRow.length) });
    else items.push(pickedOfRow(r, { url, index: a.n - 1 }));
  }
  return { items: uniquePicked(items), missing };
}

/** the Saved folder meant, by id or by its name or path as find_media takes it; none or several → refused with the list
 *  (`nothing` = the refusal's last words) */
export function savedFolderOf(all: readonly FolderNode[], folder: string | undefined, name: string | undefined, nothing: string): FolderNode {
  if (folder || !name) {
    const here = all.find((f) => f.id === folder?.toLowerCase());
    if (!here) throw new McpRefusal(`${CT_TOOL_WORDS.noFolder} ${nothing}`);
    return here;
  }
  const hits = foldersNamed(all, name);
  if (hits.length === 1) return hits[0];
  const list = (hits.length ? hits : all).slice(0, 12).map((f) => `"${f.path}" (${f.id})`).join(", ");
  throw new McpRefusal(
    hits.length
      ? `${hits.length} Saved folders match "${name}": ${list}. Call again with folder = the id of the one meant. ${nothing}`
      : `No Saved folder is called "${name}". Some folders: ${list}. ${nothing}`,
  );
}

/** a Saved folder (by id, or by its name or path as find_media takes it) → every output saved in it and its subfolders,
 *  in the Saved page's order, each as the files it shows */
async function folderPicked(ctx: McpCtx, folder: string | undefined, name: string | undefined): Promise<{ items: CtPicked[]; path: string }> {
  const { dbSaved, listSaved, tree } = await import("@/lib/saved/store");
  const db = dbSaved(ctx.admin, { columns: !!ctx.actorColumns });
  const here = savedFolderOf(flatFolders((await tree(db, ctx.userId)).folders), folder, name, "Nothing was sent.");
  const list = await listSaved(db, ctx.userId, here.id, { recursive: true, limit: CT_TOOL_MAX + 1 });
  if (list.outputs.length > CT_TOOL_MAX) throw new McpRefusal(CT_TOOL_WORDS.tooMany(list.output_total || list.outputs.length));
  return { items: uniquePicked(list.outputs.flatMap((o) => shownFilesOf(o.row).map((f) => pickedOfRow(o.row, f)))), path: here.path };
}

type TrackerArgs = { folder?: string; folder_name?: string; files?: string[] };
async function pickedOf(ctx: McpCtx, a: TrackerArgs): Promise<{ items: CtPicked[]; missing: CtMissing[]; from: string }> {
  const ways = [a.folder, a.folder_name, a.files?.length ? a.files : undefined].filter((x) => x !== undefined && x !== "").length;
  if (ways !== 1) throw new McpRefusal(CT_TOOL_WORDS.oneWay);
  if (a.files?.length) {
    const r = await filesPicked(ctx, a.files);
    return { ...r, from: `${a.files.length} file${a.files.length === 1 ? "" : "s"} named` };
  }
  const r = await folderPicked(ctx, a.folder, a.folder_name);
  return { items: r.items, missing: [], from: `Saved › ${r.path}` };
}

/** the gate: the token's person connected to the CRM (the app's own rule) */
async function assertGate(ctx: McpCtx): Promise<void> {
  const ok = await ctPersonGate({ actorId: ctx.actorId ?? ctx.userId }, (personId) => isHubConnected(ctx.admin, personId));
  if (!ok) throw new McpRefusal(CT_TOOL_WORDS.gate);
}

/** "Added by" in the CT: the person's name on the account (a member's display name, else their username) — as the app's
 *  send says it (byOfPerson: never an e-mail) */
async function byOfToken(ctx: McpCtx): Promise<string | null> {
  const person = ctx.actorId ?? ctx.userId;
  let name: string | null = null;
  if (person !== ctx.userId) {
    const { data } = await ctx.admin.from("account_members").select("display_name").eq("account_id", ctx.userId).eq("member_user_id", person).maybeSingle();
    const d = (data as { display_name?: unknown } | null)?.display_name;
    name = typeof d === "string" && d.trim() ? d.trim() : null;
  }
  if (!name) {
    const { data } = await ctx.admin.from("profiles").select("username").eq("id", person).maybeSingle();
    const u = (data as { username?: unknown } | null)?.username;
    name = typeof u === "string" && u.trim() ? u.trim() : null;
  }
  return byOfPerson(name, null);
}

// ── Native Export: the settings asked, over her saved ones ──

export type NativeExportArgs = {
  enabled?: boolean;
  device?: string;
  country?: string;
  city?: string;
  platform?: string;
  advanced?: boolean;
  self_overlay?: boolean;
  remove_audio?: boolean;
};

/** the send's Native Export: ON unless asked off; her saved settings (else the app's defaults) with what was asked over
 *  them (a new country without a city = a random city of it). Pure. */
export function nativeExportOf(saved: NativeExportSettings | null, asked: NativeExportArgs | undefined): { ok: NativeExportRequest } | { error: string } {
  const base = saved ?? DEFAULT_NATIVE_EXPORT_SETTINGS;
  const a = asked ?? {};
  const raw = {
    ...base,
    ...(a.device !== undefined ? { device: a.device } : {}),
    ...(a.country !== undefined ? { country: a.country, city: a.city ?? null } : {}),
    ...(a.city !== undefined ? { city: a.city } : {}),
    ...(a.platform !== undefined ? { platform: a.platform } : {}),
    ...(a.advanced !== undefined ? { advanced: a.advanced } : {}),
    ...(a.self_overlay !== undefined ? { selfOverlay: a.self_overlay } : {}),
    ...(a.remove_audio !== undefined ? { removeAudio: a.remove_audio } : {}),
    enabled: a.enabled !== false,
  };
  const r = readNativeExportRequest(raw);
  if ("error" in r) return r;
  return { ok: r.ok ?? { ...base, enabled: true } };
}

/** the settings in words, as the send dialog shows them. Pure. */
export function nativeExportWords(ne: NativeExportRequest, hasVideo: boolean): string {
  if (!ne.enabled) return "Off: the files go to the Content Tracker as they are.";
  const country = NATIVE_EXPORT_COUNTRY_LIST.find((c) => c.key === ne.country)?.name ?? ne.country;
  const city = ne.city ? (citiesForCountry(ne.country).find((c) => c.slug === ne.city)?.name ?? ne.city) : null;
  const place = ne.country === "any" ? (city ?? "a random city anywhere") : `${city ?? "a random city"}, ${country}`;
  const video = hasVideo ? ` · videos: ${ne.advanced ? "enhanced (two passes)" : "standard"}${ne.removeAudio ? ", sound removed" : ""}` : "";
  return `On: ${NATIVE_EXPORT_DEVICES[ne.device].model} · ${place} · ${NATIVE_EXPORT_PLATFORMS[ne.platform].label}${video}. A copy is re-encoded with the phone's look and metadata; the original stays as it is.`;
}

/** what a send does with a file, from its CT state: sent (never seen, or failed before), its file replaced (`replace`: in the
 *  CT without Native Export), already in, or on its way (queued / running, a Native Export re-export running). Pure. */
export function trackerPlaceOf(k: Pick<CtStatusItemResult, "state" | "nativeExport" | "nativePending"> | undefined, replace: boolean): "new" | "replace" | "in" | "on its way" {
  if (!k?.state || k.state === "failed") return "new";
  if (k.state === "queued" || k.state === "running") return "on its way";
  if (k.nativePending === "queued" || k.nativePending === "running") return "on its way";
  return replace && k.nativeExport !== true ? "replace" : "in";
}

// ── the plan: what a send would do (the dry check), the same for the dry run and the send ──

type Character = { id: string; name: string; settings: unknown; agency_names: string[] | null };
async function charactersOf(ctx: McpCtx): Promise<Map<string, Character>> {
  const { data, error } = await ctx.admin.from("characters").select("id, name, settings, agency_names").eq("user_id", ctx.userId);
  if (error) throw new Error(`characters read: ${error.message}`);
  return new Map(
    ((data ?? []) as { id: string; name: unknown; settings: unknown; agency_names: unknown }[]).map((r) => [
      r.id,
      { id: r.id, name: typeof r.name === "string" ? r.name.trim() : "", settings: r.settings, agency_names: Array.isArray(r.agency_names) ? r.agency_names.filter((n): n is string => typeof n === "string") : null },
    ]),
  );
}

/** a file that can't go, in words (the app's own) */
export function whyNotOf(r: CtExportItemResult, names: (id: string) => string): string {
  if (r.reason) return CT_REASON_WORDS[r.reason];
  const words = r.error ? CT_ERROR_WORDS[r.error] : CT_ERROR_WORDS.ct_error;
  if ((r.error === "character_ambiguous" || r.error === "character_mismatch") && r.characterIds?.length) return `${words} Saved for: ${r.characterIds.map(names).join(", ")} (character).`;
  if ((r.error === "model_not_found" || r.error === "model_ambiguous") && r.models?.length) return `${words} The Content Tracker's models: ${r.models.slice(0, 40).join(", ")} (ct_model).`;
  return words;
}

type ModelPick = { characterId: string; character: string; model: string | null; setBySend: boolean; problem?: string; models?: string[] };

type Plan = {
  from: string;
  sendable: (CtPicked & { characterId: string })[];
  missing: CtMissing[];
  models: ModelPick[];
  nativeExport: NativeExportRequest;
  askedCharacter: string | null;
  setModel: { characterId: string; model: string } | null;
  request: ConfirmSend;
};

async function planOf(ctx: McpCtx, db: CtDb, call: CtCaller, a: SendArgs): Promise<Plan> {
  const picked = await pickedOf(ctx, a);
  if (picked.items.length > CT_TOOL_MAX) throw new McpRefusal(CT_TOOL_WORDS.tooMany(picked.items.length));
  if (!picked.items.length) {
    if (picked.missing.length) throw new McpRefusal(`${CT_TOOL_WORDS.nothing} ${picked.missing.slice(0, 10).map((m) => `${m.file}: ${m.why}`).join(" ")}`);
    throw new McpRefusal(CT_TOOL_WORDS.nothing);
  }
  const asked = a.character ? (await characterRef(ctx, a.character)).id : null;
  const chars = await charactersOf(ctx);
  const nameOf = (id: string) => chars.get(id)?.name || id;
  // the app's dry check (the rules, her character, her model chosen or not) — in the send's batches
  const results: CtExportItemResult[] = [];
  for (let i = 0; i < picked.items.length; i += CT_EXPORT_MAX) {
    results.push(...(await exportOutputs(db, call, ctx.userId, picked.items.slice(i, i + CT_EXPORT_MAX).map((p) => p.target), { dry: true, characterId: asked })));
  }
  const sendable: Plan["sendable"] = [];
  const missing = [...picked.missing];
  results.forEach((r, n) => {
    const p = picked.items[n];
    // her model unknown is a question (ct_model), not a refusal: the file goes once it is answered
    const asks = !!r && (r.error === "model_not_found" || r.error === "model_ambiguous") && !!r.characterId;
    if (r?.characterId && ((r.ok && r.dry) || asks)) sendable.push({ ...p, characterId: r.characterId });
    else missing.push({ file: p.id, why: r ? whyNotOf(r, nameOf) : CT_ERROR_WORDS.lab_error });
  });

  // her Content Tracker model, as the send will choose it (her stored model, else her agency names on the CT's list)
  const charIds = [...new Set(sendable.map((s) => s.characterId))];
  if (a.ct_model && charIds.length > 1) throw new McpRefusal(CT_TOOL_WORDS.ctModelOne);
  let list: Awaited<ReturnType<typeof ctModelsAnswer>> | null = null;
  const modelList = async () => (list ??= await ctModelsAnswer(call));
  const models: ModelPick[] = [];
  let setModel: Plan["setModel"] = null;
  for (const id of charIds) {
    const c = chars.get(id);
    const pick: ModelPick = { characterId: id, character: nameOf(id), model: null, setBySend: false };
    if (a.ct_model) {
      const l = await modelList();
      if (!l.ok) pick.problem = CT_ERROR_WORDS[l.error];
      else {
        const m = ctModelOnList(a.ct_model, l.models);
        if (m) {
          pick.model = m;
          pick.setBySend = true;
          setModel = { characterId: id, model: m };
        } else {
          pick.problem = `"${a.ct_model}" is not one of the Content Tracker's models.`;
          pick.models = l.models;
        }
      }
      models.push(pick);
      continue;
    }
    const choice = c ? modelChoiceOf(c) : null;
    if (choice && "model" in choice) pick.model = choice.model;
    else {
      const l = await modelList();
      if (!l.ok) pick.problem = CT_ERROR_WORDS[l.error];
      else {
        const matched = [...new Set((choice?.names ?? []).map((nm) => ctModelOnList(nm, l.models)).filter((m): m is string => !!m))];
        if (matched.length === 1) pick.model = matched[0];
        else {
          pick.problem = matched.length > 1 ? CT_ERROR_WORDS.model_ambiguous : CT_ERROR_WORDS.model_not_found;
          pick.models = matched.length > 1 ? matched : l.models;
        }
      }
    }
    models.push(pick);
  }

  // Native Export: on, with the first file's character's saved settings (the dialog's start) and what was asked over them
  const first = sendable[0] ? chars.get(sendable[0].characterId) : undefined;
  const ne = nativeExportOf(first ? nativeExportOfSettings(first.settings) : null, a.native_export);
  if ("error" in ne) throw new McpRefusal(`native_export: ${ne.error} Nothing was sent.`);
  if (a.replace && !ne.ok.enabled) throw new McpRefusal(CT_TOOL_WORDS.replaceOff);

  return {
    from: picked.from,
    sendable,
    missing,
    models,
    nativeExport: ne.ok,
    askedCharacter: asked,
    setModel,
    request: {
      action: "content-tracker",
      items: sendable.map((s) => labIdOf(s.target.generation_id, s.target.media_index)),
      characterId: asked,
      nativeExport: ne.ok,
      replace: a.replace === true,
      ctModel: setModel?.model ?? null,
    },
  };
}

/** the CT's state of these files (every 200 one call; the worker's own runs for the ones it has not seen) */
async function statesOf(ctx: McpCtx, db: CtDb, call: CtCaller, targets: readonly CtTarget[]): Promise<{ ok: true; items: CtStatusItemResult[] } | { ok: false; error: string }> {
  const items: CtStatusItemResult[] = [];
  for (let i = 0; i < targets.length; i += CT_STATUS_MAX) {
    const r = await statusOfOutputs(db, call, ctx.userId, targets.slice(i, i + CT_STATUS_MAX), { pendingNativeStatus: readPendingCtNativeStatus });
    if (!r.ok) return { ok: false, error: CT_ERROR_WORDS[r.error] };
    items.push(...r.items);
  }
  return { ok: true, items };
}

type SendArgs = TrackerArgs & {
  character?: string;
  native_export?: NativeExportArgs;
  replace?: boolean;
  ct_model?: string;
  dry_run?: boolean;
  confirm?: string;
};

async function sendTool(ctx: McpCtx, a: SendArgs): Promise<Obj> {
  await assertGate(ctx);
  const db = dbCt(ctx.admin);
  const call = ctCaller();
  const plan = await planOf(ctx, db, call, a);
  const scope = { tokenId: ctx.tokenId, userId: ctx.userId };
  const hasVideo = plan.sendable.some((s) => kindOfUrl(s.url) === "video");
  const modelProblems = plan.models.filter((m) => !m.model);

  if (a.dry_run) {
    const st = plan.sendable.length ? await statesOf(ctx, db, call, plan.sendable.map((s) => s.target)) : ({ ok: true, items: [] } as const);
    const stateOf = new Map(st.ok ? st.items.map((k) => [k.labId, k]) : []);
    const k = (s: CtPicked) => stateOf.get(labIdOf(s.target.generation_id, s.target.media_index));
    const where = plan.sendable.map((s) => trackerPlaceOf(k(s), a.replace === true));
    const pictures = plan.sendable.filter((s) => kindOfUrl(s.url) === "image").length;
    const ready = plan.sendable.length > 0 && modelProblems.length === 0;
    return {
      dry_run: true,
      show_the_person: {
        what: "Send to the Content Tracker",
        from: plan.from,
        files: plan.sendable.length,
        pictures,
        videos: plan.sendable.length - pictures,
        character: [...new Set(plan.models.map((m) => m.character))].join(", ") || null,
        content_tracker_model: plan.models.map((m) => ({ character: m.character, model: m.model ?? "NOT SET", ...(m.setBySend ? { set_by_this_send: true } : {}) })),
        native_export: nativeExportWords(plan.nativeExport, hasVideo),
        will_be_sent: where.filter((w) => w === "new" || w === "replace").length,
        ...(a.replace ? { of_them_replaced: where.filter((w) => w === "replace").length } : {}),
        already_in_the_tracker: where.filter((w) => w === "in").length,
        on_their_way: where.filter((w) => w === "on its way").length,
        ...(plan.missing.length ? { cannot_go: plan.missing.length } : {}),
        ...(st.ok ? {} : { note: `The Content Tracker's state could not be read (${st.error}): files already there are answered "already" by the send itself.` }),
      },
      native_export_settings: plan.nativeExport,
      files: plan.sendable.map((s, n) => ({ id: s.id, url: s.url, ...(where[n] !== "new" ? { tracker: where[n] } : {}) })),
      ...(plan.missing.length ? { cannot_go: plan.missing.slice(0, 60) } : {}),
      ...(modelProblems.length
        ? { missing_model: modelProblems.map((m) => ({ character: m.character, problem: m.problem, ...(m.models ? { models: m.models.slice(0, 60) } : {}) })) }
        : {}),
      ...(ready ? { confirm: confirmCodeOf(scope, plan.request), confirm_valid_min: CONFIRM_TTL_MIN } : {}),
      next: !plan.sendable.length
        ? "None of these files can go (cannot_go says why): tell the person."
        : modelProblems.length
          ? "Her Content Tracker model is not known: ask the person which of `models` is hers, then dry run again with ct_model. No confirm code until it is set."
          : "Show the person show_the_person (the files as pictures with view_media) and ask whether to send them. Only after their yes: call again " +
            "with the same request and confirm = this code. Do not send on your own.",
    };
  }

  const ok = checkConfirm(scope, plan.request, a.confirm);
  if (!ok.ok) throw new McpRefusal(CT_TOOL_WORDS.confirm(ok.why));
  if (modelProblems.length) throw new McpRefusal(`Her Content Tracker model is not known (${modelProblems.map((m) => m.character).join(", ")}): dry run again with ct_model. Nothing was sent.`);

  if (plan.setModel) {
    const set = await setCtModel(db, call, ctx.userId, plan.setModel.characterId, plan.setModel.model);
    if (!set.ok) throw new McpRefusal(`Her Content Tracker model could not be saved (${set.error}). Nothing was sent.`);
  }
  const by = await byOfToken(ctx);
  const results: CtExportItemResult[] = [];
  for (let i = 0; i < plan.sendable.length; i += CT_EXPORT_MAX) {
    results.push(
      ...(await exportOutputs(db, call, ctx.userId, plan.sendable.slice(i, i + CT_EXPORT_MAX).map((s) => ({ ...s.target, character_id: s.characterId })), {
        characterId: plan.askedCharacter,
        by,
        nativeExport: plan.nativeExport,
        enqueueNativeExport: enqueueCtNativeExport,
        ...(a.replace ? { replace: true } : {}),
        onFailed: reportCtFailuresAfter,
      })),
    );
  }
  const names = (id: string) => plan.models.find((m) => m.characterId === id)?.character ?? id;
  const sent = results.filter((r) => r?.ok && !r.already);
  const already = results.filter((r) => r?.ok && r.already);
  const failed = results.map((r, n) => ({ r, s: plan.sendable[n] })).filter(({ r }) => !r?.ok);
  return {
    sent: sent.length,
    ...(plan.nativeExport.enabled ? { native_export: nativeExportWords(plan.nativeExport, hasVideo) } : { native_export: "Off" }),
    already_there: already.length,
    failed: failed.length,
    ...(failed.length ? { failures: failed.slice(0, 60).map(({ r, s }) => ({ file: s.id, why: r ? whyNotOf(r, names) : CT_ERROR_WORDS.lab_error })) } : {}),
    ...(plan.setModel ? { content_tracker_model_saved: { character: names(plan.setModel.characterId), model: plan.setModel.model } } : {}),
    next: plan.nativeExport.enabled
      ? "Each file is re-encoded on the app's worker, then goes into the Content Tracker (about a minute a picture, more for a video; many at once queue). content_tracker_status with the same files shows where they are."
      : "content_tracker_status with the same files shows where they are.",
  };
}

async function statusTool(ctx: McpCtx, a: TrackerArgs): Promise<Obj> {
  await assertGate(ctx);
  const picked = await pickedOf(ctx, a);
  if (picked.items.length > CT_TOOL_MAX) throw new McpRefusal(CT_TOOL_WORDS.tooMany(picked.items.length));
  if (!picked.items.length) throw new McpRefusal(CT_TOOL_WORDS.nothingToRead);
  const st = await statesOf(ctx, dbCt(ctx.admin), ctCaller(), picked.items.map((p) => p.target));
  if (!st.ok) throw new McpRefusal(`The Content Tracker didn't answer: ${st.error}`);
  const files = picked.items.map((p, n) => {
    const k = st.items[n];
    const where = !k?.state ? "not sent" : k.nativePending === "failed" ? "in the tracker; its Native Export failed" : k.nativePending ? `in the tracker; Native Export ${k.nativePending}` : k.state === "done" ? "in the tracker" : k.state;
    return {
      id: p.id,
      url: p.url,
      where,
      ...(k?.model ? { model: k.model } : {}),
      ...(typeof k?.nativeExport === "boolean" ? { native_export: k.nativeExport } : {}),
      ...(k?.at ? { at: k.at } : {}),
      ...(k?.by ? { by: k.by } : {}),
      ...(k?.error ? { error: k.error } : {}),
      ...(k?.openUrl ? { open: k.openUrl } : {}),
    };
  });
  const count = (w: (f: (typeof files)[number]) => boolean) => files.filter(w).length;
  return {
    from: picked.from,
    files: files.length,
    in_the_tracker: count((f) => f.where.startsWith("in the tracker")),
    with_native_export: count((f) => f.native_export === true),
    on_their_way: count((f) => f.where === "queued" || f.where === "running"),
    failed: count((f) => f.where === "failed" || f.where.endsWith("failed")),
    not_sent: count((f) => f.where === "not sent"),
    list: files,
    ...(picked.missing.length ? { not_found: picked.missing.slice(0, 60) } : {}),
  };
}

const COUNTRIES = NATIVE_EXPORT_COUNTRY_LIST.map((c) => c.key) as [string, ...string[]];
const DEVICES = NATIVE_EXPORT_DEVICE_LIST.map((d) => d.key) as [string, ...string[]];
const PLATFORMS = NATIVE_EXPORT_PLATFORM_LIST.map((p) => p.key) as [string, ...string[]];

const FILES_ARGS = {
  folder: z.string().regex(UUID_RE).optional().describe("a Saved folder's id (find_media source saved lists them): every output saved in it and its subfolders"),
  folder_name: z.string().min(1).max(200).optional().describe('or the Saved folder by its name or path, e.g. "Elena / outdoor carousel picks" (any case)'),
  files: z
    .array(z.string().min(8).max(2000))
    .min(1)
    .max(CT_TOOL_MAX)
    .optional()
    .describe("or the files: our storage URLs (find_media, get_run), a generation id (every file it shows) or <generation id>#<n> (its n-th file, the app's Copy ID)"),
};

export function registerAppTracker(server: McpServer, ctx: McpCtx): void {
  server.registerTool(
    "send_to_content_tracker",
    {
      title: "Send to the Content Tracker",
      description:
        "Sends the account's own pictures and videos to the agency's Content Tracker, as the app's \"Send to the Content Tracker\" does, with " +
        "Native Export ON by default (each file re-encoded with an iPhone's look and metadata on a copy; the original stays as it is). Name " +
        `the files one way: folder / folder_name (a Saved folder: every output in it and its subfolders) or files (at most ${CT_TOOL_MAX}). ` +
        "Only files saved in a character's Saved folder go (the app's rule; the dry run says which can't and why). SENDS ONLY ON THE PERSON'S " +
        "YES: first call it with dry_run: true (free, nothing sent) and show the person show_the_person — the files (view_media shows them), " +
        "the character, her Content Tracker model and the Native Export settings — then, after their yes, call it again with the same request " +
        "and confirm = the dry run's code. Native Export starts from her saved settings (else iPhone 17 Pro Max, United States, a random city, " +
        "original size); native_export changes them (enabled: false sends the files as they are). Files already in the Content Tracker are " +
        "not sent twice (replace: true gives those without Native Export the Native Export file). Free: no provider is called.",
      inputSchema: {
        ...FILES_ARGS,
        character: z.string().min(1).max(80).optional().describe(`the character they go for, when a file is saved for several (${CHARACTER_ARG})`),
        native_export: z
          .object({
            enabled: z.boolean().optional().describe("Native Export on (default true)"),
            device: z.enum(DEVICES).optional().describe("the phone the files look shot on"),
            country: z.enum(COUNTRIES).optional().describe("where they look shot (any = anywhere)"),
            city: z.string().min(1).max(60).optional().describe('a city of that country, e.g. "Los Angeles" (left out = a random one)'),
            platform: z.enum(PLATFORMS).optional().describe("the size (original = the file's own)"),
            advanced: z.boolean().optional().describe("videos: the enhanced two-pass export"),
            self_overlay: z.boolean().optional().describe("videos, enhanced: its blend pass (default true)"),
            remove_audio: z.boolean().optional().describe("videos: take the sound out"),
          })
          .optional()
          .describe("Native Export: on by default, with her saved settings (each field changes one)"),
        replace: z.boolean().optional().describe("true = files already in the Content Tracker without Native Export get their file replaced by the Native Export one"),
        ct_model: z.string().min(1).max(120).optional().describe("her Content Tracker model, when the dry run's missing_model asks for it (one of its models); saved on her for the next sends"),
        dry_run: z.boolean().optional().describe("true = what would go, and the confirm code; nothing is sent. Always first"),
        confirm: z.string().max(40).optional().describe("the dry run's confirm code, after the person said yes to what it showed"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async (a) => ({ content: [jsonText(await sendTool(ctx, a))] }),
  );

  server.registerTool(
    "content_tracker_status",
    {
      title: "Content Tracker status",
      description:
        "Where files are in the agency's Content Tracker: in it (with its model, whether its file is the Native Export one, when and by whom), " +
        "on their way (queued or running on the app's worker), failed, or not sent. Name them as send_to_content_tracker does: folder / " +
        "folder_name or files. Free, changes nothing.",
      inputSchema: FILES_ARGS,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (a) => ({ content: [jsonText(await statusTool(ctx, a))] }),
  );
}
