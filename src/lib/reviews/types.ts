// Reviews — the shapes (Hairline A1, 2026-10-12; the contract in opus5-changes/2026-10-12-hairline/a1/BRIEF.md "The
// contract", round 7 CHANGES §4–§6, the Agent brief §4.3 "the blocks"). A review is a template the agent fills with JSON
// and the app renders — the end of hand-made HTML pages (docs/HAIRLINE_2026-10.md §5.4). Client-safe: zod + types only;
// the MCP tool validates with these, the routes with these, the UI reads the inferred types.
//
// Additive fields beyond the contract (each optional, each named in docs/REVIEWS.md "As built"):
//   flag            (plan, sources) the agent's one line on the media ("Two people in frame") — drawn on the source tile
//   source.views    (sources) the reel's views ("2.1M") — drawn bottom-left on the reel
//   inputs          (plan) the item's own values for the workflow (run_workflow's items[i]); without it the app derives
//                   them for the system workflows (builtin:video: clip + the character; builtin:image: photo + the character)
//   outputs[].url   (results) null for a failed output (results.json has url null there)
// U10 (2026-10-14): a Sources item's url / poster are our own storage OR the agency feed's media host as the feed gives
// them (src/lib/trending/mediaHosts.ts — display only; the picks are copied after the owner sends them).
import { z } from "zod";
import { AGENCY_MEDIA_HOSTS, isDisplayableSourceUrl } from "@/lib/trending/mediaHosts";

