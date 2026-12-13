// Studio sessions (SS1, 2026-12-02 — the owner: "a clean slate whenever you start to work … like chats in an LLM
// chatbot, you can delete them anytime and it won't do anything"): a session groups the tries of one Studio (Image or
// Video) so the strip shows only that session's. Purely organisation: a try is a run stamped params.studio.session
// (the session's id), or a browser try (Keyframe, Draw) carrying `session`; deleting a session removes the grouping
// only — every run and picture stays in History / All generations. The first session of a Studio is `earlier`: it
// also holds the tries made before sessions (no stamp). Kept server-side in workflow_presets (lib/studio/sessions.ts).
// Pure, plus the one piece of browser state: the open session, set by the Studio page while it is on screen, read
// where a Studio run is sent (`withSession`) or a browser try is made (`openSession`).
// SR2 (2026-12-06, Adam): Select › "Remove from session" takes picked tries out of a session — kept as the session's
// `out` list (tile keys: a run's id, a browser try's id, or one take `<run>#<take>` of a Character swap / Describe run);
// organisation only, like Clear: the runs and pictures stay in History and All generations.
// SM1 (2026-12-12, Bartolic): a session keeps who made it (`by`, the PERSON — not the team account: Adam's agent and
// everyone else make theirs on the same account). Sessions ⋯ › "Only my sessions" shows the ones you made (per browser and
// person; the open one stays in view); a manager deletes only the sessions they made, an owner any (`mayDeleteSession`,
// the server's rule too). A session with no maker recorded (made before SM1, or the Studio's first one) is nobody's: it
// is not under "Only my sessions", and only an owner deletes it.
// SN1 (2026-12-13, Bartolic: "from now on sessions i create are marked as my name session and number"): a new session is
// named after the person who makes it — "Daniel session 3", the lowest number free among their own; a person with no
// name kept → "Session N" as before. Sessions made before keep their names.
// BS1 (2026-12-13, Bartolic: "if I queue a generation and then try to delete that session … we should just not be able to
// delete the session"): a session with a try still queued or running in it (as the strip shows it: cleared or taken-out
// tries don't count; a try waiting for you, paused, doesn't either) cannot be deleted, by anyone — the ⋯ menu's Delete is
// off with "N running", the server refuses the same (409). And one rule for a try whose session is gone (deleted before
// BS1, or a try with no stamp once no first session is left): opened by its link (the running-jobs tray, Open in Studio)
// it joins the session you are in, for good — its stamp is moved there (`holderOf` null → PATCH adopt), not only for that
// visit (his answer 12-13: "it's better if it appears in the current session we're in … consistent").

import type { StudioKind } from "@/lib/studio/play";
import type { TeamRole } from "@/lib/team";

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
  /** SR2: the tries taken out of it by hand (tile keys: a try's id, or `<run>#<take>` for one take); absent = none */
  out?: string[];
  /** SM1: the person who made it (their id); absent = not recorded */
  by?: string;
};
/** what the strip reads: one session's tries (made after `cleared`, when it was cleared; SR2: none of `out`) */
export type SessionFilter = { id: string; earlier: boolean; cleared?: number; mergedIds?: string[]; out?: string[] };

/** SR2: `out` keeps the last 1000 tries removed by hand; one Remove sends at most 500 */
export const SESSION_LIMITS = { count: 60, name: 40, out: 1000, removeAtOnce: 500 } as const;
export const SESSION_WORDS = {
  first: "Session 1",
  named: (n: number) => `Session ${n}`,
  /** SN1: a new session's name, after its maker */
  namedBy: (who: string, n: number) => `${who} session ${n}`,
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
  /** SR2: Select › Remove from session asks first */
  removeAsk: (n: number, name: string) => `Remove ${n === 1 ? "1 try" : `${n} tries`} from “${name}”?`,
  removeLine: "Only the grouping changes. They stay in History and All generations.",
  removed: "Removed from session",
  removedLine: "They stay in History and All generations.",
  /** SM1: the ⋯ menu's filter, and why a manager's Delete is off */
  mine: "Only my sessions",
  noneMine: "You have not made a session yet",
  /** BS1: the tag beside ⋯ while "Only my sessions" is on — its title */
  mineOn: "Only the sessions you made are shown. Turn it off in ⋯",
  notYours: "Only an owner can delete a session someone else made",
  /** BS1: why Delete is off while tries in it are still queued or running (the menu's tag, its title, the refusal) */
  busyTag: (n: number) => `${n} running`,
  busy: (n: number) => (n === 1 ? "A try in it is still running. Delete it once it finishes." : `${n} tries in it are still running. Delete it once they finish.`),
} as const;
/** BS1: the run states that keep a session from being deleted (paused waits for you: it does not) */
export const SESSION_BUSY_STATES = ["queued", "running"] as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isSessionId = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

