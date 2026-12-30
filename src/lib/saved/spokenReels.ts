// SP1 (2026-12-30, Adam: "les Reels d'Anna arrivent dans le dossier d'Anna et dans Imported") — a reel a real model
// filmed speaking her language, sent from the CRM's app: it lands in Saved, in her character's own folder, as Imported.
// The team then dubs it (Dubbing + Lip-sync) and sends the result to the Content Tracker, both as they are.
// SERVER ONLY — POST /api/agency/spoken-reels; the doc: docs/changes/2026-12-30-spoken-reels-sp1.md.
//   start   → a signed PUT straight to the storage (300 MB never go through a function)
//   done    → the file checked, a MOV / M4V put in an MP4 (copied, never re-encoded; the MOV stays on the storage), ONE
//             upload row (saved/upload.uploadRowOf — Imported, no character: her folder says who) saved in her folder
//   remove  → she took it back: the Lab's Trash (nothing deleted), unless the team already did something with it
// ONE row per source_id, with no migration: the row's id is made from the account and the source_id (spokenRowId), so a
// second call, or two at once, meet the primary key. Everything after the insert may run again.
// A read that fails THROWS: "not used" is never answered for want of an answer.
import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { UPLOAD_MAX_BYTES, bareType, typeOfExt } from "@/lib/mediaTypes";
import { characterFolder, dbSaved, saveOutputs } from "@/lib/saved/store";
import { dbTrash, restoreRows, trashRows } from "@/lib/saved/trash";
import { UPLOAD_AS_KEY, cleanName, uploadRowOf } from "@/lib/saved/upload";
import { ctNamesOf } from "@/lib/ctExport/photos";
import { matchCharacter, type CharacterRow } from "@/lib/wardrobeRawIntake";
import type { R2Head } from "@/lib/r2";
import type { VideoFacts } from "@/lib/saved/spokenVideo";

export type SpokenCode =
  | "bad_token" | "wrong_key" | "account_inactive" | "bad_body" | "character_not_found" | "too_big" | "not_found" | "server_error" | "not_set_up";

/** a refusal in the route's own words */
export class SpokenRefusal extends Error {
  constructor(readonly status: number, readonly code: SpokenCode, message: string) {
    super(message);
    this.name = "SpokenRefusal";
  }
}
const badBody = (why: string) => new SpokenRefusal(400, "bad_body", why);

/** what is taken: the type → its extension. A MOV / M4V becomes an MP4 (Saved takes MP4 / WebM only) */
const EXT_OF: Readonly<Record<string, string>> = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "video/x-m4v": "m4v" };
const isMov = (ext: string): boolean => ext === "mov" || ext === "m4v";
/** a MOV is copied once in /tmp, which holds 500 MB: under it, with room to spare */
export const MOV_MAX_BYTES = 400 * 1024 * 1024;
export const maxBytesOf = (ext: string): number => (isMov(ext) ? MOV_MAX_BYTES : UPLOAD_MAX_BYTES.video);
const tooBig = (ext: string) => new SpokenRefusal(413, "too_big", `the video is bigger than ${Math.round(maxBytesOf(ext) / 1024 / 1024)} MB`);

const SOURCE_RE = /^[A-Za-z0-9_-]{10,100}$/;
export type SpokenBody =
  | { action: "start"; source_id: string; model: string; name: string; type: string; ext: string; bytes: number }
  | { action: "done"; source_id: string; model: string; name: string; key: string; title: string | null }
  | { action: "remove"; source_id: string };

const text = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

