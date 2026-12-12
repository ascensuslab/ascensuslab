// RD2b (2026-12-07, Adam) — Clean outfits: the Library's select bars send Raw photos to the server, which runs the account's
// outfit-extraction template on each and saves each result to Clean (the raw → Done). This file is the UI's PURE part (no
// React, no fetch): the server's answers as types, which selected pictures can go, the progress line, the error words.
// The server: POST /api/wardrobe/clean-batch (dry_run → the price; launch → batch_id), GET /api/wardrobe/clean-batch/active.
// UI: cleanBatch.tsx (useCleanBatches, the panel, the button, the badges). Checked by scripts/raw-done-golden.mts (O).
// OC1 (2026-12-07, Adam): the server picks the template (« Outfit · Front » / « Outfit · Front + back ») and the engine per
// photo; the panel shows the pair, the engines and « ≈ $u per photo, up to $max with a retry »; a badge shows the run's trace.

/** one picture's place in a clean batch (GET …/active) */
export type CleanState = "queued" | "running" | "saving" | "done" | "failed";
export type CleanItem = {
  item_id: string;
  state: CleanState;
  run_id: string | null;
  batch_id: string;
  error?: string | null;
  clean_item_ids?: string[] | null;
  /** OC1: the run's trace (/active): the view the reader picked (front → « Outfit · Front », back → « Outfit · Front +
   *  back »), the engine of the try under way or kept, which try (1 | 2), whether every check answered */
  view?: CleanView;
  engine?: CleanEngine;
  attempt?: 1 | 2;
  checked?: boolean;
  /** OC2: saved although no try passed the check (the better one kept) — « To check », review_reason on hover */
  review?: boolean;
  review_reason?: string;
};
/** OC1: the reader's view and the two engines, as /active names them */
export type CleanView = "front" | "back";
export type CleanEngine = "seedream" | "gpt";
export type CleanBatchRow = { batch_id: string; total: number; done: number; failed: number; created_at: string };
export type CleanActive = { items: CleanItem[]; batches: CleanBatchRow[] };
/** RS1: already_clean = the Raw sort found a product picture (clothes alone): filed in Clean by the server, nothing generated */
export type CleanSkipReason = "running" | "not_raw" | "not_found" | "already_clean";
export type CleanSkip = { id: string; reason: CleanSkipReason };
/** where the outfits go: null = each model's own Clean (All outfits' default) */
export type CleanDestination = { character_id: string; clean_path?: string } | null;
/** RD2c: the engine's settings for the whole batch (its own setting names and values) */
export type CleanSettings = Record<string, string | number | boolean>;
/** RD2c: one resolution choice — the engine's value, its class ("2K"), its pixels, one photo's price (null = unpriced) */
export type CleanResOption = { value: string | number | boolean; label: string; title: string; unit_usd: number | null };
export type CleanResolution = { field: string; value: string | number | boolean; options: CleanResOption[] };
export type CleanQuote = {
  template: { id: string; name: string };
  /** OC1: the pair the reader picks from, per photo (the same template twice when the account has one only) */
  templates?: { front: { id: string; name: string }; frontBack: { id: string; name: string } };
  model: string;
  /** ≈ one photo: the reader, one try (at the dearer of Seedream / GPT Image), the check */
  unit_usd: number;
  /** OC1: one photo at most: the reader, two tries, two checks (OC2) */
  unit_max_usd?: number;
  total_usd: number;
  count: number;
  skipped: CleanSkip[];
  /** RD2c: the settings the price is for (sent back with the launch) */
  settings?: CleanSettings;
  /** RD2c: the resolution choices with each one's price; null / absent = the engine has none (the Quality row hidden) */
  resolution?: CleanResolution | null;
};
export type CleanLaunch = { batch_id: string; count: number; skipped: CleanSkip[] };

/** the most pictures one POST takes */
export const CLEAN_MAX = 100;
/** the /active poll's beat while something is queued, running or saving */
export const CLEAN_POLL_MS = 4000;

/** a state still on its way (the tile shows "Cleaning…"; the poll keeps going) */
export const isCleaning = (s: CleanState | null | undefined): boolean => s === "queued" || s === "running" || s === "saving";

