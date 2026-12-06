// TPR1 (2026-12-06, Adam): a Studio prompt template's text, and which tries count for it. Pure.
//  · See and edit: a template's text can be rewritten, but only on purpose (the update says `rewrite: true`; any other
//    update that changes the text is still refused, TV1). The texts it had before are kept (`prompts`, the last
//    TEMPLATE_PAST, each with when it stopped being the text), so the tries made with an older text still count for it.
//  · Stamp (Generate): `template` only when the box holds the template's text (its current one or a past one, compared
//    as the box shows it: tags in the grammar's way, spaces folded). Otherwise the try is `basedOn` it — never counted as
//    its try (edited = the box was changed from it; a deleted template or a list not read yet = basedOn, not edited).
//  · Read: a try stamped with a template counts for it when its prompt is one of the template's texts (when both are
//    known — TPR1b: then an old stamp's `edited` is not trusted; else it must not say edited), unless it was removed
//    from the template by hand (`out`, tile keys like a
//    session's SR2 `out`). The tries that do not count are shown only on demand ("Show edited"), marked.

import { normalizeTags } from "@/lib/studio/tags";
import { isOut } from "@/lib/studio/session";

/** a template reference (play.ts StudioTemplateRef — the same shape) */
type TemplateRef = { id: string; name: string };
/** one of a template's earlier texts and when it stopped being the text (ISO) */
export type PastPrompt = { prompt: string; until: string };
/** what the rules read of a template: its text, its earlier texts, the tries removed from it by hand */
export type TemplateTexts = { id: string; prompt: string; prompts?: readonly PastPrompt[]; out?: readonly string[] };

/** the earlier texts kept per template (the oldest go first) */
export const TEMPLATE_PAST = 20;
const PROMPT_MAX = 20_000;

export const TEMPLATE_WORDS = {
  rewritten: "Prompt saved",
  rewrittenLine: "Tries made with its earlier text still count for it.",
  /** the picker's line when the box no longer holds the template's text */
  notCounted: "edited · won't count for it",
  notCountedTip: (name: string) => `The box no longer holds the text of “${name}”: tries made now go under No template (based on ${name}). Back to template puts its text back.`,
  gone: "deleted · won't count",
  goneTip: "This template was deleted: tries made now go under No template.",
  removeAsk: (n: number, name: string) => `Remove ${n === 1 ? "1 try" : `${n} tries`} from “${name}”?`,
  removeLine: "They no longer count for this template. They stay in History and All generations.",
  removed: "Removed from template",
  removedLine: "They stay in History and All generations.",
} as const;

/** a prompt as compared: tags in the grammar's way (TG1, "image 1" = @img1), every run of spaces one space, trimmed */
export const promptKey = (s: string): string => normalizeTags(s).replace(/\s+/g, " ").trim();

/** whether `prompt` is the template's text — its current one or one it had before. Pure. */
export function isTemplateText(prompt: string, t: Pick<TemplateTexts, "prompt" | "prompts">): boolean {
  const k = promptKey(prompt);
  if (!k) return false;
  return promptKey(t.prompt) === k || (t.prompts ?? []).some((p) => promptKey(p.prompt) === k);
}

/** a stored `prompts` read back: { prompt, until } with a non-empty text, at most the last TEMPLATE_PAST; else []. Pure. */
export function readPastPrompts(v: unknown): PastPrompt[] {
  if (!Array.isArray(v)) return [];
  const out: PastPrompt[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const { prompt, until } = x as { prompt?: unknown; until?: unknown };
    if (typeof prompt !== "string" || !prompt.trim() || prompt.length > PROMPT_MAX || typeof until !== "string") continue;
    out.push({ prompt, until });
  }
  return out.slice(-TEMPLATE_PAST);
}

/** the earlier texts once `prompt` stops being the text at `until`: the same text (as compared) once, the newest last,
 *  at most TEMPLATE_PAST; `current` = the new text, not kept as an earlier one (a rewrite back to an earlier text). Pure. */
