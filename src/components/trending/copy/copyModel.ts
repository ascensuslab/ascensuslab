// The Copy sheet's PURE model (slice H2, 2026-10-14 — design/handoff-trending-2026-10-14/CHANGES.md §4 "The Copy sheet",
// §5 "The lightbox: looking and making", §8 (phone), §10; docs/TRENDING_HUB_PLAN.md "Decisions" + Fable's calls 1–6).
// No React, no network: CopySheet.tsx, the Lightbox's making part, the copy-run route (the run items) and
// scripts/trending-copy-golden.mts read it.
//   - CS_COPY: §4's copy table, verbatim (and the few words §10 / the plan add — marked)
//   - the three outfit modes → the run item's `characters` entry (CharacterPick, src/lib/workflows/nodes/character.ts:
//     outfitId absent = the character's DEFAULT outfit, null = none): pick → the outfit's id; own clothes AND none →
//     outfitId null (see runItemOf: the engine has no third state — absent would put the default outfit on, which "No
//     outfit reference" is not)
//   - AN1 (2026-10-29, Daniel: "We don't need the guessing of the outfits"): no Auto, no outfit pick — the outfit is
//     Pick… · Own clothes · None, and THE default rule (outfitNowOf, the Copy sheet's and the Studio's) is her ★ default
//     outfit when she has one (Pick… with that outfit), else None
//   - the price: the run route's DRY RUN of one run (its estimate steps) folded by the Run popover's own maths
//     (popoverView.estimateLines — never a second price formula), each reel re-priced on the seconds it sends (its length,
//     capped at the clip input's max: a longer reel is trimmed to its first 14 s — plan, call 3); the sheet's labels
//   - Queue the first N: popoverView.firstThatFit over the key's part per reel (the Run popover's maths)
//   - the Details Status words, the settle flip, the copies field

import { estimateLines, firstThatFit, type EstStep, type LineStep } from "@/components/run/popoverView";
import { runShortId } from "@/lib/displayIds";
import type { TrendingCopy } from "@/lib/trending/types";

// ── copy (CHANGES §4 "Copy", verbatim) ─────────────────────────────────────────────────────────────────────────────
export const CS_COPY = {
  titleOne: "Copy this reel",
  titleSet: (n: number) => `Copy ${n} ${n === 1 ? "reel" : "reels"}`,
  /** "@lena.moves · 0:15 · a paid run" — a reel over the cap: "@lena.moves · 0:15 → 0:14 · a paid run" (plan, call 3) */
  subOne: (handle: string, clock: string) => `${handle} · ${clock} · a paid run`,
  subSet: (length: string) => `${length} of video · a paid run`,
  back: "Back to details",
  close: "Close",
  cancel: "Cancel",
  workflow: "Workflow",
  character: "Character",
  outfit: "Outfit",
  outfitSet: "Outfit · for every reel",
  noteOne: "Note to the agent",
  notePlaceholderOne: "What should our copy do differently? Optional",
  notePlaceholderPhone: "What should our copy do differently?",
  noteHint: "Added on top of the fixed prompt template.",
  rowsNote: "Note to the agent, per reel",
  rows: (n: number) => `${n} ${n === 1 ? "reel" : "reels"}`,
  rowNotePlaceholder: "Note to the agent, optional",
  rowNoteLabel: (handle: string) => `Note to the agent for ${handle}`,
  remove: "Remove from the set",
  removeOf: (handle: string) => `Remove ${handle} from the set`,
  modes: { pick: "Pick…", own: "Own clothes", none: "None" },
  /** the phone's control (§8: `Pick…` · `Own` · `None` — AN1: Auto gone) */
  modesPhone: { pick: "Pick…", own: "Own", none: "None" },
  /** AN1: Pick… reads "Picked" (was "Picked by hand": her ★ default is picked too, not by hand) */
  rowModes: { pick: "Picked", own: "Own clothes", none: "No outfit" },
  rowModeTip: "Pick… · Own clothes · None, for this reel only",
  thisReelOnly: "this reel only",
  modeText: {
    pick: "Pick from her wardrobe in the Library.",
    own: "She keeps the clothes from the reel.",
    none: "No outfit reference. Wan follows the prompt.",
  },
  modeHintPick: "One outfit from the Library for every reel.",
  openLibrary: "Open the Library",
  byHandHead: (outfit: string) => `Picked · ${outfit}`,
  byHandLine: "Chosen by hand in the Library.",
  /** AN1: the line under her ★ default outfit (the Studio's "★ her default") */
  defaultLine: "★ her default",
  /** H4 (Daniel: "make it the collapse icon, so it doesn't look like the settings are lost") */
  collapse: "Collapse",
  collapseTip: "Collapse — your settings stay",
  copies: (n: number, length: string) => `${n} ${n === 1 ? "copy" : "copies"} · ${length} of video`,
  queue: "Queue",
  hint: "Queue is the only step that spends. Each copy lands in History, then in the Feed.",
  over: (balance: string) => `More than the ${balance} left on your key.`,
  firstN: (n: number) => `Queue the first ${n}`,
  cut: "not in this run",
  queuedOne: "Queued · run",
  queuedSet: (n: number) => `${n} copies queued · run`,
  openHistory: "Open in History",
  queuedHint: "Each copy lands in History, then in the Feed.",
  toast: (n: number) => `${n} ${n === 1 ? "copy" : "copies"} queued · follow them in History`,
  toastOpen: "Open History",
  toastPhone: (n: number) => `${n} ${n === 1 ? "copy" : "copies"} queued`,
  toastPhoneOpen: "History",
  // the lightbox (CHANGES §5)
  copyReel: "Copy this reel…",
  copyTip: "Copy · c",
  forLabel: "For",
  forPhone: (name: string) => `For ${name}`,
  /** H4 (Daniel, 23:48: "I still don't see the Done mark"): a reel with no mapped character picks one in the For row */
  forPick: "For which character",
  forPickTip: "Done marks this reel for the chosen character",
  done: "Done",
  doneOn: "Done ✓",
  retire: "Retire",
  /** not drawn: the agency's retire taken back (Fable's glue words) */
  retired: "Retired ✓",
  addedBy: "Added by",
  posted: "Posted",
  length: "Length",
  status: "Status",
  platform: "Platform",
  region: "Region",
  keys: "← → · i · c · esc",
  keysOne: "i · c · esc",
} as const;

