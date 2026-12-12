// NT1 (docs/changes/2026-12-12-run-tray-nt1.md): Seedance creative's Write, opened again by its run —
// /studio?engine=seedance-creative&write=<run> (the running-jobs tray's row; any browser, any device). The bar is put on
// the write as the page would have caught it: still running → the bar waits for it (its `writing`, read back by
// useSeedanceCreative until it settles, as after a reload); done → its prompt in the box (the text it replaces is given
// back, for Undo); failed → why. Before NT1 only the browser that pressed Write ever saw its prompt (the run id sat in
// that browser's draft), and opening an older try in between dropped it. Pure.
import { readScSettings, scSettingsValue, SC_ENGINE } from "@/lib/studio/seedanceCreative";
import type { StudioDraft } from "@/lib/studio/play";

export type ScWriteRun = {
  id: string;
  status: string;
  outputs: Record<string, unknown> | null;
  error: string | null;
  steps?: readonly { error?: string | null }[];
};
export type ScWriteLanding =
  /** still writing: the bar waits for it */
  | { kind: "writing"; draft: StudioDraft }
  /** written: its prompt in the box; `was` = the box's text before ("" = empty) */
  | { kind: "landed"; draft: StudioDraft; was: string }
  /** nothing to change (the box holds it already, or the bar waits for another write) */
  | { kind: "same" }
  | { kind: "failed"; why: string };

export function scWriteLanding(d: StudioDraft, run: ScWriteRun): ScWriteLanding {
  const s = readScSettings(d.settings[SC_ENGINE]);
  const put = (p: Partial<typeof s>): StudioDraft => ({ ...d, model: SC_ENGINE, settings: { ...d.settings, [SC_ENGINE]: scSettingsValue({ ...s, ...p }) } });
  if (run.status === "queued" || run.status === "running") {
    if (s.writing === run.id) return { kind: "same" };
    // the bar is on a newer write: that one is left alone
    if (s.writing) return { kind: "same" };
    return { kind: "writing", draft: put({ writing: run.id }) };
  }
  if (run.status === "done") {
    const prompt = typeof run.outputs?.prompt === "string" ? run.outputs.prompt : "";
    if (!prompt.trim()) return { kind: "failed", why: "Neon gave no prompt." };
    // the box holds it already (a write still marked in flight here is settled by the bar's own read)
    if (s.prompt === prompt) return { kind: "same" };
    return { kind: "landed", draft: put({ prompt, ...(s.writing === run.id ? { writing: "" } : {}) }), was: s.prompt };
  }
  const why = run.steps?.find((x) => typeof x.error === "string" && x.error)?.error ?? run.error ?? (run.status === "cancelled" ? "The write was stopped." : "The write failed.");
  return { kind: "failed", why };
}

/** Undo of a landing: the text that was there, back — only while the box still holds the landed prompt. Pure. */
export function scWriteUndo(d: StudioDraft, landed: string, was: string): StudioDraft {
  const s = readScSettings(d.settings[SC_ENGINE]);
  if (s.prompt !== landed) return d;
  return { ...d, settings: { ...d.settings, [SC_ENGINE]: scSettingsValue({ ...s, prompt: was }) } };
}

/** the prompt in Seedance creative's box. Pure. */
export const scPromptOf = (d: StudioDraft): string => readScSettings(d.settings[SC_ENGINE]).prompt;