/** the waits after an /active read that failed: the first, then every further one */
export const CLEAN_RETRY_MS = [8000, 15000] as const;
/** The /active poll's next wait, null = stop. An answer decides: on while something is on its way (`busy`) or a launch
 *  still waits to be listed (`grace`), else stop. A read that FAILED says nothing either way, so it must never stop a
 *  batch's progress: while the last answer had something on its way (`busy` = that answer's states and the launches not
 *  listed yet) it asks again, each wait longer (`failed` = the failed reads in a row). Pure. */
export function cleanPollWait(o: { answered: boolean; busy: boolean; grace: boolean; failed: number }): number | null {
  if (!o.busy && !o.grace) return null;
  if (o.answered) return CLEAN_POLL_MS;
  return CLEAN_RETRY_MS[o.failed <= 1 ? 0 : 1];
}

/** OP10 (LIB-4): while a batch runs, the Library (≈ 750 kB, 0.6–0.8 s) and the pairs are read again at most once in this
 *  long, however many photos settle; the read owed is made at once when nothing is on its way any more (the batch's end) */
export const SETTLE_READ_MS = 15000;
/** After an /active answer: read the Library again now? `owed` = photos settled since the last read (this answer's
 *  `settled` adds to it); `busy` = something still on its way; `lastAt` = the last read's time (0 = none since mount).
 *  → whether to read now, and what stays owed. Pure. */
export function settleReadOf(o: { owed: boolean; settled: number; busy: boolean; lastAt: number; now: number }): { read: boolean; owed: boolean } {
  const owed = o.owed || o.settled > 0;
  if (!owed) return { read: false, owed: false };
  if (!o.busy || o.now - o.lastAt >= SETTLE_READ_MS) return { read: true, owed: false };
  return { read: false, owed: true };
}

/** which of the selected pictures the button sends: the Raw ones (`isRaw`) that are not being cleaned already. `cleaning` =
 *  the raw ones skipped because a batch has them; `notRaw` = the others. Order kept. Pure. */
export function cleanEligibleOf(
  sel: Iterable<string>,
  isRaw: (id: string) => boolean,
  stateOf: (id: string) => CleanState | null | undefined,
): { ids: string[]; cleaning: number; notRaw: number } {
  const ids: string[] = [];
  let cleaning = 0;
  let notRaw = 0;
  for (const id of sel) {
    if (!isRaw(id)) notRaw++;
    else if (isCleaning(stateOf(id))) cleaning++;
    else ids.push(id);
  }
  return { ids, cleaning, notRaw };
}

/** the button's state: hidden (no Raw photo selected), off with a tip (all cleaning already · more than 100), or on. Pure. */
export function cleanButtonOf(e: { ids: readonly string[]; cleaning: number; notRaw: number }): { show: boolean; n: number; off: boolean; tip: string } {
  const n = e.ids.length;
  if (!n && !e.cleaning) return { show: false, n: 0, off: true, tip: CLEAN_WORDS.buttonTipNone };
  if (!n) return { show: true, n: 0, off: true, tip: CLEAN_WORDS.buttonTipAllCleaning };
  if (n > CLEAN_MAX) return { show: true, n, off: true, tip: CLEAN_WORDS.buttonTipMax };
  const left = [e.cleaning > 0 && CLEAN_WORDS.leftCleaning(e.cleaning), e.notRaw > 0 && CLEAN_WORDS.leftNotRaw(e.notRaw)].filter(Boolean).join(" · ");
  return { show: true, n, off: false, tip: left ? `${CLEAN_WORDS.buttonTip} ${left}.` : CLEAN_WORDS.buttonTip };
}

/** the batches still running (done + failed < total), summed: "Cleaning · 5/12 done · 1 failed"; null when none runs. Pure. */
export function cleanProgressOf(batches: readonly CleanBatchRow[]): { total: number; done: number; failed: number; text: string } | null {
  const live = batches.filter((b) => b.done + b.failed < b.total);
  if (!live.length) return null;
  const total = live.reduce((a, b) => a + b.total, 0);
  const done = live.reduce((a, b) => a + b.done, 0);
  const failed = live.reduce((a, b) => a + b.failed, 0);
  return { total, done, failed, text: CLEAN_WORDS.progress(done, total, failed) };
}

