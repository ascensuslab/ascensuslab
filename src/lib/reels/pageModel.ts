// The Reels page's model (RP1, 2026-11-30 — Bartolic: "everything needs to be in one place easy to use" for the
// managers, no hopping between Playground, Image Studio and Video Studio, no Neon subscription of their own). Client-safe
// and pure: the answer of GET /api/reels, a reel card's stage from its run and steps, the counts and the prices the
// page shows. The server (src/lib/reels/server.ts) builds the answer with `cardOf`; the page (components/reels) reads it.
//   1 Start: a character with her four reel pictures (set once) + reels → "Make cut-outs" (a batch of the reel workflow,
//     one take, three Neon calls, paused after the cut-out; the price shown first).
//   2 Check: each reel's frame | swap | cut-out → OK / Skip, or a new swap with other clothes (Change outfit).
//   3 Videos: the OK'd reels → Wan 3.0 Prime at 480p or 720p, the price first; the videos on the page.
import type { ReelPrices, ReelResolution } from "./estimate";

export type ReelSetup = {
  face: string;
  expressions: string;
  bodyRefs: string[];
  /** her look in words (src/lib/reels/prompts.ts ReelLook); absent = Aria's */
  look?: Record<string, string> | null;
};
/** where a character's setup came from: saved on the page, or the inputs of her last reel batch (Aria's launcher runs) */
export type SetupOrigin = "saved" | "last-run";

export type CheckVerdict = "ok" | "skip";

/** an outfit change of one reel (its own run) */
export type OutfitTry = {
  id: string;
  outfit: string;
  picture: string | null;
  status: string;
  swap: string | null;
  cutout: string | null;
  error: string | null;
  at: string;
};

/** where a reel stands, in the page's words */
export type CardStage =
  | "waiting" // queued: the batch admits it when a place frees up
  | "working" // up to the cut-out
  | "check" // paused at the cut-out: OK / Skip / Change outfit
  | "rendering" // continued: Wan is making the video
  | "done" // the video is there
  | "left-out" // Neon said the reel can't be used (2 people, from behind …)
  | "failed"
  | "stopped"; // cancelled (a skipped reel at Make videos, a stopped batch)

export type ReelCard = {
  /** the reel's run (a batch child) */
  id: string;
  batchId: string;
  /** "DdBd4lgiyqt · @safiyaxluv" */
  label: string;
  stage: CardStage;
  /** the step running now, in words ("Neon reads the reel") — working / rendering */
  step: string | null;
  error: string | null;
  keyframe: string | null;
  depth: string | null;
  /** the swap and the cut-out the video will use (the reel's own, or the outfit kept) */
  swap: string | null;
  cutout: string | null;
  /** the reel's own swap and cut-out (before any outfit change) */
  firstSwap: string | null;
  firstCutout: string | null;
  video: string | null;
  /** the clip's whole seconds (Wan's duration) */
  seconds: number | null;
  resolution: ReelResolution;
  check: CheckVerdict | null;
  /** the outfit run in use (null = her first swap) */
  use: string | null;
  outfits: OutfitTry[];
  /** what the reel has spent so far, USD */
  spent: number;
};

export type ReelBatch = {
  id: string;
  createdAt: string;
  characterId: string | null;
  status: string;
  cards: ReelCard[];
};

export type ReelsAnswer = {
  setups: Record<string, ReelSetup & { origin: SetupOrigin }>;
  batches: ReelBatch[];
  prices: ReelPrices;
};

// ── a card from its run ─────────────────────────────────────────────────────────────────────────────────────────
/** the bits of a reel run the card reads */
export type RunLite = {
  id: string;
  parentId: string;
  status: string;
  error: string | null;
  label: string | null;
  resolution: unknown;
  reels: unknown;
  spent: number;
};
/** a step row's bits */
export type StepLite = { key: string; status: string; outputs: Record<string, unknown> | null; error: string | null };

