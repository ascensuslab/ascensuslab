// MCP tools · reviews (Hairline A1, 2026-10-12; docs/REVIEWS.md, docs/HAIRLINE_2026-10.md §5.4) — the agent's "show me /
// let me pick / queue" loop as app-rendered reviews instead of hand-made HTML pages:
//   present_review  a review the app renders at /reviews (Sources · Plan · Results · Compare · Custom) → its id + URL
//   get_review      the owner's marks (waits up to 45 s for them: marked / queued), per item the effective decision
//   list_reviews    the reviews, newest first, by status / kind
//   close_review    done / cancelled (+ the run ids the agent made from it)
// The same store as the app's routes (src/lib/reviews/store.ts), on the service-role client scoped to ctx.userId. Free:
// nothing is generated here; a plan's Queue is the OWNER's button in the app (D16), never a tool. Not stopped by the
// Agent switch (like the manage edits: no spend). R1 (2026-10-15, Daniel: "less opinion, more primitives"): the
// descriptions say what a tool does, takes and answers — the loop's advice ("tell the owner…", "you are blocked") went;
// custom takes the "mark" item (a media list with marks, docs/MCP_CHEATSHEET.md).
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { BRAND } from "@/lib/brand";
import { answer } from "@/lib/mcp/tools/read";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
import { PresentInput, REVIEW_KINDS, REVIEW_LIMITS, REVIEW_STATUSES, Settings, isUuid } from "@/lib/reviews/types";
import { agentView, closeReview, createReview, listReviews, readReview, ReviewError, settleDue } from "@/lib/reviews/store";
import { countsOf, KIND_LABEL } from "@/lib/reviews/logic";

export const REVIEWS_TOOL_NAMES = ["present_review", "get_review", "list_reviews", "close_review"] as const;

/** what happens to a review, as facts (R1: one sentence, on present_review only) */
const LOOP =
  "The owner marks it at /reviews and presses its one button (a plan: Queue — the APP starts one run of the approved items; " +
  "the others: Send); until then its status is waiting.";

const ITEMS_DESCRIPTION =
  "The items, one shape per kind (every item: key — unique in the review, label — the id · place line, e.g. \"239d · café\", and its choice):\n" +
  "- plan (choice \"approve\"): {key, label, source: {kind: clip|frame, url, poster?, seconds?}, companion?: {url, label} (a picture that " +
  "goes with the clip), outfit?: {id, name, url} | null (your pick, from list_wardrobe), keep_own_clothes?, outfit_alternatives?: [≤ 4 " +
  "{id, name, url}], references?: {face?, body?, expressions?: {assetId, url, label?}} (the exact ones it sends), reason? (\"street · red " +
  "jacket · (was black dress)\"), prompt? (shown folded), estimate_usd? (this item's price from run_workflow dry_run — the app sums the " +
  "approved ones), flag? (\"Two people in frame\"), inputs? (this item's values for the workflow, as run_workflow items[i]; without it the " +
  "app sends clip / photo + the character for the system workflows), choice: \"approve\"}.\n" +
  "- sources (\"use\"): {key (the feed item's id — the picks come back by it), label, source: {url, poster, seconds?, platform?, " +
  "handle?, views?}, done_for?: [character ids already made for — the Done badge], flag?, choice: \"use\"}. url / poster = the feed " +
  "item's media[].url / poster exactly as list_trending / list_profile_library give them (no copies first — the owner picks, then " +
  "copy_trending_media copies only the picks in one batch), or files on our storage.\n" +
  "- results (\"yes_no\"): {key, label, source: {url, poster}, outputs: [{id (the display id, e.g. \"41d2/p-003\"), url (null when failed), " +
  "poster?, label? (\"before\", \"corrected · 28 Sep sheet\"), status: done|failed, error?}], choice: \"yes_no\"} — one mark per output.\n" +
  "- compare (\"pick_one\"): {key, label, before: {id, url, poster, label}, after: {id, url, poster, label}, choice: \"pick_one\"} — " +
  "the owner picks before / after / neither.\n" +
  "- custom: {key, label, meta?, media?: {url, poster, seconds?}, options: [{id, url, label}], choice: rank | pick_one | yes_no | multi, " +
  `note?: true (a note field per row)} — e.g. "rank the 4 outfit options per clip".\n` +
  "- custom, choice \"mark\" — a media list with marks: {key?, label, media: {url, poster?, seconds?}, pair?: {url, poster?, label?} " +
  "(drawn LEFT of media — e.g. the source beside its result), meta? (a line under it), choice: \"mark\"} — the owner marks each Good · " +
  "Needs fix · Skip and may write a note; the card plays with sound on hover, a click on it marks Good. Shorthand: {url, poster?, label, " +
  "pair?, note?: \"<your line>\"} (url / poster → media, note → meta, no key → its place 1, 2, …). get_review answers per item " +
  `{key, label, mark: good | fix | skip | null, note?}. 1–${REVIEW_LIMITS.items} items.`;

