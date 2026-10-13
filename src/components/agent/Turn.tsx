"use client";

// One turn of the in-app agent in the thread (Hairline A3, brief §5; round 7 CHANGES §4 "Agent turn stack" + "Tool-call
// line"; D16 the working line): the agent's parts in order — its text (ids in mono), one plain tool line per call (a 9 px
// chevron · the tool name in mono · the one-line summary · the duration; a refusal's summary in --m-red), the app's notes
// (the cap's words, "The agent stopped — send again.") — then, while it runs, ONE working line ("Working · list_jobs",
// mute 12.5, the running tint; no spinner), and once done the turn's cost under it only when it cost something
// ("≈ $0.02", mute, tabular). The owner's message is its own entry (avatar · You · time, the text).
import { Icon, WithIds } from "@/components/agent/parts";
import { AGENT_COPY, fmtMs } from "@/lib/agent/copy";
import { turnCostLabel } from "@/lib/agent/cost";
import type { AgentPart, TurnView } from "@/lib/agent/view";

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

/** WithIds + the full ids the tools answer with (a uuid in the agent's text is an id too: mono) */
function Ids({ text }: { text: string }) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(UUID_RE)) {
    if (m.index! > last) out.push(<WithIds key={`t${last}`} text={text.slice(last, m.index)} />);
    out.push(<span key={`u${m.index}`} className="ag-mono">{m[0]}</span>);
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(<WithIds key={`t${last}`} text={text.slice(last)} />);
  return <>{out}</>;
}

/** the agent's text: paragraphs on blank lines, single line breaks kept */
function Say({ text }: { text: string }) {
  const paras = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return (
    <>
      {paras.map((p, i) => (
        <p key={i} className="ag-text ag-say"><Ids text={p} /></p>
      ))}
    </>
  );
}

function Part({ p }: { p: AgentPart }) {
  if (p.type === "text") return <Say text={p.text} />;
  if (p.type === "note") return <p className={`ag-ev ag-note${p.tone === "red" ? " ag-red" : ""}`} data-note><WithIds text={p.text} /></p>;
  if (p.status === "start") return null; // a call in flight is the working line, not a tool line
  return (
    <div className={`ag-tool${p.status === "refused" ? " refused" : ""}`} data-tool={p.name} data-status={p.status}>
      {Icon.chevR(9, 2.6)}
      <span className="nm">{p.name}</span>
      {p.summary && <span className="sm"><WithIds text={p.summary} /></span>}
      {fmtMs(p.ms) && <span className="ms">{fmtMs(p.ms)}</span>}
    </div>
  );
}

/** The agent's body of a turn: text / tool lines / notes in order (tool lines grouped as CHANGES draws them: no gap). */
export function TurnBody({ turn, live, working }: { turn: TurnView; live: boolean; working: string | null }) {
  const groups: AgentPart[][] = [];
  for (const p of turn.parts) {
    const g = groups[groups.length - 1];
    if (p.type === "tool" && g && g[0]!.type === "tool") g.push(p);
    else groups.push([p]);
  }
  const cost = live ? null : turnCostLabel(turn.costUsd);
  return (
    <>
      {groups.map((g, i) =>
        g[0]!.type === "tool" ? (
          <div key={i} className="ag-tools">{g.map((p, k) => <Part key={k} p={p} />)}</div>
        ) : (
          <Part key={i} p={g[0]!} />
        ),
      )}
      {live && (
        <p className="ag-working" data-working aria-live="polite">
          {AGENT_COPY.working}
          {working && <>{" · "}<span className="ag-mono">{working}</span></>}
        </p>
      )}
      {cost && <p className="ag-cost" data-cost>{cost}</p>}
    </>
  );
}
