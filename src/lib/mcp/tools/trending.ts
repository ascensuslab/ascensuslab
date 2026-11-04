// MCP tools · trending (opus5-changes/2026-10-02-mcp/PLAN.md "Build contract", slice read): list_trending,
// get_trending_item, list_profiles, list_profile_library, copy_trending_media, mark_trending — the Trending page's
// routes (src/app/api/trending/**) as tools, through the same libs: getSource(userId) (src/lib/trending/source.ts:
// the agency's API when TRENDING_API_URL + TRENDING_API_KEY are set, else the stand-in built from the user's own
// storage — every answer says which in `source`), readQuery's whitelist (shape.ts), copyItemMedia (copy.ts:
// originals byte for byte onto OUR storage, the item re-read by id — the agent never sends a URL), and the [id]
// PATCH's rules for status / models_done. "Todo for model X" is filtered HERE (doneFor, format.ts): the agency
// ignores not_done_by (types.ts NOT_DONE_BY_FILTER) and a profile's library ignores status — as the page does.
// The agency's failures (TrendingSourceError) come back in its own words; signed media links are never returned.
// E2 (2026-10-12, docs/HAIRLINE_PLAN.md E2):
//   • done marks for ANY source — mark_done / unmark_done ({ trending_id } or { handle, network, post_id }, a character,
//     a run): src/lib/trending/marks.ts (source_marks; a feed item also gets the character's agency name in models_done,
//     the agency's answer in `agency`); every list_trending / list_profile_library item answers `done_for` [character ids].
//   • batch copy — copy_trending_media `items` (1–50) answers at once with a job id; the copies run behind it
//     (src/lib/trending/copyJobs.ts, kicked with next/server after()); get_copy_job(id) reports progress (and kicks a
//     batch nobody is advancing). The single `id` path stays synchronous.
//   (No follow / unfollow: the agency manages its followed profiles on its side — Daniel, 2026-10-12.)

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { z } from "zod";
import { BRAND } from "@/lib/brand";
import {
  advanceCopyJob, copyJobDue, copyJobView, createCopyJob, dbCopyJobs, fileViews, MAX_BATCH_ITEMS,
  type CopyJobItem, type CopyJobStore,
} from "@/lib/trending/copyJobs";
import {
  agencyNameFor, agencyNamesOf, dbMarks, doneForItems, keysOfItem, postKeyOfItem, readMarkSource, trendingKey,
  type MarkCharacter, type MarkRow, type MarksStore,
} from "@/lib/trending/marks";
import { actorOf } from "@/lib/team";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
import { answer } from "@/lib/mcp/tools/read";
import { agencyNames } from "@/lib/trending/agencyNames";
import { copyItemMedia, MAX_COPY_FILES } from "@/lib/trending/copy";
import { isDisplayableSourceUrl } from "@/lib/trending/mediaHosts";
import { isOwnStorageUrl } from "@/lib/media";
import { doneFor } from "@/lib/trending/format";
import { HANDLE_RE, ITEM_ID_RE, NETWORK_RE, readQuery } from "@/lib/trending/shape";
import { getSource, TrendingSourceError, type TrendingSource } from "@/lib/trending/source";
import { MAX_MODEL_NAME, MAX_MODELS_DONE, TRENDING_MAX_LIMIT, type AccountType, type AccountTypesAnswer, type TrendingItem } from "@/lib/trending/types";

type Obj = Record<string, unknown>;

/** What the tools reach the feed and the copy through (the golden passes fakes). */
export type TrendingDeps = {
  source: (userId: string) => TrendingSource;
  copy: typeof copyItemMedia;
  /** E2: the done marks (absent = the source_marks table on ctx.admin) */
  marks?: (admin: SupabaseClient, team?: { by?: string | null }) => MarksStore;
  /** E2: the batch copies (absent = the copy_jobs table on ctx.admin) */
  copyJobs?: (admin: SupabaseClient) => CopyJobStore;
  /** E2: run work after the answer (absent = next/server after()) */
  background?: (work: () => Promise<unknown>) => void;
  /** AT1: the account types (absent = the user's source — the store's table, synced when older than 10 minutes) */
  accountTypes?: (userId: string) => Promise<AccountTypesAnswer>;
};
const DEPS: TrendingDeps = { source: getSource, copy: copyItemMedia };
const accountTypesOf = (deps: TrendingDeps, userId: string): Promise<AccountTypesAnswer> => (deps.accountTypes ?? ((u) => getSource(u).accountTypes()))(userId);

/** AT1 (2026-10-16): an account type as the agent reads it — compact: the counts, the models, each account's handle /
 *  network / status (+ removed: true when in_notion is false); `full` adds every account's name, counts and the links */
export function accountTypeView(t: AccountType, full = false): Obj {
  return {
    id: t.id,
    name: t.name,
    country: t.country,
    position: t.position,
    models: t.models,
    accounts: t.profiles.length,
    reels: t.profiles.reduce((n, p) => n + p.reel_count, 0),
    ...(t.notion_url ? { notion_url: t.notion_url } : {}),
    profiles: t.profiles.map((p) => ({
      handle: p.handle,
      network: p.network,
      status: p.status,
      ...(p.in_notion ? {} : { removed: true }),
      ...(full ? { name: p.name, reel_count: p.reel_count, post_count: p.post_count, added_at: p.added_at } : {}),
    })),
    ...(full ? { links: t.links, created_at: t.created_at, updated_at: t.updated_at } : {}),
  };
}

