"use client";

// The Claude connector (docs/MCP.md): its card in Settings › Connections (/settings#connect — the section is
// src/components/settings/ConnectionsSection.tsx). The route is /api/account/api-tokens.
//   the head   a 36 px icon tile · "Claude connector" · a status dot + "Connected · last used <when>" ("Off" while the agent
//              is switched off) or "Not connected"; on the right a quiet "Show details" / "Hide details" + a quiet red
//              "Disconnect" (= revoke the current URL, confirmed) when there is one, or a black "Connect" (= make one) when not
//   the details (collapsed; opened by Connect and New URL so the new URL shows) — label / value rows:
//              Connector URL  shown in full ONCE, right after it is made (+ Copy); else masked (…/api/mcp/<hint>); New URL =
//                             rotate (confirmed); "An older connector URL still works. Revoke it"
//              Machine keys   a server pipeline's keys (RI2 — never a connector URL), each with Revoke
//              Agent on       the switch (off = every generate is refused; reading still works)
//              Daily cap      USD per UTC day for its jobs (empty = no cap) · Jobs at once (the account's count; empty = no
//                             limit) — saved on Enter / leaving the field
//              Today          what its jobs spent of the cap · how many run of the limit
//              Set up         claude.ai's one line + "Copy Claude Code command" (the `claude mcp add` line)
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import type { TokenView } from "@/lib/mcp/auth";
import { isMachineTokenName, MACHINE_TOKEN_PREFIX } from "@/lib/mcp/machineKey";
import { fmtUsd } from "@/lib/pricing";
import { BRAND } from "@/lib/brand";

const ROUTE = "/api/account/api-tokens";
const PROD_ORIGIN = BRAND.appUrl; // the brand's final host (www)
const URL_HOLDER = "<your connector URL>";

export type ConnectState = { tokens: TokenView[]; inFlight: number };
type Answer = Partial<ConnectState> & { error?: unknown; token?: string; id?: string; oldRevoked?: boolean; notSetUp?: string };