/** a run's params.studio.session, else null. Pure. */
export const sessionOfStamp = (studio: unknown): string | null => {
  const s = studio && typeof studio === "object" ? (studio as { session?: unknown }).session : null;
  return isSessionId(s) ? s.toLowerCase() : null;
};
/** SR2: whether a try (its id) or one take of it (its tile key, `<run>#<take>`) was taken out of the session by hand. Pure. */
export const isOut = (f: { out?: readonly string[] } | null | undefined, id: string, key?: string): boolean =>
  !!f?.out?.length && (f.out.includes(id) || (key !== undefined && f.out.includes(key)));
/** whether a try belongs in the session shown: its session (none = from before sessions: the first one), made after the
 *  session was last cleared (CL1), not taken out by hand (SR2: when its id is given). Pure. */
export const inSession = (t: { id?: string; session?: string | null; at: number }, f: SessionFilter): boolean =>
  (t.session ? t.session === f.id || !!f.mergedIds?.includes(t.session) : f.earlier) && (f.cleared === undefined || t.at > f.cleared) && !(t.id !== undefined && isOut(f, t.id));

/** the open session as the page shows it (useSessions' rule): the kept id when it is listed, else the newest; none
 *  listed → null. Pure. */
export const openOf = <S extends { id: string }>(list: readonly S[], kept: unknown): S | null =>
  (typeof kept === "string" ? list.find((s) => s.id === kept) : undefined) ?? list.at(-1) ?? null;
/** what the strip reads for a session (its `out` too: applied after the read). Pure. */
export const filterOfSession = (open: StudioSession): SessionFilter => ({
  id: open.id,
  earlier: open.earlier,
  cleared: open.cleared,
  ...(open.mergedIds?.length ? { mergedIds: open.mergedIds } : {}),
  ...(open.out?.length ? { out: open.out } : {}),
});

/** OP9 A1 (his answer, 12-08: "switch to the try's own session"): the session a try opened by its link (?open=) is
 *  shown in — the one that holds it (its stamp's session, or one that folded that id in: US1's mergedIds); a try with no
 *  stamp (made before sessions) → the first session (the open one when it is a first session); a stamp no session holds
 *  (that session was deleted, or it is another Studio's: an image / video scope) → the open session (useSessions' rule:
 *  the kept id, else the newest). null = no sessions to pick from (unread: the strip shows every try). A cleared session
 *  or a try taken out of it still switches: the try shows there for this visit (`visit`, shownInSession). Pure. */
export function sessionOfOpened(stamp: string | null | undefined, list: readonly StudioSession[] | null, openId: string | null): string | null {
  if (!list?.length) return null;
  const open = list.find((s) => s.id === openId) ?? list.at(-1)!;
  return (holderOf(stamp, list, open.id) ?? open).id;
}
/** the session that holds a try: its stamp's (or the one that folded that id in, US1); no stamp (made before sessions) →
 *  a first session (the open one when it is one). null = no session holds it (its session was deleted, or it is another
 *  scope's) — BS1: opened by its link, such a try joins the session you are in (StudioPlay: PATCH adopt). Pure. */
export function holderOf<S extends Pick<StudioSession, "id" | "earlier" | "mergedIds">>(stamp: string | null | undefined, list: readonly S[], openId?: string | null): S | null {
  const id = stamp ? stamp.toLowerCase() : null;
  if (id) return list.find((s) => s.id.toLowerCase() === id || !!s.mergedIds?.some((m) => m.toLowerCase() === id)) ?? null;
  return list.find((s) => s.earlier && s.id === openId) ?? list.find((s) => s.earlier) ?? null;
}
/** BS1: a run as the busy check reads it (its stamp's session, made at, page) */
export type BusyRun = { id: string; at: number; session: string | null; page: string | null };
/** BS1: how many of these queued / running runs the sessions show (the strip's rule: their stamp's session or a folded
 *  id, no stamp = a first session's when it is a Studio try of the strip — no page, or a tool's; made after a Clear; not
 *  taken out by hand). Pure. */
export const busyCount = (runs: readonly BusyRun[], sessions: readonly StudioSession[]): number =>
  runs.filter((r) => (r.session || r.page === null || r.page === "helper") && sessions.some((s) => inSession({ id: r.id, session: r.session, at: r.at }, filterOfSession(s)))).length;
/** OP9 A1: a try opened by its link (?open=) — when it was opened, and which of its tile keys (its id, `<run>#<take>`)
 *  were already taken out of the session it was opened into. Only what was cleared or taken out BEFORE the open is
 *  overlooked for it; a Clear or a Remove pressed after treats it like any other try. */
export type Visit = { at: number; out: string[] };
/** the visit of a try opened now into a session (its keys already in that session's `out`). Pure. */
export const visitOf = (id: string, session: { out?: readonly string[] } | null | undefined, now: number): Visit => ({
  at: now,
  out: (session?.out ?? []).filter((k) => k === id || k.startsWith(`${id}#`)),
});
/** a Remove pressed after the open ends the exemption for the keys it names (they were out before the open and are
 *  taken out again: out they go). Pure. */
