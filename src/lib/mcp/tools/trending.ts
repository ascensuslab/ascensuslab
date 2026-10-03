// MCP tools · trending (opus5-changes/2026-10-02-mcp/PLAN.md "Build contract", slice read): list_trending,
// get_trending_item, list_profiles, list_profile_library, copy_trending_media, mark_trending — the Trending page's
// routes (src/app/api/trending/**) as tools, through the same libs: getSource(userId) (src/lib/trending/source.ts:
// the agency's API when TRENDING_API_URL + TRENDING_API_KEY are set, else the stand-in built from the user's own
// storage — every answer says which in `source`), readQuery's whitelist (shape.ts), copyItemMedia (copy.ts:
// originals byte for byte onto OUR storage, the item re-read by id — the agent never sends a URL), and the [id]
// PATCH's rules for status / models_done. "Todo for model X" is filtered HERE (doneFor, format.ts): the agency
// ignores not_done_by (types.ts NOT_DONE_BY_FILTER) and a profile's library ignores status — as the page does.
// The agency's failures (TrendingSourceError) come back in its own words; signed media links are never returned.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
import { answer } from "@/lib/mcp/tools/read";
import { copyItemMedia, MAX_COPY_FILES } from "@/lib/trending/copy";
import { doneFor } from "@/lib/trending/format";
import { HANDLE_RE, ITEM_ID_RE, NETWORK_RE, readQuery } from "@/lib/trending/shape";
import { getSource, TrendingSourceError, type TrendingSource } from "@/lib/trending/source";
import { MAX_MODEL_NAME, MAX_MODELS_DONE, TRENDING_MAX_LIMIT, type TrendingItem } from "@/lib/trending/types";

type Obj = Record<string, unknown>;

/** What the tools reach the feed and the copy through (the golden passes fakes). */
export type TrendingDeps = {
  source: (userId: string) => TrendingSource;
  copy: typeof copyItemMedia;
};
const DEPS: TrendingDeps = { source: getSource, copy: copyItemMedia };

const MOCK_NOTE =
  "source \"mock\": the agency's API is not configured on this server — these items are a stand-in built from the user's own storage.";

/** An item as the agent reads it — its files as {index, kind, seconds, width, height} (copy one by index; the
 *  feed's signed links never leave the server). width / height null = unknown. */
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
    media: i.media.map((m, index) => ({
      index,
      kind: m.kind,
      seconds: m.duration_seconds,
      width: m.width || null,
      height: m.height || null,
      bytes: m.bytes,
    })),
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

export async function listTrending(deps: TrendingDeps, userId: string, args: ListTrendingArgs): Promise<Obj> {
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
    items: items.map(itemView),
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

export async function listProfileLibrary(deps: TrendingDeps, userId: string, args: LibraryArgs): Promise<Obj> {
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
    items: items.map(itemView),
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
      files: files.map((f, k) => ({
        index: args.media === "all" ? k : [...new Set(args.media)].filter((n) => n < item.media.length)[k],
        url: f.url,
        kind: f.kind,
        width: f.width || null,
        height: f.height || null,
        seconds: f.seconds,
        name: f.name,
        bytes: f.bytes,
      })),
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
  get_trending_item: { id: itemId },
  list_profiles: {},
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
    id: itemId,
    media: z
      .union([z.literal("all"), z.array(z.number().int().min(0)).min(1).max(MAX_COPY_FILES)])
      .default("all")
      .describe(`"all" (default) or the file indexes to copy, e.g. [0] or [0, 2] (an item's media[].index; a reel has one, index 0). At most ${MAX_COPY_FILES}.`),
  },
  mark_trending: {
    id: itemId,
    status: z.enum(["todo", "done"]).optional().describe('"done" RETIRES the item for EVERY model; "todo" brings it back. Prefer done_for.'),
    models_done: z.array(modelName).max(MAX_MODELS_DONE).optional().describe(`Replace the whole "done by" list (≤ ${MAX_MODELS_DONE} names).`),
    done_for: modelName.optional().describe('Mark the item done for ONE model, e.g. "Elena" (added to models_done; the others stay).'),
    undo_for: modelName.optional().describe("Take ONE model off models_done."),
  },
} as const;

// ── registration ─────────────────────────────────────────────────────────────
export function registerTrending(server: McpServer, ctx: McpCtx): void {
  registerTrendingWith(server, ctx, DEPS);
}

/** registerTrending with its feed and copy injected (the golden). */
export function registerTrendingWith(server: McpServer, ctx: McpCtx, deps: TrendingDeps): void {
  server.registerTool(
    "list_trending",
    {
      title: "List trending",
      description:
        "The agency's trending feed (reels and carousels), newest first, one page. Each item: id, type, network, author_handle, " +
        "caption, model / models (assigned), models_done (done for), status, media [{index, kind, seconds, width, height}]. " +
        "For one model's work queue use todo_for=\"<model>\" (filtered here: the page may hold fewer items; follow next_cursor). " +
        "To use an item's files, copy them first with copy_trending_media. " + MOCK_NOTE,
      inputSchema: TRENDING_SHAPES.list_trending,
      annotations: { readOnlyHint: true },
    },
    async (args) => answer("list_trending", () => listTrending(deps, ctx.userId, args)),
  );

  server.registerTool(
    "get_trending_item",
    {
      title: "Get trending item",
      description: "One feed item as the agency has it NOW (same shape as list_trending's items). Gone = deleted or no longer listed.",
      inputSchema: TRENDING_SHAPES.get_trending_item,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answer("get_trending_item", async () => {
        const source = deps.source(ctx.userId);
        const item = await source.get(args.id);
        if (!item) throw gone();
        return withSource(source.kind, { item: itemView(item) });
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

  server.registerTool(
    "list_profile_library",
    {
      title: "List profile library",
      description:
        "One followed profile's reels (kind \"reels\") or photo / carousel posts (kind \"posts\"), newest first, one page — items " +
        "shaped like list_trending's. todo_for=\"<model>\" keeps the items not yet done for that model.",
      inputSchema: TRENDING_SHAPES.list_profile_library,
      annotations: { readOnlyHint: true },
    },
    async (args) => answer("list_profile_library", () => listProfileLibrary(deps, ctx.userId, args)),
  );

  server.registerTool(
    "copy_trending_media",
    {
      title: "Copy trending media",
      description:
        "Copy an item's files (originals, untouched) onto the user's storage — needed before any generate: Realstagram only uses " +
        "its own files. Answers files [{index, url, kind, width, height, seconds, name, bytes}]; a second copy of the same file " +
        "reuses the first (free). The item is re-read from the feed by id; an expired link says so — try again after a minute.",
      inputSchema: TRENDING_SHAPES.copy_trending_media,
    },
    async (args) => answer("copy_trending_media", () => copyTrendingMedia(deps, ctx.userId, args)),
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
}