const MOCK_NOTE =
  "source \"mock\": the agency's API is not configured on this server — these items are a stand-in built from the user's own storage.";

/** An item as the agent reads it — its files as {index, kind, seconds, width, height} (copy one by index). width / height
 *  null = unknown. U10 (2026-10-14): a file on the agency's public media host (or our own storage — the mock) also carries
 *  `url` and `poster` (a picture: its own url) — for a Sources review's tiles only, DISPLAY ONLY (the owner looks, then the
 *  picks are copied); any other link (a signed one) still never leaves the server. */
export function itemView(i: TrendingItem): Obj {
  return {
    id: i.id,
    type: i.type,
    network: i.network,
    country: i.country,
    status: i.status,
    author_handle: i.author_handle,
    original_url: i.original_url || null,
    caption: i.caption,
    tags: i.tags,
    model: i.model?.id ?? null,
    models: i.models,
    models_done: i.models_done,
    added_by: i.added_by.name,
    created_at: i.created_at,
    ...(i.source ? { found_via: i.source } : {}),
    ...(i.profile ? { profile: i.profile.handle } : {}),
    media: i.media.map((m, index) => {
      const shown = isDisplayableSourceUrl(m.url);
      const poster = m.kind === "image" ? m.url : m.poster_url;
      return {
        index,
        kind: m.kind,
        seconds: m.duration_seconds,
        width: m.width || null,
        height: m.height || null,
        bytes: m.bytes,
        ...(shown ? { url: m.url } : {}),
        ...(shown && poster && isDisplayableSourceUrl(poster) ? { poster } : {}),
      };
    }),
  };
}

// ── R1 addendum (2026-10-15, Daniel: "in Trending / the profile tab I select, Copy ids, and transfer my selection to my
//    agent — the agent actually understands what it picked and can work with it"): get_trending_item {ids} answers each
//    selected item COMPACT and ready to run — with the store source (TRENDING_SOURCE=store, on in production) the media
//    url IS our storage copy, so nothing is copied first; the agency's link stays display-only as before. ──
export const MAX_GET_IDS = 50;
/** the For character (D14: the reel's own models, else its profile's copy of them → the character carrying that agency
 *  name, case-insensitive; the first in the list order wins) */
export function forCharacterOf(i: Pick<TrendingItem, "models" | "profile_models">, chars: readonly MarkCharacter[]): { id: string; name: string } | null {
  const index = new Map<string, { id: string; name: string }>();
  for (const c of chars) for (const n of agencyNamesOf(c)) if (!index.has(n.toLowerCase())) index.set(n.toLowerCase(), { id: c.id, name: c.name });
  const names = i.models?.length ? i.models : (i.profile_models ?? []);
  for (const n of names) {
    const hit = index.get(n.trim().toLowerCase());
    if (hit) return hit;
  }
  return null;
}
/** one selected item, compact: what a run needs (the clip on our storage) and what the owner sees on the tile */
export function selectedItemView(i: TrendingItem, forChar: { id: string; name: string } | null, doneForIds: readonly string[]): Obj {
  const m = i.media.find((x) => x.kind === "video") ?? i.media[0];
  const shown = !!m && isDisplayableSourceUrl(m.url);
  const poster = m ? (m.kind === "image" ? m.url : m.poster_url) : null;
  return {
    id: i.id,
    type: i.type,
    network: i.network,
    country: i.country,
    handle: i.author_handle,
    caption: i.caption,
    seconds: m?.duration_seconds ?? null,
    url: shown ? m!.url : null,
    poster: shown && poster && isDisplayableSourceUrl(poster) ? poster : null,
    /** true = url is our storage copy: run it as is (a clip over 14 s is trimmed by the run) */
    on_our_storage: shown && isOwnStorageUrl(m!.url),
    ...(i.media.length > 1 ? { files: i.media.length } : {}),
    for: forChar,
    done_for: doneForIds,
    copies: (i.copies ?? []).map((c) => ({ character_id: c.character_id, status: c.status, run_id: c.run_id, ...(c.batch_id ? { batch_id: c.batch_id } : {}) })),
    original_url: i.original_url || null,
  };
}

const withSource = (kind: string, body: Obj): Obj => ({ ...body, source: kind, ...(kind === "mock" ? { note: MOCK_NOTE } : {}) });

const gone = () => new McpRefusal("This item is gone from the feed (deleted, or no longer listed).");

/** model names as the PATCH takes them: trimmed, deduped, ≤ 20, each 1–40 */
function checkNames(raw: string[]): string[] {
  const names = [...new Set(raw.map((n) => n.trim()))];
  if (names.length > MAX_MODELS_DONE || names.some((n) => n.length < 1 || n.length > MAX_MODEL_NAME)) {
    throw new McpRefusal(`models_done must be a list of up to ${MAX_MODELS_DONE} names, each 1–${MAX_MODEL_NAME} characters.`);
  }
  return names;
}

// ── list_trending ────────────────────────────────────────────────────────────
export type ListTrendingArgs = {
  type?: "reel" | "carousel";
  status?: "todo" | "done" | "all";
  country?: string;
  network?: string;
  tag?: string;
  model?: string;
  added_by?: string;
  since?: string;
  cursor?: string;
  limit?: number;
  todo_for?: string;
};
const QUERY_KEYS = ["type", "status", "country", "network", "tag", "model", "added_by", "since", "cursor", "limit"] as const;