async function call(method: "GET" | "POST" | "PATCH" | "DELETE", body?: Record<string, unknown>): Promise<Answer> {
  const res = await fetch(ROUTE, { method, cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const a = (await res.json().catch(() => ({}))) as Answer;
  if (!res.ok) throw new Error(String(a.error ?? `HTTP ${res.status}`));
  return a;
}

/** The card's words. */
export const CONNECT_COPY = {
  title: "Claude connector",
  connected: "Connected",
  off: "Off",
  none: "Not connected",
  loading: "Loading…",
  lastUsed: (when: string) => `last used ${when}`,
  notUsed: "not used yet",
  connect: "Connect",
  disconnect: "Disconnect",
  show: "Show details",
  hide: "Hide details",
  url: "Connector URL",
  copy: "Copy",
  newUrl: "New URL",
  shownOnce: "Shown once — copy it now.",
  machines: "Machine keys",
  agentOn: "Agent on",
  cap: "Daily cap",
  jobs: "Jobs at once",
  today: "Today",
  setUp: "Set up",
  setUpLine: "claude.ai › Settings › Connectors › Add custom connector, then paste the URL.",
  claudeCode: "Copy Claude Code command",
} as const;

/** The connector's own tokens (oldest first): every live token but the machine keys (auth.ts MACHINE_TOKEN_PREFIX). */
export const connectorTokens = (st: ConnectState | null): TokenView[] => (st ? st.tokens.filter((t) => !isMachineTokenName(t.name)) : []);
/** The machine keys (a server pipeline's), listed on their own row. */
export const machineTokens = (st: ConnectState | null): TokenView[] => (st ? st.tokens.filter((t) => isMachineTokenName(t.name)) : []);

/** The newest live connector token decides the word: "Connected" (on), "Off" (switched off), none (no token yet). */
export function connectionWord(st: ConnectState | null): "connected" | "off" | "none" | null {
  if (!st) return null;
  const own = connectorTokens(st);
  const t = own[own.length - 1];
  return !t ? "none" : t.paused ? "off" : "connected";
}

/** The tokens' state, read once per mount and replaced by every write's answer. */
export function useConnection(): { st: ConnectState | null; notSetUp: string | null; take: (a: Answer) => void } {
  const [st, setSt] = useState<ConnectState | null>(null);
  const [notSetUp, setNotSetUp] = useState<string | null>(null);
  const take = useCallback((a: Answer) => {
    if (a.tokens) setSt({ tokens: a.tokens, inFlight: a.inFlight ?? 0 });
  }, []);
  useEffect(() => {
    let on = true;
    call("GET")
      .then((a) => {
        if (!on) return;
        if (a.notSetUp) {
          setNotSetUp(a.notSetUp);
          setSt({ tokens: [], inFlight: 0 });
        } else take(a);
      })
      .catch(() => on && setSt({ tokens: [], inFlight: 0 }));
    return () => {
      on = false;
    };
  }, [take]);
  return { st, notSetUp, take };
}

/** "today 12:40" · "yesterday 09:05" · "3 Dec" (· the year when it is not this one) — on the viewer's own calendar. */
function usedWhen(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "—";
  const hm = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff === 0) return `today ${hm}`;
  if (diff === 1) return `yesterday ${hm}`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}

const numOrNull = (s: string): number | null => (s.trim() === "" ? null : Number(s));
const numText = (n: number | null) => (n === null ? "" : String(n));

function Row({ label, children, data }: { label: string; children: ReactNode; data?: string }) {
  return (
    <div className="se-kv" data-agent-box={data}>
      <span className="se-kl">{label}</span>
      <div className="se-kval">{children}</div>
    </div>
  );
}

const icon = (d: ReactNode, size = 14) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);
const MARK = icon(<path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4" />, 18);
const COPY_ICON = icon(
  <>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </>,
);
const AGAIN_ICON = icon(
  <>
    <path d="M20 11a8 8 0 1 0-2.3 5.7" />
    <path d="M20 5v6h-6" />
  </>,
);
const CHEVRON = (open: boolean) => icon(<path d={open ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />);

/** The Claude connector's card (renders on the tokens' state; the golden renders it). `defaultOpen` = the details open. */
export function ConnectCard({ st, notSetUp, take, defaultOpen = false }: { st: ConnectState | null; notSetUp: string | null; take: (a: Answer) => void; defaultOpen?: boolean }) {
  const C = CONNECT_COPY;
  const [open, setOpen] = useState(defaultOpen);
  const [fresh, setFresh] = useState<{ id: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState(PROD_ORIGIN);
  const own = connectorTokens(st);
  const token = own.length > 0 ? own[own.length - 1] : null;
  const older = own.slice(0, -1);
  const machines = machineTokens(st);
  const [cap, setCap] = useState(token ? numText(token.dailyUsdCap) : "");
  const [flight, setFlight] = useState(token ? numText(token.maxInFlight) : "");
  const [seen, setSeen] = useState<string | null>(token?.id ?? null);
  if ((token?.id ?? null) !== seen) {
    // the number fields follow the token (React's "storing information from previous renders")
    setSeen(token?.id ?? null);
    setCap(token ? numText(token.dailyUsdCap) : "");
    setFlight(token ? numText(token.maxInFlight) : "");
  }
  useEffect(() => {
    // the connector URL points at production; on the dev server, at the dev server (same database)
    queueMicrotask(() => {
      if (/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)) setOrigin(window.location.origin);
    });
  }, []);

  async function send(method: "POST" | "PATCH" | "DELETE", body: Record<string, unknown>, what: string): Promise<Answer | null> {
    setBusy(true);
    try {
      const a = await call(method, body);
      take(a);
      return a;
    } catch (e) {
      toast({ title: `Could not ${what}`, detail: e instanceof Error ? e.message : String(e) });
      return null;
    } finally {
      setBusy(false);
    }
  }
  const showFresh = (a: Answer | null) => {
    if (a?.token && a.id) {
      setFresh({ id: a.id, url: `${origin}/api/mcp/${a.token}` });
      setOpen(true);
    }
  };
  const create = async () => showFresh(await send("POST", {}, "create the connector URL"));
  const rotate = async () => {
    if (!token) return;
    const ok = await confirm({ title: "Make a new connector URL?", body: "The current URL stops working at once — paste the new one into your connectors.", confirmLabel: "Make a new URL" });
    if (!ok) return;
    const a = await send("POST", { replace: token.id }, "make a new connector URL");
    showFresh(a);
    if (a?.oldRevoked === false) toast({ title: "The old URL still works", detail: "It could not be revoked — revoke it under the URL." });
  };
  const revoke = async (ids: string[], title: string, label = ids.length > 1 ? `Revoke ${ids.length} URLs` : "Revoke") => {
    const ok = await confirm({ title, body: `Claude can no longer reach ${BRAND.name} with it. Jobs it already started keep running.`, confirmLabel: label, danger: true });
    if (!ok) return;
    for (const id of ids) {
      if (!(await send("DELETE", { id }, "revoke"))) return;
      if (fresh?.id === id) setFresh(null);
    }
  };
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ kind: "ok", title: `${what} copied` });
    } catch {
      toast({ title: "Could not copy", detail: "Select it and copy it by hand." });
    }
  };
  const saveNumber = async (field: "daily_usd_cap" | "max_in_flight", text: string, current: number | null, label: string) => {
    if (!token) return;
    const v = numOrNull(text);
    if (v === current) return;
    const a = await send("PATCH", { id: token.id, [field]: v }, `save the ${label}`);
    if (a) toast({ kind: "ok", title: `${label.charAt(0).toUpperCase()}${label.slice(1)} saved` });
    else {
      setCap(numText(token.dailyUsdCap));
      setFlight(numText(token.maxInFlight));
    }
  };

  const word = connectionWord(st);
  const freshHere = fresh && token && fresh.id === token.id ? fresh : null;
  const cmd = `claude mcp add --transport http ${BRAND.slug} ${freshHere ? freshHere.url : URL_HOLDER}`;
  const numInput = (value: string, set: (s: string) => void, save: () => void, label: string, step: string, data: string) => (
    <input className="se-input w-num" type="number" min={0} step={step} inputMode="decimal" aria-label={label} placeholder="none" value={value} disabled={!token || busy}
      onChange={(e) => set(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur(); }} data-agent-number={data} />
  );

  let state: ReactNode;
  if (notSetUp) state = <span data-agent-not-set-up>{notSetUp}</span>;
  else if (word === null) state = <span>{C.loading}</span>;
  else if (word === "none" || !token) state = (<><i className="se-dot" /><span>{C.none}</span></>);
  else {
    state = (
      <>
        <i className={`se-dot ${word === "connected" ? "green" : "amber"}`} />
        <span className="se-ink">{word === "connected" ? C.connected : C.off}</span>
        <span>· {token.lastUsedAt ? C.lastUsed(usedWhen(token.lastUsedAt)) : C.notUsed}</span>
      </>
    );
  }

  return (
    <div className="sx-panel se-card" data-connect-box data-connect-word={word ?? "loading"}>
      <div className="se-chead">
        <span className="se-tile" aria-hidden>{MARK}</span>
        <div className="se-cid">
          <span className="se-cname">{C.title}</span>
          <span className="se-cstate">{state}</span>
        </div>
        {!notSetUp && st && token && (
          <div className="se-cacts">
            <button type="button" className="se-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-agent-details>
              {CHEVRON(open)}
              <span>{open ? C.hide : C.show}</span>
            </button>
            <button type="button" className="se-btn danger" disabled={busy} onClick={() => void revoke([token.id], "Disconnect the Claude connector?", C.disconnect)} data-agent-revoke>
              {C.disconnect}
            </button>
          </div>
        )}
        {!notSetUp && st && !token && (
          <div className="se-cacts">
            <button type="button" className="se-btn pri" disabled={busy} onClick={() => void create()} data-agent-create>
              {C.connect}
            </button>
          </div>
        )}
      </div>
      {open && token && (
        <div className="sx-panel se-rows-panel se-details">
          <Row label={C.url} data="url">
            {freshHere ? (
              <>
                <input className="se-input se-mono w-url" readOnly value={freshHere.url} aria-label={C.url} onFocus={(e) => e.currentTarget.select()} data-agent-url />
                <button type="button" className="se-btn" onClick={() => void copy(freshHere.url, "URL")} data-agent-copy>
                  {COPY_ICON}
                  <span>{C.copy}</span>
                </button>
              </>
            ) : (
              <span className="se-urlbox se-mono" data-agent-url-masked>…/api/mcp/{token.hint || "rs_…"}</span>
            )}
            <button type="button" className="se-btn" disabled={busy} onClick={() => void rotate()} data-agent-rotate>
              {AGAIN_ICON}
              <span>{C.newUrl}</span>
            </button>
            {freshHere && <span className="se-sub se-under">{C.shownOnce}</span>}
            {older.length > 0 && (
              <span className="se-sub se-under" data-agent-older>
                {older.length === 1 ? "An older connector URL still works. " : `${older.length} older connector URLs still work. `}
                <button type="button" className="se-link" disabled={busy}
                  onClick={() => void revoke(older.map((t) => t.id), older.length === 1 ? "Revoke the older URL?" : `Revoke ${older.length} older URLs?`)}>
                  Revoke {older.length === 1 ? "it" : "them"}
                </button>
              </span>
            )}
          </Row>
          {machines.length > 0 && (
            <Row label={C.machines} data="machines">
              {machines.map((m) => (
                <span key={m.id} className="se-machine" data-agent-machine>
                  <span>{m.name.slice(MACHINE_TOKEN_PREFIX.length) || "pipeline"}</span>
                  <span className="se-mute">· made {usedWhen(m.createdAt)}</span>
                  <button type="button" className="se-btn sm danger" disabled={busy} onClick={() => void revoke([m.id], "Revoke this machine key?")}>
                    Revoke
                  </button>
                </span>
              ))}
            </Row>
          )}
          <Row label={C.agentOn} data="agent">
            <button type="button" role="switch" aria-checked={!token.paused} aria-label={C.agentOn} className={`se-switch${token.paused ? "" : " on"}`}
              disabled={busy} data-agent-switch title={token.paused ? "Off — every generate is refused" : "On — the agent may start jobs"}
              onClick={() => void send("PATCH", { id: token.id, paused: !token.paused }, token.paused ? "switch the agent on" : "switch the agent off")} />
          </Row>
          <Row label={C.cap} data="cap">
            <span className="se-affix">
              <span className="se-mute">$</span>
              {numInput(cap, setCap, () => void saveNumber("daily_usd_cap", cap, token.dailyUsdCap ?? null, "daily cap"), "Daily cap in dollars (empty = no cap)", "0.5", "cap")}
            </span>
          </Row>
          <Row label={C.jobs} data="jobs">
            {numInput(flight, setFlight, () => void saveNumber("max_in_flight", flight, token.maxInFlight ?? null, "jobs at once"), "Jobs at once (empty = no limit)", "1", "jobs")}
          </Row>
          <Row label={C.today} data="today">
            <span className="se-num" data-agent-status="today">
              {fmtUsd(token.spentTodayUsd)}{" "}
              <span className="se-mute">
                {token.dailyUsdCap === null ? "· no cap" : `of ${fmtUsd(token.dailyUsdCap)}`} · {token.inFlight ?? (st ? st.inFlight : 0)}
                {token.maxInFlight == null ? "" : ` of ${token.maxInFlight}`} running
              </span>
            </span>
          </Row>
          <Row label={C.setUp} data="setup">
            <span className="se-mute">{C.setUpLine}</span>
            <button type="button" className="se-btn sm" title={cmd} onClick={() => void copy(cmd, "Command")} data-agent-command>
              {C.claudeCode}
            </button>
          </Row>
        </div>
      )}
    </div>
  );
}