export const unvisited = (v: Visit, keys: readonly string[]): Visit => {
  const out = v.out.filter((k) => !keys.includes(k));
  return out.length === v.out.length ? v : { ...v, out };
};
/** a try as the strip shows it in a session: a try opened by its link (`visit`) in the session it was opened into, made
 *  before a Clear pressed before the open or not (he asked for it); any other by `inSession`. Pure. */
export const shownInSession = (t: { id?: string; session?: string | null; at: number; visit?: Visit }, f: SessionFilter): boolean =>
  t.visit ? t.session === f.id && (f.cleared === undefined || t.at > f.cleared || f.cleared < t.visit.at) : inSession(t, f);
/** SR2 as the strip applies it: a tile taken out by hand is left out — but not for the try opened by its link, by a key
 *  that was out already at the open (`visit.out`). Pure. */
export const outOfStrip = (f: { out?: readonly string[] } | null | undefined, t: { id: string; key?: string; visit?: Visit }): boolean => {
  const out = f?.out;
  if (!out?.length) return false;
  return [t.id, t.key].some((k) => k !== undefined && out.includes(k) && !t.visit?.out.includes(k));
};

const TRY_KEY_RE = /^[A-Za-z0-9:_.#-]{1,100}$/;
/** SR2: the try keys a Remove sends, as kept — strings of the strip's key shape, deduped, at most `removeAtOnce`; anything
 *  else (not an array, a bad key, empty, too many) → null (refused). Pure. */
export function cleanTryKeys(v: unknown): string[] | null {
  if (!Array.isArray(v) || !v.length || v.length > SESSION_LIMITS.removeAtOnce) return null;
  if (!v.every((k) => typeof k === "string" && TRY_KEY_RE.test(k))) return null;
  return [...new Set(v as string[])];
}
/** SR2: a session's `out` with more keys added — deduped, the newest last, capped at `SESSION_LIMITS.out` (the oldest go
 *  first). Pure. */
export function withOut(was: readonly string[] | undefined, add: readonly string[]): string[] {
  const keep = (was ?? []).filter((k) => !add.includes(k));
  return [...new Set([...keep, ...add])].slice(-SESSION_LIMITS.out);
}
/** SR2: a stored `out` as read (strings of the key shape only), else undefined. Pure. */
export const readOut = (v: unknown): string[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const out = v.filter((k): k is string => typeof k === "string" && TRY_KEY_RE.test(k));
  return out.length ? out.slice(-SESSION_LIMITS.out) : undefined;
};

/** SN1: the person's name as a session name starts — one line, its first letter capital ("daniel" → "Daniel"), capped so
 *  " session NN" still fits the name's cap; none → null. Pure. */
export function sessionMakerWord(name: unknown): string | null {
  const s = typeof name === "string" ? name.trim().replace(/\s+/g, " ").slice(0, SESSION_LIMITS.name - 12).trim() : "";
  return s ? s[0].toUpperCase() + s.slice(1) : null;
}
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** the next default name: the lowest number not in use (the owner, 12-02: "the least possible number") — SN1: after its
 *  maker, "Daniel session N" among their own; no maker name → "Session N". Pure. */
export function nextSessionName(list: readonly { name: string }[], maker?: string | null): string {
  const who = sessionMakerWord(maker);
  const re = who ? new RegExp(`^${escapeRe(who)} session (\\d+)$`, "i") : /^Session (\d+)$/;
  const used = new Set(list.map((s) => Number(re.exec(s.name.trim())?.[1] ?? 0)));
  let n = 1;
  while (used.has(n)) n++;
  return who ? SESSION_WORDS.namedBy(who, n) : SESSION_WORDS.named(n);
}
/** the tabs' order: "Session N" by its number, then the renamed ones as made (SS1g: with the lowest free number reused,
 *  the made order read "Session 2, Session 1, Session 4"). Pure. */
export function sessionOrder<S extends { name: string; at: number }>(list: readonly S[]): S[] {
  const no = (s: S) => Number(/^Session (\d+)$/.exec(s.name.trim())?.[1] ?? Infinity);
  return [...list].sort((a, b) => no(a) - no(b) || a.at - b.at);
}
/** SM1: whether this person may delete the session — an owner any, a manager only the ones they made (a session with no
 *  maker recorded: owners only). The last session staying is the page's rule, not this one. Pure. */
export const mayDeleteSession = (s: { by?: string }, who: { id: string; role: TeamRole }): boolean =>
  who.role === "owner" || (!!s.by && !!who.id && s.by === who.id.toLowerCase());
/** SM1: the chips "Only my sessions" leaves — the ones this person made, and the open one (a try opened by its link
 *  switches to its own session, whoever made it). `on` off, or none of theirs → every session. Pure. */
export function shownSessions<S extends { id: string; by?: string }>(list: readonly S[], me: string, on: boolean, openId: string | null): S[] {
  const id = me.toLowerCase();
  if (!on || !list.some((s) => s.by === id)) return [...list];
  return list.filter((s) => s.by === id || s.id === openId);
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