export type OutfitMode = "pick" | "own" | "none";
export const OUTFIT_MODES: readonly OutfitMode[] = ["pick", "own", "none"];
/** a row's mode button cycles (CHANGES §4 item 5, AN1: Picked → Own clothes → No outfit) */
export const nextMode = (m: OutfitMode): OutfitMode => OUTFIT_MODES[(OUTFIT_MODES.indexOf(m) + 1) % OUTFIT_MODES.length];

// ── lengths and money ──────────────────────────────────────────────────────────────────────────────────────────────
/** "0:15" · "1:05" */
export function clock(sec: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(sec) ? sec : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
/** "37 s" · "1 min 4 s" (CopySheet.dc.html's lenOf) */
export function lengthWords(sec: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(sec) ? sec : 0));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}
/** "$2.29" (two decimals) — a zero / unknown amount, or one that rounds to zero, has no words (never "$0.00") */
export const money = (usd: number): string | null => {
  const c = Number.isFinite(usd) ? Math.round(usd * 100) : 0;
  return c > 0 ? `$${(c / 100).toFixed(2)}` : null;
};
export const approx = (usd: number): string | null => {
  const m = money(usd);
  return m ? `≈ ${m}` : null;
};
/** the seconds a reel SENDS: its length, capped at the clip input's max (a longer reel is trimmed to its first `cap` s) */
export function sentSeconds(seconds: number, cap: number | null): number {
  const s = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  return Math.round(cap && cap > 0 ? Math.min(s, cap) : s);
}
/** a reel over the cap is trimmed (the row reads "0:15 → 0:14") */
export const isTrimmed = (seconds: number, cap: number | null): boolean => !!cap && cap > 0 && seconds > cap + 0.05;
/** the length a row / the subtitle shows: "0:15", or "0:15 → 0:14" for a trimmed reel */
export const lengthOf = (seconds: number, cap: number | null): string =>
  isTrimmed(seconds, cap) ? `${clock(seconds)} → ${clock(sentSeconds(seconds, cap))}` : clock(seconds);

// ── the price: the dry run's estimate folded by the Run popover's maths ─────────────────────────────────────────────
/** What the copy-run route's dry run answers (one run of the workflow, the stand-in clip): the engine's estimate steps,
 *  the paid steps' names (`bySeconds` = billed on the clip's seconds) and the clip input's max seconds. */
