"use client";

// Trend Hub (TH2, 2026-11-01 — opus5-changes/2026-11-01-trend-hub-two-way/BRIEF.md "UI"; docs/TRENDING.md "Trend Hub both
// ways (TH2)"): a box on Settings (/settings — ST1, 2026-11-05; on Costs before) under the Claude connector, on the same
// .co-keys frame and in the connector's tone; /settings#hub scrolls to it. Title "Trend Hub"; one line of state — Not connected / Connected since <date> · as the
// account you signed in with / The connection expired — connect again; "Connect my CRM account" (a plain link to
// /api/agency/oauth/start — a full navigation to the CRM's sign-in and back) or "Disconnect" (POST
// /api/agency/oauth/disconnect); under it the one sentence. After the sign-in the CRM sends the person back to
// /settings?hub=connected | denied | failed#hub — one line in the box, and the query leaves the URL (history.replaceState).
//   useHubBox()        the state (GET /api/agency/connection, once) + the notice + Disconnect — held by the page
//                      (SettingsPage — ST1), so the desktop / phone switch never reads or loses them twice
//   HubConnectBoxView  pure on that (the golden renders it)
//   HubConnectBox      the section (id "hub") + the scroll to it
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { apiCall } from "@/lib/apiCall";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";

/** the id the box carries: /settings#hub (the 428's "Settings" link, the sign-in's way back) lands on it */
export const HUB_ANCHOR = "hub";
/** the Connect link: the sign-in starts here and comes back to the box (ST1: on Settings) */
export const HUB_START = "/api/agency/oauth/start?return=/settings%23hub";

export const HUB_COPY = {
  title: "Trend Hub",
  loading: "Loading…",
  none: "Not connected",
  connected: (date: string) => `Connected since ${date} · as the account you signed in with`,
  revoked: "The connection expired — connect again",
  connect: "Connect my CRM account",
  disconnect: "Disconnect",
  line: "Edits you make on Trending are sent to Trend Hub under your name. Only CRM accounts with the Ascensus Lab switch can connect.",
  notConfigured: "Trend Hub is not configured on this server.",
  unread: "Could not read the connection — reload the page.",
  notices: {
    connected: "Connected.",
    denied: "Trend Hub said no: your CRM account has no Ascensus Lab access — ask Adam.",
    failed: "The connection failed — try again.",
  },
  confirmTitle: "Disconnect Trend Hub?",
  confirmBody: "Edits you make on Trending go as the app again until you connect.",
  disconnected: "Trend Hub disconnected",
  couldNot: "Could not disconnect",
} as const;

export type HubNoticeWord = keyof typeof HUB_COPY.notices;
/** what GET /api/agency/connection answers (never a token); `error` = the read failed (client-side) */
export type HubState = {
  state: "none" | "connected" | "revoked";
  configured?: boolean;
  connected_at?: string;
  last_used_at?: string | null;
  revoked_at?: string;
  last_error?: string | null;
  notSetUp?: string;
  error?: boolean;
};

/** "1 November 2026" */
export const hubDate = (iso: string | undefined): string => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "—";
};

/** the one line of state (null = still reading) */
export function hubStateLine(st: HubState | null): string {
  if (!st) return HUB_COPY.loading;
  if (st.state === "connected") return HUB_COPY.connected(hubDate(st.connected_at));
  if (st.state === "revoked") return HUB_COPY.revoked;
  return HUB_COPY.none;
}

/** `?hub=<notice>` → the notice + the search without it ("" when nothing is left) */
export function readHubNotice(search: string): { notice: HubNoticeWord | null; search: string } {
  const sp = new URLSearchParams(search);
  const v = sp.get("hub");
  if (v === null) return { notice: null, search };
  sp.delete("hub");
  const rest = sp.toString();
  return { notice: v in HUB_COPY.notices ? (v as HubNoticeWord) : null, search: rest ? `?${rest}` : "" };
}

export type HubBox = { st: HubState | null; notice: HubNoticeWord | null; busy: boolean; disconnect: () => void };