/** "$0.04" · "$0.039" · "$1.20" — two decimals, three under a cent's tenth. Pure. */
export function usd(v: number): string {
  if (!Number.isFinite(v)) return "$—";
  const d = v > 0 && v < 0.1 && Math.abs(v * 100 - Math.round(v * 100)) > 1e-6 ? 3 : 2;
  return `$${v.toFixed(d)}`;
}

/** the price line: "12 × $0.04 = $0.48". Pure. */
export const priceLineOf = (q: Pick<CleanQuote, "count" | "unit_usd" | "total_usd">): string => `${q.count} × ${usd(q.unit_usd)} = ${usd(q.total_usd)}`;

/** a failed POST → the panel's words (status first; the server's own words as the detail). Pure. */
export function cleanErrorOf(status: number, serverWords?: string | null): { title: string; detail: string | null } {
  const detail = serverWords?.trim() || null;
  // 404 = no extraction template — or a destination that is not the account's (the server's words say which)
  if (status === 404) return detail && !/template/i.test(detail) ? { title: CLEAN_WORDS.errOther, detail } : { title: CLEAN_WORDS.errNoTemplate, detail: null };
  if (status === 428) return { title: CLEAN_WORDS.errKey, detail };
  if (status === 402) return { title: CLEAN_WORDS.errCap, detail };
  // OP5b: the database's claim — another tab or a teammate holds these photos
  if (status === 409) return { title: CLEAN_WORDS.errTaken, detail };
  if (status === 503) return { title: CLEAN_WORDS.errWorker, detail };
  return { title: CLEAN_WORDS.errOther, detail: detail ?? `(${status})` };
}

/** the dry_run's key: the pictures, the engine (null = the template's own) and RD2c the resolution picked (null = the
 *  server's 2K) — a changed one asks again */
export const quoteKeyOf = (ids: readonly string[], model: string | null, res: string | number | boolean | null = null): string => JSON.stringify([[...ids].sort(), model, res]);

/** RD2c: the resolution last picked for an engine (browser storage, per engine) */
export const cleanResKeyOf = (model: string): string => `lib:clean-batch-res:${model}`;

/** RD2c: what the panel sends for the resolution picked: { <its setting>: value } — null = nothing picked (the server's
 *  2K), or a pick the engine's choices do not hold (another engine's). Pure. */
export function cleanResAskOf(res: CleanResolution | null | undefined, picked: string | number | boolean | null): CleanSettings | null {
  if (!res || picked === null || !res.options.some((o) => String(o.value) === String(picked))) return null;
  return { [res.field]: picked };
}

/** RD2c: a choice's words — "2K · $0.034" (no price: the class alone). Pure. */
export const resChoiceOf = (o: Pick<CleanResOption, "label" | "unit_usd">): { label: string; price: string | null } => ({ label: o.label, price: o.unit_usd !== null && o.unit_usd > 0 ? usd(o.unit_usd) : null });

/** /active → one state per picture: a picture retried sits in two batches — the one still cleaning wins, then a done one,
 *  then a failed one (a retry that worked hides the old failure). Pure. */
export function cleanStatesOf(items: readonly CleanItem[]): Map<string, CleanItem> {
  const rank = (s: CleanState) => (isCleaning(s) ? 3 : s === "done" ? 2 : 1);
  const m = new Map<string, CleanItem>();
  for (const it of items) {
    const had = m.get(it.item_id);
    if (!had || rank(it.state) >= rank(had.state)) m.set(it.item_id, it);
  }
  return m;
}

/** what each newly done picture means for the page: the /active items whose state became "done" (or left the list after
 *  running) since the last read → the Library is read again. Pure. */
export function newlySettled(prev: ReadonlyMap<string, CleanState>, next: readonly CleanItem[]): { done: string[]; failed: string[] } {
  const done: string[] = [];
  const failed: string[] = [];
  for (const it of next) {
    const was = prev.get(it.item_id);
    if (was === it.state) continue;
    if (it.state === "done" && was !== undefined) done.push(it.item_id);
    if (it.state === "failed" && was !== undefined) failed.push(it.item_id);
  }
  return { done, failed };
}