export type DryPrice = { steps: EstStep[]; names: LineStep[]; capSeconds: number | null };
export type PriceLine = { label: string; usd: number; amount: string; paidBy: "key" | "app" };
export type PriceView = {
  lines: PriceLine[];
  /** the sum of the rounded lines (they add up — the Run popover's open point 3) */
  total: number;
  /** "≈ $2.29"; "" when nothing prices (a zero price is never displayed) */
  totalText: string;
  /** what each reel costs (all lines) / its part on the user's key — by reel index */
  perReel: number[];
  perReelKey: number[];
  /** the seconds each reel sends, and their sum */
  seconds: number[];
  secondsSum: number;
};

/** The sheet's lines (CHANGES §4 "Lines": `Wan 3.0 Prime · 37 s × $0.0612` `$2.26` · `Gemini 3.8 Flash · 3 × prompt
 *  enhance` `$0.03`; one reel: `Gemini 3.8 Flash · prompt enhance`) from the dry run, for these reels' lengths. A line
 *  billed per second keeps the Run popover's label; every other line is named as the prompt enhance it is (the paid
 *  LLM steps of a video workflow — Daniel's "Prompt enhance", the model named). No reel → no lines. */
export function priceOf(dry: DryPrice | null, reelSeconds: readonly number[]): PriceView {
  const empty: PriceView = { lines: [], total: 0, totalText: "", perReel: [], perReelKey: [], seconds: [], secondsSum: 0 };
  if (!dry || reelSeconds.length === 0) return empty;
  const seconds = reelSeconds.map((s) => sentSeconds(s, dry.capSeconds));
  const n = seconds.length;
  const est = estimateLines(dry.steps, dry.names, n, seconds);
  const lines: PriceLine[] = est.lines.map((l) => {
    const perSec = / · \d+ s × \$/.test(l.label);
    const name = l.label.split(" · ")[0];
    return { label: perSec ? l.label : `${name} · ${n > 1 ? `${n} × ` : ""}prompt enhance`, usd: l.usd, amount: l.amount, paidBy: l.paidBy };
  });
  return {
    lines,
    total: est.total,
    totalText: est.totalText,
    perReel: est.perClip,
    perReelKey: est.perClipKey,
    seconds,
    secondsSum: seconds.reduce((a, b) => a + b, 0),
  };
}

/** the phone footer's one line: "Wan 3.0 Prime $2.26 · Gemini 3.8 Flash $0.03" (CHANGES §8) */
export const phoneLine = (p: PriceView): string => p.lines.map((l) => `${l.label.split(" · ")[0]} ${l.amount}`).join(" · ");

/** "Queue · ≈ $0.93" (one) · "Queue 3 · ≈ $2.29" · nothing left / no price: "Queue" (CHANGES §4 "Queue") */
export function queueLabel(one: boolean, n: number, total: number): string {
  const p = approx(total);
  if (n === 0 || !p) return CS_COPY.queue;
  return one ? `${CS_COPY.queue} · ${p}` : `${CS_COPY.queue} ${n} · ${p}`;
}

/** Over the balance (CHANGES §4 "Refused"): the key's part of the reels still in the run against what is left on the key,
 *  and "Queue the first N" = the Run popover's firstThatFit over the reels in the order shown. */
export function overOf(p: PriceView, balance: number | null): { over: boolean; fit: number } {
  if (balance === null || !Number.isFinite(balance) || p.perReelKey.length === 0) return { over: false, fit: p.perReelKey.length };
  const key = p.perReelKey.reduce((a, b) => a + b, 0);
  const over = key > balance + 1e-9;
  return { over, fit: over ? firstThatFit(p.perReelKey, balance) : p.perReelKey.length };
}

// ── the outfit (AN1, 2026-10-29: Pick… · Own clothes · None — no Auto, no pick) ─────────────────────────────────────
/** an outfit as the sheet and the Studio hold it: the wardrobe item's id, its picture, its name (displayNameOf) */
export type OutfitRef = { id: string; url: string; name: string };
/** THE default rule (AN1 — the Copy sheet's and the Studio's Video mode's): nothing chosen yet (`mode` null) → her ★
 *  default outfit when she has one (Pick… with that outfit), else None. A mode chosen stays; Pick… with no outfit picked
 *  by hand wears her ★ default (none when she has none). `isDefault`: the outfit worn is her ★ default. Pure. */
export function outfitNowOf(mode: OutfitMode | null, byHand: OutfitRef | null, def: OutfitRef | null): { mode: OutfitMode; outfit: OutfitRef | null; isDefault: boolean } {
  if (mode === null) return def ? { mode: "pick", outfit: def, isDefault: true } : { mode: "none", outfit: null, isDefault: false };
  const outfit = mode === "pick" ? (byHand ?? def) : null;
  return { mode, outfit, isDefault: !!outfit && !!def && outfit.id === def.id };
}

