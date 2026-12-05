// Studio sessions (SS1, 2026-12-02 — the owner: "a clean slate whenever you start to work … like chats in an LLM
// chatbot, you can delete them anytime and it won't do anything"): a session groups the tries of one Studio (Image or
// Video) so the strip shows only that session's. Purely organisation: a try is a run stamped params.studio.session
// (the session's id), or a browser try (Keyframe, Draw) carrying `session`; deleting a session removes the grouping
// only — every run and picture stays in History / All generations. The first session of a Studio is `earlier`: it
// also holds the tries made before sessions (no stamp). Kept server-side in workflow_presets (lib/studio/sessions.ts).
// Pure, plus the one piece of browser state: the open session, set by the Studio page while it is on screen, read
// where a Studio run is sent (`withSession`) or a browser try is made (`openSession`).

import type { StudioKind } from "@/lib/studio/play";

export type StudioScope = StudioKind | "all";

export type StudioSession = {
  id: string;
  name: string;
  studio: StudioKind;
  /** the first session: it also holds the tries from before sessions */
  earlier: boolean;
  at: number;
  /** CL1: when its tries were last cleared (ms): every try made by then is out of it, whatever its state; absent = never */
  cleared?: number;
  /** US1: duplicate unrenamed earlier "Session 1" ids folded into this session when viewing unified Studio sessions */
  mergedIds?: string[];
};
/** what the strip reads: one session's tries (made after `cleared`, when it was cleared) */
export type SessionFilter = { id: string; earlier: boolean; cleared?: number; mergedIds?: string[] };

export const SESSION_LIMITS = { count: 60, name: 40 } as const;
export const SESSION_WORDS = {
  first: "Session 1",
  named: (n: number) => `Session ${n}`,
  add: "New session",
  empty: "No tries in this session yet. What you make here lands here.",
  gone: "Session deleted",
  goneDetail: "Only the grouping went. Its tries stay in History and All generations.",
  /** SS3: the ⋯ menu's Delete asks first */
  deleteAsk: (name: string) => `Delete “${name}”?`,
  deleteLine: "Only the grouping goes. Its tries stay in History and All generations.",
  lastStays: "The last session stays",
  /** CL1: the ⋯ menu's Clear asks first */
  clearAsk: (name: string) => `Clear “${name}”?`,
  clearLine: "Every try leaves this session, failed, cancelled or still running too. They stay in History and All generations.",
  cleared: "Session cleared",
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isSessionId = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

/** a run's params.studio.session, else null. Pure. */
export const sessionOfStamp = (studio: unknown): string | null => {
  const s = studio && typeof studio === "object" ? (studio as { session?: unknown }).session : null;
  return isSessionId(s) ? s.toLowerCase() : null;
};
/** whether a try belongs in the session shown: its session (none = from before sessions: the first one), made after the
 *  session was last cleared (CL1). Pure. */
export const inSession = (t: { session?: string | null; at: number }, f: SessionFilter): boolean =>
  (t.session ? t.session === f.id || !!f.mergedIds?.includes(t.session) : f.earlier) && (f.cleared === undefined || t.at > f.cleared);

/** the next default name: the lowest "Session N" not in use (the owner, 12-02: "the least possible number"). Pure. */
export function nextSessionName(list: readonly { name: string }[]): string {
  const used = new Set(list.map((s) => Number(/^Session (\d+)$/.exec(s.name.trim())?.[1] ?? 0)));
  let n = 1;
  while (used.has(n)) n++;
  return SESSION_WORDS.named(n);
}
/** the tabs' order: "Session N" by its number, then the renamed ones as made (SS1g: with the lowest free number reused,
 *  the made order read "Session 2, Session 1, Session 4"). Pure. */
export function sessionOrder<S extends { name: string; at: number }>(list: readonly S[]): S[] {
  const no = (s: S) => Number(/^Session (\d+)$/.exec(s.name.trim())?.[1] ?? Infinity);
  return [...list].sort((a, b) => no(a) - no(b) || a.at - b.at);
}
/** a name as kept: trimmed, capped; empty → null (refused). Pure. */
export const cleanSessionName = (v: unknown): string | null => {
  const s = typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, SESSION_LIMITS.name) : "";
  return s || null;
};

// ── the open session (browser) ──
let open: string | null = null;
/** the Studio page says which session is open (null when it leaves) */
export const setOpenSession = (id: string | null) => {
  open = id;
};
export const openSession = (): string | null => open;
/** a Studio run's body with the open session in its stamp (a body without a stamp is not a Studio try: as it is) */
export function withSession<B extends { studio?: unknown }>(body: B): B {
  const st = body.studio;
  if (!open || !st || typeof st !== "object" || Array.isArray(st)) return body;
  return { ...body, studio: { ...(st as Record<string, unknown>), session: open } };
}