/** E2: each item's view + done_for (the characters it was made for: our marks ∪ its models_done by agency name) */
async function viewsWithDone(items: TrendingItem[], userId: string, marks?: MarksStore): Promise<Obj[]> {
  const done = marks ? await doneForItems(marks, userId, items) : new Map<string, string[]>();
  return items.map((i) => ({ ...itemView(i), done_for: done.get(i.id) ?? [] }));
}

export async function listTrending(deps: TrendingDeps, userId: string, args: ListTrendingArgs, marks?: MarksStore): Promise<Obj> {
  const x = args.todo_for?.trim();
  if (x) {
    if (args.model && args.model.trim() !== x) throw new McpRefusal("todo_for already picks the model — leave `model` out (or make it the same name).");
    if (args.status && args.status !== "all") throw new McpRefusal('todo_for already splits todo / done for that model — leave `status` out.');
  }
  const sp = new URLSearchParams();
  for (const k of QUERY_KEYS) {
    const v = args[k];
    if (v !== undefined && v !== "") sp.set(k, String(v));
  }
  if (x) {
    sp.set("model", x);
    sp.set("status", "all");
  }
  const q = readQuery(sp);
  const dropped = [...sp.keys()].filter((k) => !(k in q));
  const source = deps.source(userId);
  const page = await source.list(q);
  const items = x ? page.items.filter((i) => !doneFor(i, x)) : page.items;
  return withSource(source.kind, {
    items: await viewsWithDone(items, userId, marks),
    count: items.length,
    next_cursor: page.next_cursor,
    total: page.total,
    ...(x ? { todo_for: x, page_items_before_filter: page.items.length } : {}),
    ...(dropped.length ? { dropped_filters: dropped } : {}),
  });
}

// ── list_profile_library ─────────────────────────────────────────────────────
export type LibraryArgs = {
  handle: string;
  kind?: "reels" | "posts";
  network?: string;
  cursor?: string;
  limit?: number;
  status?: "todo" | "done" | "all";
  todo_for?: string;
};
const CURSOR_RE = /^[\x21-\x7e]{1,512}$/;

export async function listProfileLibrary(deps: TrendingDeps, userId: string, args: LibraryArgs, marks?: MarksStore): Promise<Obj> {
  const handle = args.handle.trim().replace(/^@/, "");
  if (!HANDLE_RE.test(handle)) throw new McpRefusal("That handle is not valid: letters, digits, . _ - (1–64), with or without the @.");
  const network = (args.network ?? "").toLowerCase();
  const query = {
    ...(NETWORK_RE.test(network) ? { network } : {}),
    ...(args.cursor && CURSOR_RE.test(args.cursor) ? { cursor: args.cursor } : {}),
    ...(args.limit ? { limit: args.limit } : {}),
  };
  const source = deps.source(userId);
  const kind = args.kind ?? "reels";
  const page = kind === "posts" ? await source.profilePosts(handle, query) : await source.profileReels(handle, query);
  if (!page) throw new McpRefusal(`@${handle} isn't a followed profile (list_profiles has the ones the agency follows).`);
  const x = args.todo_for?.trim();
  const want = args.status ?? "all";
  const items = page.items.filter((i) => {
    if (x) return !doneFor(i, x);
    return want === "all" || i.status === want;
  });
  return withSource(source.kind, {
    profile: page.profile,
    library: kind,
    items: await viewsWithDone(items, userId, marks),
    count: items.length,
    next_cursor: page.next_cursor,
    total: page.total,
    ...(x || want !== "all" ? { page_items_before_filter: page.items.length } : {}),
  });
}

// ── copy_trending_media ──────────────────────────────────────────────────────
export async function copyTrendingMedia(deps: TrendingDeps, userId: string, args: { id: string; media: "all" | number[] }): Promise<Obj> {
  const source = deps.source(userId);
  const item = await source.get(args.id);
  if (!item) throw gone();
  try {
    const files = await deps.copy(userId, item, args.media);
    return withSource(source.kind, {
      id: item.id,
      type: item.type,
      files: fileViews(item, args.media, files),
      next: "Use a video's url as clip_url (trim_clip first when it is over 14 s); an image's url as a canvas.",
    });
  } catch (e) {
    if (e instanceof TrendingSourceError && /expired|refused \(HTTP 40[13]\)/i.test(e.message)) {
      throw new McpRefusal(
        `${e.message} The item is re-read from the agency after about a minute (its links are cached 60 s on the server) — call copy_trending_media again then.`,
      );
    }
    throw e;
  }
}

// ── mark_trending ────────────────────────────────────────────────────────────
export type MarkArgs = { id: string; status?: "todo" | "done"; models_done?: string[]; done_for?: string; undo_for?: string };
const UNSUPPORTED = "The agency has no sync for this yet (its PATCH answered 404 / 405 / 501) — nothing was saved on their side.";

