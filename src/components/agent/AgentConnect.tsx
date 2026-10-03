"use client";

// Agent › Connect (2026-10-02, Daniel: "a Connect page, nothing else"; opus5-changes/2026-10-02-mcp/PLAN.md). Claude
// (claude.ai, Claude Code, VS Code) reaches Realstagram through the MCP server at /api/mcp/<token>; this page makes
// and manages that token, on the Stone .st-cbox / .rt vocabulary (Costs), desktop and phone:
//   1  Connector URL — in full only right after it is made (Copy); afterwards masked "…/api/mcp/rs_8f3k…q2Lw"
//      (the hint the table keeps) with "New token" = rotate (a fresh URL, the old one stops working)
//   2  How to connect — claude.ai › Settings › Connectors · `claude mcp add` in a terminal · the same in VS Code
//   3  Safety — the agent on/off switch (off = the guard refuses every generate), the daily cap, jobs in flight
//   4  Status — created, last used, today's spend (this token's jobs, since 00:00 UTC), jobs in flight (the account's)
//   5  Revoke
// The page manages ONE token: the newest live one. Older live ones (made through the route) are named in one line
// with "Revoke them". /api/account/api-tokens; every write answers with the whole state, which replaces ours.

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { confirm } from "@/components/ui/Dialog";
import { ToastHost, toast } from "@/components/ui/feedback";
import type { TokenView } from "@/lib/mcp/auth";
import { fmtUsd } from "@/lib/pricing";

const ROUTE = "/api/account/api-tokens";
const PROD_ORIGIN = "https://www.realstagram.ai";
const URL_HOLDER = "<your connector URL>";

type State = { tokens: TokenView[]; inFlight: number };
type Answer = Partial<State> & { error?: unknown; token?: string; id?: string; oldRevoked?: boolean; notSetUp?: string };

