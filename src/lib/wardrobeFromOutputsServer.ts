// SV5 / RD1 / RD2a · Save to Library on the server — the deps of src/lib/wardrobeFromOutputs.ts built on the service-role
// client and R2 for ONE account, and the save itself (fileOutputsToLibrary + the outfit index's bookkeeping). SERVER ONLY
// (Vercel: it reads saved/store, which uses next/server's after). Two callers, one code path:
//   POST /api/wardrobe/from-outputs  — the Studio's Save to Library (the person's session: account, owner ids, actor)
//   src/lib/wardrobeCleanBatchServer.ts — RD2a's auto-save of a Library "Clean outfits" try (the run's account; the actor =
//                                        the person who launched it, workflow_runs.started_by)
// The detail of each read (moved here unchanged from the route, RD2a): the route's header.
//   saveOutputsToLibrary(admin, user, body) → fileOutputsToLibrary's answer; a filed copy whose raws could not be told →
//                                            the account's cached outfit index dropped (else its new pairs were added)

import { needsTags } from "@/lib/outfitTags";
import { tagOutfitsLater } from "@/lib/outfitTagsServer";
import type { SupabaseClient } from "@supabase/supabase-js";
import { copyInR2, headR2 } from "@/lib/r2";
import { dbSaved } from "@/lib/saved/store";
import { WARDROBE_COLS, nextWardrobeSort, referencePictureSize, toWardrobeItem, wardrobeDbError } from "@/lib/wardrobeServer";
import { probePicture } from "@/lib/picturePreflight";
import type { WardrobeItem } from "@/lib/wardrobe";
import { linksOf, readAccountCharacter, writeCharacterLinks } from "@/lib/wardrobeLinks";
import { addOutfitPairs, writeMadeFrom } from "@/lib/wardrobeOutfitIndexServer";
import type { IndexedPair } from "@/lib/wardrobeExtractedFrom";
import { dropOutfitIndex } from "@/lib/wardrobePairsCache";
import { FROM_OUTPUTS_FOLDER, fileOutputsToLibrary, type FromOutputsBody, type FromOutputsDeps, type FromOutputsDone, type Refusal } from "@/lib/wardrobeFromOutputs";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const chunk = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
/** urls as a Postgres array literal (PostgREST `ov`), as saved/store rowIdsOfUrls writes it */
const arrayLit = (part: readonly string[]) => `{${part.map((u) => `"${u.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")}}`;
/** a picture's size from its first 64 KB (PNG / WebP / most JPEGs), else the whole probe (a JPEG with a large EXIF head) */
const HEAD_BYTES = 64 * 1024;
const probeHead = async (url: string) => {
  const f = await probePicture(url, fetch, HEAD_BYTES).catch(() => null);
  return f && f.width && f.height ? f : probePicture(url);
};

/** the account a save is made for: its id, its owner-id set (storageOwners.ts — the own-file rule), the person (or null) */
export type LibraryAccount = { id: string; ownerIds: readonly string[]; actor: string | null };

/** Save to Library's deps for `user` on the service-role client and R2, and `told` = the filed copies whose raws became
 *  known (their pairs added to the cached index) — filled as the save runs. Exported for the RD2a golden (its read-only
 *  check swaps the writes for recorders). */
export function libraryDeps(admin: SupabaseClient, user: LibraryAccount): { deps: FromOutputsDeps; told: Set<string> } {
  const saved = dbSaved(admin);
  const actor = user.actor;
  /** the account's rows for these urls (url → its oldest row), one read per 50 */
  const rowsAt = async (urls: readonly string[]): Promise<Map<string, WardrobeItem>> => {
    const out = new Map<string, WardrobeItem>();
    for (const part of chunk(urls, 50)) {
      const { data, error } = await admin.from("wardrobe_items").select(WARDROBE_COLS).eq("user_id", user.id).in("url", part).order("created_at", { ascending: true });
      if (error) throw wardrobeDbError(error);
      for (const r of (data ?? []) as Obj[]) if (typeof r.url === "string" && !out.has(r.url)) out.set(r.url, toWardrobeItem(r));
    }
    return out;
  };
  /** RD1p: the filed copies whose raws are known (their pairs added to the cached index) */
  const told = new Set<string>();
  // the outputs' generations rows (url → row id), read once (the promise shared) for the ownership check and RD1's runs
  let rowIds: Promise<Map<string, string>> | null = null;
  const rowsOf = (urls: readonly string[]) => (rowIds ??= saved.rowIdsOfUrls(user.id, urls));
  // the folder's next sort, read with the first reads (the insert comes after the copies)
  let sortRead: Promise<number> | null = null;
  const sortSoon = () => (sortRead ??= nextWardrobeSort(admin, user.id, "outfit", FROM_OUTPUTS_FOLDER));
  const deps: FromOutputsDeps = {
    character: async (id) => {
      const c = await readAccountCharacter(admin, user.id, id);
      return c ? { id: c.id, name: c.name } : null;
    },
    ownOutputs: async (urls) => new Set((await rowsOf(urls)).keys()),
    head: headR2,
    copy: copyInR2,
    // the account's rows for these urls, ONE read — each url's oldest row (findWardrobeItemByUrl's choice)
    findByUrls: async (urls) => {
      sortSoon().catch(() => {});
      return rowsAt(urls);
    },
    size: (url) => referencePictureSize(url, { width: null, height: null }, probeHead),
    // the new rows, ONE insert, last in the folder in their order. RD1p: conflict-safe (on conflict do nothing on the
    // unique (user_id, url) index) — a row another save made meanwhile is read back and answered as "already"
    insertMany: async (rows) => {
      const sort = await sortSoon();
      const { data, error } = await admin
        .from("wardrobe_items")
        .upsert(
          rows.map(({ url, width, height }, i) => ({ user_id: user.id, kind: "outfit", folder: FROM_OUTPUTS_FOLDER, url, name: null, width, height, sort: sort + i, ...(actor ? { uploaded_by: actor } : {}) })),
          { onConflict: "user_id,url", ignoreDuplicates: true },
        )
        .select(WARDROBE_COLS);
      if (error) throw wardrobeDbError(error);
      const byUrl = new Map(((data ?? []) as Obj[]).map((r) => [String(r.url), toWardrobeItem(r)]));
      const late = rows.filter((r) => !byUrl.has(r.url)).map((r) => r.url);
      const theirs = late.length ? await rowsAt(late) : new Map<string, WardrobeItem>();
      return rows.map((r) => {
        const it = byUrl.get(r.url);
        if (it) return it;
        const other = theirs.get(r.url);
        if (!other) throw new Error("wardrobe_items insert: a row is missing from the answer");
        return { ...other, already: true };
      });
    },
    link: (itemIds, characterId, path) => writeCharacterLinks(admin, user.id, actor, { itemIds: [...itemIds], characterId, on: true, path }),
    // RD1: each output's row → its run (params.workflow.runId) → the run's Studio stamp, else its parent's (the account's only)
    // RD1c: the generations read by the outputs' urls BESIDE the ownership read; kept: the rows that read answers
    // RD1l: kept per output (output url → its run's stamp, else its parent's) — Save to Library's made_from needs which
    // output came from which extraction; the raw → Done reads the same stamps
    stampsByOutput: async (urls) => {
      const [rows, gensRead] = await Promise.all([
        rowsOf(urls),
        Promise.all(chunk(urls, 50).map((part) => admin.from("generations").select("id, params, image_urls").eq("user_id", user.id).is("archived_at", null).filter("image_urls", "ov", arrayLit(part)))),
      ]);
      const ge = gensRead.find((g) => g.error)?.error;
      if (ge) throw new Error(`generations read: ${ge.message}`);
      const ids = new Set(rows.values());
      const gens = gensRead.flatMap((g) => (g.data ?? []) as Obj[]).filter((g) => ids.has(String(g.id)));
      const out = new Map<string, unknown>();
      if (!gens.length) return out;
      const runOf = (g: Obj) => (isObj(g.params) && isObj(g.params.workflow) ? String(g.params.workflow.runId ?? "") : "");
      const runIds = [...new Set(gens.map(runOf).filter((x) => UUID_RE.test(x)))];
      const runsOf = async (want: readonly string[]): Promise<Obj[]> => {
        if (!want.length) return [];
        const { data, error } = await admin.from("workflow_runs").select("id, params, parent_run_id").eq("user_id", user.id).in("id", [...want]);
        if (error) throw new Error(`workflow_runs read: ${error.message}`);
        return (data ?? []) as Obj[];
      };
      const runs = await runsOf(runIds);
      const stampOf = (r: Obj): unknown => (isObj(r.params) ? r.params.studio : undefined);
      const parents = await runsOf([...new Set(runs.filter((r) => !isObj(stampOf(r)) && typeof r.parent_run_id === "string").map((r) => String(r.parent_run_id)))]);
      const byId = new Map([...runs, ...parents].map((r) => [String(r.id).toLowerCase(), r]));
      const asked = new Set(urls);
      for (const g of gens) {
        const r = byId.get(runOf(g).toLowerCase());
        if (!r) continue;
        const own = stampOf(r);
        const stamp = isObj(own) ? own : typeof r.parent_run_id === "string" ? stampOf(byId.get(r.parent_run_id.toLowerCase()) ?? {}) : undefined;
        if (!isObj(stamp)) continue;
        if (Array.isArray(g.image_urls)) for (const u of g.image_urls) if (typeof u === "string" && asked.has(u) && !out.has(u)) out.set(u, stamp);
      }
      return out;
    },
    // RD1l: the stored link (supabase/phase-rd1l-wardrobe-made-from.sql) — only where still null; the column missing →
    // nothing written (the derived chain keeps finding the pair)
    // RD1p: the new pairs added to the account's cached index first (stored = derived: right even if the write fails)
    madeFrom: async (rows, ctx) => {
      const copyOf = new Map(ctx.copies.map((c) => [c.id.toLowerCase(), c]));
      const rawUrlOf = new Map(ctx.raws.map((r) => [r.id.toLowerCase(), r.url]));
      const pairs: IndexedPair[] = [];
      for (const r of rows) {
        const c = copyOf.get(r.id);
        if (!c) continue;
        told.add(r.id);
        for (const raw of r.madeFrom) {
          const rawUrl = rawUrlOf.get(raw);
          if (rawUrl) pairs.push({ clean: r.id, cleanUrl: c.url, cleanAt: c.created_at ?? null, raw, rawUrl, by: "made_from" });
        }
      }
      addOutfitPairs(user.id, pairs);
      await writeMadeFrom(admin, user.id, rows);
    },
    itemsOfUrls: async (urls) => {
      const out: { id: string; url: string }[] = [];
      for (const part of chunk(urls, 50)) {
        const { data, error } = await admin.from("wardrobe_items").select("id, url").eq("user_id", user.id).in("url", part);
        if (error) throw new Error(`wardrobe_items read: ${error.message}`);
        for (const r of (data ?? []) as { id: string; url: string }[]) out.push({ id: String(r.id), url: String(r.url) });
      }
      return out;
    },
    linksOf: (itemIds) => linksOf(admin, user.id, itemIds),
  };
  return { deps, told };
}

/** Save to Library for `user` (see the header). Throws on a storage or database error (LinksNotSetUp / PathsNotSetUp
 *  included — the route's 503). */
export async function saveOutputsToLibrary(admin: SupabaseClient, user: LibraryAccount, body: FromOutputsBody): Promise<FromOutputsDone | Refusal> {
  const { deps, told } = libraryDeps(admin, user);
  const out = await fileOutputsToLibrary(deps, user.id, user.ownerIds, body);
  if ("error" in out) return out;
  // RD1p: a filed copy whose raws could not be told → the account's outfit index read again next time (else its new
  // pairs were added to it above)
  if (out.items.some((it) => !told.has(it.id.toLowerCase()))) dropOutfitIndex(user.id);
  // OT1: every untagged outfit it filed gets its search tags after the answer (src/lib/outfitTagsServer.ts)
  tagOutfitsLater(admin, user.id, out.items.filter(needsTags).map((it) => it.id));
  return out;
}