/** the request's body, checked (throws SpokenRefusal). Pure. */
export function readSpokenBody(b: unknown): SpokenBody {
  if (!b || typeof b !== "object" || Array.isArray(b)) throw badBody("expected a JSON object");
  const o = b as Record<string, unknown>;
  const source_id = typeof o.source_id === "string" && SOURCE_RE.test(o.source_id) ? o.source_id : null;
  if (!source_id) throw badBody("source_id: 10 to 100 letters, digits, _ or -");
  if (o.action === "remove") return { action: "remove", source_id };
  if (o.action !== "start" && o.action !== "done") throw badBody('action: "start", "done" or "remove"');
  const model = text(o.model, 200);
  if (!model) throw badBody("model: the character's name");
  if (!text(o.name, 400)) throw badBody("name: the file's name");
  const name = cleanName(o.name, "video");
  if (o.action === "done") {
    const key = typeof o.key === "string" && o.key.length <= 300 ? o.key : "";
    if (!key) throw badBody("key: the one start answered");
    return { action: "done", source_id, model, name, key, title: text(o.title, 200) || null };
  }
  // a type that says nothing (a file picker's "" / octet-stream) → the name's extension
  const said = bareType(o.type);
  const type = said === "" || said === "application/octet-stream" ? (typeOfExt(/\.([a-z0-9]{2,5})$/i.exec(name)?.[1]?.toLowerCase()) ?? "") : said;
  const ext = Object.hasOwn(EXT_OF, type) ? EXT_OF[type] : null;
  if (!ext) throw badBody("type: a video (MP4, MOV, M4V or WebM)");
  const bytes = o.bytes;
  if (typeof bytes !== "number" || !Number.isInteger(bytes) || bytes <= 0) throw badBody("bytes: the file's size");
  if (bytes > maxBytesOf(ext)) throw tooBig(ext);
  return { action: "start", source_id, model, name, type, ext, bytes };
}

