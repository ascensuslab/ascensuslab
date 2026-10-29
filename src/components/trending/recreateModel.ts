// Recreate (slice AR3, 2026-10-24 — opus5-changes/2026-10-24-adam-review/BRIEFS.md "AR3"; Daniel: "when you go on profiles
// … a bunch of posts … select multiple … recreate images with Qwen in bulk … I won't really be using this but it just needs
// to be an option"). PURE and client-safe: TrendingPage, TrendingSelect, RecreateSheet and the goldens
// (scripts/trending-ui-golden.mts (n), scripts/workflows-routes-golden.mts AR3) read it.
//   - what a profile's Select mode may take: a reel (Copy … reels — trendingModel.selectable) or a POST (a carousel item
//     whose slide 1 is a picture with its URL — `recreatable`); a post whose slide 1 is a video is not pickable
//   - the verb `Recreate {n} with Qwen…`: n = the posts in the set; reels are never recreated ("reels go through
//     Video"); a mixed set says how many reels are skipped
//   - the sheet's numbers: ONE character for the whole set (its pictures for Qwen 2.1 — the same picker rule the run's
//     character step applies: characters.ts pickAsset for the qwen21-bfs consumer, i.e. the ★ default unless a picture
//     is tagged for images / Qwen 2.1), Steps 80 / Batch 1 fixed, no hand-written prompt (the writer runs per post)
//   - the price: the run route's DRY RUN of ONE run (a stand-in photo on our storage — the photo never changes the
//     price) folded × n by the Run popover's own maths (popoverView.estimateLines — never a second price formula):
//     `n × Qwen 2.1` + `n × Gemini 3.8 Flash` (both the app's, both "estimated": QP1 quotes model steps only)
//   - the run: ONE run of builtin:image with `items` (one per post: its slide 1 on our storage), the same character +
//     references for all, concurrency ≤ 3 (the worker's 16 GPUs belong to one account — Daniel's 100-user rule), the
//     note "Recreated from Trending" (History's words; not the copy-run's note, so no trending_copies settle fires)

import { estimateLines, type EstStep, type EstView, type LineStep } from "@/components/run/popoverView";
import { BRAND } from "@/lib/brand";
import { pickAsset, type AssetConsumer, type CharacterWithAssets } from "@/lib/characters";
import { selectable, type ReelRow } from "@/components/trending/trendingModel";

export const RECREATE_WORKFLOW = "builtin:image";
export const RECREATE_STEPS = 80;
export const RECREATE_BATCH = 1;
/** at most this many children in flight (the run route's `concurrency`) */
export const RECREATE_CONCURRENCY = 3;
/** at most this many posts per run (the copy route's batch cap — MAX_COPY_ITEMS) */
export const RECREATE_MAX = 50;
export const RECREATE_NOTE = "Recreated from Trending";
/** the dry run's stand-in photo (on our storage, never fetched by a dry run — the Run popover's STAND_IN_CLIP idea) */
export const STAND_IN_PHOTO = `${BRAND.storageUrl}/estimate/stand-in.jpg`;
/** the model names the lines disclose (the golden pins the writer's against llmCatalog's name of MODELS.swapPrompt and
 *  the GPU step's against builtin:image's `swap` step) */
export const RECREATE_MODEL = "Qwen 2.1";
export const RECREATE_WRITER = "Gemini 3.8 Flash";
/** builtin:image's paid steps as the lines name them (the free ones — who, message, final — are never shown) */
export const RECREATE_LINES: readonly LineStep[] = [
  { key: "swap", kind: "gpu", name: RECREATE_MODEL },
  { key: "write", kind: "llm", name: RECREATE_WRITER },
];
/** the consumer the run's character step resolves her pictures for (nodes/character.ts consumerOf("qwen21-bfs")) */
export const QWEN_USE: AssetConsumer = { model: "qwen21-bfs", kind: "image" };
export const RECREATE_ROLES = ["face", "body", "expressions"] as const;
export type RecreateRole = (typeof RECREATE_ROLES)[number];