/** the reel's steps by key, in words (the outline's titles, said for a manager) */
export const STEP_WORDS: Readonly<Record<string, string>> = {
  trim: "Trimming the reel",
  scene: "Neon watches the reel",
  sceneCheck: "Neon watches the reel",
  keyframe: "Taking the frame",
  describe: "Neon describes the frame",
  descCheck: "Neon describes the frame",
  clip: "Blurring the captions",
  motion: "Neon writes the motion",
  motionCheck: "Neon writes the motion",
  depth: "Depth map",
  swapPrompt: "Swapping her in",
  swaps: "Swapping her in",
  judge: "Swapping her in",
  picked: "Cutting her out",
  cutout: "Cutting her out",
  videoPrompt: "Making the video",
  video: "Making the video",
  export: "Finishing the video",
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** a run's error in a manager's words: no "Step …:" prefix, no "Left out:" (the stage says it). Pure. */
export function cleanReason(e: string | null): string | null {
  if (!e) return null;
  const t = e.replace(/^Step "[^"]+":\s*/, "").replace(/^Left out:\s*/, "").trim();
  if (/too short/.test(t)) return "Neon's description came back cut off. Try this reel again in a new batch.";
  return t || null;
}

/** the reels part of a run's params: { check, use, outfits: [...ids] } */
export function reelsParams(v: unknown): { check: CheckVerdict | null; use: string | null } {
  const p = isObj(v) ? v : {};
  const check = p.check === "ok" || p.check === "skip" ? p.check : null;
  return { check, use: str(p.use) };
}

/** one reel's card. Pure. */
export function cardOf(run: RunLite, steps: readonly StepLite[], outfits: readonly OutfitTry[]): ReelCard {
  const by = new Map(steps.map((s) => [s.key, s]));
  const out = (k: string, f = "url") => {
    const s = by.get(k);
    return s && s.status === "done" && isObj(s.outputs) ? str(s.outputs[f]) : null;
  };
  const p = reelsParams(run.reels);
  // the picked step and the cut-out keep the reel's own as `first` once an outfit was put in (server.ts applyOutfit)
  const pickedOut = by.get("picked")?.outputs ?? null;
  const cutOut = by.get("cutout")?.outputs ?? null;
  const firstSwap = (isObj(pickedOut) && str(pickedOut.first)) || out("picked");
  const firstCutout = (isObj(cutOut) && str(cutOut.first)) || out("cutout");
  const used = p.use ? outfits.find((o) => o.id === p.use && o.status === "done" && o.swap && o.cutout) ?? null : null;
  const cutDone = by.get("cutout")?.status === "done";
  const video = out("video", "video") ?? out("video");
  const running = steps.find((s) => s.status === "running") ?? null;
  const leftOut = run.status === "failed" && /^(Step "[^"]+":\s*)?Left out:/.test(run.error ?? "");
  const stage: CardStage =
    run.status === "queued" ? "waiting"
    : run.status === "done" ? "done"
    : run.status === "cancelled" ? "stopped"
    : leftOut ? "left-out"
    : run.status === "failed" ? "failed"
    : run.status === "paused" ? (cutDone ? "check" : "working")
    : cutDone ? "rendering" : "working";
  const sc = by.get("sceneCheck")?.outputs;
  return {
    id: run.id,
    batchId: run.parentId,
    label: run.label ?? run.id.slice(0, 8),
    stage,
    step: stage === "working" || stage === "rendering" ? (running ? STEP_WORDS[running.key] ?? null : stage === "rendering" ? STEP_WORDS.video : null) : null,
    error: stage === "left-out" || stage === "failed" ? cleanReason(run.error) : null,
    keyframe: out("keyframe"),
    depth: out("depth"),
    swap: used ? used.swap : out("picked"),
    cutout: used ? used.cutout : out("cutout"),
    firstSwap,
    firstCutout,
    video,
    seconds: isObj(sc) ? num(sc.clipSeconds) : null,
    resolution: run.resolution === "720p" ? "720p" : "480p",
    check: p.check,
    use: used ? used.id : null,
    outfits: [...outfits],
    spent: run.spent,
  };
}

// ── what the page counts and prices ─────────────────────────────────────────────────────────────────────────────
/** the cards waiting on the person: at the cut-out with no verdict yet */
export const toCheck = (cards: readonly ReelCard[]) => cards.filter((c) => c.stage === "check" && c.check === null);
/** the cards that go to video on the next press: OK'd at the cut-out, no outfit still being made */
export const readyForVideo = (cards: readonly ReelCard[]) =>
  cards.filter((c) => c.stage === "check" && c.check === "ok" && !c.outfits.some((o) => o.status === "queued" || o.status === "running"));
/** the skipped ones the next press closes */
export const skipped = (cards: readonly ReelCard[]) => cards.filter((c) => c.stage === "check" && c.check === "skip");

/** Wan's price for these cards at a resolution: their clips' whole seconds × the price a second. Pure. */
export function videoPrice(cards: readonly ReelCard[], res: ReelResolution, prices: ReelPrices, maxSeconds: number): number {
  const s = cards.reduce((a, c) => a + Math.min(maxSeconds, Math.max(1, c.seconds ?? maxSeconds)), 0);
  return Math.round(s * prices.perSecond[res] * 1e6) / 1e6;
}

/** "3 to check · 12 OK · 2 working" — the batch's line, the parts that are not zero. Pure. */
export function batchLine(cards: readonly ReelCard[]): string {
  const n = (f: (c: ReelCard) => boolean) => cards.filter(f).length;
  const parts: [number, string, string][] = [
    [n((c) => c.stage === "waiting" || c.stage === "working"), "working", "working"],
    [n((c) => c.stage === "check" && c.check === null), "to check", "to check"],
    [n((c) => c.stage === "check" && c.check === "ok"), "OK", "OK"],
    [n((c) => c.stage === "check" && c.check === "skip"), "skipped", "skipped"],
    [n((c) => c.stage === "rendering"), "making its video", "making videos"],
    [n((c) => c.stage === "done"), "video", "videos"],
    [n((c) => c.stage === "left-out"), "left out", "left out"],
    [n((c) => c.stage === "failed"), "failed", "failed"],
  ];
  return parts.filter(([k]) => k > 0).map(([k, one, many]) => `${k} ${k === 1 ? one : many}`).join(" · ");
}

/** a reel id from a Saved / Trending hand-off (`/reels?reels=a,b&for=<character>`). Pure. */
export function readHandOff(search: string): { ids: string[]; forId: string | null } | null {
  try {
    const q = new URLSearchParams(search);
    const ids = [...new Set((q.get("reels") ?? "").split(",").map((x) => x.trim()).filter(Boolean))];
    return ids.length ? { ids, forId: q.get("for") || null } : null;
  } catch {
    return null;
  }
}
