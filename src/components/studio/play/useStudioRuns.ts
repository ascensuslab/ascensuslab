"use client";

// A page's tries: the user's runs the Studio page or the Edit page started (workflow_runs with params.source "studio"
// and params.studio set — the old Studio's runs have no params.studio; the Edit page's stamp says page "edit"), the
// newest first, plus the ones sent on this visit before their row is read. Each try's picture or video comes from useTries (Blueprints' reader: the run's row).
// BK1 (2026-12-01, the owner asked whether he can always come back to an unfinished try; a bulk press fills the first
// page fast): the strip pages further back — `older()` reads the next LIMIT runs before the oldest read (a keyset on
// created_at, the same query), `more` = there may be older ones; a run opened by its id (?open=) is put in the strip
// (`open`) even when it is older than what was read, so its step view and buttons show.
// CB2 (2026-12-01): a Carousel try is one builtin:carousel run (params.studio.model "custom:carousel", no swap part); a
// CB1 run (the same model WITH a swap stamp: one Character swap per slide) reads as the Character swap try it is.
// SS1 (2026-12-02): one session's tries — the runs stamped with it (the first session: + the ones from before sessions);
// a try sent on this visit belongs to the session open when it was sent; nothing is read until the sessions are.
// CL1 (2026-12-04): a cleared session reads only the runs made after its clear, whatever their state.
// SR2 (2026-12-06): a try taken out of the session by hand (its `out`) is left out here, at once (no new read); one take
// of a Character swap run taken out is left out where the strip makes its tiles (StudioPlay).
// TPR1 (2026-12-06): a try also carries its stamp's `edited` and `basedOn` (and its prompt) — the template reading rules
// (lib/studio/templatePrompts.ts) count it for its template only when it was not edited from it.

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { originalOfStamp } from "@/lib/edit/edit";
import { readStudioStamp, readTemplateRef, type StudioTemplateRef } from "@/lib/studio/play";
import { CHARACTER_SWAP, isCarouselEngine, readSwapStamp } from "@/lib/studio/characterSwap";
import { toolId, toolOfStamp, type ToolKey } from "@/lib/studio/tools";
import { outOfStrip, sessionOfStamp, shownInSession, unvisited, type SessionFilter, type Visit } from "@/lib/studio/session";
import { missingColumn } from "@/lib/team";
import { remakeOf } from "@/lib/studio/carouselSteps";

/** `template` = the prompt template the try was written from (its stamp), else null; `original` = the picture an Edit
 *  try started from (its stamp), else null; `takes` = a Character swap press's tries (one run, one try per take — CSW1); `session` = the Studio session it was made in (SS1; none = from before sessions) */
export type StudioTry = { id: string; at: number; model: string; template: StudioTemplateRef | null; basedOn?: StudioTemplateRef | null; edited?: boolean; original: string | null; takes?: number; tool?: ToolKey; session?: string | null; by?: string; prompt?: string; characterId?: string | null; refs?: string[]; visit?: Visit };
/* OP9 A1: `visit` = a try opened by its link (?open=), put in the session it was opened into (lib/studio/session.ts
 * sessionOfOpened) and shown there for this visit, made before a Clear or taken out by hand BEFORE the open or not */
/* RD1b: `refs` = the stamp's reference pictures (its picture urls, no video) — Save to Library's guess of whose Raw the
 * try was made from (libraryModel.rawOwnerOf) */
/* SV5: `prompt` / `characterId` = the stamp's (params.studio), when it holds them — the Save to Library's detection
 * (lib/studio/outfitExtraction.ts) and her default there; absent on tools' tries and old runs */
/** a try as a press adds it (its time stamped on add when left out) */
export type NewTry = Omit<StudioTry, "at"> & { at?: number };
export type TriesPage = "studio" | "edit";
const LIMIT = 40;

type Params = { model?: unknown; studio?: { model?: unknown; template?: unknown; basedOn?: unknown; edited?: unknown; session?: unknown; prompt?: unknown; characterId?: unknown } } | null;
/** SS1e: `started_by` = the team's person who started it (absent: not recorded, or a database without the column) */
type Row = { id: string; created_at: string; params: Params; started_by?: string | null };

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
  };
}

/** RD1b: a stamp's reference pictures — its pictures' urls, videos left out, deduped in order. Pure. */
export const stampRefsOf = (pics: readonly { url: string; kind: string }[] | null | undefined): string[] => [...new Set((pics ?? []).filter((p) => p.kind === "image").map((p) => p.url))];

/** the rows read as the strip's tries — CB5a: a Carousel slide or grid made again (its stamp's `carousel.of`) is part of
 *  its run's try, never a try of its own (its page stamp keeps it out of the read; left out here too). Pure. */