// ── the words ────────────────────────────────────────────────────────────────────────────────────────────────────
export const RC_COPY = {
  verb: (n: number) => (n > 0 ? `Recreate ${n.toLocaleString("en-US")} with Qwen…` : "Recreate with Qwen…"),
  skipped: (reels: number) => `${reels.toLocaleString("en-US")} ${reels === 1 ? "reel" : "reels"} skipped`,
  reelsGo: "reels go through Video",
  tip: "Recreate each post's first photo with one of your characters — Image · Qwen 2.1, the prompt written per post by Gemini 3.8 Flash",
  tipSkipped: (reels: number) => `${reels.toLocaleString("en-US")} ${reels === 1 ? "reel is" : "reels are"} skipped — reels go through Video (Copy … reels)`,
  title: (n: number) => `Recreate ${n.toLocaleString("en-US")} ${n === 1 ? "post" : "posts"} with Qwen`,
  sub: "Image · Qwen 2.1 · slide 1 of each post · a paid run",
  character: "Character",
  noCharacters: "No characters yet — make one on Characters first.",
  references: "References",
  refsLine: "Her pictures for Qwen 2.1 (★) — other versions: Open in the Studio on a result.",
  roles: { face: "Face", body: "Body", expressions: "Expressions" } as Record<RecreateRole, string>,
  notSent: "none",
  /** = swapGraph.ts SWAP_NO_FACE (the golden pins it) */
  noFace: "Qwen 2.1 needs a face picture: its head swap is built on it.",
  noFaceFor: (name: string) => `${name} has no face picture yet — Qwen 2.1 needs a face picture: its head swap is built on it.`,
  settings: "Settings",
  steps: "Steps",
  batch: "Batch",
  fixed: "Fixed for a bulk run — the Studio sets them per picture.",
  prompt: "Prompt",
  promptLine: "Written per post by Gemini 3.8 Flash from the post's photo and her pictures. Nothing to type.",
  posts: (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "post" : "posts"} · slide 1 of each`,
  skippedLine: (reels: number) => `${reels.toLocaleString("en-US")} ${reels === 1 ? "reel" : "reels"} in the selection ${reels === 1 ? "is" : "are"} skipped — reels go through Video.`,
  overMax: (n: number) => `At most ${RECREATE_MAX} posts per run — the first ${RECREATE_MAX} of ${n.toLocaleString("en-US")} go.`,
  pictures: (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "picture" : "pictures"}`,
  estimated: "estimated",
  run: "Run",
  hint: "Run is the only step that spends. Each picture lands in History, then in the Feed.",
  copying: "Copying the photos…",
  starting: "Starting the run…",
  pricing: "Asking the price…",
  toast: (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "picture" : "pictures"} running · follow them in History`,
  toastOpen: "Open History",
} as const;

// ── what the set takes ──────────────────────────────────────────────────────────────────────────────────────────
/** a post the store holds with its picture: a carousel item whose slide 1 is a picture with a URL */
export const recreatable = (r: ReelRow): boolean => r.item.type === "carousel" && r.item.media[0]?.kind === "image" && !!r.item.media[0]?.url;
/** a profile's library takes its reels (Copy) and its posts (Recreate) — the Trending tab keeps `selectable` */
export const libraryPick = (r: ReelRow): boolean => selectable(r) || recreatable(r);

export type RecreateSet = { posts: ReelRow[]; reels: number };
/** the set (grid order) → the posts Recreate takes and how many reels it skips */
export function recreateSetOf(rows: readonly ReelRow[]): RecreateSet {
  return { posts: rows.filter(recreatable), reels: rows.filter(selectable).length };
}

export type RecreateVerb = {
  n: number;
  label: string;
  /** the muted part after the label: the skipped reels, "reels go through Video", else the price (null = none) */
  sub: string | null;
  disabled: boolean;
  tip: string;
};
/** the set bar's verb (desktop and phone) */
export function recreateVerbOf(set: { posts: number; reels: number }, price: string | null = null): RecreateVerb {
  const n = Math.max(0, set.posts);
  const reels = Math.max(0, set.reels);
  const sub = reels > 0 ? (n > 0 ? RC_COPY.skipped(reels) : RC_COPY.reelsGo) : n > 0 ? price : null;
  return { n, label: RC_COPY.verb(n), sub, disabled: n === 0, tip: reels > 0 ? RC_COPY.tipSkipped(reels) : RC_COPY.tip };
}

// ── her pictures ───────────────────────────────────────────────────────────────────────────────────────────────
export type RecreatePic = { id: string; url: string };
export type RecreateRefs = Record<RecreateRole, RecreatePic | null>;
/** the pictures the run's character step takes for Qwen 2.1 (pickAsset for the qwen21-bfs consumer: a picture tagged for
 *  it / for images, else the ★ default, else the first) — what the sheet shows and sends */
export function recreateRefsOf(c: CharacterWithAssets): RecreateRefs {
  const one = (role: RecreateRole): RecreatePic | null => {
    const a = pickAsset(c, role, QWEN_USE)?.asset ?? null;
    return a ? { id: a.id, url: a.url } : null;
  };
  return { face: one("face"), body: one("body"), expressions: one("expressions") };
}

export type RecreateCharacter = { id: string; name: string; avatar: string | null; refs: RecreateRefs };
/** the sheet's default character: the posts' For character when they share one, else the page's Character filter, else
 *  the last used, else the first that has a face, else the first — each only when it is one of ours */
export function recreateCharacterOf(posts: readonly ReelRow[], hint: string | null, last: string | null, chars: readonly Pick<RecreateCharacter, "id" | "refs">[]): string | null {
  const ids = chars.map((c) => c.id);
  const f = posts[0]?.character?.id ?? null;
  const shared = f && posts.every((r) => r.character?.id === f) ? f : null;
  return [shared, hint, last].find((id): id is string => !!id && ids.includes(id)) ?? chars.find((c) => !!c.refs.face)?.id ?? ids[0] ?? null;
}

// ── the price ──────────────────────────────────────────────────────────────────────────────────────────────────
/** the dry run the price is folded from: ONE run, the stand-in photo, her, the fixed settings (nothing run) */
export function recreatePriceBodyOf(characterId: string): { ref: string; body: Record<string, unknown> } {
  return {
    ref: RECREATE_WORKFLOW,
    body: { inputs: { photo: STAND_IN_PHOTO, characterId, steps: RECREATE_STEPS, batch: RECREATE_BATCH, outfitId: null }, characterId, dryRun: true },
  };
}
export type RecreatePrice = EstView & { words: string };
/** ONE run's estimate steps → n posts' lines (`Qwen 2.1 · 2 × $0.064` · `Gemini 3.8 Flash · 2 × $0.004`), the total
 *  ("≈ $0.14") and its words ("≈ $0.14 estimated"); nothing priced → no words (a zero price is never shown) */
export function recreatePriceOf(steps: readonly EstStep[] | null | undefined, n: number): RecreatePrice {
  const v = estimateLines(steps ?? [], RECREATE_LINES, n, []);
  return { ...v, words: v.totalText ? `${v.totalText} ${RC_COPY.estimated}` : "" };
}
/** "Run 2 · ≈ $0.14" · "Run" (nothing to run, or no price yet) */
export function runLabelOf(n: number, totalText: string): string {
  if (n <= 0 || !totalText) return RC_COPY.run;
  return `${RC_COPY.run} ${n.toLocaleString("en-US")} · ${totalText}`;
}

// ── the run ────────────────────────────────────────────────────────────────────────────────────────────────────
/** what the sheet's Run sends to POST /api/workflows/builtin:image/run: the shared inputs (her, her pictures, no outfit
 *  picture — she keeps the post's clothes, the Studio's "None" —, Steps 80, Batch 1), one item per post (`photo` = its
 *  slide 1 on our storage), concurrency ≤ 3, the note; no `prompt` (the writer runs per item) */
export function recreateRunBodyOf(o: { characterId: string; refs: RecreateRefs; photos: readonly string[]; id?: string }): { ref: string; body: Record<string, unknown> } {
  const n = o.photos.length;
  return {
    ref: RECREATE_WORKFLOW,
    body: {
      inputs: {
        characterId: o.characterId,
        refAssets: { face: o.refs.face?.id ?? null, body: o.refs.body?.id ?? null, expressions: o.refs.expressions?.id ?? null },
        outfitId: null,
        steps: RECREATE_STEPS,
        batch: RECREATE_BATCH,
      },
      items: o.photos.map((photo) => ({ photo })),
      characterId: o.characterId,
      concurrency: Math.min(RECREATE_CONCURRENCY, Math.max(1, n)),
      note: RECREATE_NOTE,
      ...(o.id ? { id: o.id } : {}),
    },
  };
}
/** the copy route's body for the posts' slide 1 (POST /api/trending/copy — the photos onto our storage first: the run
 *  route takes only our pictures) */
export const recreateCopyBodyOf = (ids: readonly string[]) => ({ items: ids.map((id) => ({ id, media: [0] })) });
