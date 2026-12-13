"use client";

// The Prompt tool's model chip and menu (Create · Studio slice 2 — handoff 4a, board CB-B4): one flat list — Gemini 4
// Neon, Gemini 3.8 Flash, Grok 4.7 (HELPER_MODELS, those the catalog holds) and the one in use — each row a tick, a
// mark, the name, and what it takes as icons on the right (picture, reel). Models that can't see pictures are not
// listed. One that can't take something ticked is greyed, the reason in its tooltip. "All models" searches every
// OpenRouter model that sees pictures.

import { useMemo, useRef, useState } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { Icon } from "@/components/blueprints/bits";
import { HELPER_MODELS, helperRefusal } from "@/lib/studio/helper";
import type { LlmEntry } from "@/lib/models/types";

/** a model's mark: two letters of its name ("Ge", "Gr") */
export const markOf = (name: string) => (name.replace(/[^A-Za-z]/g, "").slice(0, 2) || "AI").replace(/^(.)(.)/, (_m, a: string, b: string) => a.toUpperCase() + b.toLowerCase());

function Takes({ m }: { m: LlmEntry }) {
  return (
    <span className="tk" aria-label={`Reads ${[m.vision ? "pictures" : "", m.video ? "reels" : ""].filter(Boolean).join(" and ")}`}>
      {m.vision ? <span title="Sees pictures">{Icon.image(13)}</span> : null}
      {m.video ? <span title="Watches reels">{Icon.film(13)}</span> : null}
    </span>
  );
}

export default function LlmMenu({ llms, value, pics, onPick, short: shortIds = HELPER_MODELS }: {
  llms: readonly LlmEntry[] | null;
  value: string;
  pics: readonly { kind: "image" | "video"; off?: boolean }[];
  onPick: (modelId: string) => void;
  /** EP3: the menu's short list (the rest behind "All models"); default the Prompt tool's */
  short?: readonly string[];
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const cur = llms?.find((m) => m.modelId === value) ?? null;
  const short = useMemo(() => {
    const ids = [...shortIds, ...(shortIds.includes(value) ? [] : [value])];
    return ids.flatMap((id) => llms?.find((m) => m.modelId === id) ?? []);
  }, [llms, value, shortIds]);
  const found = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (llms ?? []).filter((m) => !n || `${m.name} ${m.vendor} ${m.modelId}`.toLowerCase().includes(n)).slice(0, 80);
  }, [llms, q]);
  const rows = all ? found : short;
  const close = () => {
    setOpen(false);
    setAll(false);
    setQ("");
  };
  return (
    <>
      <button ref={btn} type="button" className="hb-chip hb-model" aria-haspopup="menu" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))} title={cur ? `${cur.name} · ${cur.modelId} · on your OpenRouter key` : value}>
        <span className="hb-mk">{markOf(cur?.name ?? value.split("/").pop() ?? "")}</span>
        <span className="v">{cur?.name ?? (llms ? value : "Loading…")}</span>
        {Icon.chevron(11)}
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={close} className="hb-pop hb-llms" role="menu" label="Model">
        {all ? (
          <label className="hb-search">
            <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <circle cx="11" cy="11" r="6.5" />
              <path d="M16 16l4.5 4.5" />
            </svg>
            <input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search models that see pictures" aria-label="Search models" />
          </label>
        ) : null}
        <div className="hb-list">
          {rows.map((m) => {
            const why = helperRefusal({ name: m.name, vision: m.vision, video: m.video }, pics);
            return (
              <button
                key={m.modelId}
                type="button"
                role="menuitemradio"
                aria-checked={m.modelId === value}
                aria-disabled={!!why}
                className={`hb-row${m.modelId === value ? " on" : ""}${why ? " no" : ""}`}
                title={why ?? `${m.name} · ${m.vendor}`}
                onClick={() => {
                  if (why) return;
                  onPick(m.modelId);
                  close();
                }}
              >
                <span className="ck">{m.modelId === value ? Icon.check(12) : null}</span>
                <span className="hb-mk">{markOf(m.name)}</span>
                <span className="nm">{m.name}</span>
                <Takes m={m} />
              </button>
            );
          })}
          {all && !found.length ? <div className="hb-empty">No model that sees pictures has that name.</div> : null}
        </div>
        {!all ? (
          <button type="button" className="hb-row hb-all" onClick={() => setAll(true)}>
            <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <circle cx="11" cy="11" r="6.5" />
              <path d="M16 16l4.5 4.5" />
            </svg>
            <span className="nm">All models</span>
          </button>
        ) : null}
      </AnchoredPop>
    </>
  );
}