/** the footer's state: queued (after Queue), nothing (every reel removed), refused (over the balance), ready (AN1: no
 *  "waiting" — there is no pick to wait for) */
export type FooterState = "queued" | "nothing" | "refused" | "ready";
export function footerOf(o: { queued: boolean; n: number; over: boolean }): FooterState {
  if (o.queued) return "queued";
  if (o.n === 0) return "nothing";
  if (o.over) return "refused";
  return "ready";
}

/** "Picked · White tee + denim shorts" + "★ her default" / "Chosen by hand in the Library.", or the mode's line */
export function outfitWords(mode: OutfitMode, outfit: { name: string } | null, isDefault = false): { head: string; line: string; muted: boolean } {
  if (mode === "pick") return outfit ? { head: CS_COPY.byHandHead(outfit.name), line: isDefault ? CS_COPY.defaultLine : CS_COPY.byHandLine, muted: true } : { head: CS_COPY.rowModes.pick, line: CS_COPY.modeText.pick, muted: true };
  return { head: CS_COPY.rowModes[mode], line: CS_COPY.modeText[mode], muted: true };
}

// ── the run item (what Queue sends per reel) ────────────────────────────────────────────────────────────────────────
/** The workflow's inputs the sheet fills: the clip, the people (a list of characters) or one character, the note. */
export type CopyInputs = { clip: string; people: string | null; character: string | null; note: string | null };

/** One reel → the batch's item (plan "The contract"): `{ <clip>: <our copy>, <people>: [{ characterId, outfitId }],
 *  <note>: "…" }`. pick → the outfit's id (her ★ default or the Library's); own clothes → outfitId null
 *  (keep_own_clothes — the reviews' rule);
 *  none → outfitId null as well: character.ts reads an ABSENT outfitId as the character's default outfit, which is an
 *  outfit reference — "No outfit reference. Wan follows the prompt." is null (H2 NOTES: the engine has no third state;
 *  the two modes differ in intent only — the note carries what to wear). A one-character workflow gets the id alone. */
export function runItemOf(keys: CopyInputs, o: { clip: string; characterId: string; mode: OutfitMode; outfitId: string | null; note: string }): Record<string, unknown> {
  const item: Record<string, unknown> = { [keys.clip]: o.clip };
  const outfitId = o.mode === "pick" ? o.outfitId : null;
  if (keys.people) item[keys.people] = [{ characterId: o.characterId, outfitId }];
  else if (keys.character) item[keys.character] = o.characterId;
  const note = o.note.trim();
  if (note && keys.note) item[keys.note] = note;
  return item;
}

/** the workflow's inputs as the sheet uses them (a card's or a definition's): the first video input, the first character
 *  list (else one character), the extra instruction (else the notes) — null where the workflow has none */
export function copyInputsOf(inputs: readonly { key: string; type: string; item?: string; widget?: string }[]): CopyInputs | null {
  const clip = inputs.find((i) => i.type === "video");
  if (!clip) return null;
  const people = inputs.find((i) => i.type === "list" && i.item === "character");
  const character = people ? null : inputs.find((i) => i.type === "character");
  const note = inputs.find((i) => i.key === "extra" || i.widget === "extra") ?? inputs.find((i) => i.key === "notes" || i.widget === "notes");
  return { clip: clip.key, people: people?.key ?? null, character: character?.key ?? null, note: note?.key ?? null };
}

// ── the lightbox's Details: Status, the copies, the settle ──────────────────────────────────────────────────────────
export type CopyState = { kind: "none" } | { kind: "queued" | "failed" | "copied"; run: string } | { kind: "done"; run: string | null };

/** The For row's character (H4): the reel's mapped character (agency names → ours) when it has one — no picker;
 *  else the one picked in the row, else the page's Character filter, else the last used, else the first of ours.
 *  Each candidate counts only when it is one of ours. null = no characters at all. */
export function forChoiceOf(o: { mapped: string | null; picked: string | null; hint: string | null; last: string | null; ids: readonly string[] }): { id: string | null; mapped: boolean } {
  const ours = (x: string | null) => (x && o.ids.includes(x) ? x : null);
  if (ours(o.mapped)) return { id: o.mapped, mapped: true };
  return { id: ours(o.picked) ?? ours(o.hint) ?? ours(o.last) ?? o.ids[0] ?? null, mapped: false };
}