export const triesOfRows = (rows: readonly Row[]): StudioTry[] => rows.filter((r) => !remakeOf(r.params?.studio)).map((r) => (r.started_by ? { ...tryOfRun(r.id, r.created_at, r.params), by: r.started_by } : tryOfRun(r.id, r.created_at, r.params)));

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
async function selectTries(page: TriesPage, before: string | null, session: SessionFilter | null): Promise<{ tries: StudioTry[]; oldest: string | null; full: boolean }> {
  let q = createClient()
    .from("workflow_runs")
    .select(byCol ? "id, created_at, params, started_by" : "id, created_at, params")
    .eq("params->>source", "studio")
    .not("params->studio", "is", null)
    .is("parent_run_id", null);
  if (before) q = q.lt("created_at", before);
  // CL1: a cleared session shows only what was made after (every state: failed, cancelled, running alike)
  if (session?.cleared !== undefined) q = q.gt("created_at", new Date(session.cleared).toISOString());
  // CSW3: the tools' runs (this morning's helper stamp, page "helper") are tries of the Studio too
  const pages = page === "edit" ? ["params->studio->>page.eq.edit"] : ["params->studio->>page.is.null", "params->studio->>page.eq.helper"];
  const { data, error } = await q
    .or(session ? pages.map((p) => `and(${p},${sessionClause(session)})`).join(",") : pages.join(","))
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (error && byCol && missingColumn(error, "started_by")) {
    byCol = false;
    return selectTries(page, before, session);
  }
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];
  return { tries: triesOfRows(rows), oldest: rows.at(-1)?.created_at ?? null, full: rows.length === LIMIT };
}

/** `session`: the session's tries; null = every try (the sessions were not read); "waiting" = nothing read yet */
/** `actor` = the signed-in person: a try sent on this visit is theirs (SS1e) */
export function useStudioRuns(page: TriesPage, session: SessionFilter | null | "waiting", actor?: string): {
  tries: StudioTry[];
  loaded: boolean;
  add: (t: NewTry) => void;
  drop: (id: string) => void;
  /** OP9 A1: a Remove pressed after an open — the opened try's keys it names are no longer overlooked */
  unvisit: (keys: readonly string[]) => void;
  /** BK1: older ones may be there (the last page read was full) */
  more: boolean;
  /** BK1: reading the next page now */
  reading: boolean;
  older: () => void;
} {
  const [local, setLocal] = useState<StudioTry[]>([]);
  /** what was read, for the session it was read for (a switch shows nothing until its own are read) */
  const [got, setGot] = useState<{ key: string; tries: StudioTry[]; oldest: string | null; full: boolean } | null>(null);
  const [reading, setReading] = useState(false);
  const waiting = session === "waiting";
  const filter = waiting ? null : session;
  const sid = filter?.id ?? null;
  const earlier = filter?.earlier ?? false;
  const cleared = filter?.cleared;
  const mergedKey = filter?.mergedIds?.join(",") ?? "";
  const mergedIds = useMemo(() => (mergedKey ? mergedKey.split(",") : undefined), [mergedKey]);
  const key = waiting ? null : `${page}:${sid ?? "all"}:${mergedKey}:${cleared ?? ""}`;
  const mineGot = got && got.key === key ? got : null;
  const read = useMemo(() => mineGot?.tries ?? [], [mineGot]);
  const loaded = !!mineGot;
  useEffect(() => {
    if (!key) return;
    let live = true;
    selectTries(page, null, sid ? { id: sid, earlier, cleared, mergedIds } : null)
      .then((p) => live && setGot({ key, ...p }))
      .catch(() => live && setGot({ key, tries: [], oldest: null, full: false }));
    return () => {
      live = false;
    };
  }, [key, page, sid, earlier, cleared, mergedIds]);
  const older = useCallback(() => {
    if (reading || !key || !mineGot?.full || !mineGot.oldest) return;
    const from = mineGot.oldest;
    setReading(true);
    selectTries(page, from, sid ? { id: sid, earlier, cleared, mergedIds } : null)
      .then((p) => setGot((g) => (g && g.key === key ? { key, tries: [...g.tries, ...p.tries], oldest: p.oldest ?? from, full: p.full } : g)))
      .catch(() => {})
      .finally(() => setReading(false));
  }, [page, reading, key, mineGot, sid, earlier, cleared, mergedIds]);
  /** a try sent now belongs to the session open (a run opened by its id is shown in it for this visit); `at` = now
   *  unless given (stamped here, at the press, never during render) */
  const add = useCallback((t: NewTry) => {
    const at = t.at ?? Date.now();
    setLocal((l) => [{ ...t, at, session: t.session ?? sid, ...(actor && !t.by ? { by: actor } : {}) }, ...l]);
  }, [sid, actor]);
  /** a press the server refused made no run: its try goes (it would wait as "generating" forever) */
  const drop = useCallback((id: string) => setLocal((l) => l.filter((t) => t.id !== id)), []);
  const unvisit = useCallback((keys: readonly string[]) => setLocal((l) => l.map((t) => (t.visit ? { ...t, visit: unvisited(t.visit, keys) } : t))), []);
  const tries = useMemo(() => {
    const seen = new Set<string>();
    const mine = filter ? local.filter((t) => shownInSession(t, filter)) : local;
    return [...mine, ...read].filter((t) => (seen.has(t.id) || outOfStrip(filter, t) ? false : (seen.add(t.id), true))).sort((a, b) => b.at - a.at);
  }, [local, read, filter]);
  return { tries, loaded, add, drop, unvisit, more: !!mineGot?.full, reading, older };
}
