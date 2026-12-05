// CT2a (2026-12-05, docs/changes/2026-12-05-ct2a-export-ui.md) — "Send to Content Tracker", the client's PURE rules
// (no I/O, no React; `npm run ct:golden`). The flow itself (src/components/ctExport/useCtSend.tsx) asks these:
//   chunksOf / uniqueTargets       the calls' batches (≤ 50 per export, ≤ 200 per status) and one target per file
//   fileIndexOf / rowTargetsOf     which files a Saved tile / a selected row stands for (a saved row's pointer is -1:
//                                  every file it shows; the lightbox sends the file shown)
//   ctMarkOf / ctRowMarkOf         a tile's quiet mark from the CT's state
//   triageOf                       a set of answers → what to ask next (which character, her model, save first) or say
//   unsavedAskOf                   the "Not saved for a model yet" dialog's words and buttons
//   sentToastOf / settledToastsOf  the outcome toasts (one send; the poll seeing done / failed)

import { CT_ERROR_WORDS, CT_EXPORT_MAX, CT_REASON_WORDS, labIdOf, type CtError, type CtExportItemResult, type CtReason, type CtState, type CtStatusItemResult, type CtTarget } from "@/lib/ctExport/model";

/** a character as the page knows her (her id, her name) */
export type CtCharacter = { id: string; name: string };
/** one file to send, with the character the generation was made with when the page knows her (the "Save for her" start) */
export type CtSendTarget = CtTarget & { character?: CtCharacter | null };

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
  done: (model: string | undefined) => (model ? `In the Content Tracker · ${model}` : "In the Content Tracker"),
  doneN: (n: number, model: string | undefined) => `${n} in the Content Tracker${model ? ` · ${model}` : ""}`,
  failed: "Content Tracker: couldn't copy the file",
  failedN: (n: number) => `Content Tracker: couldn't copy ${n} files`,
  retry: "Retry",
  notSent: "Not sent",
  saveFailed: "Not saved",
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
/** still moving: the poll goes on while any is */
export const isMoving = (s: Pick<CtStatusItemResult, "state"> | null | undefined): boolean => s?.state === "queued" || s?.state === "running";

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
    } else if (r.error === "character_ambiguous") {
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

/** the poll's pace: every 4 s, for 2 min at most after the last send */
export const CT_POLL_MS = 4000;
export const CT_POLL_MAX = 30;

const ERRORS: readonly CtError[] = Object.keys(CT_ERROR_WORDS) as CtError[];
/** a refused call (not 200) → its error code: the route's own when it is one of ours, else by the status */
export function errorOfAnswer(status: number, data: unknown): CtError {
  const e = (data as { error?: unknown } | null)?.error;
  if (typeof e === "string" && (ERRORS as readonly string[]).includes(e)) return e as CtError;
  if (status === 0 || status >= 500) return "ct_unreachable";
  if (status === 401 || status === 403) return "ct_refused";
  if (status === 400) return "bad_request";
  return "ct_error";
}

/** a character's name from the page's list (an unknown one: "her") */
export const nameOfCharacter = (id: string | null, chars: readonly CtCharacter[]): string | null => (id ? (chars.find((c) => c.id === id)?.name ?? null) : null);