/** ?hub= off the URL (history.replaceState — no navigation, the rest of the query and the #hub kept) */
function cleanUrl(): void {
  const read = readHubNotice(window.location.search);
  if (read.search === window.location.search) return;
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${read.search}${window.location.hash}`);
}

/** the box's state, read once per page; the notice read (and taken off the URL) once */
export function useHubBox(): HubBox {
  const [st, setSt] = useState<HubState | null>(null);
  const [notice, setNotice] = useState<HubNoticeWord | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let on = true;
    // the sign-in's way back: the notice is kept, the query leaves the URL once it is shown (the effect below) — an
    // unknown value leaves at once
    const read = readHubNotice(window.location.search);
    if (read.notice) queueMicrotask(() => on && setNotice(read.notice));
    else if (read.search !== window.location.search) cleanUrl();
    apiCall<HubState>("GET", "/api/agency/connection", undefined, "Trend Hub connection")
      .then((a) => on && setSt(a))
      .catch(() => on && setSt({ state: "none", error: true }));
    return () => {
      on = false;
    };
  }, []);
  useEffect(() => {
    if (notice) cleanUrl();
  }, [notice]);
  const disconnect = useCallback(() => {
    void (async () => {
      const ok = await confirm({ title: HUB_COPY.confirmTitle, body: HUB_COPY.confirmBody, confirmLabel: HUB_COPY.disconnect, danger: true });
      if (!ok) return;
      setBusy(true);
      try {
        const a = await apiCall<{ connection: HubState }>("POST", "/api/agency/oauth/disconnect", {}, "disconnect");
        setSt(a.connection);
        setNotice(null);
        toast({ kind: "ok", title: HUB_COPY.disconnected });
      } catch (e) {
        toast({ title: HUB_COPY.couldNot, detail: e instanceof Error ? e.message : String(e) });
      } finally {
        setBusy(false);
      }
    })();
  }, []);
  return { st, notice, busy, disconnect };
}

/** The box's contents, pure on the state (desktop and phone alike — the page's CSS sizes them). */
export function HubConnectBoxView({ st, notice, busy, onDisconnect }: { st: HubState | null; notice: HubNoticeWord | null; busy: boolean; onDisconnect: () => void }) {
  const unusable = !!st && (st.configured === false || !!st.notSetUp);
  let action: ReactNode = null;
  if (st && !unusable && !st.error) {
    action =
      st.state === "connected" ? (
        <button type="button" className="cn-btn" disabled={busy} onClick={onDisconnect} data-hub-disconnect>
          {HUB_COPY.disconnect}
        </button>
      ) : (
        <a className="cn-btn pri" href={HUB_START} data-hub-connect>
          {HUB_COPY.connect}
        </a>
      );
  }
  return (
    <>
      <div className="cn-head">
        <span className="st-ch">{HUB_COPY.title}</span>
      </div>
      <div className="hub-body">
        <span className={`hub-state ${st ? st.state : "loading"}`} data-hub-state={st ? st.state : "loading"}>
          {hubStateLine(st)}
        </span>
        {notice && (
          <span className={`hub-note${notice === "connected" ? "" : " bad"}`} role="status" data-hub-notice={notice}>
            {HUB_COPY.notices[notice]}
          </span>
        )}
        {st?.error && <span className="cn-dim" data-hub-unread>{HUB_COPY.unread}</span>}
        {st?.notSetUp ? (
          <span className="cn-dim" data-hub-not-set-up>{st.notSetUp}</span>
        ) : st?.configured === false ? (
          <span className="cn-dim" data-hub-not-configured>{HUB_COPY.notConfigured}</span>
        ) : null}
        {action && <div className="cn-row">{action}</div>}
        <span className="cn-dim">{HUB_COPY.line}</span>
      </div>
    </>
  );
}

/** Settings' "Trend Hub" box: the section (id "hub"); opened at /settings#hub it brings itself into view inside the page's
 *  own scroller (as the connector's box does — never the window). */
export function HubConnectBox({ hub, className = "co-keys co-hub" }: { hub: HubBox; className?: string }) {
  const ref = useRef<HTMLElement | null>(null);
  const ready = hub.st !== null;
  useEffect(() => {
    const toBox = () => {
      if (window.location.hash !== `#${HUB_ANCHOR}`) return;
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
    <section ref={ref} id={HUB_ANCHOR} className={className} aria-label={HUB_COPY.title} data-hub-box>
      <HubConnectBoxView st={hub.st} notice={hub.notice} busy={hub.busy} onDisconnect={hub.disconnect} />
    </section>
  );
}
