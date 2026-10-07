"use client";

// The workflow editor /workflows/<id> (slice U4, 2026-10-07 — design/handoff-workflows-2026-10-07/CHANGES.md "Editor
// `/workflows/<id>` — direction A" + "Editor · turn 4 (Daniel's board notes)", which overrides the first where they
// differ; Daniel on the canvas draft: "I love this, this is what we need to do"). Desktop: the header ("Workflows ›" ·
// the name, editable · "system · your first edit saves a copy of your own" / "Saved · 09:14 · v3" / "Not saved" · the
// run on the board · Validate · Save as preset · Run → the Run sheet), then the canvas (Canvas.tsx) and — while a
// node is selected, or on an empty board — the inspector rail 360 (Inspector.tsx). The page never scrolls.
// Phone: read-only — "Editing is on the desktop. You can run it from here.", the inputs as "input · type / label", the
// steps as kind · model · cost · "from · …", the cost + Run 132×48 pinned. Nothing free is priced (FR, 2026-10-07 — Daniel:
// "if it's free just don't display"): a free node has no cost, the pin and the run line name only what costs.
// Keys: ⌘Z / ⇧⌘Z undo / redo · ⌘S validate (and save when it passes) · Backspace / Delete removes the selected wire or
// node · Esc clears the selection · "/" (or space on the board) opens the node search.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import SpendChip from "@/components/costs/SpendChip";
import { toast } from "@/components/ui/feedback";
import { useIsPhone } from "@/lib/useIsPhone";
import { getWorkflow, saveWorkflow } from "@/lib/workflows/client";
import { isTerminalRun } from "@/lib/workflows/types";
import { OUT_ID, fromWords, inputTypeWord, nodeHead, type ProblemAct } from "./graph";
import Canvas from "./Canvas";
import Inspector from "./Inspector";
import ValidationBanner from "./ValidationBanner";
import { useEditorState, type EditorState } from "./useEditorState";
import { statusWords } from "./meta";

const money = (n: number) => (n >= 0.1 ? `$${n.toFixed(2)}` : n > 0 ? `$${Number(n.toPrecision(2))}` : "$0");

function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** "run c2f9 · running · runs on the server" — the run on the board, while it lives or for half an hour after */
function runLine(st: EditorState, now: number): { text: string; id: string } | null {
  const r = st.run;
  if (!r) return null;
  const short = r.id.slice(0, 4);
  if (!isTerminalRun(r.status)) return { id: r.id, text: `run ${short} · ${r.status === "paused" ? "paused" : r.status === "queued" ? "queued" : "running"} · runs on the server` };
  const end = r.finishedAt ? new Date(r.finishedAt).getTime() : 0;
  if (!end || now - end > 30 * 60_000) return null;
  if (r.status === "done") {
    const spent = [r.cost.paidUsd > 0 ? `${money(r.cost.paidUsd)} · your key` : "", r.cost.llmUsd > 0 ? `${money(r.cost.llmUsd)} · app` : ""].filter(Boolean).join(" + ");
    return { id: r.id, text: `run ${short} · done${spent ? ` · ${spent}` : ""}` };
  }
  if (r.status === "failed") {
    const k = st.def.steps.findIndex((s) => (st.item ?? r).steps.some((x) => x.key === s.key && x.status === "failed"));
    return { id: r.id, text: `run ${short} · failed${k >= 0 ? ` at step ${k + 1}` : ""}${r.cost.paidUsd > 0 ? "" : " · nothing charged"}` };
  }
  return { id: r.id, text: `run ${short} · cancelled` };
}