async function call(method: "GET" | "POST" | "PATCH" | "DELETE", body?: Record<string, unknown>): Promise<Answer> {
  const res = await fetch(ROUTE, {
    method,
    cache: "no-store",
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const a = (await res.json().catch(() => ({}))) as Answer;
  if (!res.ok) throw new Error(String(a.error ?? `HTTP ${res.status}`));
  return a;
}

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "never";
/** "2.5" → 2.5, "" → null (no cap / no limit), anything else → NaN (the route says why) */
const numOrNull = (s: string): number | null => (s.trim() === "" ? null : Number(s));
const numText = (n: number | null) => (n === null ? "" : String(n));

function Box({ title, children, data }: { title: string; children: ReactNode; data?: string }) {
  return (
    <section className="st-cbox st-rates" data-agent-box={data} style={{ gap: 10 }}>
      <span className="st-ch">{title}</span>
      {children}
    </section>
  );
}

function Code({ text }: { text: string }) {
  return (
    <code className="rs-mono" style={{ display: "block", background: "var(--surface-3)", borderRadius: 10, padding: "8px 10px",
      fontSize: 12, lineHeight: 1.5, overflowWrap: "anywhere", color: "var(--text)" }}>
      {text}
    </code>
  );
}

export default function AgentConnect() {
  const [st, setSt] = useState<State | null>(null);
  const [notSetUp, setNotSetUp] = useState<string | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [fresh, setFresh] = useState<{ id: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState(PROD_ORIGIN);
  const [cap, setCap] = useState("");
  const [flight, setFlight] = useState("");

  const token = st && st.tokens.length > 0 ? st.tokens[st.tokens.length - 1] : null;
  const older = st ? st.tokens.slice(0, -1) : [];

  /** the server's state → ours (and the two number fields follow the token) */
  const take = useCallback((a: Answer) => {
    if (!a.tokens) return;
    const next = { tokens: a.tokens, inFlight: a.inFlight ?? 0 };
    setSt(next);
    const t = next.tokens[next.tokens.length - 1];
    setCap(t ? numText(t.dailyUsdCap) : "");
    setFlight(t ? numText(t.maxInFlight) : "");
  }, []);

  useEffect(() => {
    // the connector URL points at production; on the dev server, at the dev server (same database)
    queueMicrotask(() => {
      if (/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)) setOrigin(window.location.origin);
    });
    let on = true;
    call("GET")
      .then((a) => {
        if (!on) return;
        if (a.notSetUp) setNotSetUp(a.notSetUp);
        else take(a);
      })
      .catch((e: unknown) => on && setLoadErr(e instanceof Error ? e.message : String(e)));
    return () => {
      on = false;
    };
  }, [take]);

  /** one write; null = it failed (a toast said why) */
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
    const ok = await confirm({
      title: "Make a new connector URL?",
      body: "The current URL stops working at once — paste the new one into your connectors.",
      confirmLabel: "Make a new URL",
    });
    if (!ok) return;
    const a = await send("POST", { replace: token.id }, "make a new connector URL");
    showFresh(a);
    if (a?.oldRevoked === false) toast({ title: "The old URL still works", detail: "It could not be revoked — revoke it below." });
  };

  const revoke = async (ids: string[], title: string) => {
    const ok = await confirm({
      title,
      body: "Claude can no longer reach Realstagram with it. Jobs it already started keep running.",
      confirmLabel: ids.length > 1 ? `Revoke ${ids.length} URLs` : "Revoke",
      danger: true,
    });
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
  const urlForCmd = freshHere ? freshHere.url : URL_HOLDER;
  const cmd = `claude mcp add --transport http realstagram ${urlForCmd}`;
  const dim = { color: "var(--text-3)", fontSize: 12, lineHeight: 1.45 } as const;
  const numInput = (value: string, set: (s: string) => void, save: () => void, label: string, step: string) => (
    <input className="rs-input" type="number" min={0} step={step} inputMode="decimal" aria-label={label} placeholder="none"
      value={value} disabled={!token || busy} onChange={(e) => set(e.target.value)} onBlur={save}
      onKeyDown={(e) => { if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur(); }}
      style={{ width: 84, flex: "none", padding: "4px 8px", textAlign: "right" }} />
  );

  let urlBody: ReactNode;
  if (notSetUp) urlBody = <span className="st-cempty" data-agent-not-set-up>{notSetUp}</span>;
  else if (loadErr) urlBody = <span className="st-cempty">{loadErr}</span>;
  else if (!st) urlBody = <span className="st-cempty">Loading…</span>;
  else if (!token) {
    urlBody = (
      <>
        <span style={{ fontSize: "var(--t-sm)", color: "var(--text-2)" }}>No connector yet. Make one, then add it to Claude.</span>
        <div>
          <button type="button" className="st-btn primary" disabled={busy} onClick={() => void create()} data-agent-create>
            Create connector URL
          </button>
        </div>
      </>
    );
  } else if (freshHere) {
    urlBody = (
      <>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input className="rs-input rs-mono" readOnly value={freshHere.url} aria-label="Connector URL"
            onFocus={(e) => e.currentTarget.select()} style={{ flex: "1 1 260px", minWidth: 0, fontSize: 12 }} data-agent-url />
          <button type="button" className="st-btn primary" onClick={() => void copy(freshHere.url, "URL")} data-agent-copy>Copy</button>
        </div>
        <span style={dim}>Shown in full only now — copy it. Whoever holds this URL acts as you, within the limits below.</span>
      </>
    );
  } else {
    urlBody = (
      <>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span className="rs-mono" data-agent-url-masked
            style={{ flex: "1 1 220px", minWidth: 0, fontSize: 13, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            …/api/mcp/{token.hint || "rs_…"}
          </span>
          <button type="button" className="st-btn" disabled={busy} onClick={() => void rotate()} data-agent-rotate
            style={{ background: "var(--surface-3)" }} /* .st-btn's own fill is the box's: the pill would vanish */>
            New token
          </button>
        </div>
        <span style={dim}>The full URL was shown once, when it was made. Lost it? Make a new token — the old URL stops working.</span>
      </>
    );
  }

  const cards: { title: string; body: ReactNode; copyText?: string }[] = [
    {
      title: "claude.ai",
      body: <span>Settings › Connectors › <b style={{ fontWeight: 600 }}>Add custom connector</b> → paste the URL.</span>,
      copyText: freshHere?.url,
    },
    { title: "Claude Code", body: <>In a terminal:<Code text={cmd} /></>, copyText: freshHere ? cmd : undefined },
    { title: "VS Code", body: <>The same command in VS Code&apos;s terminal:<Code text={cmd} /></>, copyText: freshHere ? cmd : undefined },
  ];

  return (
    <>
      <div className="st-head">
        <span className="st-title">Agent</span>
        <span className="st-sub">connect Claude to Realstagram</span>
      </div>
      <div className="st-body" data-agent-page>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 960 }}>
          <Box title="Connector URL" data="url">
            {urlBody}
            {older.length > 0 && (
              <span style={dim} data-agent-older>
                {older.length === 1 ? "An older connector URL still works. " : `${older.length} older connector URLs still work. `}
                <button type="button" className="st-link" disabled={busy}
                  onClick={() => void revoke(older.map((t) => t.id), older.length === 1 ? "Revoke the older URL?" : `Revoke ${older.length} older URLs?`)}>
                  Revoke {older.length === 1 ? "it" : "them"}
                </button>
              </span>
            )}
          </Box>

          <div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }} data-agent-howto>
              {cards.map((c) => (
                <section key={c.title} className="st-cbox" style={{ gap: 8, fontSize: "var(--t-sm)", color: "var(--text-2)", lineHeight: 1.5 }}>
                  <div style={{ display: "flex", alignItems: "baseline" }}>
                    <span className="st-ch" style={{ flex: 1, marginBottom: 0, color: "var(--text)" }}>{c.title}</span>
                    {c.copyText && (
                      <button type="button" className="st-link" onClick={() => void copy(c.copyText!, c.title === "claude.ai" ? "URL" : "Command")}>
                        Copy
                      </button>
                    )}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{c.body}</div>
                </section>
              ))}
            </div>
            <p style={{ margin: "10px 2px 0", fontSize: "var(--t-sm)", color: "var(--text-2)" }}>
              Then just talk to it. From Claude Code on your Mac it can also upload your local files.
            </p>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, alignItems: "start" }}>
            <Box title="Safety" data="safety">
              <div className="rt" style={{ alignItems: "center" }}>
                <span>Agent {token ? (token.paused ? "off" : "on") : ""}</span>
                <button type="button" role="switch" aria-checked={!!token && !token.paused} aria-label="Agent on"
                  className={`st-toggle${token && !token.paused ? " on" : ""}`} disabled={!token || busy} data-agent-switch
                  title={token?.paused ? "off — every generate is refused" : "on — the agent may start jobs"}
                  onClick={() => token && void send("PATCH", { id: token.id, paused: !token.paused }, token.paused ? "switch the agent on" : "switch the agent off")} />
              </div>
              <span style={{ ...dim, marginTop: -6 }}>Off = every generate is refused; reading still works.</span>
              <div className="rt" style={{ alignItems: "center" }}>
                <span>Daily cap ($)</span>
                {numInput(cap, setCap, () => void saveNumber("daily_usd_cap", cap, token?.dailyUsdCap ?? null, "daily cap"), "Daily cap in dollars (empty = no cap)", "0.5")}
              </div>
              <span style={{ ...dim, marginTop: -6 }}>What its jobs may spend per day (UTC); a job that would pass it is refused.</span>
              <div className="rt" style={{ alignItems: "center" }}>
                <span>Jobs in flight</span>
                {numInput(flight, setFlight, () => void saveNumber("max_in_flight", flight, token?.maxInFlight ?? null, "jobs in flight"), "Max jobs in flight (empty = no limit)", "1")}
              </div>
              <span style={{ ...dim, marginTop: -6 }}>How many jobs may run at once — the whole account&apos;s count.</span>
            </Box>

            <Box title="Status" data="status">
              {([
                ["Created", token ? when(token.createdAt) : "—"],
                ["Last used", token ? when(token.lastUsedAt) : "—"],
                ["Today's spend", token ? `${fmtUsd(token.spentTodayUsd)}${token.dailyUsdCap === null ? "" : ` of ${fmtUsd(token.dailyUsdCap)}`}` : "—"],
                ["In flight", st ? `${st.inFlight}${token?.maxInFlight == null ? "" : ` of ${token.maxInFlight}`}` : "—"],
              ] as const).map(([k, v]) => (
                <div key={k} className="rt" data-agent-status={k}>
                  <span>{k}</span>
                  <b className="num">{v}</b>
                </div>
              ))}
            </Box>
          </div>

          {token && (
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", padding: "0 2px" }}>
              <button type="button" className="st-link" disabled={busy} data-agent-revoke
                onClick={() => void revoke([token.id], "Revoke the connector URL?")}>
                Revoke
              </button>
              <span style={dim}>The URL stops working at once; jobs it started keep running.</span>
            </div>
          )}
        </div>
      </div>
      <ToastHost />
    </>
  );
}
