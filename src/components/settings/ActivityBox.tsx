"use client";

// Settings › Activity (WD1 part 7, 2026-11-06 — docs/SETTINGS.md "Activity (WD1)"; the log: src/lib/accountEvents.ts,
// supabase/phase-ce-account-events.sql). Daniel: "we just need a log on everything in the settings visible to all". The LAST
// box (#activity), for EVERY person of the account — owner and member alike (no role gate): one quiet line per event, newest
// first — "daniel · 5 Nov 14:02 · Added a picture to the Library" (lib/activityWords.ts: the person · the viewer's day and
// time · the action in words; a connector's tool call adds "· connector"; a failed one "· failed", mute; an action without
// words shows as stored, in mono). "Load more" at the foot reads the next page (GET /api/account/events?before=<the last
// id>); empty → "Nothing yet." Read on open and on Load more — no Realtime, no counts, no target ids, no explainer.
// useActivity() holds the state; ActivityBoxView is pure on it (the team golden renders it).

import { Fragment, useEffect, useRef, useState } from "react";
import { apiCall } from "@/lib/apiCall";
import { ACTIVITY_ANCHOR, ACTIVITY_COPY, ACTIVITY_PAGE, activityLineOf, nextBefore, type ActivityAnswer, type ActivityEvent } from "@/lib/activityWords";

export type ActivityState = {
  /** null = the first page is still reading */
  events: ActivityEvent[] | null;
  /** the next page's `before`; null = no more */
  before: number | null;
  error: string | null;
  busy: boolean;
};
export type ActivityActions = { more: () => void };

const pageUrl = (before: number | null) => `/api/account/events?limit=${ACTIVITY_PAGE}${before !== null ? `&before=${before}` : ""}`;

/** the state: the first page on open, the next one on Load more */
export function useActivity(): ActivityState & ActivityActions {
  const [events, setEvents] = useState<ActivityEvent[] | null>(null);
  const [before, setBefore] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let on = true;
    apiCall<ActivityAnswer>("GET", pageUrl(null), undefined, "activity")
      .then((a) => {
        if (!on) return;
        setEvents(a.events);
        setBefore(nextBefore(a.events, a.events.length));
      })
      .catch((e: unknown) => on && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      on = false;
    };
  }, []);
  return {
    events,
    before,
    error,
    busy,
    more: () => {
      if (busy || before === null || !events) return;
      void (async () => {
        setBusy(true);
        try {
          const a = await apiCall<ActivityAnswer>("GET", pageUrl(before), undefined, "activity");
          const all = [...events, ...a.events.filter((e) => !events.some((x) => x.id === e.id))];
          setEvents(all);
          setBefore(nextBefore(all, a.events.length));
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        } finally {
          setBusy(false);
        }
      })();
    },
  };
}

/** The box's contents, pure on the state (desktop and phone alike — the page's CSS sizes them). */
export function ActivityBoxView({ s }: { s: ActivityState & ActivityActions }) {
  const C = ACTIVITY_COPY;
  return (
    <>
      <div className="cn-head">
        <span className="st-ch">{C.title}</span>
      </div>
      <div className="av-body">
        {s.error && <span className="cn-dim mb-bad" data-activity-error>{s.error}</span>}
        {!s.events && !s.error && <span className="cn-dim" data-activity-loading>{C.loading}</span>}
        {s.events && s.events.length === 0 && <span className="cn-dim" data-activity-empty>{C.empty}</span>}
        {s.events && s.events.length > 0 && (
          <ol className="av-list" aria-label={C.title}>
            {s.events.map((e) => {
              const l = activityLineOf(e);
              return (
                <li key={l.key} className="av-row" data-event={l.key}>
                  <span className="who">{l.who}</span>
                  <span className="sep"> · </span>
                  <span className="at">{l.when}</span>
                  <span className="sep"> · </span>
                  {l.words ? <span className="what">{l.words}</span> : <code className="what raw">{l.action}</code>}
                  {l.connector && (
                    <Fragment>
                      <span className="sep"> · </span>
                      <span className="via">{C.connector}</span>
                    </Fragment>
                  )}
                  {l.failed && (
                    <span className="bad" data-event-failed>
                      {" · "}
                      {C.failed}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {s.events && s.before !== null && (
          <div className="cn-row">
            <button type="button" className="cn-btn" disabled={s.busy} onClick={s.more} data-activity-more>
              {s.busy ? C.loading : C.more}
            </button>
          </div>
        )}
      </div>
    </>
  );
}

/** Settings' Activity box (everyone): the section (id "activity"), brought into view at /settings#activity inside the page's
 *  own scroller (as the other boxes do — never the window). */
export function ActivityBox({ className = "co-keys co-activity" }: { className?: string }) {
  const s = useActivity();
  const ref = useRef<HTMLElement | null>(null);
  const ready = s.events !== null;
  useEffect(() => {
    const toBox = () => {
      if (window.location.hash !== `#${ACTIVITY_ANCHOR}`) return;
      const el = ref.current;
      const scroller = el?.closest(".co-page, .cp-page") as HTMLElement | null;
      if (!el || !scroller) return;
      scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8;
    };
    toBox();
    window.addEventListener("hashchange", toBox);
    return () => window.removeEventListener("hashchange", toBox);
  }, [ready]);
  return (
    <section ref={ref} id={ACTIVITY_ANCHOR} className={className} aria-label={ACTIVITY_COPY.title} data-settings-activity>
      <ActivityBoxView s={s} />
    </section>
  );
}