function PhoneView({ st }: { st: EditorState }) {
  const est = st.meta.estimate;
  // the pin's words: who pays what costs — "your key · + ≈ $0.01 · app", "app" (the LLM alone); nothing when nothing costs
  const pinWords = !est
    ? "priced in the Run sheet"
    : est.paidUsd > 0
      ? `your key${est.llmUsd > 0 ? ` · + ≈ ${money(est.llmUsd)} · app` : ""}`
      : est.llmUsd > 0
        ? "app"
        : "";
  const inWords = (key: string) => {
    const ws = st.graph.wires.filter((w) => w.to.node === `st:${key}`);
    const names = [...new Set(ws.map((w) => fromWords(st.def, w.from)))];
    return names.length ? names.slice(0, 4).join(", ") + (names.length > 4 ? ` +${names.length - 4}` : "") : null;
  };
  return (
    <div className="we-phone">
      <Link className="we-phone-back" href="/workflows">
        ‹ Workflows
      </Link>
      <h1>{st.def.name}</h1>
      <span className="status">{statusWords(st.meta, st.dirty)}</span>
      <div className="we-desk">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <path d="M8 20h8 M12 16v4" />
        </svg>
        Editing is on the desktop. You can run it from here.
      </div>
      <h2>
        Inputs <span className="num">{st.def.inputs.length}</span>
      </h2>
      {st.def.inputs.map((i) => (
        <div key={i.key} className="we-pcard">
          <span>
            <b>input</b> · {inputTypeWord(i)}
          </span>
          <span className="l">{i.label ?? i.key}</span>
        </div>
      ))}
      <h2>
        Steps <span className="num">{st.def.steps.length}</span>
      </h2>
      {st.nodes
        .filter((n) => n.role === "step")
        .map((n) => {
          const from = inWords(n.key);
          return (
            <div key={n.id} className="we-pcard step">
              <span className="r">
                <span className="disc">{n.n}</span>
                <b>{nodeHead(n.head).lead}</b>
                {n.head.model && <span className="m">· {n.head.model}</span>}
              </span>
              {n.head.rate && <span className="c">{n.head.rate}</span>}
              {from && <span className="f">from · {from}</span>}
            </div>
          );
        })}
      <div className="we-pin">
        <span className="cost">
          {(!est || est.usd > 0) && <b>{est ? `≈ ${money(est.usd)}` : "—"}</b>}
          {pinWords && <span>{pinWords}</span>}
        </span>
        <button type="button" className="run" onClick={() => void st.actions.openSheet()} disabled={!st.meta.ref}>
          Run
        </button>
      </div>
    </div>
  );
}