/** OC1: the panel's price line — "≈ $u per photo, up to $max with a retry" (no "up to" when it is not dearer). Pure. */
export function cleanUnitLineOf(q: Pick<CleanQuote, "unit_usd" | "unit_max_usd">): string {
  const max = q.unit_max_usd ?? 0;
  return max > q.unit_usd ? CLEAN_WORDS.unitLine(usd(q.unit_usd), usd(max)) : CLEAN_WORDS.unitOnly(usd(q.unit_usd));
}
/** OC1: the pair's names — one when the account has a single template ("A"), else "A / B" (Front first). Pure. */
export function cleanPairNamesOf(q: Pick<CleanQuote, "template" | "templates">): string[] {
  const t = q.templates;
  if (!t) return [q.template.name];
  return t.front.id === t.frontBack.id ? [t.frontBack.name] : [t.front.name, t.frontBack.name];
}
/** OC1: a tile's badge words from the run's trace — "Cleaning · Front + back · Seedream", "Retry · GPT Image"; no trace
 *  yet → "Cleaning…". Pure. */
export function cleanBadgeOf(st: Pick<CleanItem, "view" | "engine" | "attempt">): { text: string; tip: string } {
  const view = st.view ? CLEAN_WORDS.view[st.view] : null;
  const engine = st.engine ? CLEAN_WORDS.engineName[st.engine] : null;
  if (st.attempt === 2 && engine) return { text: CLEAN_WORDS.retrying(engine), tip: CLEAN_WORDS.retryingTip(engine) };
  if (!view && !engine) return { text: CLEAN_WORDS.cleaning, tip: CLEAN_WORDS.cleaningTip };
  const text = [CLEAN_WORDS.cleaningShort, view, engine].filter(Boolean).join(" · ");
  return { text, tip: CLEAN_WORDS.cleaningTraceTip(view, engine) };
}

export const CLEAN_SKIP_WORDS: Record<CleanSkipReason, string> = {
  running: "Already cleaning",
  // RD5b: the server also skips an unassigned raw already cleaned (Done) under not_raw
  not_raw: "Already cleaned, or not a raw photo",
  not_found: "Not found",
  // RS1 (2026-12-08): the Raw sort found it a product picture (clothes alone, no person) — the server filed it in Clean
  already_clean: "Already clean: filed in Clean, nothing generated",
};

/** RS1: the answer filed some photos in Clean (the Library is read again so they leave Raw). Pure. */
export const filedAlreadyClean = (skipped: readonly CleanSkip[] | null | undefined): boolean => (skipped ?? []).some((s) => s.reason === "already_clean");