export const REVIEWS_SHAPES = {
  present_review: {
    kind: z.enum(REVIEW_KINDS).describe(
      "sources = reels to pick (Pick / Skip; the feed's own URLs or our files); plan = items to approve / reject with an outfit each and " +
        "settings once (the owner's Queue starts ONE run of the approved items); results = outputs next to their source, yes / no per " +
        "output; compare = before / after pairs; custom = rows of options to rank / pick, or a media list with marks (choice \"mark\").",
    ),
    title: z.string().trim().min(1).max(REVIEW_LIMITS.title).describe('The card\'s title, e.g. "Plan 3 · 16 clips for Elena" (the review\'s number per kind is in the answer).'),
    character_id: z.string().optional().describe("Who it is for: a character id from list_characters (its name + avatar show on the review)."),
    workflow_id: z
      .string()
      .optional()
      .describe("The workflow (builtin:video, builtin:image, … or a workflow id from list_workflows). REQUIRED for a plan: its Queue runs this workflow over the approved items."),
    model: z.string().optional().describe('The model as the owner reads it, e.g. "Wan 3.0 Prime · one call" or "Qwen 2.1" (shown beside the character).'),
    settings: Settings.optional().describe(
      "The settings strip, shown once: {fields: [{key, label, kind: seg|value|text, options? (seg), value, reprices?: true}], estimate_usd?, " +
        "budget_cap_usd?}. A field whose key is an input of the workflow is sent with the run (e.g. {key: \"resolution\", label: \"Resolution\", " +
        "kind: \"seg\", options: [\"480p\", \"720p\", \"1080p\"], value: \"480p\", reprices: true}); the owner can change a seg field; " +
        "reprices: true asks the engine for the new price. budget_cap_usd: over it, the plan's button queues only the first items that fit. " +
        "A results review may carry {key: \"spent_usd\", kind: \"value\", value: 19.84} (what the run spent).",
    ),
    items: z.array(z.record(z.unknown())).min(1).max(REVIEW_LIMITS.items).describe(ITEMS_DESCRIPTION),
    note: z.string().max(REVIEW_LIMITS.note).optional().describe("Your one or two lines to the owner, shown with the review in the thread."),
  },
  get_review: {
    review_id: z.string().describe("The review: review_id from present_review / list_reviews."),
    wait_seconds: z
      .number()
      .int()
      .min(0)
      .max(REVIEW_LIMITS.waitSeconds)
      .optional()
      .describe(`Wait up to this many seconds (≤ ${REVIEW_LIMITS.waitSeconds}) for the owner to act (status marked or queued); 0 / omitted = answer at once. Call again to keep waiting.`),
  },
  list_reviews: {
    status: z.enum(REVIEW_STATUSES).optional().describe("Only this state: waiting (the owner has not acted), marked (sent back with picks), queued (a plan's run is going), done, cancelled."),
    kind: z.enum(REVIEW_KINDS).optional().describe("Only this kind: sources, plan, results, compare or custom."),
    limit: z.number().int().min(1).max(REVIEW_LIMITS.listLimit).optional().describe(`How many, newest first (default 20, ≤ ${REVIEW_LIMITS.listLimit}).`),
    cursor: z.string().optional().describe("next_cursor from the previous page — the next, older page."),
  },
  close_review: {
    review_id: z.string().describe("The review to close."),
    status: z.enum(["done", "cancelled"]).describe("done = you acted on it (it moves to Done on the board); cancelled = it is no longer needed."),
    run_ids: z.array(z.string().uuid()).max(20).optional().describe("The runs you started from its marks (run_workflow's id) — kept on the review, shown on its card."),
  },
} as const;

const words = (e: unknown) => {
  if (e instanceof ReviewError) throw new McpRefusal(e.message);
  throw e;
};