export function withPastPrompt(was: readonly PastPrompt[], prompt: string, until: string, current?: string): PastPrompt[] {
  const now = current === undefined ? null : promptKey(current);
  const k = promptKey(prompt);
  const kept = was.filter((p) => promptKey(p.prompt) !== k && promptKey(p.prompt) !== now);
  return (prompt.trim() && k !== now ? [...kept, { prompt, until }] : kept).slice(-TEMPLATE_PAST);
}

/** an update's text check (TV1, TPR1): null = allowed; else the refusal. A changed text needs `rewrite: true`. Pure. */
export function rewriteRefusal(oldPrompt: unknown, newPrompt: unknown, rewrite: unknown): string | null {
  if (typeof oldPrompt !== "string" || oldPrompt === newPrompt || rewrite === true) return null;
  return "A template's text is kept as it was made — save this prompt as a new template, or use Edit prompt.";
}

/** the stamp's template part at Generate: `picked` = the template picked in the Studio; `tpl` = that template as read
 *  (its texts), or its text alone, or null (deleted, or the list not read yet). Pure. */
export function templateStampOf(prompt: string, picked: TemplateRef | null, tpl: Pick<TemplateTexts, "prompt" | "prompts"> | string | null | undefined): { template: TemplateRef | null; edited: boolean; basedOn?: TemplateRef } {
  if (!picked) return { template: null, edited: false };
  const t = typeof tpl === "string" ? { prompt: tpl } : (tpl ?? null);
  if (!t) return { template: null, edited: false, basedOn: picked };
  if (isTemplateText(prompt, t)) return { template: picked, edited: false };
  return { template: null, edited: true, basedOn: picked };
}

/** a try as the reading rules see it: its id (and tile key), its stamp's template or basedOn, edited, its prompt */
export type TemplateTryLike = { id?: string; key?: string; template: TemplateRef | null; basedOn?: TemplateRef | null; edited?: boolean; prompt?: string | null };

/** how a try stands toward the template it was written from: null = none (or removed from it by hand); `counts` = it is
 *  that template's try; false = written from it but edited (hidden unless "Show edited"). A template in `list`: its
 *  text decides (stampCounts); not in it (deleted, or not read yet): counts unless the stamp says edited / basedOn. Pure. */
export function templateStanding(t: TemplateTryLike, list: readonly TemplateTexts[] | null | undefined): { ref: TemplateRef; counts: boolean } | null {
  const ref = t.template ?? t.basedOn ?? null;
  if (!ref) return null;
  const tpl = list?.find((x) => x.id === ref.id) ?? null;
  if (tpl && t.id !== undefined && isOut(tpl, t.id, t.key)) return null;
  return { ref, counts: stampCounts(t, tpl ?? undefined) };
}

/** whether a stamped try counts for its template. `tpl` = that template as read; null = gone (Use again: no template);
 *  undefined = not read (the stamp decides). TPR1b: with the template read and the prompt known, the TEXT decides — an
 *  old stamp's `edited` is judged again by today's comparison (before TPR1, Generate marked a try edited for an extra
 *  line break or space alone); today's stamps never carry a template and edited together. Pure. */
export function stampCounts(s: { template: TemplateRef | null; edited?: boolean; prompt?: string | null }, tpl: Pick<TemplateTexts, "prompt" | "prompts"> | null | undefined): boolean {
  if (!s.template || tpl === null) return false;
  if (tpl && typeof s.prompt === "string" && s.prompt.trim()) return isTemplateText(s.prompt, tpl);
  return !s.edited;
}

/** the template a try is listed under (the strip's filter, the counts): its template when it counts — with
 *  `showEdited`, also when it was written from it but edited; else null (No template). Pure. */
export function templateGroupOf(t: TemplateTryLike, list: readonly TemplateTexts[] | null | undefined, showEdited = false): TemplateRef | null {
  const s = templateStanding(t, list);
  return s && (s.counts || showEdited) ? s.ref : null;
}

/** per template id: how many tries were written from it but do not count (edited) — the "Show edited" toggles. Pure. */
export function editedByTemplate(tries: readonly TemplateTryLike[], list: readonly TemplateTexts[] | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of tries) {
    const s = templateStanding(t, list);
    if (s && !s.counts) out[s.ref.id] = (out[s.ref.id] ?? 0) + 1;
  }
  return out;
}