const sha = (s: string): string => createHash("sha256").update(s).digest("hex");
/** the row's id: always the same for this account and source_id (a UUID's shape, version 4's bits). Pure. */
export function spokenRowId(account: string, sourceId: string): string {
  const h = sha(`spoken-reel\n${account.toLowerCase()}\n${sourceId}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const tagOf = (sourceId: string): string => `spoken-${sha(sourceId).slice(0, 16)}`;
/** a new key at each start: an address signed earlier can never write over a file already filed */
export const spokenKey = (account: string, sourceId: string, ext: string): string => `uploads/${account}/${tagOf(sourceId)}-${randomUUID().slice(0, 8)}.${ext}`;
/** done's key: one start gave, for this account AND this source_id → its extension, else null. Pure. */
export function readSpokenKey(key: string, account: string, sourceId: string): string | null {
  const head = `uploads/${account}/${tagOf(sourceId)}-`;
  if (!key.startsWith(head)) return null;
  return /^[0-9a-f]{8}\.(mp4|webm|mov|m4v)$/.exec(key.slice(head.length))?.[1] ?? null;
}

export type SpokenRow = { id: string; trashed_at: string | null; archived_at: string | null; created_at: string; image_urls: string[] | null; params: unknown };
type UploadNote = { source_id?: string; folder_id?: string; removed_at?: string } & Record<string, unknown>;
const paramsOf = (r: SpokenRow): Record<string, unknown> => (r.params && typeof r.params === "object" ? (r.params as Record<string, unknown>) : {});
const noteOf = (r: SpokenRow): UploadNote => (paramsOf(r).upload ?? {}) as UploadNote;
/** in the Trash because `remove` put it there (the same moment on both) — not by someone's hand. Pure. */
export function removedByCaller(r: SpokenRow): boolean {
  const at = noteOf(r).removed_at;
  return !!at && !!r.trashed_at && Date.parse(at) === Date.parse(r.trashed_at);
}

/** what the core needs beside the database (the route: R2 and ffmpeg) */
export type SpokenDeps = {
  base: string;
  sign(key: string, type: string, bytes: number): Promise<string>;
  head(key: string): Promise<R2Head | null>;
  probe(url: string, ext: string): Promise<VideoFacts>;
  remux(url: string, key: string, codec: string): Promise<number>;
  /** does the Content Tracker hold this row's file, or is it on its way there (throws when it does not answer) */
  sentToCt(rowId: string): Promise<boolean>;
};
export type SpokenCaller = { account: string; actor: string | null };
export type SpokenAnswer =
  | { ok: true; state: "upload"; put_url: string; key: string; headers: Record<string, string> }
  | { ok: true; state: "done"; id: string; already?: boolean }
  | { ok: true; state: "removed" | "used" | "absent" };

export async function spokenReel(admin: SupabaseClient, who: SpokenCaller, b: SpokenBody, deps: SpokenDeps): Promise<SpokenAnswer> {
  const { account, actor } = who;
  const id = spokenRowId(account, b.source_id);
  const saved = dbSaved(admin, { by: actor });
  const trash = dbTrash(admin);

  const readRow = async (): Promise<SpokenRow | null> => {
    const { data, error } = await admin.from("generations").select("id, trashed_at, archived_at, created_at, image_urls, params").eq("user_id", account).eq("id", id);
    if (error) throw new Error(`the reel's row read: ${error.message}`);
    return ((data ?? []) as SpokenRow[])[0] ?? null;
  };
  /** the character the Content Tracker calls `model`: by the name(s) the exports send her under (ctNamesOf — "Anna Lush" is
   *  its "Anna"), else by her own name */
  const herOf = async (model: string): Promise<{ id: string; name: string }> => {
    const { data, error } = await admin.from("characters").select("id, name, settings, agency_names").eq("user_id", account);
    if (error) throw new Error(`characters read: ${error.message}`);
    const read = (data ?? []) as { id: string; name: unknown; settings: { retired?: unknown } | null; agency_names?: string[] | null }[];
    const rows: CharacterRow[] = read.map((r) => ({ id: r.id, name: typeof r.name === "string" ? r.name : "", retired: r.settings?.retired === true }));
    const known = matchCharacter(model, read.flatMap((r, i) => ctNamesOf(r).map((name) => ({ ...rows[i], name }))));
    if (known.kind === "one") return { id: known.id, name: rows.find((r) => r.id.toLowerCase() === known.id)!.name };
    const m = known.kind === "many" ? known : matchCharacter(model, rows);
    if (m.kind === "one") return { id: m.id, name: m.name };
    throw new SpokenRefusal(404, "character_not_found", m.kind === "many" ? `${m.count} characters are named "${model}"` : `no character is named "${model}"`);
  };
  /** the reel's saves in the account's own folders (the Trash's is not one) */
  const ownSaves = async () => {
    const [folders, saves] = await Promise.all([saved.folders(account), saved.saves(account, { generationIds: [id] })]);
    const own = new Set(folders.map((f) => f.id));
    return saves.filter((s) => own.has(s.folder_id));
  };
  /** an arrived reel, made sure of: sent again after her own remove → out of the Trash; its save not written (a call cut
   *  short) → written. One the team moved or trashed stays where they put it. */
  const settle = async (row: SpokenRow): Promise<void> => {
    if (row.archived_at) return;
    if (row.trashed_at) {
      if (!removedByCaller(row)) return;
      await restoreRows(trash, account, [id]);
    }
    if ((await ownSaves()).length) return;
    const folder = noteOf(row).folder_id;
    if (!folder) throw new Error("the reel's folder is not on its row");
    const a = await saveOutputs(saved, account, folder, [id]);
    if (a.missing.length) throw new Error("the reel could not be saved in her folder");
  };

  if (b.action === "remove") {
    const row = await readRow();
    if (!row) return { ok: true, state: "absent" };
    if (row.trashed_at || row.archived_at) return { ok: true, state: "removed" };
    const note = noteOf(row);
    if (paramsOf(row)[UPLOAD_AS_KEY]) return { ok: true, state: "used" }; // counted as Generated / Original by hand
    if ((await ownSaves()).some((s) => s.folder_id !== note.folder_id)) return { ok: true, state: "used" }; // moved, or saved elsewhere too
    if (await madeFrom(admin, account, row)) return { ok: true, state: "used" };
    if (await deps.sentToCt(id)) return { ok: true, state: "used" };
    const at = new Date().toISOString();
    // the mark first: it only counts once trashed_at says the same moment. Someone counting it by hand meanwhile → used
    const { data, error } = await admin
      .from("generations")
      .update({ params: { ...paramsOf(row), upload: { ...note, removed_at: at } } })
      .eq("user_id", account)
      .eq("id", id)
      .is("trashed_at", null)
      .is(`params->>${UPLOAD_AS_KEY}`, null)
      .select("id");
    if (error) throw new Error(`the remove's mark: ${error.message}`);
    if (!(data ?? []).length) return { ok: true, state: (await readRow())?.trashed_at ? "removed" : "used" };
    await trashRows(trash, account, [id], at, actor);
    return { ok: true, state: "removed" };
  }

  const there = await readRow();
  if (there) {
    await settle(there);
    return b.action === "start" ? { ok: true, state: "done", id } : { ok: true, state: "done", id, already: true };
  }

  if (b.action === "start") {
    await herOf(b.model); // refused before 300 MB are sent
    const key = spokenKey(account, b.source_id, b.ext);
    return { ok: true, state: "upload", put_url: await deps.sign(key, b.type, b.bytes), key, headers: { "Content-Type": b.type } };
  }

  const ext = readSpokenKey(b.key, account, b.source_id);
  if (!ext) throw badBody("key: not one start gave for this source_id");
  const her = await herOf(b.model);
  const head = await deps.head(b.key);
  if (!head) throw new SpokenRefusal(404, "not_found", "the file is not on the storage — send it to put_url first");
  if (!head.size) throw badBody("the file is empty");
  if (head.size > maxBytesOf(ext)) throw tooBig(ext);
  const sent = `${deps.base}/${b.key}`;
  const facts = await deps.probe(sent, ext);
  let [url, bytes, name] = [sent, head.size, b.name];
  if (isMov(ext)) {
    const key = b.key.replace(/\.\w+$/, ".mp4");
    // made by an earlier call whose row was not written → kept (an object is whole or not there at all)
    bytes = (await deps.head(key))?.size || (await deps.remux(sent, key, facts.codec));
    url = `${deps.base}/${key}`;
    name = name.replace(/\.(mov|m4v)$/i, ".mp4");
  }
  const folder = await characterFolder(saved, account, her);
  const base = uploadRowOf({ url, kind: "video", name, bytes, width: facts.width, height: facts.height, duration: facts.duration }, { id, userId: account, startedBy: actor, now: new Date().toISOString() });
  const params = base.params as Record<string, unknown>;
  const row = {
    ...base,
    ...(b.title ? { prompt: `${b.title} · ${name}` } : {}),
    params: { ...params, upload: { ...(params.upload as object), source_id: b.source_id, folder_id: folder.id, ...(b.title ? { title: b.title } : {}), ...(url === sent ? {} : { sent }) } },
  };
  const { data, error } = await admin.from("generations").upsert(row, { onConflict: "id", ignoreDuplicates: true }).select("id");
  if (error) throw new Error(`generations insert: ${error.message}`);
  const now = await readRow();
  if (!now) throw new Error("the reel's row was not found after its insert");
  await settle(now);
  return { ok: true, state: "done", id, already: !(data ?? []).length };
}

