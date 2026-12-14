// The Studio strip's read (moved out of components/studio/play/useStudioRuns.ts for OP9 A2, 2026-12-08, so the server's
// open read — lib/studio/openRead.ts, /api/studio/open — runs the very same query and mapping as the browser). The
// browser reads under row security; the server passes `account` and every query is scoped to it (`user_id`).
// The history of the rules is in useStudioRuns.ts' header (BK1, CB2, SS1, CL1, SR2, TPR1).

import type { SupabaseClient } from "@supabase/supabase-js";
import { originalOfStamp } from "@/lib/edit/edit";
import { readStudioStamp, readTemplateRef, type StudioTemplateRef } from "@/lib/studio/play";
import { CHARACTER_SWAP, isCarouselEngine, isCharacterSwap, readSwapStamp } from "@/lib/studio/characterSwap";
import { isCharacterSwapVideo } from "@/lib/characterSwap/video";
import { toolId, toolOfStamp, type ToolKey } from "@/lib/studio/tools";
import { sessionOfStamp, type SessionFilter, type Visit } from "@/lib/studio/session";
import { missingColumn } from "@/lib/team";
import { remakeOf } from "@/lib/studio/carouselSteps";
import { isDescribeEngine } from "@/lib/studio/describeEngine";
import { isKrea2Engine } from "@/lib/studio/krea2Engine";
import { resumeOfStamp } from "@/lib/studio/voiceResume";

/** `template` = the prompt template the try was written from (its stamp), else null; `original` = the picture an Edit
 *  try started from (its stamp), else null; `takes` = a Character swap press's tries (one run, one try per take — CSW1); `session` = the Studio session it was made in (SS1; none = from before sessions) */
export type StudioTry = { id: string; at: number; model: string; template: StudioTemplateRef | null; basedOn?: StudioTemplateRef | null; edited?: boolean; original: string | null; takes?: number; tool?: ToolKey; session?: string | null; by?: string; prompt?: string; characterId?: string | null; refs?: string[]; visit?: Visit; used?: TryUsed; resumeOf?: string };
/* VE8: `resumeOf` = the failed Dubbing + Lip-sync try whose dub this one took (its stamp's, lib/studio/voiceResume.ts) */
/* OP9 A1: `visit` = a try opened by its link (?open=), put in the session it was opened into (lib/studio/session.ts
 * sessionOfOpened) and shown there for this visit, made before a clear or taken out by hand BEFORE the open or not */
/* RD1b: `refs` = the stamp's reference pictures (its picture urls, no video) — Save to Library's guess of whose Raw the
 * try was made from (libraryModel.rawOwnerOf) */
/* SV5: `prompt` / `characterId` = the stamp's (params.studio), when it holds them — the Save to Library's detection
 * (lib/studio/outfitExtraction.ts) and her default there; absent on tools' tries and old runs */
/** a try as a press adds it (its time stamped on add when left out) */
export type NewTry = Omit<StudioTry, "at"> & { at?: number };
export type TriesPage = "studio" | "edit";
export const STRIP_LIMIT = 40;

type Params = { model?: unknown; studio?: { model?: unknown; template?: unknown; basedOn?: unknown; edited?: unknown; session?: unknown; prompt?: unknown; characterId?: unknown } } | null;
/** SS1e: `started_by` = the team's person who started it (absent: not recorded, or a database without the column) */
export type StripRow = { id: string; created_at: string; params: Params; started_by?: string | null; inputs?: unknown };
type Row = StripRow;

/** OP9 (2026-12-08): what the Studio's "Used" panel and the Lightbox's Made from / Info read of a try — the run view's
 *  `studio` (= params.studio) and `inputs` — kept from the strip row, so the try on show needs no run-view request. A
 *  run's stamp and inputs never change after it is made, so this is never read again. `studio` is the stamp less its
 *  prompt when the try's `prompt` holds it (`prompt: true`; the prompts are most of the strip's bytes), else whole. */
export type TryUsed = { studio: Record<string, unknown>; prompt?: true; inputs: unknown };
const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** a row's TryUsed (none without a stamp object). Pure. */
export function usedOfRow(params: Params, inputs: unknown, tryPrompt: string | undefined): TryUsed | undefined {
  const st = params?.studio;
  if (!isRec(st)) return undefined;
  if (tryPrompt !== undefined && st.prompt === tryPrompt) {
    const { prompt: _p, ...rest } = st;
    void _p;
    return { studio: rest, prompt: true, inputs: inputs ?? null };
  }
  return { studio: st, inputs: inputs ?? null };
}
/** the run view's { studio, inputs } of a try the strip read, else null (read it: getRun). Pure. */
export function usedViewOf(t: Pick<StudioTry, "used" | "prompt">): { studio: Record<string, unknown>; inputs: unknown } | null {
  const u = t.used;
  if (!u) return null;
  return { studio: u.prompt && t.prompt !== undefined ? { ...u.studio, prompt: t.prompt } : u.studio, inputs: u.inputs };
}

