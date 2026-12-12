// CT2a (2026-12-05, docs/changes/2026-12-05-ct2a-export-ui.md) — "Send to Content Tracker", the client's PURE rules
// (no I/O, no React; `npm run ct:golden`). The flow itself (src/components/ctExport/useCtSend.tsx) asks these:
//   chunksOf / uniqueTargets       the calls' batches (≤ 50 per export, ≤ 200 per status) and one target per file
//   fileIndexOf / rowTargetsOf     which files a Saved tile / a selected row stands for (a saved row's pointer is -1:
//                                  every file it shows; the lightbox sends the file shown)
//   ctMarkOf / ctRowMarkOf         a tile's quiet mark from the CT's state
//   triageOf                       a set of answers → what to ask next (which character, her model, save first) or say
//   unsavedAskOf                   the "Not saved for a model yet" dialog's words and buttons
//   sentToastOf / settledToastsOf  the outcome toasts (one send; the poll seeing done / failed)
//   ctMarkInfoOf / ctCountOf       CT3: the Ascensus mark's state over one file or a post's files ("2/4" when not all)
//   ctDateOf / ctDetailsOf         CT3: the mark's popover — its title and rows (model, added by, added), per file when
//                                  they differ, the failed reason
//   ctConfirmOf / ctWhatOf         CT4: the question before a send ("Send to the Content Tracker?" — what goes, to whom),
//                                  or "already" when every file is in the CT
//   CT_HINTS                       CT4: the hover explanations of the feature's buttons (ui/HoverTips)
//   ctReplaceable / ctReplacing    CT10: a done card not Native Export yet (re-exportable) / its re-export on the worker
//   ctReplaceAskOf                 CT10: the question before a replace ("Apply Native Export?"), or already / sending
//   replaceOutcomeOf               CT10: the watch's verdict on a replace (applied · couldn't · still going)
//   ctApplyViewOf / ctNativeLineOf CT10: `/o/<labId>?ne=1`'s button (label, disabled, hover) and its "Native Export" line

import { CT_ERROR_WORDS, CT_EXPORT_MAX, CT_REASON_WORDS, labIdOf, type CtError, type CtKind, type CtExportItemResult, type CtReason, type CtState, type CtStatusItemResult, type CtTarget } from "@/lib/ctExport/model";

/** a character as the page knows her (her id, her name) */
export type CtCharacter = { id: string; name: string };
/** one file to send, with the character the generation was made with when the page knows her (the "Save for her" start) */
export type CtSendTarget = CtTarget & { character?: CtCharacter | null; kind?: CtKind };