export function registerReviews(server: McpServer, ctx: McpCtx): void {
  server.registerTool(
    "present_review",
    {
      title: "Present a review",
      description:
        `A page in the app (${BRAND.name} › Reviews › the review, at /reviews/<id>) that shows media for the owner to mark: sources to pick, a plan to approve, ` +
        `a run's results, before / after pairs, or a custom list (ranks, picks, or Good · Needs fix · Skip + a note per item). ${LOOP} ` +
        'Answers {review_id, number, url, status: "waiting"}; get_review reads the marks. Every shape is checked first (every problem ' +
        "listed, nothing saved). Free.",
      inputSchema: REVIEWS_SHAPES.present_review,
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    async (args) =>
      answer("present_review", async () => {
        const parsed = PresentInput.safeParse(args);
        if (!parsed.success) throw new McpRefusal(`Not presented — ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
        const r = await createReview(ctx.admin, ctx.userId, parsed.data).catch(words);
        return {
          review_id: r!.id,
          number: r!.number,
          url: `/reviews/${r!.id}`,
          status: r!.status,
          line: `${KIND_LABEL[r!.kind]} ${r!.number} is at /reviews, waiting for the owner.`,
        };
      }),
  );

  server.registerTool(
    "get_review",
    {
      title: "Read a review's marks",
      description:
        "The owner's marks on a review: status (waiting · marked · queued · done · cancelled), counts, and per item the decision " +
        "(a plan: approved / rejected, the outfit it goes with now or keep_own_clothes, the note; results: per output yes / no / failed — " +
        "once sent, an unmarked output is a no; compare: before / after / neither; custom: rank / pick / decision; a mark item: mark good / " +
        "fix / skip and the note), settings_changes (what the owner changed in the settings strip) and run_ids (a queued plan: the run the " +
        `app started). wait_seconds (≤ ${REVIEW_LIMITS.waitSeconds}) waits for the owner to act. Free, reads only.`,
      inputSchema: REVIEWS_SHAPES.get_review,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answer("get_review", async () => {
        if (!isUuid(args.review_id)) throw new McpRefusal("review_id is a UUID (present_review / list_reviews give it).");
        const deadline = Date.now() + Math.min(REVIEW_LIMITS.waitSeconds, Math.max(0, args.wait_seconds ?? 0)) * 1000;
        let r = await readReview(ctx.admin, ctx.userId, args.review_id);
        if (!r) throw new McpRefusal(`No review "${args.review_id}" in this account (list_reviews has them).`);
        // a queued plan whose run ended outside a settle closes now
        if (await settleDue(ctx.admin, ctx.userId, [r])) r = (await readReview(ctx.admin, ctx.userId, r.id)) ?? r;
        while (r.status === "waiting" && Date.now() < deadline) {
          await new Promise((res) => setTimeout(res, Math.min(2000, Math.max(0, deadline - Date.now()))));
          r = (await readReview(ctx.admin, ctx.userId, r.id)) ?? r;
        }
        const view = agentView(r);
        const next =
          r.status === "waiting"
            ? "Waiting: the owner has not pressed the review's button yet."
            : r.status === "queued"
              ? "Queued: the app started the run in run_ids (get_run / wait_for_run read it); the app presents a Results review when it settles."
              : r.status === "marked"
                ? "Marked: the owner sent the marks (close_review records what came of them)."
                : null;
        return { ...view, ...(next ? { next } : {}) };
      }),
  );

  server.registerTool(
    "list_reviews",
    {
      title: "List reviews",
      description:
        "The reviews at /reviews, newest first: {reviews: [{review_id, number, kind, title, status, counts, run_ids, created_by " +
        "(agent = you, app = a Results review the app made when a queued plan's run settled), created_at}], next_cursor}. status: waiting = " +
        "the owner has not acted. Free, reads only.",
      inputSchema: REVIEWS_SHAPES.list_reviews,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answer("list_reviews", async () => {
        const opts = { status: args.status, kind: args.kind, limit: args.limit ?? 20, cursor: args.cursor ?? null };
        let page = await listReviews(ctx.admin, ctx.userId, opts).catch(words);
        // a queued plan whose run ended outside a settle closes now (then the page is read again)
        if (await settleDue(ctx.admin, ctx.userId, page!.reviews)) page = await listReviews(ctx.admin, ctx.userId, opts).catch(words);
        return {
          reviews: page!.reviews.map((r) => {
            const c = countsOf(r);
            return {
              review_id: r.id,
              number: r.number,
              kind: r.kind,
              title: r.title,
              status: r.status,
              counts: { to_mark: c.todo, yes: c.yes, no: c.no, failed: c.failed, total: c.total },
              run_ids: r.run_ids,
              created_by: r.created_by,
              created_at: r.created_at,
            };
          }),
          next_cursor: page!.next_cursor,
        };
      }),
  );

  server.registerTool(
    "close_review",
    {
      title: "Close a review",
      description:
        "End a review: status done (with the run_ids started from it — shown on its card at /reviews) or cancelled (no longer " +
        "needed; it leaves Waiting for you). A queued plan closes by itself when its run settles. Answers {review_id, status, run_ids, " +
        "line}. Free.",
      inputSchema: REVIEWS_SHAPES.close_review,
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async (args) =>
      answer("close_review", async () => {
        if (!isUuid(args.review_id)) throw new McpRefusal("review_id is a UUID (present_review / list_reviews give it).");
        const r = await closeReview(ctx.admin, ctx.userId, args.review_id, args.status, args.run_ids ?? []).catch(words);
        return { review_id: r!.id, status: r!.status, run_ids: r!.run_ids, line: `${KIND_LABEL[r!.kind]} ${r!.number} is ${r!.status}.` };
      }),
  );
}
