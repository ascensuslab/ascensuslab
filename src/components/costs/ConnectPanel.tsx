"use client";

// The Claude connector: a box on Settings (`/settings#connect` scrolls to it — the account menu's Connect). The route is
// /api/account/api-tokens; the URL is shown in full only right after it is made; New token = rotate; the switch, the daily
// cap, jobs in flight, the status, Revoke.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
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

/** The box's words (the title is the brief's; "Connected" / "Off" are the Agent tab's Connect button's, AgentConnect's). */
export const CONNECT_COPY = {
  title: "Claude connector",
  connected: "Connected",
  off: "Off",
} as const;

/** The id the box carries: /settings#connect (the account menu's Connect) lands on
*  it. */
export const CONNECT_ANCHOR = "connect";

/** The connector's own tokens (oldest first): every live token but the machine keys (auth.ts MACHINE_TOKEN_PREFIX). */
export const connectorTokens = (st: ConnectState | null): TokenView[] => (st ? st.tokens.filter((t) => !isMachineTokenName(t.name)) : []);
/** The machine keys (a server pipeline's), listed on their own line. */
export const machineTokens = (st: ConnectState | null): TokenView[] => (st ? st.tokens.filter((t) => isMachineTokenName(t.name)) : []);

/** The newest live connector token decides the word: "Connected" (on), "Off" (switched off), none (no token yet). */
export function connectionWord(st: ConnectState | null): "connected" | "off" | "none" | null {
  if (!st) return null;
  const own = connectorTokens(st);
  const t = own[own.length - 1];
  return !t ? "none" : t.paused ? "off" : "connected";
}

/** The tokens' state, read once per mount (the button's word) and replaced by every write's answer. */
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

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "never");
const numOrNull = (s: string): number | null => (s.trim() === "" ? null : Number(s));
const numText = (n: number | null) => (n === null ? "" : String(n));

function Sec({ label, children, data }: { label: string; children: ReactNode; data?: string }) {
  return (
    <section className="cn-sec" data-agent-box={data}>
      <span className="l">{label}</span>
      {children}
    </section>
  );
}