/** a run as a try of the strip: its stamp's model (a tool's id), template, original, takes. Pure. */
export function tryOfRun(id: string, createdAt: string, params: Params): StudioTry {
  const at = Date.parse(createdAt) || Date.now();
  const m = params?.studio?.model ?? params?.model;
  const swap = readSwapStamp(params?.studio);
  const tool = toolOfStamp(params?.studio);
  const session = sessionOfStamp(params?.studio);
  if (tool) return { id, at, model: toolId(tool), template: null, original: null, tool, session };
  // CB2: the swap part decides — a CB1 run ("custom:carousel" + swap) is a Character swap try
  const model = typeof m === "string" ? (swap && isCarouselEngine(m) ? CHARACTER_SWAP : m) : "";
  const prompt = params?.studio?.prompt;
  const her = params?.studio?.characterId;
  const template = readTemplateRef(params?.studio?.template);
  const basedOn = readTemplateRef(params?.studio?.basedOn);
  const refs = stampRefsOf(readStudioStamp(params?.studio)?.pictures);
  const resumeOf = resumeOfStamp(params?.studio);
  return {
    id,
    at,
    model,
    template,
    original: originalOfStamp(params?.studio),
    session,
    ...(basedOn ? { basedOn } : {}),
    ...((template || basedOn) && params?.studio?.edited === true ? { edited: true } : {}),
    ...(swap ? { takes: swap.tries } : {}),
    ...(typeof prompt === "string" && prompt ? { prompt } : {}),
    ...(typeof her === "string" && her ? { characterId: her } : {}),
    ...(refs.length ? { refs } : {}),
    ...(resumeOf ? { resumeOf } : {}),
  };
}

/** RD1b: a stamp's reference pictures — its pictures' urls, videos left out, deduped in order. Pure. */
export const stampRefsOf = (pics: readonly { url: string; kind: string }[] | null | undefined): string[] => [...new Set((pics ?? []).filter((p) => p.kind === "image").map((p) => p.url))];

/** the rows read as the strip's tries — CB5a: a Carousel slide or grid made again (its stamp's `carousel.of`) is part of
 *  its run's try, never a try of its own (its page stamp keeps it out of the read; left out here too). Pure. */
export const triesOfRows = (rows: readonly Row[]): StudioTry[] =>
  rows
    .filter((r) => !remakeOf(r.params?.studio))
    .map((r) => {
      const t = tryOfRun(r.id, r.created_at, r.params);
      // OP9: the row's stamp + inputs (only when the read selected inputs: a row without the key is an older read's)
      const used = "inputs" in r ? usedOfRow(r.params, r.inputs, t.prompt) : undefined;
      return { ...t, ...(r.started_by ? { by: r.started_by } : {}), ...(used ? { used } : {}) };
    });

const SESSION_PATH = "params->studio->>session";
/** the PostgREST filter for one session's runs (the first session: + the unstamped ones; US1: + any merged earlier ids). Pure. */
const sessionClause = (s: SessionFilter) => {
  const eqs = [s.id, ...(s.mergedIds ?? [])].map((id) => `${SESSION_PATH}.eq.${id}`);
  if (s.earlier) eqs.unshift(`${SESSION_PATH}.is.null`);
  return eqs.length > 1 ? `or(${eqs.join(",")})` : eqs[0];
};

/** a page of tries, newest first; `before` = the created_at the page starts under (null = the newest); `session` null = every session's */
/** false once the database answered that started_by is not there (the page's life) */
let byCol = true;
export type StripPage = { tries: StudioTry[]; oldest: string | null; full: boolean };
/* `account`: the server's read (service role) — scoped to that account here; the browser leaves it out (row security) */
export async function selectTries(db: SupabaseClient, page: TriesPage, before: string | null, session: SessionFilter | null, account?: string): Promise<StripPage> {
  let q = db
    .from("workflow_runs")
    .select(byCol ? "id, created_at, params, inputs, started_by" : "id, created_at, params, inputs")
    .eq("params->>source", "studio")
    .not("params->studio", "is", null)
    .is("parent_run_id", null);
  if (account) q = q.eq("user_id", account);
  if (before) q = q.lt("created_at", before);
  // CL1: a cleared session shows only what was made after (every state: failed, cancelled, running alike)
  if (session?.cleared !== undefined) q = q.gt("created_at", new Date(session.cleared).toISOString());
  // CSW3: the tools' runs (this morning's helper stamp, page "helper") are tries of the Studio too
  const pages = page === "edit" ? ["params->studio->>page.eq.edit"] : ["params->studio->>page.is.null", "params->studio->>page.eq.helper"];
  const { data, error } = await q
    .or(session ? pages.map((p) => `and(${p},${sessionClause(session)})`).join(",") : pages.join(","))
    .order("created_at", { ascending: false })
    .limit(STRIP_LIMIT);
  if (error && byCol && missingColumn(error, "started_by")) {
    byCol = false;
    return selectTries(db, page, before, session, account);
  }
  if (error) throw new Error(error.message);
  return stripPageOfRows((data ?? []) as unknown as Row[]);
}

/** a strip read's rows (newest first, at most STRIP_LIMIT) → its page. Pure: selectTries and the open's one call (OP9 (i)). */
export const stripPageOfRows = (rows: readonly Row[]): StripPage => ({ tries: triesOfRows(rows), oldest: rows.at(-1)?.created_at ?? null, full: rows.length === STRIP_LIMIT });

/** the strip read's key: a page of one session's filter (its out list is applied after the read, so not in it). Pure. */
export const stripKeyOf = (page: TriesPage, f: SessionFilter | null): string => `${page}:${f?.id ?? "all"}:${f?.mergedIds?.join(",") ?? ""}:${f?.cleared ?? ""}`;

/** the tries whose picture or video useTries reads from their run's row: every model try — not the custom engines'
 *  (read from their run's steps) nor the tools'. Pure. */
export const plainTryIds = (tries: readonly StudioTry[]): string[] =>
  tries.filter((t) => !isCharacterSwap(t.model) && !isDescribeEngine(t.model) && !isKrea2Engine(t.model) && !isCharacterSwapVideo(t.model) && !isCarouselEngine(t.model) && !t.tool).map((t) => t.id);