export const CT_UI_COPY = {
  send: "Send to Content Tracker",
  inCt: "In Content Tracker",
  sending: "Sending…",
  unsavedTitle: "Not saved for a model yet",
  unsavedBody: "Only content saved in a model's folder goes to the Content Tracker.",
  withoutModelTitle: "Saved, but not in a model's folder",
  pickFolder: "Pick the model's folder to save it in.",
  saveFor: (name: string) => `Save for ${name} and send`,
  chooseFolder: "Choose a folder…",
  savedOnly: "Send the saved ones only",
  someUnsaved: (n: number, total: number) => `${n} of ${total} are not saved for a model yet`,
  someWithoutModel: (n: number, total: number) => `${n} of ${total} are saved, but not in a model's folder`,
  whichModel: (name: string) => `Which Content Tracker model is ${name}?`,
  whichModelUnknown: "Which Content Tracker model is she?",
  whichCharacter: "Which model is this for?",
  queued: (model: string | undefined) => (model ? `Sending to the Content Tracker · ${model}` : "Sending to the Content Tracker"),
  already: "Already in the Content Tracker",
  /** CT7: queued / running — on its way, never "already there", never sent twice */
  beingSent: "Already being sent to the Content Tracker",
  /** CT7: her names match no CT model and the CT gave no list to pick from */
  noModels: "The Content Tracker has no model by her names, and no models to pick from.",
  done: (model: string | undefined) => (model ? `In the Content Tracker · ${model}` : "In the Content Tracker"),
  doneN: (n: number, model: string | undefined) => `${n} in the Content Tracker${model ? ` · ${model}` : ""}`,
  failed: "Content Tracker: couldn't copy the file",
  failedN: (n: number) => `Content Tracker: couldn't copy ${n} files`,
  retry: "Retry",
  notSent: "Not sent",
  saveFailed: "Not saved",
  // CT3 — the mark and its popover
  markDone: "In the Content Tracker",
  markSending: "Sending to the Content Tracker…",
  markFailed: "Couldn't copy to the Content Tracker",
  rowModel: "Model",
  rowBy: "Added by",
  rowAt: "Added",
  rowState: "Status",
  none: "—",
  notInCt: "Not in the Content Tracker",
  stillSending: "Sending…",
  copyFailed: "Couldn't copy",
  failedReason: "The Content Tracker couldn't copy the file.",
  tryAgain: "Try again",
  fileNofM: (n: number, m: number) => `File ${n} of ${m}`,
  nFiles: (n: number) => `${n} files`,
  details: "Content Tracker details",
  // CT8 — the file's own page in the CT (when the CT gave its link)
  openInCt: "Open in the Content Tracker",
  // CT4 — the question before a send
  confirmTitle: "Send to the Content Tracker?",
  confirmSend: "Send",
  // CT10 — Native Export applied to a file already in the Content Tracker (the card's file replaced in place)
  applyNative: "Apply Native Export",
  applyTitle: "Apply Native Export?",
  applyBody1: (to: string) => `The file of this card in ${to} is replaced by the Native Export version. The card keeps its place and its marks.`,
  applyBodyN: (n: number, to: string) => `The files of these ${n} cards in ${to} are replaced by their Native Export versions. The cards keep their place and their marks.`,
  applying: (model: string | undefined) => (model ? `Applying Native Export · ${model}` : "Applying Native Export"),
  applied: "Native Export applied — the Content Tracker card now has the new file.",
  applyFailed: "Couldn't apply Native Export. The card is unchanged.",
  alreadyNative: "Already exported with Native Export.",
  nativeOff: "Native Export is off",
  nativeOffDetail: "Turn Native Export on to replace the file of the Content Tracker card.",
  working: "Working…",
  checking: "Checking the Content Tracker…",
  offline: "Connect your CRM account in Settings › Trend Hub to use the Content Tracker.",
  rowNative: "Native Export",
  nativeApplied: "Applied",
  nativeNotApplied: "Not applied",
  nativeUnknown: "Unknown",
  seeHow: "See how it was generated",
} as const;

/** a list in batches of `n` */
export function chunksOf<T>(list: readonly T[], n = CT_EXPORT_MAX): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
}

export const labIdOfSend = (t: CtTarget): string => (t.item_id ? t.item_id : labIdOf(t.generation_id, t.media_index));