/** The box's contents (desktop and phone alike) — the Agent tab's Connect panel body, unchanged. */
export function ConnectBody({ st, notSetUp, take }: { st: ConnectState | null; notSetUp: string | null; take: (a: Answer) => void }) {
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
    if (a?.token && a.id) setFresh({ id: a.id, url: `${origin}/api/mcp/${a.token}` });
  };
  const create = async () => showFresh(await send("POST", {}, "create the connector URL"));
  const rotate = async () => {
    if (!token) return;
    const ok = await confirm({ title: "Make a new connector URL?", body: "The current URL stops working at once — paste the new one into your connectors.", confirmLabel: "Make a new URL" });
    if (!ok) return;
    const a = await send("POST", { replace: token.id }, "make a new connector URL");
    showFresh(a);
    if (a?.oldRevoked === false) toast({ title: "The old URL still works", detail: "It could not be revoked — revoke it below." });
  };
  const revoke = async (ids: string[], title: string) => {
    const ok = await confirm({ title, body: `Claude can no longer reach ${BRAND.name} with it. Jobs it already started keep running.`, confirmLabel: ids.length > 1 ? `Revoke ${ids.length} URLs` : "Revoke", danger: true });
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

  const freshHere = fresh && token && fresh.id === token.id ? fresh : null;
  const cmd = `claude mcp add --transport http ${BRAND.slug} ${freshHere ? freshHere.url : URL_HOLDER}`;
  const numInput = (value: string, set: (s: string) => void, save: () => void, label: string, step: string) => (
    <input type="number" min={0} step={step} inputMode="decimal" aria-label={label} placeholder="none" value={value} disabled={!token || busy}
      onChange={(e) => set(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur(); }} />
  );

  let urlBody: ReactNode;
  if (notSetUp) urlBody = <span className="cn-dim" data-agent-not-set-up>{notSetUp}</span>;
  else if (!st) urlBody = <span className="cn-dim">Loading…</span>;
  else if (!token) {
    urlBody = (
      <>
        <span className="cn-dim">No connector yet. Make one, then add it to Claude.</span>
        <div className="cn-row"><button type="button" className="cn-btn pri" disabled={busy} onClick={() => void create()} data-agent-create>Create connector URL</button></div>
      </>
    );
  } else if (freshHere) {
    urlBody = (
      <>
        <div className="cn-row">
          <input className="cn-url" readOnly value={freshHere.url} aria-label="Connector URL" onFocus={(e) => e.currentTarget.select()} data-agent-url />
          <button type="button" className="cn-btn pri" onClick={() => void copy(freshHere.url, "URL")} data-agent-copy>Copy</button>
        </div>
        <span className="cn-dim">Shown in full only now — copy it. Whoever holds this URL acts as you, within the limits below.</span>
      </>
    );
  } else {
    urlBody = (
      <>
        <div className="cn-row">
          <span className="cn-url" data-agent-url-masked>…/api/mcp/{token.hint || "rs_…"}</span>
          <button type="button" className="cn-btn" disabled={busy} onClick={() => void rotate()} data-agent-rotate>New token</button>
        </div>
        <span className="cn-dim">The full URL was shown once, when it was made. Lost it? Make a new token — the old URL stops working.</span>
      </>
    );
  }

  return (
    <>
      <Sec label="Connector URL" data="url">
        {urlBody}
        {older.length > 0 && (
          <span className="cn-dim" data-agent-older>
            {older.length === 1 ? "An older connector URL still works. " : `${older.length} older connector URLs still work. `}
            <button type="button" className="cn-link" disabled={busy}
              onClick={() => void revoke(older.map((t) => t.id), older.length === 1 ? "Revoke the older URL?" : `Revoke ${older.length} older URLs?`)}>
              Revoke {older.length === 1 ? "it" : "them"}
            </button>
          </span>
        )}
        {machines.map((m) => (
          <span key={m.id} className="cn-dim" data-agent-machine>
            Machine key · {m.name.slice(MACHINE_TOKEN_PREFIX.length) || "pipeline"} · made {when(m.createdAt)} — used by a server pipeline, not a connector URL.{" "}
            <button type="button" className="cn-link" disabled={busy} onClick={() => void revoke([m.id], "Revoke this machine key?")}>Revoke</button>
          </span>
        ))}
      </Sec>
      <Sec label="How to connect" data="howto">
        <span className="cn-dim"><b style={{ color: "var(--m-ink)", fontWeight: 600 }}>claude.ai</b> · Settings › Connectors › Add custom connector → paste the URL.</span>
        <span className="cn-dim"><b style={{ color: "var(--m-ink)", fontWeight: 600 }}>Claude Code</b> · in a terminal (VS Code&apos;s too):</span>
        <div className="cn-row">
          <code className="cn-code" style={{ flex: 1 }}>{cmd}</code>
          {freshHere && <button type="button" className="cn-btn" onClick={() => void copy(cmd, "Command")}>Copy</button>}
        </div>
        <span className="cn-dim">Then just talk to it. From Claude Code on your Mac it can also upload your local files.</span>
      </Sec>
      <Sec label="Safety" data="safety">
        <div className="cn-kv">
          <span>Agent {token ? (token.paused ? "off" : "on") : ""}</span>
          <button type="button" role="switch" aria-checked={!!token && !token.paused} aria-label="Agent on" className={`cn-tog${token && !token.paused ? " on" : ""}`}
            disabled={!token || busy} data-agent-switch title={token?.paused ? "off — every generate is refused" : "on — the agent may start jobs"}
            onClick={() => token && void send("PATCH", { id: token.id, paused: !token.paused }, token.paused ? "switch the agent on" : "switch the agent off")} />
        </div>
        <span className="cn-dim">Off = every generate is refused; reading still works.</span>
        <div className="cn-kv"><span>Daily cap ($)</span>{numInput(cap, setCap, () => void saveNumber("daily_usd_cap", cap, token?.dailyUsdCap ?? null, "daily cap"), "Daily cap in dollars (empty = no cap)", "0.5")}</div>
        <span className="cn-dim">What its jobs may spend per day (UTC); a job that would pass it is refused.</span>
        <div className="cn-kv"><span>Jobs in flight</span>{numInput(flight, setFlight, () => void saveNumber("max_in_flight", flight, token?.maxInFlight ?? null, "jobs in flight"), "Max jobs in flight (empty = no limit)", "1")}</div>
        <span className="cn-dim">How many jobs may run at once — the whole account&apos;s count.</span>
      </Sec>
      <Sec label="Status" data="status">
        {([
          ["Created", token ? when(token.createdAt) : "—"],
          ["Last used", token ? when(token.lastUsedAt) : "—"],
          ["Today's spend", token ? `${fmtUsd(token.spentTodayUsd)}${token.dailyUsdCap === null ? "" : ` of ${fmtUsd(token.dailyUsdCap)}`}` : "—"],
          ["In flight", st ? `${st.inFlight}${token?.maxInFlight == null ? "" : ` of ${token.maxInFlight}`}` : "—"],
        ] as const).map(([k, v]) => (
          <div key={k} className="cn-kv" data-agent-status={k}><span>{k}</span><b>{v}</b></div>
        ))}
      </Sec>
      {token && (
        <div className="cn-row" style={{ alignItems: "baseline" }}>
          <button type="button" className="cn-link" disabled={busy} data-agent-revoke onClick={() => void revoke([token.id], "Revoke the connector URL?")}>Revoke</button>
          <span className="cn-dim">The URL stops working at once; jobs it started keep running.</span>
        </div>
      )}
    </>
  );
}

/** The box, pure on the tokens' state (the golden renders it): the title row (+ "Connected" / "Off") over the body. */
export function ConnectBoxView({ st, notSetUp, take }: { st: ConnectState | null; notSetUp: string | null; take: (a: Answer) => void }) {
  const word = connectionWord(st);
  return (
    <>
      <div className="cn-head">
        <span className="st-ch">{CONNECT_COPY.title}</span>
        {word === "connected" || word === "off" ? (
          <span className={`cn-word${word === "connected" ? " on" : ""}`} data-connect-word={word}>
            {word === "connected" ? CONNECT_COPY.connected : CONNECT_COPY.off}
          </span>
        ) : null}
      </div>
      <div className="cn-grid">
        <ConnectBody st={st} notSetUp={notSetUp} take={take} />
      </div>
    </>
  );
}

/** Settings' "Claude connector" box: reads the tokens once (GET only until the owner acts) and, when the page was opened
*  at /settings#connect, brings itself into view inside the page's own scroller (never the window — no page scroll). */
export function ConnectBox({ className = "co-keys co-connect" }: { className?: string }) {
  const conn = useConnection();
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const toBox = () => {
      if (window.location.hash !== `#${CONNECT_ANCHOR}`) return;
      const el = ref.current;
      const scroller = el?.closest(".co-page, .cp-page") as HTMLElement | null;
      if (!el || !scroller) return;
      scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8;
    };
    toBox();
    window.addEventListener("hashchange", toBox);
    return () => window.removeEventListener("hashchange", toBox);
  }, []);
  return (
    <section ref={ref} id={CONNECT_ANCHOR} className={className} aria-label={CONNECT_COPY.title} data-connect-box>
      <ConnectBoxView st={conn.st} notSetUp={conn.notSetUp} take={conn.take} />
    </section>
  );
}