export async function markTrending(deps: TrendingDeps, userId: string, args: MarkArgs): Promise<Obj> {
  const asked = (["status", "models_done", "done_for", "undo_for"] as const).filter((k) => args[k] !== undefined);
  if (asked.length !== 1) {
    throw new McpRefusal("Send exactly one of: status (todo | done — done RETIRES the item for every model), models_done (the whole list), done_for (one model), undo_for (one model).");
  }
  const source = deps.source(userId);
  if (args.status !== undefined) {
    const result = await source.setStatus(args.id, args.status);
    return withSource(source.kind, { id: args.id, result, status: args.status, ...(result === "unsupported" ? { note: UNSUPPORTED } : {}) });
  }
  let names: string[];
  if (args.models_done !== undefined) names = checkNames(args.models_done);
  else {
    const x = (args.done_for ?? args.undo_for ?? "").trim();
    if (!x || x.length > MAX_MODEL_NAME) throw new McpRefusal(`The model name must be 1–${MAX_MODEL_NAME} characters.`);
    const item = await source.get(args.id);
    if (!item) throw gone();
    names = checkNames(args.done_for !== undefined ? [...item.models_done, x] : item.models_done.filter((m) => m !== x));
  }
  const result = await source.setModelsDone(args.id, names);
  return withSource(source.kind, { id: args.id, result, models_done: names, ...(result === "unsupported" ? { note: UNSUPPORTED } : {}) });
}

// ── batch copy (E2) ──────────────────────────────────────────────────────────
export type CopyBatchCtx = { admin: SupabaseClient; userId: string; deadlineMs: number };

const copyDeps = (deps: TrendingDeps, store: CopyJobStore) => ({ store, source: deps.source, copy: deps.copy });
const kick = (deps: TrendingDeps, store: CopyJobStore, ctx: CopyBatchCtx, id: string) => {
  const work = () =>
    advanceCopyJob(copyDeps(deps, store), ctx.userId, id, ctx.deadlineMs).catch((e) =>
      console.error(`copy job ${id}: advance failed:`, e instanceof Error ? e.message : String(e)),
    );
  (deps.background ?? ((w: () => Promise<unknown>) => after(w)))(work);
};

/** copy_trending_media with `items`: the batch row, answered at once; the copies run after the answer. */
export async function startCopyBatch(deps: TrendingDeps, ctx: CopyBatchCtx, items: CopyJobItem[]): Promise<Obj> {
  const store = (deps.copyJobs ?? dbCopyJobs)(ctx.admin);
  const job = await createCopyJob(store, ctx.userId, items);
  kick(deps, store, ctx, job.id);
  return {
    job_id: job.id,
    status: job.status,
    total: job.total,
    next: `The copies run in the background — call get_copy_job {"id": "${job.id}"} for progress; each copied item lists its files (a video's url is a clip_url).`,
  };
}

/** get_copy_job: the batch as it is now; one that is due and unheld is kicked again (answered at once). */
export async function getCopyJob(deps: TrendingDeps, ctx: CopyBatchCtx, id: string): Promise<Obj> {
  const store = (deps.copyJobs ?? dbCopyJobs)(ctx.admin);
  const row = await store.get(ctx.userId, id);
  if (!row) throw new McpRefusal("No copy job with that id in your account (copy_trending_media with items answers its job_id).");
  const resumed = copyJobDue(row, Date.now());
  if (resumed) kick(deps, store, ctx, row.id);
  return { ...copyJobView(row), ...(resumed ? { note: "Nobody was copying it — resumed now; ask again in a little while." } : {}) };
}

// ── done marks (E2) ──────────────────────────────────────────────────────────
export type MarkDoneArgs = {
  source: { trending_id?: string; handle?: string; network?: string; post_id?: string };
  character_id: string;
  run_id?: string;
};
const NO_CHARACTER = "No character with that id in your account (list_characters has the ids).";

const markView = (m: MarkRow): Obj => ({
  source_key: m.source_key,
  character_id: m.character_id,
  ...(m.trending_id ? { trending_id: m.trending_id } : {}),
  ...(m.network ? { network: m.network } : {}),
  ...(m.post_id ? { post_id: m.post_id } : {}),
  ...(m.handle ? { handle: m.handle } : {}),
  run_id: m.run_id,
  marked_at: m.marked_at,
});