/** one target per file, in order (the first one's character kept) */
export function uniqueTargets<T extends CtTarget>(targets: readonly T[]): T[] {
  const seen = new Set<string>();
  return targets.filter((t) => {
    const k = labIdOfSend(t);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** a file's index on its row (the CT's `media_index` — the row's image_urls, not the shown order: a swap row shows its
 *  graded files); -1 when the row does not hold it */
export function fileIndexOf(imageUrls: readonly (string | null)[] | null | undefined, url: string | null | undefined): number {
  if (!url || !imageUrls) return -1;
  return imageUrls.indexOf(url);
}

/** what a saved output row stands for (its pointer is media_index -1 — the whole row): every file it shows (`shown`, the
 *  tiles' urls), else every file it holds. Agency items (an item_id) never come here: they are no outputs. */
export function rowTargetsOf(row: { id: string; image_urls: readonly (string | null)[] | null }, shown: readonly (string | null)[] | null, character: CtCharacter | null = null): CtSendTarget[] {
  const urls = row.image_urls ?? [];
  const idx = shown && shown.length ? shown.map((u) => fileIndexOf(urls, u)) : urls.map((u, i) => (u ? i : -1));
  return uniqueTargets(idx.filter((i) => i >= 0).map((i) => ({ generation_id: row.id, media_index: i, character })));
}

/** a tile's mark: in the CT (done) · on its way (queued / running) · nothing */
export type CtMarkState = "done" | "sending" | null;
export function ctMarkOf(s: Pick<CtStatusItemResult, "state"> | Pick<CtExportItemResult, "state"> | null | undefined): CtMarkState {
  const st: CtState | undefined = s?.state;
  return st === "done" ? "done" : st === "queued" || st === "running" ? "sending" : null;
}
/** a row's (several files): sending while any is, done when every one is */
export function ctRowMarkOf(list: readonly (Pick<CtStatusItemResult, "state"> | null | undefined)[]): CtMarkState {
  const m = list.map(ctMarkOf);
  if (!m.length) return null;
  if (m.includes("sending")) return "sending";
  return m.every((x) => x === "done") ? "done" : null;
}
/** CT7: a known state + a newer answer (a poll's, a send's): a state → it (the rest kept when it is the same state); no
 *  state → the answer alone (the CT no longer has it: the mark goes, never the old one kept) */
export function mergeCtState(old: CtStatusItemResult | undefined, r: CtStatusItemResult): CtStatusItemResult {
  const next = r.state && old?.state === r.state ? { ...old, ...r } : r;
  // CT10: a replace's progress and its error are the newest answer's alone (never kept from an older one)
  if (next !== r && (("nativePending" in next && !("nativePending" in r)) || ("replaceError" in next && !("replaceError" in r)))) {
    const rest = { ...next };
    if (!("nativePending" in r)) delete rest.nativePending;
    if (!("replaceError" in r)) delete rest.replaceError;
    return mergeCtState(undefined, rest);
  }
  // CT8: the CT's link belongs to a file in it — an entry no longer `done` loses it
  if (next.openUrl && next.state !== "done") {
    const rest = { ...next };
    delete rest.openUrl;
    return rest;
  }
  return next;
}
/** CT11: the /o/<labId>?ne=1 page's title — the card's file name in the CT when it gave one, else the Lab's own */
export const ctApplyNameOf = (s: Pick<CtStatusItemResult, "name"> | null | undefined, labName: string): string => s?.name || labName;
/** still moving: the poll goes on while any is */
export const isMoving = (s: Pick<CtStatusItemResult, "state"> | null | undefined): boolean => s?.state === "queued" || s?.state === "running";

/** CT10: a card in the CT whose file is not Native Export yet (false or unknown) — Native Export can still be applied */
export const ctReplaceable = (s: Pick<CtStatusItemResult, "state" | "nativeExport"> | null | undefined): boolean => s?.state === "done" && s.nativeExport !== true;
/** CT10: a done card whose Native Export re-export is on the Lab's worker (queued / running) */
export const ctReplacing = (s: Pick<CtStatusItemResult, "nativePending"> | null | undefined): boolean => s?.nativePending === "queued" || s?.nativePending === "running";

/** a send's answers sorted into what to do next, in this order: which character (several hold it), her CT model (the
 *  picker), save first (not saved for a model), and what is only said (a toast) */
export type CtTriage = {
  sent: CtExportItemResult[];
  /** dry checks that would go */
  ready: string[];
  unsaved: { labIds: string[]; reason: "not_saved" | "saved_without_model" };
  /** character_ambiguous — every character named, in order */
  character: { labIds: string[]; characterIds: string[] } | null;
  /** model_not_found / model_ambiguous — one per character (the first one asked first) */
  model: { characterId: string | null; models: string[]; labIds: string[] }[];
  /** trashed / not_an_output — said, never asked */
  skipped: { reason: CtReason; labIds: string[] }[];
  failed: { error: CtError; labIds: string[] }[];
};
export function triageOf(results: readonly CtExportItemResult[]): CtTriage {
  const t: CtTriage = { sent: [], ready: [], unsaved: { labIds: [], reason: "not_saved" }, character: null, model: [], skipped: [], failed: [] };
  let withoutModel = 0;
  for (const r of results) {
    if (r.ok && r.dry) t.ready.push(r.labId);
    else if (r.ok) t.sent.push(r);
    else if (r.reason === "not_saved" || r.reason === "saved_without_model") {
      t.unsaved.labIds.push(r.labId);
      if (r.reason === "saved_without_model") withoutModel++;
    } else if (r.reason) {
      const g = t.skipped.find((x) => x.reason === r.reason);
      if (g) g.labIds.push(r.labId);
      else t.skipped.push({ reason: r.reason, labIds: [r.labId] });
    } else if (r.error === "character_ambiguous" || (r.error === "character_mismatch" && (r.characterIds?.length ?? 0) > 1)) {
      // CT7: a mismatch among several (the batch's answer was another file's character) is asked again, for this file
      t.character ??= { labIds: [], characterIds: [] };
      t.character.labIds.push(r.labId);
      for (const c of r.characterIds ?? []) if (!t.character.characterIds.includes(c)) t.character.characterIds.push(c);
    } else if (r.error === "model_not_found" || r.error === "model_ambiguous") {
      const c = r.characterId ?? null;
      const g = t.model.find((x) => x.characterId === c);
      if (g) g.labIds.push(r.labId);
      else t.model.push({ characterId: c, models: r.models ?? [], labIds: [r.labId] });
    } else {
      const e: CtError = r.error ?? "ct_error";
      const g = t.failed.find((x) => x.error === e);
      if (g) g.labIds.push(r.labId);
      else t.failed.push({ error: e, labIds: [r.labId] });
    }
  }
  // every unsaved one only "saved without a model" → that wording; any truly unsaved one → "not saved"
  if (t.unsaved.labIds.length && withoutModel === t.unsaved.labIds.length) t.unsaved.reason = "saved_without_model";
  return t;
}

/** the character every unsaved target shares (the "Save for her and send" start), else null */
export function sharedCharacterOf(targets: readonly CtSendTarget[]): CtCharacter | null {
  const c = targets[0]?.character ?? null;
  if (!c) return null;
  return targets.every((t) => t.character?.id === c.id) ? c : null;
}

/** the "Not saved for a model yet" dialog: its words and which buttons it has */
export type CtUnsavedAsk = { title: string; body: string; saveFor: string | null; chooseFolder: string; savedOnly: string | null };
export function unsavedAskOf(i: { n: number; total: number; reason: "not_saved" | "saved_without_model"; character: CtCharacter | null; canSendSaved: boolean }): CtUnsavedAsk {
  const without = i.reason === "saved_without_model";
  const title = i.total > 1 ? (without ? CT_UI_COPY.someWithoutModel(i.n, i.total) : CT_UI_COPY.someUnsaved(i.n, i.total)) : without ? CT_UI_COPY.withoutModelTitle : CT_UI_COPY.unsavedTitle;
  const body = i.character ? CT_UI_COPY.unsavedBody : `${CT_UI_COPY.unsavedBody} ${CT_UI_COPY.pickFolder}`;
  return {
    title,
    body,
    saveFor: i.character ? CT_UI_COPY.saveFor(i.character.name) : null,
    chooseFolder: CT_UI_COPY.chooseFolder,
    savedOnly: i.total > 1 && i.canSendSaved ? CT_UI_COPY.savedOnly : null,
  };
}

export type CtToast = { kind: "ok" | "err"; title: string; detail?: string };

/** a send's toast: one file → its outcome in words; several → "12 sent · 2 already there · 1 failed" (null = nothing
 *  was sent nor failed: the dialogs said it) */
export function sentToastOf(i: { sent: readonly CtExportItemResult[]; failed: readonly { error: CtError; labIds: readonly string[] }[]; skipped: readonly { reason: CtReason; labIds: readonly string[] }[] }): CtToast | null {
  const already = i.sent.filter((r) => r.already).length;
  const fresh = i.sent.length - already;
  const failedN = i.failed.reduce((a, g) => a + g.labIds.length, 0);
  const skippedN = i.skipped.reduce((a, g) => a + g.labIds.length, 0);
  const total = i.sent.length + failedN + skippedN;
  if (!total) return null;
  const firstWords = i.failed.length ? CT_ERROR_WORDS[i.failed[0].error] : i.skipped.length ? CT_REASON_WORDS[i.skipped[0].reason] : undefined;
  if (total === 1) {
    if (fresh) return { kind: "ok", title: CT_UI_COPY.queued(i.sent[0].model) };
    if (already) return { kind: "ok", title: CT_UI_COPY.already };
    return { kind: "err", title: CT_UI_COPY.notSent, detail: firstWords };
  }
  const models = [...new Set(i.sent.map((r) => r.model).filter((m): m is string => !!m))];
  const parts = [fresh ? `${fresh} sent` : "", already ? `${already} already there` : "", failedN ? `${failedN} failed` : "", skippedN ? `${skippedN} skipped` : ""].filter(Boolean);
  const title = parts.join(" · ");
  const detail = failedN || skippedN ? firstWords : models.length === 1 ? models[0] : undefined;
  return { kind: failedN || skippedN ? (fresh || already ? "ok" : "err") : "ok", title, ...(detail ? { detail } : {}) };
}

/** what a poll's newly settled files say: done (by model) and failed — one toast each kind */
export function settledToastsOf(settled: readonly CtStatusItemResult[]): { done: CtToast | null; failed: (CtToast & { labIds: string[] }) | null } {
  const done = settled.filter((s) => s.state === "done");
  const failed = settled.filter((s) => s.state === "failed");
  const models = [...new Set(done.map((s) => s.model).filter((m): m is string => !!m))];
  const model = models.length === 1 ? models[0] : undefined;
  return {
    done: done.length ? { kind: "ok", title: done.length === 1 ? CT_UI_COPY.done(model) : CT_UI_COPY.doneN(done.length, model) } : null,
    failed: failed.length ? { kind: "err", title: failed.length === 1 ? CT_UI_COPY.failed : CT_UI_COPY.failedN(failed.length), labIds: failed.map((s) => s.labId) } : null,
  };
}

/** the poll's pace: every 4 s for 2 min after the last send, then (CT7) every 20 s for 20 min more — a slow video, or the
 *  CT turning a stuck import into "failed" after 3 attempts, still ends up shown (with its Try again) */
export const CT_POLL_MS = 4000;
export const CT_POLL_MAX = 30;
export const CT_SLOW_POLL_MS = 20_000;
export const CT_SLOW_POLL_MAX = 60;
/** the wait before poll number `n` (0 = the first): fast, then slow, then none (null) */
export const ctPollDelayOf = (n: number): number | null => (n < CT_POLL_MAX ? CT_POLL_MS : n < CT_POLL_MAX + CT_SLOW_POLL_MAX ? CT_SLOW_POLL_MS : null);

const ERRORS: readonly CtError[] = Object.keys(CT_ERROR_WORDS) as CtError[];
/** a refused call (not 200) → its error code: the route's own when it is one of ours, else by the status. CT7: an HTTP
 *  401 / 403 / 500 is the LAB's own answer (the session, the gate, its database) — the CT's refusals come per item or as
 *  502 { error: "ct_unreachable" | "ct_refused" | "relay_refused" } (CT8) — so they get the Lab's words, never "the
 *  agency's CRM refused the Lab's key". */
export function errorOfAnswer(status: number, data: unknown): CtError {
  const e = (data as { error?: unknown } | null)?.error;
  if (typeof e === "string" && (ERRORS as readonly string[]).includes(e)) return e as CtError;
  if (status === 401) return "lab_session";
  if (status === 403) return "lab_refused";
  if (status === 502 || status === 504) return "ct_unreachable";
  if (status === 0 || status >= 500) return "lab_error";
  if (status === 400) return "bad_request";
  return "ct_error";
}

/** a character's name from the page's list (an unknown one: "her") */
export const nameOfCharacter = (id: string | null, chars: readonly CtCharacter[]): string | null => (id ? (chars.find((c) => c.id === id)?.name ?? null) : null);

// ── CT3: the Ascensus mark on what is in the Content Tracker, and its details ──

/** the mark over one file or a post's files: "done" when at least one is in the CT (none moving), "sending" while any
 *  moves, "failed" when none is in nor moving and one failed; null = nothing to mark. `failed` > 0 = the red dot. */
export type CtMarkInfo = {
  state: "done" | "sending" | "failed";
  /** files in the CT */
  inCt: number;
  /** files this mark stands for */
  total: number;
  failed: number;
  /** labIds of the failed ones (Try again) */
  failedIds: string[];
  /** the status of each file, in the targets' order (absent = never sent) */
  items: (CtStatusItemResult | null)[];
};
export function ctMarkInfoOf(list: readonly (CtStatusItemResult | null | undefined)[]): CtMarkInfo | null {
  const items = list.map((x) => x ?? null);
  if (!items.length) return null;
  const inCt = items.filter((x) => x?.state === "done").length;
  const moving = items.some((x) => isMoving(x));
  const failedIds = items.filter((x): x is CtStatusItemResult => x?.state === "failed").map((x) => x.labId);
  const state = moving ? "sending" : inCt ? "done" : failedIds.length ? "failed" : null;
  if (!state) return null;
  return { state, inCt, total: items.length, failed: failedIds.length, failedIds, items };
}
/** "2/4" beside the mark when some (not all) of a post's files are in the CT; null otherwise */
export const ctCountOf = (m: Pick<CtMarkInfo, "inCt" | "total"> | null | undefined): string | null => (m && m.total > 1 && m.inCt > 0 && m.inCt < m.total ? `${m.inCt}/${m.total}` : null);

/** a CT time in the viewer's words ("5 Dec 2026, 11:42" in en-GB); `locale` / `timeZone` for the golden; "" when unreadable */
export function ctDateOf(at: string | undefined, locale?: string, timeZone?: string): string {
  const t = at ? Date.parse(at) : NaN;
  if (Number.isNaN(t)) return "";
  try {
    return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", ...(timeZone ? { timeZone } : {}) }).format(new Date(t));
  } catch {
    return new Date(t).toISOString().slice(0, 16).replace("T", " ");
  }
}

export type CtDetailRow = { label: string; value: string };
/** CT8: `openUrl` — the file is done and the CT gave its link (https): "Open in the Content Tracker" under the rows */
export type CtDetailBlock = { head: string | null; rows: CtDetailRow[]; openUrl?: string };
export type CtDetails = {
  title: string;
  /** "4 files" when one block stands for several files */
  files: string | null;
  blocks: CtDetailBlock[];
  /** failed: the reason in plain words (+ the CT's own words when it gave any) and Try again */
  reason: string | null;
  reasonDetail: string | null;
  retry: boolean;
};
const ERROR_CODES = Object.keys(CT_ERROR_WORDS);
/** the mark's popover: its title, one block (+ "4 files") when every file's details are the same, else one block per
 *  file ("File 2 of 4"); `fmt` = the date in the viewer's words (ctDateOf) */
export function ctDetailsOf(m: CtMarkInfo, fmt: (at: string | undefined) => string = (at) => ctDateOf(at)): CtDetails {
  const title = m.state === "done" ? CT_UI_COPY.markDone : m.state === "sending" ? CT_UI_COPY.markSending : CT_UI_COPY.markFailed;
  const rowsOf = (x: CtStatusItemResult | null): CtDetailRow[] => {
    if (!x?.state) return [{ label: CT_UI_COPY.rowState, value: CT_UI_COPY.notInCt }];
    const rows: CtDetailRow[] = [{ label: CT_UI_COPY.rowModel, value: x.model || CT_UI_COPY.none }];
    if (x.state === "done") rows.push({ label: CT_UI_COPY.rowBy, value: x.by || CT_UI_COPY.none }, { label: CT_UI_COPY.rowAt, value: fmt(x.at) || CT_UI_COPY.none });
    else rows.push({ label: CT_UI_COPY.rowState, value: x.state === "failed" ? CT_UI_COPY.copyFailed : CT_UI_COPY.stillSending }, { label: CT_UI_COPY.rowBy, value: x.by || CT_UI_COPY.none });
    return rows;
  };
  // CT8: a file's link is part of its details (files with different links are never folded into one block)
  const linkOf = (x: CtStatusItemResult | null): string | undefined => (x?.state === "done" && x.openUrl ? x.openUrl : undefined);
  const all = m.items.map((x) => ({ rows: rowsOf(x), openUrl: linkOf(x) }));
  const same = all.every((r) => JSON.stringify(r) === JSON.stringify(all[0]));
  const withLink = (b: CtDetailBlock, u: string | undefined): CtDetailBlock => (u ? { ...b, openUrl: u } : b);
  const blocks: CtDetailBlock[] = same
    ? [withLink({ head: null, rows: all[0]?.rows ?? [] }, all[0]?.openUrl)]
    : all.map((r, i) => withLink({ head: CT_UI_COPY.fileNofM(i + 1, all.length), rows: r.rows }, r.openUrl));
  const failed = m.items.filter((x): x is CtStatusItemResult => x?.state === "failed");
  const raw = failed.map((x) => x.error?.trim()).find((e) => !!e) ?? null;
  const known = raw && ERROR_CODES.includes(raw) ? CT_ERROR_WORDS[raw as CtError] : null;
  return {
    title,
    files: same && m.items.length > 1 ? CT_UI_COPY.nFiles(m.items.length) : null,
    blocks,
    reason: failed.length ? (known ?? CT_UI_COPY.failedReason) : null,
    reasonDetail: failed.length && raw && !known ? raw.slice(0, 160) : null,
    retry: failed.length > 0,
  };
}

// ── CT4: ask before sending; the buttons explain themselves ──

/** what a send would add, in words: "1 picture" · "3 pictures and 1 video" · "2 videos" (a file of unknown kind: "file") */
export function ctWhatOf(kinds: readonly (CtKind | null | undefined)[]): string {
  const n = (k: CtKind | null) => kinds.filter((x) => (x ?? null) === k).length;
  const pics = n("image");
  const vids = n("video");
  const other = kinds.length - pics - vids;
  const parts = [
    pics ? `${pics} ${pics === 1 ? "picture" : "pictures"}` : "",
    vids ? `${vids} ${vids === 1 ? "video" : "videos"}` : "",
    other ? `${other} ${other === 1 ? "file" : "files"}` : "",
  ].filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : (parts[0] ?? "");
}

/** one file a send would add: its kind, the model (character) it goes to when known, whether the CT already has it (done)
 *  and (CT7) whether it is on its way (queued / running: not counted, not sent again, not "already there") */
export type CtConfirmFile = { kind?: CtKind | null; name?: string | null; inCt?: boolean; moving?: boolean };
export type CtConfirmAsk = { title: string; body: string; send: string };
/** the question before a send: every file already in the CT → "already" (the toast, no question); every one in it or on
 *  its way, one at least on its way → "sending" (CT7: "Already being sent…", no question); else the question,
 *  counting only the files not in the CT — "1 picture will be added to Isa's Content Tracker." / "3 pictures and 1 video
 *  will be added to the Content Tracker (Isa · Anna)." / "… to the Content Tracker." when no model is known */
export function ctConfirmOf(files: readonly CtConfirmFile[]): { kind: "already" } | { kind: "sending" } | { kind: "ask"; ask: CtConfirmAsk } | null {
  if (!files.length) return null;
  const fresh = files.filter((f) => !f.inCt && !f.moving);
  if (!fresh.length) return files.some((f) => f.moving && !f.inCt) ? { kind: "sending" } : { kind: "already" };
  const names = [...new Set(fresh.map((f) => f.name?.trim()).filter((x): x is string => !!x))];
  const allNamed = fresh.every((f) => !!f.name?.trim());
  const to = names.length === 1 && allNamed ? `${names[0]}'s Content Tracker` : names.length ? `the Content Tracker (${names.join(" · ")})` : "the Content Tracker";
  return { kind: "ask", ask: { title: CT_UI_COPY.confirmTitle, body: `${ctWhatOf(fresh.map((f) => f.kind))} will be added to ${to}.`, send: CT_UI_COPY.confirmSend } };
}

/** CT4: a hover explanation — the button's name + one plain sentence (components/ui/HoverTips draws it) */
export type CtHint = { name: string; say: string };
export const CT_HINTS = {
  sendSet: { name: CT_UI_COPY.send, say: "Adds the selected content to the model's Content Tracker. Only content saved in a model's folder can go." },
  sendSetDone: { name: CT_UI_COPY.inCt, say: "Everything selected is already in the model's Content Tracker." },
  sendOne: { name: CT_UI_COPY.send, say: "Adds this file to the model's Content Tracker. Only content saved in a model's folder can go." },
  markDone: { name: CT_UI_COPY.inCt, say: "This file is in the model's Content Tracker. Click to see who added it and when." },
  markSending: { name: CT_UI_COPY.sending, say: "On its way to the model's Content Tracker. Click for the details." },
  markFailed: { name: CT_UI_COPY.copyFailed, say: "The Content Tracker couldn't copy this file. Click to see why and try again." },
  openInCt: { name: CT_UI_COPY.openInCt, say: "Opens this file in the agency's Content Tracker, in a new tab." },
  // CT10
  applyNative: { name: CT_UI_COPY.applyNative, say: "Re-exports this file with Native Export and replaces the file of its Content Tracker card." },
  seeHow: { name: CT_UI_COPY.seeHow, say: "Opens the page that shows this output and how it was made." },
} as const satisfies Record<string, CtHint>;

// ── CT10: Native Export applied to a file already in the Content Tracker ──

/** one file of a replace: in the CT (done), re-exportable (ctReplaceable), on its way (queued / running, or its re-export
 *  on the worker), the CT model (or character) it is in */
export type CtReplaceFile = { inCt?: boolean; replaceable?: boolean; moving?: boolean; name?: string | null };
/** the question before a replace: every file already Native Export → "already" ("Already exported with Native Export.");
 *  every one so or on its way → "sending"; else "Apply Native Export?" — what is replaced, where (the CT model when known) */
export function ctReplaceAskOf(files: readonly CtReplaceFile[]): { kind: "already" } | { kind: "sending" } | { kind: "ask"; ask: CtConfirmAsk } | null {
  if (!files.length) return null;
  const fresh = files.filter((f) => !f.moving && (!f.inCt || f.replaceable));
  if (!fresh.length) return files.some((f) => f.moving) ? { kind: "sending" } : { kind: "already" };
  const names = [...new Set(fresh.map((f) => f.name?.trim()).filter((x): x is string => !!x))];
  const to = names.length === 1 && fresh.every((f) => !!f.name?.trim()) ? `${names[0]}'s Content Tracker` : "the Content Tracker";
  return {
    kind: "ask",
    ask: { title: CT_UI_COPY.applyTitle, body: fresh.length === 1 ? CT_UI_COPY.applyBody1(to) : CT_UI_COPY.applyBodyN(fresh.length, to), send: CT_UI_COPY.applyNative },
  };
}

/** the polls a replace may read `done`, not Native Export, nothing pending, before it is called failed (the worker's run
 *  may not be listed yet: ~8 s) */
export const CT_REPLACE_GRACE = 2;
/** the watch's verdict on a replaced file after poll `round` (0 = the first): "ok" = the card has the Native Export file;
 *  "failed" = the CT said why (replaceError), the worker failed, the card or the copy is gone, or nothing moves any more
 *  past the grace (an older CT that does not replace); "wait" = still going */
export function replaceOutcomeOf(r: CtStatusItemResult, round: number): "ok" | "failed" | "wait" {
  if (r.state === "queued" || r.state === "running" || ctReplacing(r)) return "wait";
  if (r.state !== "done") return "failed";
  if (r.nativeExport === true) return "ok";
  if (r.replaceError || r.nativePending === "failed") return "failed";
  return round < CT_REPLACE_GRACE ? "wait" : "failed";
}

/** the card's "Native Export" line: applied / not applied / unknown (an older card); null = not in the CT */
export function ctNativeLineOf(s: Pick<CtStatusItemResult, "state" | "nativeExport"> | null | undefined): string | null {
  if (s?.state !== "done") return null;
  return s.nativeExport === true ? CT_UI_COPY.nativeApplied : s.nativeExport === false ? CT_UI_COPY.nativeNotApplied : CT_UI_COPY.nativeUnknown;
}

/** `/o/<labId>?ne=1`'s one button. `loaded` false = the CT's state not read yet */
export type CtApplyView = { kind: "loading" | "offline" | "send" | "apply" | "applied" | "moving"; label: string; disabled: boolean; hint: CtHint | null };
export function ctApplyViewOf(i: { ready: boolean; connected: boolean; loaded: boolean; busy: boolean; status: CtStatusItemResult | null | undefined }): CtApplyView {
  if (!i.ready) return { kind: "loading", label: CT_UI_COPY.checking, disabled: true, hint: null };
  if (!i.connected) return { kind: "offline", label: CT_UI_COPY.offline, disabled: true, hint: null };
  const s = i.status;
  if (i.busy || isMoving(s) || ctReplacing(s)) return { kind: "moving", label: CT_UI_COPY.working, disabled: true, hint: null };
  if (!i.loaded) return { kind: "loading", label: CT_UI_COPY.checking, disabled: true, hint: null };
  if (s?.state === "done" && s.nativeExport === true) return { kind: "applied", label: CT_UI_COPY.alreadyNative, disabled: true, hint: null };
  if (s?.state === "done") return { kind: "apply", label: CT_UI_COPY.applyNative, disabled: false, hint: CT_HINTS.applyNative };
  return { kind: "send", label: CT_UI_COPY.send, disabled: false, hint: CT_HINTS.sendOne };
}
