"use client";

// Trend Hub (docs/TRENDING.md "Trend Hub both ways"): its card in Settings › Connections, under the Claude connector
// (/settings#connect; /settings#hub lands there too — the 428's "Settings" link, the sign-in's way back). The card: a 36 px
// icon tile · "Trend Hub" · a status dot + one line (Not connected · what it does / Connected since <date> / expired) · a
// black "Connect" (a plain link to /api/agency/oauth/start — a full navigation to the CRM's sign-in and back) or a quiet red
// "Disconnect" (POST /api/agency/oauth/disconnect, confirmed). The CRM sends the person back to
// /settings?hub=connected | denied | failed#hub — one line under the head, and the query leaves the URL
// (history.replaceState).
//   useHubBox()  the state (GET /api/agency/connection, once) + the notice + Disconnect (ConnectionsSection holds it)
//   HubCard      pure on that (the golden renders it)
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { apiCall } from "@/lib/apiCall";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";

/** the Connect link: the sign-in starts here and comes back to Settings › Connections (#hub) */
export const HUB_START = "/api/agency/oauth/start?return=/settings%23hub";

export const HUB_COPY = {
  title: "Trend Hub",
  loading: "Loading…",
  none: "Not connected",
  /** after "Not connected ·" — what connecting does */
  why: "your Trending edits go to the agency CRM under your name",
  connected: (date: string) => `Connected since ${date}`,
  revoked: "The connection expired — connect again",
  connect: "Connect",
  disconnect: "Disconnect",
  /** HA1 (2026-11-28): the auto-link (src/lib/trending/hubAuto.ts) — never after a Disconnect in this browser; the state
   *  line's tooltip while not connected */
  auto: "Linked automatically when your Lab email has a CRM account with the Ascensus Lab switch (not after a Disconnect).",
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

/** the one line of state (null = still reading): the read's failure, the server not set up / not configured, else the
 *  connection's state */
export function hubStateLine(st: HubState | null): string {
  if (!st) return HUB_COPY.loading;
  if (st.error) return HUB_COPY.unread;
  if (st.notSetUp) return st.notSetUp;
  if (st.configured === false) return HUB_COPY.notConfigured;
  if (st.state === "connected") return HUB_COPY.connected(hubDate(st.connected_at));
  if (st.state === "revoked") return HUB_COPY.revoked;
  return `${HUB_COPY.none} · ${HUB_COPY.why}`;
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

const TREND = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 18l5-6 4 3 7-9" />
    <path d="M15 6h5v5" />
  </svg>
);

/** Trend Hub's card, pure on the state (the same shape as the Claude connector's). */
export function HubCard({ hub }: { hub: HubBox }) {
  const { st, notice, busy } = hub;
  const usable = !!st && !st.error && st.configured !== false && !st.notSetUp;
  const kind = !st ? "loading" : !usable ? "unusable" : st.state;
  let action: ReactNode = null;
  if (usable) {
    action =
      st.state === "connected" ? (
        <button type="button" className="se-btn danger" disabled={busy} onClick={hub.disconnect} data-hub-disconnect>
          {HUB_COPY.disconnect}
        </button>
      ) : (
        <a className="se-btn pri" href={HUB_START} data-hub-connect>
          {HUB_COPY.connect}
        </a>
      );
  }
  const dot = kind === "connected" ? " green" : kind === "revoked" ? " amber" : "";
  return (
    <div className="sx-panel se-card" data-hub-box>
      <div className="se-chead">
        <span className="se-tile" aria-hidden>{TREND}</span>
        <div className="se-cid">
          <span className="se-cname">{HUB_COPY.title}</span>
          <span className="se-cstate" data-hub-state={kind} title={kind === "none" ? HUB_COPY.auto : undefined}>
            <i className={`se-dot${dot}`} />
            <span className={kind === "connected" ? "se-ink" : undefined}>{hubStateLine(st)}</span>
          </span>
        </div>
        {action && <div className="se-cacts">{action}</div>}
      </div>
      {notice && (
        <p className={`se-notice${notice === "connected" ? "" : " bad"}`} role="status" data-hub-notice={notice}>
          {HUB_COPY.notices[notice]}
        </p>
      )}
    </div>
  );
}
