// AG1 (2026-12-16 — the owner: "we need to be able to see all references when we want to … use all tools … instead of
// using atlas also i could be using the app"): the connector's READ tools over the whole app. All free, all read-only:
//   find_engines  what can make pictures and videos: every catalog model (the Studio's "Show all models"), the Studio's
//                 custom engines and tools (appEngines.ts)
//   engine_info   one engine's inputs: a model's fields as the Studio sends them, a custom engine's workflow inputs
//   characters    her (or every character): her description and every picture of hers with its slot and kind
//                 (Her photos' order — studio/herSwitch.ts herPlaces); `show` = her face, bust and body as pictures
//   find_media    the references: Trending (the agency's feed), Saved (folders and what is in them), the account's own
//                 generations (the Feed's rows) — each file as a URL or a trending:<post>#<n> ref the run takes
//   view_media    any of those files as pictures Claude sees (a video = a few frames)
// Every read is the ACCOUNT's (ctx.userId — the admin client is scoped by hand, as the Studio's tools are).
// SERVER ONLY.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getModel, listCatalog } from "@/lib/models/catalog";
import { descriptionOf, readStoredLook } from "@/lib/characterSwap/look";
import { readKrea2Config } from "@/lib/krea2/loras";
import { hwHerDefaults } from "@/lib/studio/happywanEngine";
import { herPlaces } from "@/lib/studio/herSwitch";
import { tagStyleOf } from "@/lib/studio/tags";
import { kindOfUrl } from "@/lib/studio/play";
import { APP_ENGINES, TOOL_MODELS, appEngineOf } from "@/lib/mcp/appEngines";
import { cut, jsonText, previewOf, resolveFiles, trendingRef, type Content } from "@/lib/mcp/appMedia";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
import type { FieldSpec } from "@/lib/models/types";
import type { TrendingItem } from "@/lib/trending/types";

const READ = { readOnlyHint: true, openWorldHint: false } as const;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VIEW_MAX = 6;

// ── find_engines / engine_info ────────────────────────────────────────────────────────────────────────────────────
const priceLine = (p: { lowestText?: string; label?: string } | null | undefined): string | null => p?.lowestText || p?.label || null;

/** a model field as the agent reads it (hidden and forced ones are never sent by hand) */
function fieldView(f: FieldSpec) {
  return {
    name: f.name,
    label: f.label,
    kind: f.kind,
    ...(f.required ? { required: true } : {}),
    ...(f.default !== undefined ? { default: f.default } : {}),
    ...(f.options?.length ? { options: f.options.slice(0, 40).map((o) => o.value), ...(f.options.length > 40 ? { more_options: f.options.length - 40 } : {}) } : {}),
    ...(f.min !== undefined ? { min: f.min } : {}),
    ...(f.max !== undefined ? { max: f.max } : {}),
    ...(f.accept ? { takes: f.accept } : {}),
    ...(f.maxItems !== undefined ? { max_files: f.maxItems } : {}),
    ...(f.maxLength !== undefined ? { max_length: f.maxLength } : {}),
    ...(f.onlyWith ? { only_with: f.onlyWith } : {}),
    ...(cut(f.description, 220) ? { about: cut(f.description, 220) } : {}),
  };
}

/** the prompt's tags as this model reads them (the app writes them at send time) */
function tagWords(modelId: string, studio: "image" | "video"): string {
  const s = tagStyleOf(modelId, studio);
  return `@img1 → ${s("image", 1)}, @img2 → ${s("image", 2)}, @vid1 → ${s("video", 1)}`;
}

// ── characters ───────────────────────────────────────────────────────────────────────────────────────────────────
type Her = Awaited<ReturnType<typeof import("@/lib/charactersServer").getCharacterForUser>>;
const herDescription = (c: NonNullable<Her>): string => descriptionOf(readStoredLook(c.settings?.look), readKrea2Config((c.settings as { krea2?: unknown } | null)?.krea2)?.details);