export const REVIEW_KINDS = ["sources", "plan", "results", "compare", "custom"] as const;
export type ReviewKind = (typeof REVIEW_KINDS)[number];
export const REVIEW_STATUSES = ["waiting", "marked", "queued", "done", "cancelled"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const REVIEW_LIMITS = {
  items: 200,
  outputsPerItem: 12,
  optionsPerItem: 12,
  alternatives: 4,
  title: 200,
  note: 2000,
  itemNote: 1000,
  fields: 12,
  /** get_review's wait (the SDK client waits 60 s for an answer) */
  waitSeconds: 45,
  listLimit: 50,
} as const;

const url = z.string().trim().url("a URL (https://…)").max(2000);
const key = z.string().trim().min(1).max(80);
const label = z.string().trim().min(1).max(200);
const text = (max: number) => z.string().max(max);
const uuidRe = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
export const uuid = (what: string) => z.string().regex(uuidRe, `${what} must be a UUID`);
export const isUuid = (v: unknown): v is string => typeof v === "string" && uuidRe.test(v);
const usd = z.number().finite().min(0).max(10_000);
const seconds = z.number().finite().min(0).max(3600);

// ── the settings strip ────────────────────────────────────────────────────────────────────────────────────────────
/** One cell of the settings strip: a segmented control ('seg', options), a plain value ('value') or a line of text
 *  ('text'). `reprices: true` = changing it re-prices the plan (the app asks the engine again). */
export const SettingField = z.object({
  key,
  label: text(60),
  kind: z.enum(["seg", "value", "text"]),
  options: z.array(z.union([z.string().max(40), z.number()])).max(8).optional(),
  value: z.union([z.string().max(400), z.number(), z.boolean()]),
  reprices: z.literal(true).optional(),
});
export type SettingField = z.infer<typeof SettingField>;
export const Settings = z.object({
  fields: z.array(SettingField).max(REVIEW_LIMITS.fields).optional(),
  estimate_usd: usd.optional(),
  budget_cap_usd: usd.optional(),
});
export type Settings = z.infer<typeof Settings>;

// ── the items, one shape per kind ─────────────────────────────────────────────────────────────────────────────────
const Picture = z.object({ id: z.string().trim().min(1).max(120), name: text(200), url });
const Ref = z.object({ assetId: z.string().trim().min(1).max(120), url, label: text(120).optional() });

export const PlanItem = z.object({
  key,
  label,
  source: z.object({ kind: z.enum(["clip", "frame"]), url, poster: url.optional(), seconds: seconds.optional() }),
  companion: z.object({ url, label: text(200) }).optional(),
  outfit: Picture.nullable().optional(),
  keep_own_clothes: z.boolean().optional(),
  outfit_alternatives: z.array(Picture).max(REVIEW_LIMITS.alternatives).optional(),
  references: z.object({ face: Ref.optional(), body: Ref.optional(), expressions: Ref.optional() }).optional(),
  reason: text(300).optional(),
  prompt: text(20_000).optional(),
  estimate_usd: usd.optional(),
  flag: text(120).optional(),
  inputs: z.record(z.unknown()).optional(),
  choice: z.literal("approve"),
});
export type PlanItem = z.infer<typeof PlanItem>;

export const SourcesItem = z.object({
  key,
  label,
  source: z.object({
    url,
    poster: url,
    seconds: seconds.optional(),
    platform: text(40).optional(),
    handle: text(80).optional(),
    views: z.union([z.number().min(0), text(20)]).optional(),
  }),
  done_for: z.array(uuid("each done_for id")).max(20).optional(),
  flag: text(120).optional(),
  choice: z.literal("use"),
});
export type SourcesItem = z.infer<typeof SourcesItem>;

export const ResultOutput = z.object({
  id: z.string().trim().min(1).max(60),
  url: url.nullable().optional(),
  poster: url.optional(),
  label: text(120).nullable().optional(),
  status: z.enum(["done", "failed"]),
  error: text(500).nullable().optional(),
});
export type ResultOutput = z.infer<typeof ResultOutput>;
export const ResultsItem = z.object({
  key,
  label,
  source: z.object({ url, poster: url }),
  outputs: z.array(ResultOutput).min(1).max(REVIEW_LIMITS.outputsPerItem),
  choice: z.literal("yes_no"),
});
export type ResultsItem = z.infer<typeof ResultsItem>;

const Side = z.object({ id: z.string().trim().min(1).max(60), url, poster: url, label: text(120) });
export const CompareItem = z.object({ key, label, before: Side, after: Side, choice: z.literal("pick_one") });
export type CompareItem = z.infer<typeof CompareItem>;

/** R1 (2026-10-15, docs/MCP_CHEATSHEET.md "A media list with marks"): choice "mark" = one media (+ an optional `pair`
 *  drawn beside it — the source beside the result) marked Good · Needs fix · Skip with a note per item; no options.
 *  The shorthand {url, poster?, label, pair?, note?: "<the agent's line>"} is accepted for a mark item: url / poster →
 *  media, a string note → meta (the owner's note field is always there for a mark item), no key → its place (1, 2, …). */
const CUSTOM_CHOICES = ["rank", "pick_one", "yes_no", "multi", "mark"] as const;
const Media = z.object({ url, poster: url.optional(), seconds: seconds.optional() });
const customShorthand = (v: unknown, ctx: z.RefinementCtx): unknown => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  const o = { ...(v as Record<string, unknown>) };
  if (o.choice === undefined && !("options" in o) && (o.url !== undefined || o.media !== undefined)) o.choice = "mark";
  if (o.choice !== "mark") return o;
  if (o.media === undefined && o.url !== undefined) {
    o.media = { url: o.url, ...(o.poster !== undefined ? { poster: o.poster } : {}), ...(o.seconds !== undefined ? { seconds: o.seconds } : {}) };
    delete o.url;
    delete o.poster;
    delete o.seconds;
  }
  if (typeof o.note === "string") {
    if (o.meta === undefined && o.note.trim()) o.meta = o.note.trim();
    delete o.note;
  }
  void ctx;
  return o;
};
export const CustomItem = z.preprocess(
  customShorthand,
  z
    .object({
      key,
      label,
      meta: text(300).optional(),
      media: Media.optional(),
      /** a mark item: the media drawn beside `media` (left; e.g. the source of a result) */
      pair: z.object({ url, poster: url.optional(), label: text(60).optional() }).optional(),
      options: z.array(z.object({ id: z.string().trim().min(1).max(120), url, label: text(200) })).max(REVIEW_LIMITS.optionsPerItem).default([]),
      choice: z.enum(CUSTOM_CHOICES),
      note: z.literal(true).optional(),
    })
    .superRefine((it, ctx) => {
      if (it.choice === "mark") {
        if (!it.media) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["media"], message: "a mark item needs its media (url)" });
        if (it.options.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["options"], message: "a mark item has no options" });
      } else {
        if (!it.options.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["options"], message: "at least one option" });
        if (it.pair) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["pair"], message: "pair is for a mark item" });
      }
    }),
);
export type CustomItem = z.infer<typeof CustomItem>;
/** the mark item's three marks (R1): Good · Needs fix · Skip */
export const MARKS = ["good", "fix", "skip"] as const;
export type MarkWord = (typeof MARKS)[number];

export const ITEM_SCHEMAS = { plan: PlanItem, sources: SourcesItem, results: ResultsItem, compare: CompareItem, custom: CustomItem } as const;
export type ReviewItem = PlanItem | SourcesItem | ResultsItem | CompareItem | CustomItem;
export type ItemOf<K extends ReviewKind> = z.infer<(typeof ITEM_SCHEMAS)[K]>;

// ── the decisions ─────────────────────────────────────────────────────────────────────────────────────────────────
export const DECISION_WORDS = ["approved", "rejected", "use", "skip", "yes", "no", "good", "fix"] as const;
export type DecisionWord = (typeof DECISION_WORDS)[number];
/** One item's marks (a results review: one per OUTPUT id). Undecided = absent or no `decision` / `pick` / `rank`. */
export const ItemDecision = z.object({
  decision: z.enum(DECISION_WORDS).optional(),
  /** compare: 'before' | 'after' | 'neither'; custom pick_one: an option id */
  pick: z.string().max(120).optional(),
  /** custom rank: the option ids, best first; custom multi: the picked ids in click order */
  rank: z.array(z.string().max(120)).max(REVIEW_LIMITS.optionsPerItem).optional(),
  /** plan: the outfit picked (an id), null = own clothes */
  outfit: z.string().max(120).nullable().optional(),
  keep_own_clothes: z.boolean().optional(),
  note: text(REVIEW_LIMITS.itemNote).optional(),
});
export type ItemDecision = z.infer<typeof ItemDecision>;
export const Decisions = z.object({
  items: z.record(ItemDecision).default({}),
  settings_changes: z.record(z.union([z.string().max(400), z.number(), z.boolean()])).default({}),
  /** the re-price after a `reprices` field changed: the engine's estimate at the new settings ÷ at the presented ones
   *  (1 = as presented; null = the engine could not price it — then no price is shown). Set by the app. */
  estimate_factor: z.number().finite().min(0).nullable().optional(),
  /** a queued plan: the item keys the run got, in order (child i = queued_keys[i]) — the results review maps by it */
  queued_keys: z.array(z.string()).optional(),
});
export type Decisions = z.infer<typeof Decisions>;