/** mark_done (`undo` false) / unmark_done (`undo` true): our mark, + the agency's models_done for a feed item. */
export async function markDone(deps: TrendingDeps, marks: MarksStore, userId: string, args: MarkDoneArgs, undo: boolean): Promise<Obj> {
  const src = readMarkSource(args.source);
  if ("error" in src) throw new McpRefusal(src.error);
  const cid = args.character_id.trim().toLowerCase();
  const character = (await marks.characters(userId)).find((c) => c.id === cid);
  if (!character) throw new McpRefusal(NO_CHARACTER);
  const runId = args.run_id?.trim().toLowerCase() || null;
  if (!undo && runId && !(await marks.ownsRun(userId, runId))) {
    throw new McpRefusal("run_id is not one of your runs or jobs (get_run / list_jobs give the ids) — leave it out if there is none.");
  }

  // the feed item, when the source is one: its post key decides (the same reel, however it is named)
  let item: TrendingItem | null = null;
  let source: TrendingSource | null = null;
  let key: string;
  if (src.kind === "trending") {
    source = deps.source(userId);
    item = await source.get(src.trending_id);
    key = item ? (postKeyOfItem(item) ?? trendingKey(item.id)) : (postKeyOfItem({ id: src.trending_id, original_url: "" }) ?? trendingKey(src.trending_id));
  } else key = src.key;

  // our mark
  let mark: MarkRow | null = null;
  let removed = 0;
  if (undo) {
    // every key the source has (a mark made by post id and one made by feed id are the same source)
    const keys = item ? keysOfItem(item) : [key];
    for (const k of new Set(keys)) if (await marks.remove(userId, k, cid)) removed++;
  } else {
    mark = await marks.upsert({
      user_id: userId,
      source_key: key,
      character_id: cid,
      handle: src.kind === "post" ? src.handle : (item?.author_handle?.replace(/^@/, "") || null),
      network: src.kind === "post" ? src.network : (item?.network ?? null),
      post_id: src.kind === "post" ? src.post_id : null,
      trending_id: src.kind === "trending" ? src.trending_id : null,
      run_id: runId,
    });
  }

  // the agency's done-by, for a feed item (its answer never fails the call)
  let agency: Obj | undefined;
  if (src.kind === "trending") {
    if (!item || !source) agency = { result: "skipped", note: "The item is not in the agency's feed now — only our mark changed." };
    else if (!agencyNameFor(character, item)) {
      agency = { result: "skipped", note: "The agency knows this character by no model name (its agency names are empty) — only our mark changed." };
    } else {
      const name = agencyNameFor(character, item) as string;
      const has = item.models_done.some((n) => n.trim().toLowerCase() === name.toLowerCase());
      const names = undo ? item.models_done.filter((n) => n.trim().toLowerCase() !== name.toLowerCase()) : has ? item.models_done : [...item.models_done, name];
      if (undo ? !has : has) agency = { result: "unchanged", name, models_done: item.models_done };
      else {
        try {
          const result = await source.setModelsDone(item.id, names);
          agency = { result, name, models_done: result === "ok" ? names : item.models_done, ...(result === "unsupported" ? { note: UNSUPPORTED } : {}) };
        } catch (e) {
          agency = { result: "refused", name, error: e instanceof Error ? e.message : String(e) };
        }
      }
    }
  }
  return {
    ...(undo ? { removed: removed > 0, source_key: key, character_id: cid } : { mark: mark ? markView(mark) : null }),
    ...(agency ? { agency } : {}),
  };
}

// ── the tools' inputs (exported for the golden) ──────────────────────────────
const itemId = z
  .string()
  .regex(ITEM_ID_RE, "an item id is letters, digits and . _ : - (1–200)")
  .describe('The item\'s `id` from list_trending / list_profile_library, e.g. "-1004285810078:3095" or "profile:instagram:DAbc123".');
const modelName = z.string().min(1).max(MAX_MODEL_NAME);
const todoFor = z
  .string()
  .min(1)
  .max(MAX_MODEL_NAME)
  .optional()
  .describe('A model (character) name from the agency\'s list, e.g. "Elena": only items NOT yet done for that model (not in models_done, not retired).');

const MARK_SOURCE = z
  .object({
    trending_id: z.string().max(200).optional().describe('A feed or library item\'s `id` (list_trending / list_profile_library), e.g. "-1004285810078:3095" or "profile:instagram:DAbc123".'),
    handle: z.string().max(65).optional().describe('The account that posted it, with or without the @ (kept with the mark; the post id decides).'),
    network: z.string().max(24).optional().describe('With post_id: "instagram", "tiktok" … ("local" for a file of your own).'),
    post_id: z.string().max(200).optional().describe('With network: the post\'s id — an Instagram shortcode ("DPx3kQ2jA7b"), a TikTok video number, a local file\'s name.'),
  })
  .describe("The source: EITHER { trending_id } OR { handle?, network, post_id } (a reel you scraped yourself, a local file). The same post is one source however it is named.");