/** this reel's state for one character: our copy rows (the newest wins) over the done marks */
export function copyStateOf(copies: readonly TrendingCopy[] | undefined, doneFor: readonly string[], characterId: string | null): CopyState {
  if (!characterId) return { kind: "none" };
  const mine = (copies ?? []).filter((c) => c.character_id === characterId);
  const short = (c: TrendingCopy) => runShortId(c.batch_id ?? c.run_id);
  const queued = mine.find((c) => c.status === "queued");
  if (queued) return { kind: "queued", run: short(queued) };
  // Daniel (2026-10-14 evening): Done is set by hand only — a settled copy is "copied", the mark alone is "done"
  if (doneFor.includes(characterId)) return { kind: "done", run: null };
  const copied = mine.find((c) => c.status === "done");
  if (copied) return { kind: "copied", run: short(copied) };
  const failed = mine.find((c) => c.status === "failed");
  if (failed) return { kind: "failed", run: short(failed) };
  return { kind: "none" };
}

/** Details' Status (CHANGES §5 item 4): `not made yet for Elena/Valentine` · `queued · run a41c` · `done for
 *  Elena/Valentine`; a failed copy: `failed · run a41c` (plan, call 5). No character: the words alone. */
export function statusWords(s: CopyState, name: string | null): string {
  if (s.kind === "queued") return `queued · run ${s.run}`;
  if (s.kind === "failed") return `failed · run ${s.run}`;
  if (s.kind === "copied") return `copied · run ${s.run}`;
  if (s.kind === "done") return name ? `done for ${name}` : "done";
  return name ? `not made yet for ${name}` : "not made yet";
}

/** a child run's terminal status → the copy row's (null = not settled yet). A cancelled run will never make the reel. */
export function settledStatusOf(runStatus: string): "done" | "failed" | null {
  if (runStatus === "done") return "done";
  if (runStatus === "failed" || runStatus === "cancelled") return "failed";
  return null;
}

/** the copies field (plan "The contract"): the user's trending_copies rows → per item, newest first */
export function copiesByItem(rows: readonly { item_id: string; character_id: string; run_id: string; batch_id: string | null; status: string; created_at: string }[]): Map<string, TrendingCopy[]> {
  const out = new Map<string, TrendingCopy[]>();
  const sorted = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const r of sorted) {
    if (r.status !== "queued" && r.status !== "done" && r.status !== "failed") continue;
    const l = out.get(r.item_id) ?? [];
    l.push({ character_id: r.character_id, run_id: r.run_id, batch_id: r.batch_id, status: r.status });
    out.set(r.item_id, l);
  }
  return out;
}

/** the run's note in History (brief §2) — also the settle's cheap guard (a child inherits its batch's params) */
export const COPY_RUN_NOTE = "Copied from Trending";

/** "12 Oct" (Details' Posted) */
export function postedOf(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return `${d.getDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]}`;
}

/** the phone's short character names (§8: "the character chips are 44 with short names": "Elena/Valentine" → "Elena") */
export const shortName = (name: string): string => name.split(/[/·,]/)[0]!.trim() || name;

/** Details' Reel rows (CHANGES §5 item 4: Platform · Region · Length · Added by · Posted · Status), the page's own rows
 *  kept (their values, the phone's glyph) and the ones it does not carry added; the page's other rows (Views, Tags)
 *  after them. `status` replaces the page's Status (the copy state per character). */
export function detailRowsOf<R extends { label: string; value: string }>(
  info: readonly R[],
  add: { seconds: number; addedBy: string; posted: string; status: string },
): (R | { label: string; value: string })[] {
  const by = new Map(info.map((r) => [r.label, r]));
  const out: (R | { label: string; value: string })[] = [];
  const put = (label: string, value: string) => {
    if (label === CS_COPY.status) out.push({ ...(by.get(label) ?? {}), label, value } as R);
    else if (by.has(label)) out.push(by.get(label)!);
    else if (value) out.push({ label, value });
  };
  put(CS_COPY.platform, "");
  put(CS_COPY.region, "");
  put(CS_COPY.length, add.seconds > 0 ? clock(add.seconds) : "");
  put(CS_COPY.addedBy, add.addedBy);
  put(CS_COPY.posted, add.posted);
  put(CS_COPY.status, add.status);
  const done = new Set(out.map((r) => r.label));
  for (const r of info) if (!done.has(r.label)) out.push(r);
  return out;
}
