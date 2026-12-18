// TT1 (2026-12-15, the owner: videos made with some templates no longer showed under them — "0 tries", "Nothing made with
// it yet"). The Templates page read only the account's newest 1,000 Studio runs and matched those to the templates, so
// past 1,000 runs every older try fell out of every template (and out of the list's counts). Now the server reads what
// the templates need, whatever its age (lib/studio/templateTriesServer.ts, GET /api/studio/template-tries):
//   · every run stamped with a template (`template` or `basedOn`), and
//   · the runs with no template whose prompt is a saved template's text word for word (templateTries' `same` rule):
//     LIKE on the prompt's first characters finds the candidates; templateTries itself keeps them (no second copy).
// Only light columns (no pictures, no settings); each distinct prompt goes once in the answer. The page runs the same
// reading rules as before on what it gets (templateTries / templateStanding: edited, removed by hand, same prompt).
// Pure — shared by the route, the page and scripts/template-tries-golden.mts.

import { readTemplateRef, templateTries, type StudioTemplate, type StudioTemplateRef } from "./play";

/** a Studio try as the Templates page reads it: what the reading rules need and what its tile says (no pictures: the
 *  page reads those for the tries it shows) */
export type TemplateRun = { id: string; at: number; model: string; template: StudioTemplateRef | null; basedOn: StudioTemplateRef | null; prompt: string; edited: boolean };

/** the route's answer: each distinct prompt once; a run names its prompt by its index (`p`) */
export type TemplateRunsAnswer = { prompts: string[]; runs: (Omit<TemplateRun, "prompt"> & { p: number })[] };

/** the columns read: the stamp's parts the rules and the tile need, nothing else */
export const TEMPLATE_RUN_COLS = "id, created_at, model:params->studio->model, template:params->studio->template, basedOn:params->studio->basedOn, edited:params->studio->edited, prompt:params->studio->prompt";
export type TemplateRunRow = { id: string; created_at: string; model: unknown; template: unknown; basedOn: unknown; edited: unknown; prompt: unknown };

/** the runs stamped with a template (picked, or written from it) — one PostgREST `or` */
export const STAMPED_FILTER = "params->studio->template->>id.not.is.null,params->studio->basedOn->>id.not.is.null";

/** how many of a prompt's first characters the LIKE compares (the rest is compared word for word by templateTries) */
export const SAME_PREFIX = 60;
/** an `or` filter's longest text once in the address (encoded) — several reads past it */
export const SAME_FILTER_MAX = 4000;

/** a row read back as the page has always read it (TemplatesPage's readStudioRuns before TT1). Pure. */
export function runOfRow(r: TemplateRunRow): TemplateRun {
  return {
    id: r.id,
    at: Date.parse(r.created_at) || 0,
    model: typeof r.model === "string" ? r.model : "",
    template: readTemplateRef(r.template),
    basedOn: readTemplateRef(r.basedOn),
    prompt: typeof r.prompt === "string" ? r.prompt : "",
    edited: r.edited === true,
  };
}

/** a LIKE pattern finding the runs whose prompt starts like `prompt` (PostgREST's `*` = `%`): its first SAME_PREFIX
 *  characters, each of `" \ % _ *` turned into `_` (any one character — so the value needs no escaping inside its double
 *  quotes and no LIKE escape), then `*`. Finds a superset: templateTries decides. null = an empty prompt. Pure. */
export function samePattern(prompt: string): string | null {
  if (!prompt.trim()) return null;
  // by code points, so a cut never splits an emoji (a lone half would not go in an address)
  const head = Array.from(prompt).slice(0, SAME_PREFIX).join("");
  return `${head.replace(/["\\%_*]/g, "_")}*`;
}

/** the `or` filters finding the candidates for the `same` rule: one term per distinct template text, as few filters as
 *  fit SAME_FILTER_MAX each. Only the CURRENT text (templateTries' `same` compares it alone). Pure. */
export function sameFilters(templates: readonly Pick<StudioTemplate, "prompt">[]): string[] {
  const terms = [...new Set(templates.map((t) => samePattern(t.prompt)).filter((p): p is string => !!p))].map((p) => `params->studio->>prompt.like."${p}"`);
  const out: string[] = [];
  let cur: string[] = [];
  let size = 0;
  for (const t of terms) {
    const n = encodeURIComponent(t).length + 3;
    if (cur.length && size + n > SAME_FILTER_MAX) {
      out.push(cur.join(","));
      cur = [];
      size = 0;
    }
    cur.push(t);
    size += n;
  }
  if (cur.length) out.push(cur.join(","));
  return out;
}

/** the candidates the LIKE found that the `same` rule takes (templateTries, with nothing removed by hand: the page
 *  applies `out` itself, so a try put back shows again), each once. Pure. */
export function sameKept<R extends TemplateRun>(candidates: readonly R[], templates: readonly StudioTemplate[]): R[] {
  const plain = templates.map((t) => ({ ...t, out: undefined }));
  const hit = new Set(templateTries(candidates, plain).filter((t) => t.same).map((t) => t.id));
  const seen = new Set<string>();
  return candidates.filter((r) => hit.has(r.id) && !seen.has(r.id) && !!seen.add(r.id));
}

/** the stamped runs and the kept candidates, each once, newest first. Pure. */
export function mergeRuns(stamped: readonly TemplateRun[], same: readonly TemplateRun[]): TemplateRun[] {
  const byId = new Map<string, TemplateRun>();
  for (const r of [...stamped, ...same]) if (!byId.has(r.id)) byId.set(r.id, r);
  return [...byId.values()].sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

/** the answer: each distinct prompt once. Pure. */
export function packRuns(runs: readonly TemplateRun[]): TemplateRunsAnswer {
  const prompts: string[] = [];
  const index = new Map<string, number>();
  const out: TemplateRunsAnswer["runs"] = [];
  for (const { prompt, ...r } of runs) {
    let p = index.get(prompt);
    if (p === undefined) {
      p = prompts.length;
      prompts.push(prompt);
      index.set(prompt, p);
    }
    out.push({ ...r, p });
  }
  return { prompts, runs: out };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** the answer read back (the page); anything malformed is left out. Pure. */
export function unpackRuns(v: unknown): TemplateRun[] {
  if (!isObj(v) || !Array.isArray(v.prompts) || !Array.isArray(v.runs)) return [];
  const prompts = v.prompts;
  const out: TemplateRun[] = [];
  for (const r of v.runs) {
    if (!isObj(r) || typeof r.id !== "string") continue;
    const p = typeof r.p === "number" ? prompts[r.p] : undefined;
    out.push({
      id: r.id,
      at: typeof r.at === "number" ? r.at : 0,
      model: typeof r.model === "string" ? r.model : "",
      template: readTemplateRef(r.template),
      basedOn: readTemplateRef(r.basedOn),
      prompt: typeof p === "string" ? p : "",
      edited: r.edited === true,
    });
  }
  return out;
}
