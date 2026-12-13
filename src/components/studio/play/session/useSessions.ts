"use client";

// A Studio's sessions (SS1; lib/studio/session.ts, /api/studio/sessions; OP9 A2: read through /api/studio/open): read once per visit, the open one kept in
// this browser per account (a session that went → the newest). While the page is on screen the open session is the one
// every Studio run and browser try is stamped with (`setOpenSession`). A write that fails toasts its words.
// SS1d: every change shows at once and saves behind — + makes the tab here (its id, the lowest free name — SN1: after the
// person, "Daniel session 3"), a rename or
// delete of a tab still being saved waits for that save; a save that fails undoes the change on screen and says so.
// SR2: `removeTries` takes picked tries out of a session the same way (at once, saved behind, put back if the save fails).
// SM1: "Only my sessions" (kept in this browser per person) leaves the chips of the sessions this person made, and the open
// one (`shown`); Delete follows mayDeleteSession (a manager: only theirs) — the server refuses the same.
// BS1: the ⋯ menu asks `running` before it offers Delete (a session with a try still queued or running stays; the
// server refuses it too); `adopt` = a try whose session is gone, opened by its link, joins the session you are in.
// OP9 (vi) (openKept.ts): the answer read when the Studio was last left in this tab paints at once, for the same keeper
// and kept session; the fresh read is always made and replaces it (openPrimed.refreshOpen: the strip and the states read
// again). While the kept answer shows, a change to the sessions (add, rename, clear, delete, take tries out, "Only my
// sessions") waits for the fresh answer and is then made on it; a session picked meanwhile stays open if it is listed.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { SESSION_WORDS, filterOfSession, mayDeleteSession, nextSessionName, setOpenSession, shownSessions, withOut, type SessionFilter, type StudioScope, type StudioSession } from "@/lib/studio/session";
import { useTeam } from "@/lib/useTeam";
import type { StudioOpen } from "@/lib/studio/openRead";
import { primeOpen, refreshOpen } from "../openPrimed";
import { leaveRead, takeOpenKept, visitBegan } from "../openKept";
import { newHold } from "./holdQueue";
import { keptSessionOf, openUrlOf, takeStarted } from "../openEarly";
import { readKept, writeKept } from "../keep/useKept";
import { writeStudioHint } from "@/lib/studio/studioEarly";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `The sessions did not answer (${res.status}).`);
  return body;
}
const failed = (title: string) => (e: unknown) => toast({ kind: "err", title, detail: e instanceof Error ? e.message : String(e) });

export type Sessions = {
  /** null = still reading */
  list: StudioSession[] | null;
  /** SM1: the chips to show (every session, or with "Only my sessions" the person's own + the open one) */
  shown: StudioSession[];
  /** SM1: "Only my sessions" — on (and the person has made one), whether they have made any, the switch */
  mine: { on: boolean; any: boolean; set: (on: boolean) => void };
  /** whether this session's Delete is offered: not the last one, and the person may (SM1: a manager only theirs) */
  canDelete: (id: string) => boolean;
  open: StudioSession | null;
  /** what the strip reads (null until the sessions are read) */
  filter: SessionFilter | null;
  pick: (id: string) => void;
  add: () => void;
  rename: (id: string, name: string) => void;
  /** CL1: every try made so far leaves the session, whatever its state (the runs stay in History) */
  clear: (id: string) => void;
  /** the grouping only; the last one stays */
  remove: (id: string) => void;
  /** SR2: these tries (tile keys: a try's id, or `<run>#<take>`) leave the session; the runs stay in History */
  removeTries: (id: string, keys: readonly string[]) => void;
  /** BS1: how many tries in the session are still queued or running (the server's count, read when asked) */
  running: (id: string) => Promise<number>;
  /** BS1: a try whose session is gone joins this session for good (its run's stamp is moved; organisation only) */
  adopt: (id: string, runId: string) => void;
};

const MINE_KEY = "studio-sessmine:v1";
/** OP9 (vi): after a kept paint, a fresh answer not in by then counts as failed (the changes held meanwhile must not
 *  wait for ever; a later answer is ignored, as the early read's is) */
export const FRESH_WAIT_MS = 10_000;
/** the changes to the sessions (OP9 (vi): held while a kept answer shows) */
type Acts = { add: () => void; rename: (id: string, name: string) => void; clear: (id: string) => void; remove: (id: string) => void; removeTries: (id: string, keys: readonly string[]) => void; setMine: (on: boolean) => void };