/** What the user may send in one PATCH: the marks to merge (null = clear that item) + the settings changes. */
export const DecisionsPatch = z.object({
  items: z.record(ItemDecision.nullable()).optional(),
  settings_changes: z.record(z.union([z.string().max(400), z.number(), z.boolean()])).optional(),
});
export type DecisionsPatch = z.infer<typeof DecisionsPatch>;

// ── the review ────────────────────────────────────────────────────────────────────────────────────────────────────
export const PresentInput = z.object({
  kind: z.enum(REVIEW_KINDS),
  title: z.string().trim().min(1).max(REVIEW_LIMITS.title),
  character_id: uuid("character_id").optional(),
  workflow_id: z.string().trim().min(1).max(200).optional(),
  model: z.string().trim().min(1).max(200).optional(),
  settings: Settings.optional(),
  items: z.array(z.record(z.unknown())).min(1).max(REVIEW_LIMITS.items),
  note: z.string().trim().max(REVIEW_LIMITS.note).optional(),
});
export type PresentInput = z.infer<typeof PresentInput>;

/** A reviews row as the app reads it. */
export type ReviewRow = {
  id: string;
  user_id: string;
  number: number;
  kind: ReviewKind;
  title: string;
  character_id: string | null;
  workflow_id: string | null;
  model: string | null;
  settings: Settings;
  items: ReviewItem[];
  decisions: Decisions;
  status: ReviewStatus;
  run_ids: string[];
  note: string | null;
  created_by: "agent" | "app";
  created_at: string;
  updated_at: string;
  marked_at: string | null;
  locked_at: string | null;
};

export const REVIEW_COLUMNS =
  "id, user_id, number, kind, title, character_id, workflow_id, model, settings, items, decisions, status, run_ids, note, created_by, created_at, updated_at, marked_at, locked_at";

/** "rv_3c1a" — the review id as people see it (the first 4 hex, as a run's id; CHANGES §4 "Review id chip"). */
export const reviewShortId = (id: string): string => `rv_${id.replace(/[^0-9a-f]/gi, "").slice(0, 4).toLowerCase()}`;

/** Validate the items of a kind: the parsed items, or the problems (path · message), every one listed. Keys unique. */
export function validateItems(kind: ReviewKind, items: readonly unknown[]): { ok: true; items: ReviewItem[] } | { ok: false; problems: string[] } {
  const schema = ITEM_SCHEMAS[kind];
  const out: ReviewItem[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  const outputIds = new Set<string>();
  items.forEach((given, i) => {
    // R1: a mark item without a key goes by its place ("1", "2", …)
    const raw = kind === "custom" && given && typeof given === "object" && !Array.isArray(given) && (given as Record<string, unknown>).key === undefined
      ? { ...(given as Record<string, unknown>), key: String(i + 1) }
      : given;
    const r = schema.safeParse(raw);
    if (!r.success) {
      for (const e of r.error.issues) problems.push(`items[${i}]${e.path.length ? `.${e.path.join(".")}` : ""}: ${e.message}`);
      return;
    }
    const it = r.data as ReviewItem;
    if (seen.has(it.key)) problems.push(`items[${i}].key: "${it.key}" is used twice — every item has its own key`);
    seen.add(it.key);
    if (kind === "results") {
      for (const o of (it as ResultsItem).outputs) {
        if (outputIds.has(o.id)) problems.push(`items[${i}].outputs: the output id "${o.id}" is used twice`);
        outputIds.add(o.id);
        if (o.status === "done" && !o.url) problems.push(`items[${i}].outputs["${o.id}"]: a done output has its url`);
      }
    }
    if (kind === "sources") {
      const src = (it as SourcesItem).source;
      for (const [f, u] of [["url", src.url], ["poster", src.poster]] as const) {
        if (!isDisplayableSourceUrl(u)) problems.push(`items[${i}].source.${f}: a file on our storage or the feed's own media (${AGENCY_MEDIA_HOSTS.join(", ")}) — use the feed item's media[].url / poster as list_trending gives them, or a copy`);
      }
    }
    if (kind === "custom") {
      const ids = (it as CustomItem).options.map((o) => o.id);
      if (new Set(ids).size !== ids.length) problems.push(`items[${i}].options: every option has its own id`);
    }
    out.push(it);
  });
  return problems.length ? { ok: false, problems } : { ok: true, items: out };
}