/** where a run names the files it works on: the Studio's stamp, the reel a video engine takes */
const RUN_FILES = ["params->studio->>pictures", "inputs->>video", "inputs->>clip", "inputs->>source", "inputs->>reel"] as const;
/** where a row does: a model run's inputs, an edit's (or a trim's) origin, an output added from outside */
const ROW_FILES = ["params->run->>inputs", "params->edit->from->>url", "params->outside->>source"] as const;

/** has anything been started or made from this reel since it arrived */
export async function madeFrom(admin: SupabaseClient, account: string, row: SpokenRow): Promise<boolean> {
  const stem = /\/(spoken-[0-9a-f]{16}-[0-9a-f]{8})\.\w+$/.exec(row.image_urls?.[0] ?? "")?.[1];
  if (!stem) throw new Error("the reel's file is not one of this route's");
  const names = (paths: readonly string[]) => paths.map((p) => `${p}.like.*${stem}*`).join(",");
  const [runs, rows] = await Promise.all([
    admin.from("workflow_runs").select("id").eq("user_id", account).gte("created_at", row.created_at).or(names(RUN_FILES)).limit(1),
    admin.from("generations").select("id").eq("user_id", account).gte("created_at", row.created_at).neq("id", row.id).or(`${names(ROW_FILES)},params->edit->from->>row.eq.${row.id}`).limit(1),
  ]);
  if (runs.error) throw new Error(`runs read: ${runs.error.message}`);
  if (rows.error) throw new Error(`outputs read: ${rows.error.message}`);
  return !!(runs.data?.length || rows.data?.length);
}