export function useSessions(studio: StudioScope, who: string): Sessions {
  const key = `studio-session:v1:${studio}`;
  const team = useTeam();
  const me = team.actor.id.toLowerCase();
  const [list, setList] = useState<StudioSession[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  // SM1: "Only my sessions", per browser and person (read with the sessions: nothing shows before them)
  const [mineOn, setMineOn] = useState(false);
  /** the saves of tabs made here, still on their way */
  const saving = useRef(new Map<string, Promise<unknown>>());
  /** whether the tab is on the server (a tab whose save failed is gone already: nothing more to send) */
  const saved = (id: string): Promise<boolean> => saving.current.get(id)?.then(() => true, () => false) ?? Promise.resolve(true);
  /** OP9 (vi): the changes asked while a kept answer shows, made once the fresh answer is in (holdQueue.ts) */
  const [hold] = useState(newHold);
  /** a session picked while the kept answer showed */
  const picked = useRef(false);
  /** moves on when a fresh answer replaced a kept one: the waiting changes are then made */
  const [freshIn, setFreshIn] = useState(0);
  useEffect(() => {
    let live = true;
    const kept = keptSessionOf(studio, who);
    // OP9 A2: one same-origin read brings the sessions AND the open session's first strip page and its tries' states
    // (kept for useStudioRuns / useTries: openPrimed), instead of three reads one after the other
    // OP9 P: the read the press on a Studio link started (openEarly.ts) when it is this keeper's and this kept session's;
    // if that one failed, read again once here
    const url = openUrlOf(studio, kept);
    // OP9 first load: the next document load of /studio starts this same read itself (studioEarly.ts)
    if (studio === "all") writeStudioHint(who, kept);
    const early = studio === "all" ? takeStarted(who, kept) : null;
    // OP9 (vi): the answer kept when the Studio was last left (taken once, cleared whatever it holds)
    const prior = studio === "all" ? takeOpenKept(who, kept) : null;
    let painted = false;
    let answered = false;
    let late: ReturnType<typeof setTimeout> | null = null;
    const primedOf = (b: StudioOpen) => (b.strip && b.stripKey ? { stripKey: b.stripKey, strip: b.strip, viewIds: b.viewIds ?? [], views: b.views ?? {} } : null);
    // after what is already queued: a fresh answer already in hand (a document load's boot read) paints instead
    const paint = prior
      ? setTimeout(() => {
          if (!live || answered) return;
          painted = true;
          picked.current = false;
          hold.start();
          const p = primedOf(prior);
          if (p) primeOpen(p);
          setList(prior.sessions);
          setMineOn(readKept(MINE_KEY, who, []) === true);
          setOpenId(prior.sessions.find((s) => s.id === kept)?.id ?? null);
          late = setTimeout(() => unread(new Error(`The sessions did not answer in ${FRESH_WAIT_MS / 1000} s.`)), FRESH_WAIT_MS);
        }, 0)
      : null;
    const unread = (e: unknown) => {
      if (answered) return;
      answered = true;
      if (late) clearTimeout(late);
      if (!live) return;
      // (vi) nothing kept stands: the strip and the states read the database themselves
      if (painted) {
        refreshOpen(null);
        setFreshIn((n) => n + 1);
      }
      // unread: the strip shows every try, as before sessions
      setList([]);
      failed("Sessions were not read")(e);
    };
    (early ? early.catch(() => call<StudioOpen>(url)) : call<StudioOpen>(url))
      .then((b) => {
        if (answered) return;
        answered = true;
        if (late) clearTimeout(late);
        if (!live) return;
        const p = primedOf(b);
        // after a kept paint the fresh answer replaces it (the strip and the states read again); else as before
        if (painted) refreshOpen(p);
        else if (p) primeOpen(p);
        setList(b.sessions);
        setMineOn(readKept(MINE_KEY, who, []) === true);
        // the kept one when it is listed; else the newest (SM1: of the person's own, with "Only my sessions" on) — `open`;
        // (vi) a session picked while the kept answer showed stays open when the fresh answer lists it
        const want = b.sessions.find((s) => s.id === kept)?.id ?? null;
        const stay = painted && picked.current;
        setOpenId((was) => (stay && was && b.sessions.some((s) => s.id === was) ? was : want));
        if (painted) setFreshIn((n) => n + 1);
      })
      .catch(unread);
    return () => {
      live = false;
      if (paint) clearTimeout(paint);
      if (late) clearTimeout(late);
      // a kept paint whose fresh answer never came for this keeper: nothing waits on it any more
      if (painted && !answered) hold.drop();
    };
  }, [studio, who, key, hold]);
  // OP9 (vi): leaving the Studio reads the open answer as it now is, kept for the next visit in this tab (openKept.ts:
  // only a clean answer, no sign-out meanwhile, no visit begun meanwhile); the session kept is the one open on leaving
  // the keeper as of this render, set before the passive effects' cleanups: a cleanup that runs because the keeper changed
  // (not because the Studio was left) reads nothing — the cookie may already be another account's
  const whoNow = useRef(who);
  useLayoutEffect(() => {
    whoNow.current = who;
  });
  useEffect(() => {
    if (studio !== "all") return;
    const end = visitBegan();
    return () => {
      end();
      if (whoNow.current !== who) return;
      const keptNow = keptSessionOf(studio, who);
      void leaveRead(who, keptNow, () => call<StudioOpen>(openUrlOf(studio, keptNow)));
    };
  }, [studio, who]);
  const anyMine = !!list?.some((s) => s.by === me);
  const mineShown = mineOn && anyMine;
  const open = useMemo(
    () => list?.find((s) => s.id === openId) ?? (mineShown ? list?.filter((s) => s.by === me).at(-1) : undefined) ?? list?.at(-1) ?? null,
    [list, openId, mineShown, me],
  );
  const shown = useMemo(() => (list ? shownSessions(list, me, mineOn, open?.id ?? null) : []), [list, me, mineOn, open?.id]);
  useEffect(() => {
    setOpenSession(open?.id ?? null);
    return () => setOpenSession(null);
  }, [open?.id]);
  const pick = useCallback(
    (id: string) => {
      if (hold.holding()) picked.current = true;
      setOpenId(id);
      writeKept(key, who, id);
      if (studio === "all") writeStudioHint(who, id);
    },
    [key, who, studio, hold],
  );
  const add = useCallback(() => {
    if (!list) return;
    const was = open?.id ?? null;
    const made: StudioSession = { id: crypto.randomUUID(), name: nextSessionName(list, team.actor.name), studio: studio === "video" ? "video" : "image", earlier: false, at: Date.now(), ...(me ? { by: me } : {}) };
    setList((l) => [...(l ?? []), made]);
    pick(made.id);
    const save = call<{ session: StudioSession }>("/api/studio/sessions", { method: "POST", body: JSON.stringify({ studio, id: made.id, name: made.name }) })
      .then((b) => setList((l) => (l ?? []).map((s) => (s.id === made.id ? b.session : s))))
      .catch((e: unknown) => {
        setList((l) => (l ?? []).filter((s) => s.id !== made.id));
        if (was) pick(was);
        failed("No new session")(e);
        throw e;
      })
      .finally(() => saving.current.delete(made.id));
    saving.current.set(made.id, save);
  }, [list, open?.id, studio, pick, me, team.actor.name]);
  // a rename and a delete show at once and save behind; a save that fails puts the session back as it was
  const rename = useCallback((id: string, name: string) => {
    const before = list?.find((s) => s.id === id);
    if (!before) return;
    setList((l) => (l ?? []).map((s) => (s.id === id ? { ...s, name } : s)));
    saved(id)
      .then((on): Promise<unknown> | null => (on ? call<{ session: StudioSession }>("/api/studio/sessions", { method: "PATCH", body: JSON.stringify({ id, name }) }) : null))
      .catch((e: unknown) => {
        setList((l) => (l ?? []).map((s) => (s.id === id ? { ...s, name: before.name } : s)));
        failed("Not renamed")(e);
      });
  }, [list]);
  const clear = useCallback((id: string) => {
    const before = list?.find((s) => s.id === id);
    if (!before) return;
    setList((l) => (l ?? []).map((s) => (s.id === id ? { ...s, cleared: Date.now() } : s)));
    toast({ kind: "ok", title: SESSION_WORDS.cleared, detail: SESSION_WORDS.clearLine });
    saved(id)
      .then((on): Promise<unknown> | null => (on ? call<{ session: StudioSession }>("/api/studio/sessions", { method: "PATCH", body: JSON.stringify({ id, clear: true, ...(before.mergedIds?.length ? { mergedIds: before.mergedIds } : {}) }) }) : null))
      .catch((e: unknown) => {
        setList((l) => (l ?? []).map((s) => (s.id === id ? { ...s, cleared: before.cleared } : s)));
        failed("Not cleared")(e);
      });
  }, [list]);
  const removeTries = useCallback((id: string, keys: readonly string[]) => {
    const before = list?.find((s) => s.id === id);
    if (!before || !keys.length) return;
    const ks = [...new Set(keys)];
    setList((l) => (l ?? []).map((s) => (s.id === id ? { ...s, out: withOut(s.out, ks) } : s)));
    toast({ kind: "ok", title: SESSION_WORDS.removed, detail: SESSION_WORDS.removedLine });
    saved(id)
      .then((on): Promise<unknown> | null => (on ? call<{ session: StudioSession }>("/api/studio/sessions", { method: "PATCH", body: JSON.stringify({ id, remove: ks, ...(before.mergedIds?.length ? { mergedIds: before.mergedIds } : {}) }) }) : null))
      .catch((e: unknown) => {
        // put back only these keys (another Remove made since keeps its own)
        setList((l) =>
          (l ?? []).map((s) => {
            if (s.id !== id) return s;
            const back = (s.out ?? []).filter((k) => !ks.includes(k) || before.out?.includes(k));
            return { ...s, out: back.length ? back : undefined };
          }),
        );
        failed("Not removed")(e);
      });
  }, [list]);
  const canDelete = useCallback(
    (id: string) => {
      const x = list?.find((s) => s.id === id);
      return !!x && list!.length > 1 && mayDeleteSession(x, { id: me, role: team.role });
    },
    [list, me, team.role],
  );
  const setMine = useCallback(
    (on: boolean) => {
      setMineOn(on);
      writeKept(MINE_KEY, who, on);
      // on, while another person's session is open: the newest of the person's own opens
      const own = list?.filter((s) => s.by === me) ?? [];
      if (on && own.length && open && open.by !== me) pick(own.at(-1)!.id);
    },
    [who, list, me, open, pick],
  );
  const remove = useCallback(
    (id: string) => {
      if (!list || list.length < 2) return;
      const at = list.findIndex((s) => s.id === id);
      if (at < 0) return;
      const gone = list[at];
      const rest = list.filter((s) => s.id !== id);
      setList(rest);
      // the next one opens among the chips left (SM1: the person's own with "Only my sessions"; their last own one gone,
      // the filter goes off — every session shows again)
      const own = rest.filter((s) => s.by === me);
      if (mineOn && !own.length) setMine(false);
      const pool = mineOn && own.length ? own : rest;
      if (open?.id === id) pick((pool.find((s) => s.at > gone.at) ?? pool.at(-1)!).id);
      toast({ kind: "ok", title: SESSION_WORDS.gone, detail: SESSION_WORDS.goneDetail });
      const mergedQ = gone.mergedIds?.length ? `&merged=${encodeURIComponent(gone.mergedIds.join(","))}` : "";
      saved(id)
        .then((on): Promise<unknown> | null => (on ? call<{ deleted: boolean }>(`/api/studio/sessions?id=${encodeURIComponent(id)}${mergedQ}`, { method: "DELETE" }) : null))
        .catch((e: unknown) => {
          setList((l) => (l ? [...l, gone].sort((a, b) => a.at - b.at) : l));
          failed("Not deleted")(e);
        });
    },
    [list, open?.id, pick, me, mineOn, setMine],
  );
  const running = useCallback(
    async (id: string): Promise<number> => {
      const x = list?.find((s) => s.id === id);
      if (!x || !(await saved(id))) return 0;
      const merged = x.mergedIds?.length ? `&merged=${encodeURIComponent(x.mergedIds.join(","))}` : "";
      return (await call<{ running: number }>(`/api/studio/sessions?busy=${encodeURIComponent(id)}${merged}`)).running;
    },
    [list],
  );
  const adopt = useCallback((id: string, runId: string) => {
    void saved(id).then(async (on) => {
      if (!on) return;
      const res = await fetch("/api/studio/sessions", { method: "PATCH", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, adopt: runId }) }).catch(() => null);
      // 409: a session holds it after all, or it is still running; 404: not a Studio try of the strip — either way it
      // stays shown here for this visit, as it is
      if (res && (res.ok || res.status === 409 || res.status === 404)) return;
      const body = res ? ((await res.json().catch(() => null)) as { error?: string } | null) : null;
      failed("Not moved to this session")(new Error(body?.error ?? "The sessions did not answer."));
    });
  }, []);
  // OP9 (vi): the changes, made at once, or — while a kept answer shows — once the fresh one is in (on the latest state)
  const acts = useRef<Acts | null>(null);
  useEffect(() => {
    acts.current = { add, rename, clear, remove, removeTries, setMine };
  });
  useEffect(() => {
    if (freshIn) hold.release();
  }, [freshIn, hold]);
  const later = useMemo(() => {
    const at = (run: () => void) => hold.at(run);
    return {
      add: () => at(() => acts.current?.add()),
      rename: (id: string, name: string) => at(() => acts.current?.rename(id, name)),
      clear: (id: string) => at(() => acts.current?.clear(id)),
      remove: (id: string) => at(() => acts.current?.remove(id)),
      removeTries: (id: string, keys: readonly string[]) => at(() => acts.current?.removeTries(id, keys)),
      setMine: (on: boolean) => at(() => acts.current?.setMine(on)),
    } satisfies Acts;
  }, [hold]);
  const filter = useMemo<SessionFilter | null>(() => (open ? filterOfSession(open) : null), [open]);
  const mine = useMemo(() => ({ on: mineShown, any: anyMine, set: later.setMine }), [mineShown, anyMine, later]);
  return { list, shown, mine, canDelete, open, filter, pick, add: later.add, rename: later.rename, clear: later.clear, remove: later.remove, removeTries: later.removeTries, running, adopt };
}