export default function Editor({ id, model }: { id: string; model: string | null }) {
  const st = useEditorState({ id, model });
  const phone = useIsPhone();
  const router = useRouter();
  const now = useNow();
  const [paletteOpen, setPaletteOpen] = useState(false);
  // an empty board opens the palette once ("New")
  const [autoPal, setAutoPal] = useState(false);
  if (!autoPal && st.status === "ready" && !st.def.steps.length && !st.def.inputs.length && !st.meta.readOnly) {
    setAutoPal(true);
    setPaletteOpen(true);
  }
  // the name: edited in place, one undo step per edit
  const [name, setName] = useState<string | null>(null);
  const shownName = name ?? st.def.name;
  const readOnly = st.meta.readOnly;

  const onAct = (a: ProblemAct) => {
    switch (a.t) {
      case "goto":
      case "pick":
        st.actions.goto(a.node);
        break;
      case "addInput":
        st.actions.addInputFor(a.type, a.item, a.to);
        break;
      case "removeWire":
        st.actions.removeWire(a.wire);
        break;
      case "setModel":
        void st.actions.pickModel(a.step, a.model);
        break;
    }
  };
  const duplicateRef = async (ref: string) => {
    try {
      const a = await getWorkflow(ref);
      const { slug: _s, ...rest } = a.definition;
      void _s;
      const out = await saveWorkflow({ ...rest, name: `${a.name} (copy)`.slice(0, 80), version: 1 });
      router.push(`/workflows/${out.id}`);
    } catch (e) {
      toast({ kind: "err", title: "Not duplicated", detail: e instanceof Error ? e.message : String(e) });
    }
  };
  const retry = () => {
    const r = st.item ?? st.run;
    void st.actions.openSheet(r?.inputs ?? undefined);
  };

  // keys
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (!!t.closest("input,textarea,select") || t.isContentEditable);
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!readOnly) void st.actions.validate();
        return;
      }
      if (typing) return;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) st.actions.redo();
        else st.actions.undo();
        return;
      }
      // Backspace / Delete only from the board (a button in the inspector keeps the focus elsewhere)
      const onBoard = !t || t === document.body || !!t.closest(".we-canvas");
      if ((e.key === "Backspace" || e.key === "Delete") && !readOnly && onBoard) {
        if (st.selectedWire) {
          e.preventDefault();
          st.actions.removeWire(st.selectedWire);
        } else if (st.selected && st.selected !== OUT_ID) {
          e.preventDefault();
          st.actions.removeNode(st.selected);
        }
        return;
      }
      if (e.key === "Escape" && !paletteOpen) {
        st.actions.select(null);
        st.actions.selectWire(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [st.actions, st.selected, st.selectedWire, readOnly, paletteOpen]);

  const line = useMemo(() => runLine(st, now), [st, now]);
  const blocked = st.problems.length > 0;
  const railOpen = !!st.selected || (!readOnly && st.status === "ready" && !st.def.steps.length);

  if (st.status === "missing")
    return (
      <div className="we">
        <div className="st-head">
          <Link className="we-crumb" href="/workflows">
            Workflows
          </Link>
          <span className="we-crumbsep">›</span>
        </div>
        <div className="we-missing">
          <span>{st.loadError ?? "No workflow here."}</span>
          <Link className="st-link" href="/workflows">
            All workflows
          </Link>
        </div>
      </div>
    );

  if (phone)
    return <PhoneView st={st} />;

  return (
    <div className="we">
      <div className="st-head we-head">
        <Link className="we-crumb" href="/workflows">
          Workflows
        </Link>
        <span className="we-crumbsep">›</span>
        <input
          className="we-name"
          value={shownName}
          readOnly={readOnly}
          size={Math.max(8, Math.min(40, shownName.length + 1))}
          aria-label="The workflow’s name"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            if (name !== null && name.trim() && name !== st.def.name) st.actions.setName(name.trim());
            setName(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") {
              setName(null);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <span className="we-status">{st.status === "loading" ? "" : statusWords(st.meta, st.dirty)}</span>
        <span className="st-spacer" />
        {line && (
          <Link className="we-runline" href={`/runs/${line.id}`}>
            {line.text}
          </Link>
        )}
        {readOnly && (
          <button
            type="button"
            className="we-hbtn"
            disabled={st.busy !== null}
            onClick={async () => {
              const nid = await st.actions.duplicate();
              if (nid) router.push(`/workflows/${nid}`);
            }}
          >
            Duplicate
          </button>
        )}
        <button type="button" className="we-hbtn" disabled={st.busy !== null || st.status !== "ready"} onClick={() => void st.actions.validate()}>
          Validate
        </button>
        <button type="button" className="we-hbtn" disabled={st.busy !== null || blocked || st.status !== "ready" || !st.def.inputs.length} onClick={() => void st.actions.openSheet()}>
          Save as preset
        </button>
        <button type="button" className="we-hbtn primary" disabled={st.busy !== null || blocked || st.status !== "ready"} onClick={() => void st.actions.openSheet()}>
          Run
        </button>
        <SpendChip />
      </div>
      <div className={`we-body${railOpen ? " rail" : ""}`}>
        <Canvas
          st={st}
          banner={<ValidationBanner banner={st.banner} onAct={onAct} onClose={st.actions.clearBanner} />}
          paletteOpen={paletteOpen}
          setPaletteOpen={setPaletteOpen}
          onRetry={retry}
          onDuplicateRef={(ref) => void duplicateRef(ref)}
        />
        {railOpen && <Inspector st={st} onAct={onAct} />}
      </div>
    </div>
  );
}