export const TRENDING_SHAPES = {
  list_trending: {
    type: z.enum(["reel", "carousel"]).optional().describe('"reel" = one video, "carousel" = photos (a single photo is a carousel of 1). Absent = both.'),
    status: z.enum(["todo", "done", "all"]).optional().describe('The agency\'s status: "todo" (default), "done" (retired for every model), "all". Use todo_for for one model\'s todo.'),
    country: z.string().regex(/^[A-Za-z]{2}$/).optional().describe('ISO country code, e.g. "US", "FR".'),
    network: z.string().max(24).optional().describe('"instagram", "tiktok", "telegram", …'),
    tag: z.string().max(80).optional().describe("A tag slug."),
    model: modelName.optional().describe("Only items assigned to this model (the agency's name, e.g. \"Elena\")."),
    added_by: z.string().max(80).optional().describe("Only items this person added."),
    since: z.string().datetime({ offset: true }).optional().describe('Only items added at or after this ISO time, e.g. "2026-10-01T00:00:00Z".'),
    cursor: z.string().max(512).optional().describe("`next_cursor` of the previous page."),
    limit: z.number().int().min(1).max(TRENDING_MAX_LIMIT).optional().describe(`Items per page, 1–${TRENDING_MAX_LIMIT} (the agency's default 50).`),
    todo_for: todoFor,
  },
  get_trending_item: {
    id: itemId.optional().describe('One item\'s `id` (list_trending / list_profile_library), e.g. "-1004285810078:3095".'),
    ids: z
      .array(itemId)
      .min(1)
      .max(MAX_GET_IDS)
      .optional()
      .describe(`Or 1–${MAX_GET_IDS} ids — e.g. what the owner copied with Trending's Copy ids (one per line), as given.`),
    full: z.boolean().optional().describe("true = each item's full feed view (list_trending's shape: every file, tags, models, added_by). Default: compact."),
  },
  list_profiles: {},
  list_agency_names: {},
  list_account_types: {
    country: z.string().regex(/^[A-Za-z]{2}$/).optional().describe('Only this country\'s, e.g. "US", "FR".'),
    model: modelName.optional().describe("Only the account types this model uses (the agency's name, e.g. \"Elena\"; case aside)."),
    full: z.boolean().optional().describe("true = every account's name, counts and added_at, and the type's links. Default: compact."),
  },
  list_profile_library: {
    handle: z.string().min(1).max(65).describe('The profile\'s handle from list_profiles, with or without the @, e.g. "@anna.fit".'),
    kind: z.enum(["reels", "posts"]).default("reels").describe('"reels" (videos, default) or "posts" (photos and carousels).'),
    network: z.string().max(24).optional().describe('Which network\'s account when the handle is on several, e.g. "tiktok".'),
    cursor: z.string().max(512).optional().describe("`next_cursor` of the previous page."),
    limit: z.number().int().min(1).max(TRENDING_MAX_LIMIT).optional().describe(`Items per page, 1–${TRENDING_MAX_LIMIT}.`),
    status: z.enum(["todo", "done", "all"]).default("all").describe("Filter on the agency's status (the agency itself ignores it for profiles; filtered here)."),
    todo_for: todoFor,
  },
  copy_trending_media: {
    id: itemId.optional().describe('ONE item, copied now (answers its files): the item\'s `id`, e.g. "profile:instagram:DAbc123". Or use `items`.'),
    items: z
      .array(
        z.object({
          id: itemId,
          media: z
            .union([z.literal("all"), z.array(z.number().int().min(0)).min(1).max(MAX_COPY_FILES)])
            .default("all")
            .describe('"all" (default) or the file indexes, e.g. [0].'),
        }),
      )
      .min(1)
      .max(MAX_BATCH_ITEMS)
      .optional()
      .describe(`A BATCH of 1–${MAX_BATCH_ITEMS} items [{id, media?}], copied in the background: answers at once with job_id — then get_copy_job.`),
    media: z
      .union([z.literal("all"), z.array(z.number().int().min(0)).min(1).max(MAX_COPY_FILES)])
      .default("all")
      .describe(`"all" (default) or the file indexes to copy, e.g. [0] or [0, 2] (an item's media[].index; a reel has one, index 0). At most ${MAX_COPY_FILES}.`),
  },
  mark_trending: {
    id: itemId,
    status: z.enum(["todo", "done"]).optional().describe('"done" RETIRES the item for EVERY model; "todo" brings it back; done_for marks one model.'),
    models_done: z.array(modelName).max(MAX_MODELS_DONE).optional().describe(`Replace the whole "done by" list (≤ ${MAX_MODELS_DONE} names).`),
    done_for: modelName.optional().describe('Mark the item done for ONE model, e.g. "Elena" (added to models_done; the others stay).'),
    undo_for: modelName.optional().describe("Take ONE model off models_done."),
  },
  get_copy_job: {
    id: z.string().min(1).max(64).describe("The job_id copy_trending_media answered for a batch."),
  },
  mark_done: {
    source: MARK_SOURCE,
    character_id: z.string().min(1).max(64).describe("The character it was made for (an `id` from list_characters)."),
    run_id: z.string().max(64).optional().describe("The run (get_run) or job (list_jobs) that made it, if any."),
  },
  unmark_done: {
    source: MARK_SOURCE,
    character_id: z.string().min(1).max(64).describe("The character whose mark is taken off (an `id` from list_characters)."),
  },
} as const;

// ── registration ─────────────────────────────────────────────────────────────
export function registerTrending(server: McpServer, ctx: McpCtx, deps: Partial<TrendingDeps> = {}): void {
  registerTrendingWith(server, ctx, { ...DEPS, ...deps });
}