// ── find_media ───────────────────────────────────────────────────────────────────────────────────────────────────
const fileOfMedia = (it: TrendingItem, n: number) => {
  const m = it.media[n];
  return { ref: trendingRef(it.id, n), kind: m.kind, ...(m.width ? { width: m.width, height: m.height } : {}), ...(m.duration_seconds ? { seconds: m.duration_seconds } : {}) };
};
const postView = (it: TrendingItem) => ({
  id: it.id,
  type: it.type,
  network: it.network,
  author: it.author_handle,
  ...(cut(it.caption, 200) ? { caption: cut(it.caption, 200) } : {}),
  ...(it.tags.length ? { tags: it.tags } : {}),
  ...(it.model ? { model: it.model.name } : {}),
  ...(it.models_done.length ? { done_by: it.models_done } : {}),
  added: it.created_at,
  files: it.media.map((_, n) => fileOfMedia(it, n)),
});
const filesOfRow = (urls: unknown): { url: string; kind: "image" | "video" }[] =>
  (Array.isArray(urls) ? urls : []).filter((u): u is string => typeof u === "string" && /^https:\/\//.test(u)).map((url) => ({ url, kind: kindOfUrl(url) }));
/** a text for PostgREST's ilike: its wildcards and the filter syntax's commas / parentheses taken out */
const likeText = (q: string) => q.replace(/[%_,()*\\]/g, " ").trim().slice(0, 120);

export function registerAppRead(server: McpServer, ctx: McpCtx): void {
  server.registerTool(
    "find_engines",
    {
      title: "Find models and engines",
      description:
        "Every engine that makes pictures and videos in the app: the model catalog (each id runs with the run tool, on the account's own key, " +
        "the same call as the Studio's Generate), the Studio's custom engines (Pose control, Describe & generate, Krea 2, Qwen 2.1, Carousel, " +
        "Motion control, Seedance creative, Dubbing) and its tools. Search by words (name, family, vendor, tags). Free.",
      inputSchema: {
        query: z.string().max(120).optional().describe('words to search the catalog, e.g. "seedream edit", "wan 3.0", "kling"; left out = the main list of the Studio'),
        kind: z.enum(["image", "video", "audio"]).optional().describe("only models of this kind"),
        limit: z.number().int().min(1).max(100).optional().describe("models to list (default 30)"),
      },
      annotations: READ,
    },
    async ({ query, kind, limit }) => {
      const all = listCatalog({ all: true, ...(kind ? { kind } : {}), ...(query ? { query } : {}) });
      const list = query ? all : listCatalog({ ...(kind ? { kind } : {}) });
      const n = limit ?? 30;
      const models = list.slice(0, n).map((e) => ({ id: e.id, name: e.name, kind: e.kind, task: e.task, ...(priceLine(e.price) ? { price: priceLine(e.price) } : {}) }));
      const studio = kind === "audio" ? null : kind;
      return {
        content: [
          jsonText({
            models,
            ...(list.length > n ? { more_models: list.length - n } : {}),
            ...(query ? {} : { catalog_size: all.length, note: "These are the Studio's main list. Pass query to search every model." }),
            engines: APP_ENGINES.filter((e) => e.group === "engine" && (!studio || e.studio === studio)).map((e) => ({ id: e.id, name: e.name, studio: e.studio, what: e.what, ...(e.runs ? {} : { runs_here: false }) })),
            tools: [
              ...APP_ENGINES.filter((e) => e.group === "tool" && (!studio || e.studio === studio)).map((e) => ({ id: e.id, name: e.name, what: e.what })),
              ...TOOL_MODELS.filter((t) => !studio || t.studio === studio).map((t) => ({ id: t.model, name: t.name, what: t.what })),
            ],
            how: "engine_info shows an engine's inputs; run starts it (dry_run: true = the price, nothing spent). runs_here: false = start it from the Studio for now.",
          }),
        ],
      };
    },
  );

  server.registerTool(
    "engine_info",
    {
      title: "An engine's inputs",
      description:
        "One engine's inputs and price. A model: its fields as the Studio sends them (settings by name; files go in by kind, in order) and how its " +
        "prompt reads the picture tags. A custom engine or tool: its workflow's inputs and steps. Free.",
      inputSchema: { engine: z.string().min(1).max(200).describe('a model id from find_engines, or a custom engine / tool id ("custom:…", "tool:…")') },
      annotations: READ,
    },
    async ({ engine }) => {
      const app = appEngineOf(engine);
      if (app) {
        const def = await app.definition();
        return {
          content: [
            jsonText({
              id: app.id,
              name: app.name,
              studio: app.studio,
              what: app.what,
              runs_here: app.runs,
              description: cut(def.description, 1200),
              inputs: def.inputs.map((i) => {
                const o = i as Record<string, unknown>;
                return Object.fromEntries(["key", "type", "item", "label", "required", "default", "options", "min", "max", "minItems", "maxItems", "maxLength", "note"].flatMap((k) => (o[k] === undefined ? [] : [[k, o[k]]])));
              }),
              steps: def.steps.map((s) => ({ key: s.key, kind: s.kind, ...(s.title ? { title: s.title } : {}) })),
              ...(app.runs ? { how: "run with engine and inputs (the keys above); character for her runs." } : { how: "Start it from the Studio for now: the connector's run for this engine is the next update." }),
            }),
          ],
        };
      }
      const m = await getModel(engine);
      if (!m) throw new McpRefusal(`No model or engine "${engine}". find_engines lists them.`);
      if (m.unsupported) throw new McpRefusal(`${m.name} does not run in the app: ${m.unsupported}`);
      const studio = m.kind === "video" ? "video" : "image";
      const fields = m.fields.filter((f) => !f.hidden && f.forced === undefined);
      const files = fields.filter((f) => f.kind === "upload" || f.kind === "uploads");
      return {
        content: [
          jsonText({
            id: m.id,
            name: m.name,
            kind: m.kind,
            task: m.task,
            price: { line: priceLine(m.price), rows: m.price.rows.slice(0, 12).map((r) => ({ label: r.label, usd: r.usd, unit: r.unit })) },
            prompt: fields.some((f) => f.name === "prompt") ? { tags: tagWords(m.id, studio), note: "Write @img1, @img2, @vid1 in the prompt: the app writes each the model's way when it sends." } : null,
            files: files.map((f) => ({ field: f.name, takes: f.accept ?? "any", ...(f.maxItems !== undefined ? { max: f.maxItems } : {}), ...(f.required ? { required: true } : {}) })),
            settings: fields.filter((f) => f.name !== "prompt" && f.kind !== "upload" && f.kind !== "uploads").map(fieldView),
            how: "run with engine (this id), prompt, pictures (files in order: each goes into the field that takes its kind) and settings (by name; left out = the Studio's defaults).",
          }),
        ],
      };
    },
  );

  server.registerTool(
    "characters",
    {
      title: "Her pictures",
      description:
        "The account's characters, or one of them: her description and every picture of hers (Her photos' order: the 18 slots — 01 face front, " +
        "06 bust-up, 07 half body, 08 body front … — then her sheets and extras), each with its URL to use as a reference in a run. show: true = her " +
        "face, bust and body as pictures you can see. Free.",
      inputSchema: {
        id: z.string().regex(UUID_RE).optional().describe("the character's id (left out = the list)"),
        show: z.boolean().optional().describe("one character: her face, bust and body as pictures (default false)"),
      },
      annotations: READ,
    },
    async ({ id, show }) => {
      const CS = await import("@/lib/charactersServer");
      if (!id) {
        const list = (await CS.listCharactersForUser(ctx.admin, ctx.userId)).filter((c) => !CS.isRetired(c.settings));
        return {
          content: [
            jsonText({
              characters: list.map((c) => ({ id: c.id, name: c.name, gender: c.gender, pictures: herPlaces(c).length, ...(cut(herDescription(c), 160) ? { description: cut(herDescription(c), 160) } : {}) })),
              how: "characters with id = her pictures; pass character (her id) to a run.",
            }),
          ],
        };
      }
      const c = await CS.getCharacterForUser(ctx.admin, ctx.userId, id);
      if (!c) throw new McpRefusal("No such character on this account. characters lists them.");
      const places = herPlaces(c);
      const d = hwHerDefaults(c);
      const out: Content[] = [
        jsonText({
          id: c.id,
          name: c.name,
          gender: c.gender,
          description: herDescription(c) || null,
          the_studio_uses: { face: d.face, bust: d.bust, body: d.body },
          pictures: places.map((p) => ({
            label: p.label,
            ...(p.slot !== null ? { slot: String(p.slot).padStart(2, "0") } : {}),
            ...(p.role ? { role: p.role } : {}),
            ...(p.star ? { star: true } : {}),
            ...(p.sheet ? { sheet: true } : {}),
            ...(p.candid ? { candid: true } : {}),
            url: p.url,
          })),
        }),
      ];
      if (show) {
        const three = [["face", d.face], ["bust", d.bust], ["body", d.body]].filter((x): x is [string, string] => typeof x[1] === "string");
        const parts = await Promise.all(three.map(([k, url]) => previewOf(ctx, { url, kind: "image" }, `Her ${k} — ${url}`)));
        out.push(...parts.flat());
      }
      return { content: out };
    },
  );

  server.registerTool(
    "find_media",
    {
      title: "Find references",
      description:
        "The app's references: source trending = the agency's Trending feed (reels and carousels, newest first; filter by type, tag, model, sort), " +
        "saved = the Saved folders and what is in them, generations = the account's own pictures and videos (the Feed). Each file comes as a URL " +
        "or a trending:<post>#<n> ref: pass either to view_media to see it, or to run as a picture. Free.",
      inputSchema: {
        source: z.enum(["trending", "saved", "generations"]),
        query: z.string().max(120).optional().describe("saved: words in the post; generations: words in the prompt"),
        type: z.enum(["reel", "carousel", "output"]).optional().describe('trending / saved: reels or carousels (saved also "output" = our own)'),
        tag: z.string().max(80).optional().describe("trending: a tag"),
        model: z.string().max(120).optional().describe("trending: the agency model (character) it is for; generations: the model id"),
        sort: z.enum(["newest", "latest", "trending", "trending_now", "views", "likes"]).optional().describe("trending: the order (default newest)"),
        folder: z.string().regex(UUID_RE).optional().describe("saved: a folder's id (with its subfolders); left out = all saved"),
        character: z.string().regex(UUID_RE).optional().describe("saved / generations: only this character's"),
        kind: z.enum(["image", "video"]).optional().describe("generations: only pictures or only videos"),
        cursor: z.string().max(200).optional().describe("the next page: trending's next_cursor, saved's next offset, generations' before"),
        limit: z.number().int().min(1).max(50).optional().describe("how many (default 12)"),
      },
      annotations: READ,
    },
    async (a) => {
      const limit = a.limit ?? 12;
      if (a.source === "trending") {
        const { getSource } = await import("@/lib/trending/source");
        const page = await getSource(ctx.userId).list({
          ...(a.type === "reel" || a.type === "carousel" ? { type: a.type } : {}),
          ...(a.tag ? { tag: a.tag } : {}),
          ...(a.model ? { model: a.model } : {}),
          ...(a.sort ? { sort: a.sort } : {}),
          ...(a.cursor ? { cursor: a.cursor } : {}),
          limit,
        });
        return { content: [jsonText({ posts: page.items.map(postView), total: page.total, next_cursor: page.next_cursor, how: "a file's ref goes to view_media or run as is (the app copies it to our storage first)" })] };
      }
      if (a.source === "saved") {
        const { dbSaved, listSaved, tree } = await import("@/lib/saved/store");
        const { entryMedia, entryIdOf } = await import("@/lib/saved/model");
        const db = dbSaved(ctx.admin, { columns: !!ctx.actorColumns });
        const offset = a.cursor && /^\d{1,6}$/.test(a.cursor) ? Number(a.cursor) : 0;
        const [list, folders] = await Promise.all([
          listSaved(db, ctx.userId, a.folder ?? null, {
            recursive: true,
            filters: { type: a.type ?? null, character: a.character ?? null, q: a.query ?? "" },
            offset,
            limit,
          }),
          offset === 0 && !a.folder && !a.type && !a.query && !a.character ? tree(db, ctx.userId) : Promise.resolve(null), // the folders once, on the plain first page
        ]);
        return {
          content: [
            jsonText({
              ...(folders ? { folders: folders.folders.slice(0, 60).map((f) => ({ id: f.id, path: f.path, total: f.total })) } : {}),
              folder: list.folder,
              // a picture saved with its own copy (our storage: saved_items.file) is used by that URL; the rest by its ref
              posts: list.entries.map((e) => {
                const shown = e.file ? entryMedia(e) : null;
                return {
                  ...postView(e.item),
                  saved_as: entryIdOf(e),
                  ...(e.slide !== null ? { picture: e.slide + 1 } : {}),
                  ...(shown ? { file: { url: shown.url, kind: shown.kind } } : {}),
                };
              }),
              outputs: list.outputs.map((o) => ({ generation_id: o.row.id, model: o.row.model, ...(cut(o.row.prompt, 200) ? { prompt: cut(o.row.prompt, 200) } : {}), files: filesOfRow(o.row.image_urls) })),
              total: list.total,
              ...(list.has_more ? { next: String(list.offset + list.limit) } : {}),
            }),
          ],
        };
      }
      // the account's own generations: the Feed's rows (not archived / cleared / in Trash, nothing failed), newest first
      let q = ctx.admin
        .from("generations")
        .select("id, status, prompt, model, image_urls, created_at, character_id, run_id")
        .eq("user_id", ctx.userId)
        .eq("status", "completed")
        .is("archived_at", null)
        .is("dismissed_at", null)
        .is("trashed_at", null);
      if (a.character) q = q.eq("character_id", a.character);
      if (a.model) q = q.eq("model", a.model);
      const words = a.query ? likeText(a.query) : "";
      if (words) q = q.ilike("prompt", `%${words}%`);
      if (a.cursor && Number.isFinite(Date.parse(a.cursor))) q = q.lt("created_at", new Date(a.cursor).toISOString());
      const { data, error } = await q.order("created_at", { ascending: false }).limit(limit);
      if (error) throw new Error(`the generations read failed: ${error.message}`);
      const rows = (data ?? []) as { id: string; prompt: string | null; model: string | null; image_urls: unknown; created_at: string; character_id: string | null; run_id: string | null }[];
      const items = rows
        .map((r) => ({ generation_id: r.id, ...(r.run_id ? { run_id: r.run_id } : {}), at: r.created_at, model: r.model, ...(r.character_id ? { character: r.character_id } : {}), ...(cut(r.prompt, 200) ? { prompt: cut(r.prompt, 200) } : {}), files: filesOfRow(r.image_urls) }))
        .filter((r) => r.files.length && (!a.kind || r.files.some((f) => f.kind === a.kind)));
      return { content: [jsonText({ generations: items, ...(rows.length === limit ? { before: rows[rows.length - 1].created_at } : {}) })] };
    },
  );

  server.registerTool(
    "view_media",
    {
      title: "See files",
      description: `Shows files as pictures you can see: our storage's URLs (her pictures, Saved files, generations, run outputs) or Trending refs (trending:<post>#<n>). A video comes as a few frames. At most ${VIEW_MAX} files a call. Free.`,
      inputSchema: { files: z.array(z.string().min(1).max(1000)).min(1).max(VIEW_MAX).describe("URLs or trending refs, as find_media / characters / get_run gave them") },
      annotations: READ,
    },
    async ({ files }) => {
      const got = await resolveFiles(ctx, files);
      const parts = await Promise.all(got.map((f, i) => previewOf(ctx, f, `${i + 1}. ${f.kind === "video" ? "video" : "picture"}${f.label ? ` — ${f.label}` : ""}\n${f.url}`)));
      return { content: parts.flat() };
    },
  );
}