export const CLEAN_WORDS = {
  button: (n: number) => `Clean outfits (${n})`,
  buttonShort: "Clean",
  buttonTip: "Cleans the outfit of each Raw photo with your « Outfit » templates and saves it to Clean. The photos move to Done.",
  buttonTipNone: "Select Raw photos to clean their outfits.",
  buttonTipAllCleaning: "These photos are already being cleaned.",
  buttonTipMax: "100 at a time — select fewer photos.",
  leftCleaning: (n: number) => `${n} already cleaning ${n === 1 ? "is" : "are"} left out`,
  leftNotRaw: (n: number) => `${n} not in Raw ${n === 1 ? "is" : "are"} left out`,
  title: (n: number) => (n === 1 ? "Clean 1 outfit" : `Clean ${n} outfits`),
  template: "Template",
  templates: "Templates",
  templatesTip: "Each photo is read first: « Front + back » when it shows her from behind, « Front » otherwise.",
  templateOneTip: "Your outfit extraction template, used for every photo.",
  engine: "Engine",
  engineLine: "Seedream 5.5 Edit · GPT Image 2.6 for micro shorts, micro skirts and mini dresses",
  engineTip: "GPT Image 2.6 makes micro shorts, micro skirts and mini dresses; Seedream 5.5 Edit makes every other outfit. One try, checked; one retry on the same engine only when the body shows or a garment changed. Small flaws (shoes, an extra item, an accessory) are kept. If both tries still fail, the better one is saved, marked « To check ».",
  unitLine: (u: string, max: string) => `≈ ${u} per photo, up to ${max} with a retry`,
  unitOnly: (u: string) => `≈ ${u} per photo`,
  priceTip: "The reader, one try and the check, per photo (a try at the dearer engine's price). A retry adds a second try and its check. The button shows the usual total.",
  saveTo: "Save to",
  price: "Price",
  quality: "Quality",
  qualityTip: "The size each outfit is made at. 2K is plenty for an outfit; a bigger size costs more per photo.",
  qualityOptTip: (label: string, title: string, price: string | null) => `${label} (${title})${price ? ` — ${price} per photo` : ""}.`,
  eachClean: "Each model's Clean",
  eachCleanTip: "Each outfit goes to the Clean folder of the model whose Raw photo it came from.",
  clean: "Clean",
  pickDest: "Choose where the outfits go",
  destRowTip: (where: string) => `Save the outfits to ${where}.`,
  asking: "Checking the price…",
  skipped: (n: number) => `${n} left out`,
  cancel: "Cancel",
  cancelTip: "Close without cleaning anything.",
  go: (n: number, total: string) => (n === 1 ? `Clean 1 outfit · ${total}` : `Clean ${n} outfits · ${total}`),
  goTip: "Runs on the server; each outfit is saved to Clean as soon as it is ready. You can leave the page.",
  goNone: "Nothing to clean",
  launching: "Starting…",
  launched: (n: number) => (n === 1 ? "Cleaning 1 outfit…" : `Cleaning ${n} outfits…`),
  launchedDetail: "Each one is saved to Clean as it finishes.",
  progress: (done: number, total: number, failed: number) => `Cleaning · ${done}/${total} done${failed ? ` · ${failed} failed` : ""}`,
  progressTip: "Outfits being cleaned on the server. Each one appears in Clean as soon as it is ready.",
  cleaning: "Cleaning…",
  cleaningTip: "This photo's outfit is being cleaned on the server.",
  cleaningShort: "Cleaning",
  view: { front: "Front", back: "Front + back" } as Record<CleanView, string>,
  engineName: { seedream: "Seedream", gpt: "GPT Image" } as Record<CleanEngine, string>,
  cleaningTraceTip: (view: string | null, engine: string | null) =>
    `This photo's outfit is being cleaned on the server${view ? ` with « Outfit · ${view} »` : ""}${engine ? ` on ${engine}` : ""}.`,
  retrying: (engine: string) => `Retry · ${engine}`,
  retryingTip: (engine: string) => `The first try showed the body or changed a garment: a second try on ${engine} is running.`,
  notChecked: "Not checked",
  notCheckedTip: "Saved to Clean, but the check could not answer. Look at this outfit.",
  toCheck: "To check",
  toCheckTip: (why: string | null | undefined) => `Saved to Clean, but no try passed the check.${why?.trim() ? ` ${why.trim().replace(/\.?$/, ".")}` : ""} Look at this outfit.`,
  failed: "Failed · Retry",
  retry: "Retry",
  retryTip: (err: string | null | undefined) => (err ? `${err} — click to clean this photo again.` : "Cleaning failed — click to clean this photo again."),
  retried: "Cleaning again…",
  cleanOne: "Clean outfit",
  cleanOneTip: "Cleans this photo's outfit on the server with your « Outfit » templates and saves it to Clean.",
  stateCleaning: "Cleaning on the server…",
  stateFailed: (err: string | null | undefined) => (err ? `Cleaning failed: ${err}` : "Cleaning failed"),
  errNoTemplate: "No outfit extraction template — make one in the Studio",
  errKey: "Your image provider key is missing — add it in Settings",
  errCap: "Today's spending cap is reached",
  errWorker: "The worker is not answering — try again in a minute",
  errOther: "Cleaning could not start",
  errTaken: "Already being cleaned",
  errAnswer: "The server's answer could not be read",
} as const;