/** registerTrending with its feed and copy injected (the golden). */
export function registerTrendingWith(server: McpServer, ctx: McpCtx, deps: TrendingDeps): void {
  // TM1 (2026-11-04): a mark carries marked_by = the token's person (team.ts actorOf — nothing before phase-by), as the route's
  const marksOf = (c: McpCtx): MarksStore => (deps.marks ?? dbMarks)(c.admin, { by: actorOf(c) });
  const batchCtx = (): CopyBatchCtx => ({ admin: ctx.admin, userId: ctx.userId, deadlineMs: ctx.deadlineMs ?? Date.now() + 240_000 }); // no deadline (a test): the route's own budget
  server.registerTool(
    "list_trending",
    {
      title: "List trending",
      description:
        "The agency's trending feed (reels and carousels), newest first, one page. Each item: id, type, network, author_handle, " +
        "caption, model / models (assigned), models_done (done for, by agency model name), done_for (the character ids it was made " +
        "for — mark_done), status, media [{index, kind, seconds, width, height, url?, poster?}]. " +
        "For one model's work queue use todo_for=\"<model>\" (filtered here: the page may hold fewer items; follow next_cursor). " +
        "media[].url / poster are the agency's links: a review can show them as they are; a run takes only files on our storage " +
        "(copy_trending_media copies them). " + MOCK_NOTE,
      inputSchema: TRENDING_SHAPES.list_trending,
      annotations: { readOnlyHint: true },
    },
    async (args) => answer("list_trending", () => listTrending(deps, ctx.userId, args, marksOf(ctx))),
  );

  server.registerTool(
    "get_trending_item",
    {
      title: "Get trending item",
      description:
        "What the owner selected in Trending (Copy ids) → the items, ready to run. `id` (one) or `ids` (1–50, as pasted). Each, " +
        "compact: {id, type, network, country, handle, caption, seconds, url, poster, on_our_storage, for {id, name} (the character " +
        "it is for — the agency's name mapped to ours), done_for [character ids], copies [{character_id, status, run_id}], " +
        "original_url}. url is our storage copy when on_our_storage is true (nothing to copy — it goes straight into run_workflow " +
        "items as the clip); else the agency's link, display-only (copy_trending_media copies it). An id the feed no longer has is " +
        "listed under `missing` (the rest still answer). full: true = list_trending's whole item. Free, reads only.",
      inputSchema: TRENDING_SHAPES.get_trending_item,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answer("get_trending_item", async () => {
        const source = deps.source(ctx.userId);
        if ((args.id === undefined) === (args.ids === undefined)) throw new McpRefusal("Give exactly one of: id (one item) or ids (1–50 items).");
        const wanted = [...new Set((args.ids ?? [args.id!]).map((x) => x.trim()).filter(Boolean))];
        const got: TrendingItem[] = [];
        const missing: string[] = [];
        const failed: { id: string; error: string }[] = [];
        // a few at a time (the agency answers one item per request; the store reads its own table)
        for (let k = 0; k < wanted.length; k += 6) {
          await Promise.all(
            wanted.slice(k, k + 6).map(async (id) => {
              try {
                const it = await source.get(id);
                if (it) got.push(it);
                else missing.push(id);
              } catch (e) {
                if (args.id !== undefined) throw e; // one id: its own words, as before
                failed.push({ id, error: e instanceof Error ? e.message : String(e) });
              }
            }),
          );
        }
        if (args.id !== undefined && !got.length) throw gone();
        const order = new Map(wanted.map((id, n) => [id, n]));
        got.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
        let items: Obj[];
        if (args.full) items = await viewsWithDone(got, ctx.userId, marksOf(ctx));
        else {
          const store = marksOf(ctx);
          const [done, chars] = await Promise.all([doneForItems(store, ctx.userId, got), store.characters(ctx.userId)]);
          items = got.map((i) => selectedItemView(i, forCharacterOf(i, chars), done.get(i.id) ?? []));
        }
        if (args.id !== undefined) return withSource(source.kind, { item: items[0] });
        return withSource(source.kind, {
          items,
          count: items.length,
          ...(missing.length ? { missing } : {}),
          ...(failed.length ? { failed } : {}),
        });
      }),
  );

  server.registerTool(
    "list_profiles",
    {
      title: "List profiles",
      description:
        "The profiles the agency follows: handle, name, network, country, reel_count, post_count, status (\"ready\", or " +
        "\"downloading\" while its history is fetched). Their reels / posts: list_profile_library.",
      inputSchema: TRENDING_SHAPES.list_profiles,
      annotations: { readOnlyHint: true },
    },
    async () =>
      answer("list_profiles", async () => {
        const source = deps.source(ctx.userId);
        const profiles = await source.profiles();
        return withSource(source.kind, { profiles, count: profiles.length });
      }),
  );

  // E4 (2026-10-12, docs/HAIRLINE_PLAN.md D14): the agency's model names (its /meta `models`, held 10 min) and which of
  // the owner's characters carries each (characters.agency_names, phase-aq) — the same list as GET /api/trending/agency-names
  server.registerTool(
    "list_agency_names",
    {
      title: "List agency names",
      description:
        "The names the agency knows our characters by — its own model names, in its spelling (the trending feed's `models` / " +
        "`models_done` and a profile's `models` use exactly these). Each: {name, character_id, character_name} when one of the owner's " +
        "characters carries it (its agency names), else character_id null = no character has it yet. The owner sets a character's agency " +
        "names on its page. Read once per 10 minutes. Free, reads only.",
      inputSchema: TRENDING_SHAPES.list_agency_names,
      annotations: { readOnlyHint: true },
    },
    async () =>
      answer("list_agency_names", async () => {
        const source = deps.source(ctx.userId);
        const got = await agencyNames(source);
        const chars = await marksOf(ctx).characters(ctx.userId);
        const owner = new Map<string, { id: string; name: string }>();
        for (const c of chars) for (const n of agencyNamesOf(c)) if (!owner.has(n.toLowerCase())) owner.set(n.toLowerCase(), { id: c.id, name: c.name });
        const names = got.names.map((name) => {
          const c = owner.get(name.toLowerCase());
          return { name, character_id: c?.id ?? null, character_name: c?.name ?? null };
        });
        const listed = new Set(got.names.map((n) => n.toLowerCase()));
        // a name a character carries that the agency does not list (the picker's faint dot: "not on the agency's list")
        const notListed = chars.flatMap((c) =>
          agencyNamesOf(c).filter((n) => !listed.has(n.toLowerCase())).map((n) => ({ name: n, character_id: c.id, character_name: c.name })),
        );
        return withSource(source.kind, {
          names,
          count: names.length,
          ...(notListed.length ? { not_on_agency_list: notListed } : {}),
          as_of: got.as_of,
        });
      }),
  );

  // AT1 (2026-10-16 — docs/agency/ACCOUNT_TYPES_SPEC_2026-10-16.md): the Account types section as a tool
  server.registerTool(
    "list_account_types",
    {
      title: "List account types",
      description:
        "The agency's account types — its categories of accounts used as inspiration — by country, in the agency's order. Each: " +
        "id, name, country, position, models (the agency's model names), accounts, reels, notion_url, profiles [{handle, network, " +
        "status (\"ready\", \"downloading\" or \"not_followed\" = no history to open), removed: true when the agency took it off its " +
        "page}]. An account's reels / posts: list_profile_library. Free, reads only.",
      inputSchema: TRENDING_SHAPES.list_account_types,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answer("list_account_types", async () => {
        const got = await accountTypesOf(deps, ctx.userId);
        const country = args.country?.toUpperCase();
        const model = args.model?.trim().toLowerCase();
        const list = got.account_types.filter((t) => (!country || t.country === country) && (!model || t.models.some((m) => m.toLowerCase() === model)));
        return withSource(got.source, { account_types: list.map((t) => accountTypeView(t, !!args.full)), count: list.length, as_of: got.as_of });
      }),
  );

  server.registerTool(
    "list_profile_library",
    {
      title: "List profile library",
      description:
        "One followed profile's reels (kind \"reels\") or photo / carousel posts (kind \"posts\"), newest first, one page — items " +
        "shaped like list_trending's (media[].url / poster: the agency's links — a review shows them; a run takes copies). " +
        "todo_for=\"<model>\" keeps the items not yet done for that model.",
      inputSchema: TRENDING_SHAPES.list_profile_library,
      annotations: { readOnlyHint: true },
    },
    async (args) => answer("list_profile_library", () => listProfileLibrary(deps, ctx.userId, args, marksOf(ctx))),
  );

  server.registerTool(
    "copy_trending_media",
    {
      title: "Copy trending media",
      description:
        `Copy an item's files (originals, untouched) onto the user's storage — needed before any generate: ${BRAND.name} only uses ` +
        "its own files. " +
        "With `id`: copied now, answers files [{index, url, kind, width, height, seconds, name, bytes}]. With `items` " +
        `(1–${MAX_BATCH_ITEMS}): answers at once with job_id, the copies run in the background — get_copy_job ` +
        "reports progress and each item's files. A second copy of the same file reuses the first (free). Items are re-read from the " +
        "feed by id; an expired link says so — try again after a minute.",
      inputSchema: TRENDING_SHAPES.copy_trending_media,
    },
    async (args) =>
      answer("copy_trending_media", async () => {
        if ((args.id === undefined) === (args.items === undefined)) throw new McpRefusal("Give exactly one of: id (one item, copied now) or items (a batch of 1–50, in the background).");
        if (args.items) return startCopyBatch(deps, batchCtx(), args.items.map((i) => ({ id: i.id, media: i.media ?? "all" })));
        return copyTrendingMedia(deps, ctx.userId, { id: args.id as string, media: args.media });
      }),
  );

  server.registerTool(
    "mark_trending",
    {
      title: "Mark trending",
      description:
        "Record progress on a feed item at the agency — exactly one of: done_for / undo_for (one model, e.g. after a good video " +
        "for \"Elena\"), models_done (the whole list), status (done = retire for EVERY model; todo = bring back). result " +
        "\"unsupported\" = the agency has no sync for that yet (nothing saved there).",
      inputSchema: TRENDING_SHAPES.mark_trending,
    },
    async (args) => answer("mark_trending", () => markTrending(deps, ctx.userId, args)),
  );

  server.registerTool(
    "get_copy_job",
    {
      title: "Get copy job",
      description:
        "A batch copy's progress (copy_trending_media with items): status (queued · running · done), total / copied / failed / left / " +
        "files, and per item its files [{index, url, kind, …}] once copied, or why it failed. A batch nobody is copying is resumed.",
      inputSchema: TRENDING_SHAPES.get_copy_job,
      annotations: { readOnlyHint: true },
    },
    async (args) => answer("get_copy_job", () => getCopyJob(deps, batchCtx(), args.id.trim())),
  );

  server.registerTool(
    "mark_done",
    {
      title: "Mark done",
      description:
        "Record that a source was made for a character — ANY source: a feed / library item ({trending_id}) or a post you scraped " +
        `yourself or a local file ({handle?, network, post_id}); run_id = the run / job that made it. One call, kept in ${BRAND.name} ` +
        "(no done.json to keep): list_trending / list_profile_library answer done_for [character ids] on every item. A feed item " +
        "is also marked done for the character's agency model name at the agency (its answer in `agency`; it never fails the call). " +
        "Free; marking again only refreshes run_id.",
      inputSchema: TRENDING_SHAPES.mark_done,
    },
    async (args) => answer("mark_done", () => markDone(deps, marksOf(ctx), ctx.userId, args, false)),
  );

  server.registerTool(
    "unmark_done",
    {
      title: "Unmark done",
      description:
        "Take a done mark off (the reverse of mark_done): the source is no longer made for that character. A feed item also loses " +
        "the character's agency name from models_done (the agency's answer in `agency`). Free.",
      inputSchema: TRENDING_SHAPES.unmark_done,
    },
    async (args) => answer("unmark_done", () => markDone(deps, marksOf(ctx), ctx.userId, args, true)),
  );

}
