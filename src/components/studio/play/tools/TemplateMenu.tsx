"use client";

// The Template menu on a Character swap try's words (CSW3, 2026-12-01 — the handoff's section 4 table, "the Template
// menu"): a small menu under Neon's paragraph and under the swap prompt on the stage.
//   Neon's paragraph   this morning's helper templates (the built-ins, the account's copies and its own — GET
//                      /api/studio/helper-templates); MP2: a pick replaces the Meta prompt's Instructions (what Neon is
//                      told), her look in its place.
//   The prompt         the Studio's prompt templates (the Template menu of a plain model's bar); a pick puts its text in
//                      the prompt's draft, marked as changed, for Swap again.

import { useEffect, useRef, useState } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { Icon } from "@/components/blueprints/bits";
import type { HelperTemplate } from "@/lib/studio/helper";
import { useTemplates } from "../useTemplates";
import { loadHelperTemplates } from "./useHelper";

type Item = { id: string; name: string; line: string; text: string };

function Menu({ label, value, items, loading, onPick, onNone }: { label: string; value: string | null; items: readonly Item[] | null; loading: boolean; onPick: (it: Item) => void; onNone?: () => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button ref={btn} type="button" className="hb-chip tl-tpl" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} title={label}>
        <span className="k">Template</span>
        <span className="v">{value ?? "None"}</span>
        {Icon.chevron(11)}
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} className="hb-pop tl-tplpop" role="menu" label={label}>
        <div className="hb-list">
          {onNone ? (
            // SS1 (the owner: "when i select a template there i cant unselect it"): None = the try's own words back
            <button
              type="button"
              role="menuitemradio"
              aria-checked={value === null}
              className={`hb-row${value === null ? " on" : ""}`}
              onClick={() => {
                onNone();
                setOpen(false);
              }}
            >
              <span className="ck">{value === null ? Icon.check(12) : null}</span>
              <span className="nm">
                None
                <span className="ln">The try&apos;s own words</span>
              </span>
            </button>
          ) : null}
          {(items ?? []).map((it) => (
            <button
              key={it.id}
              type="button"
              role="menuitemradio"
              aria-checked={it.name === value}
              className={`hb-row${it.name === value ? " on" : ""}`}
              onClick={() => {
                onPick(it);
                setOpen(false);
              }}
            >
              <span className="ck">{it.name === value ? Icon.check(12) : null}</span>
              <span className="nm">
                {it.name}
                {it.line ? <span className="ln">{it.line}</span> : null}
              </span>
            </button>
          ))}
          {loading ? <div className="hb-empty">Loading the templates…</div> : items && !items.length ? <div className="hb-empty">No templates yet.</div> : null}
        </div>
      </AnchoredPop>
    </>
  );
}

/** Neon's paragraph: the helper templates; a pick → its name and its text (slots as written, filled by the caller) */
/** `pickOnly` (DG1, Describe & generate's bar): a template is always picked — no None */
export function NeonTemplateMenu({ value, onPick, pickOnly }: { value: string | null; onPick: (t: HelperTemplate | null) => void; pickOnly?: boolean }) {
  const [list, setList] = useState<HelperTemplate[] | null>(null);
  useEffect(() => {
    let live = true;
    loadHelperTemplates()
      .then((l) => live && setList(l))
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, []);
  const items = list?.map((t) => ({ id: t.id, name: t.name, line: t.line, text: t.text })) ?? null;
  return <Menu label="Instructions: what the model is told" value={value} items={items} loading={list === null} onPick={(it) => onPick(list!.find((t) => t.id === it.id)!)} onNone={pickOnly ? undefined : () => onPick(null)} />;
}

/** the swap prompt: the Studio's prompt templates; a pick → its text */
export function PromptTemplateMenu({ value, onPick }: { value: string | null; onPick: (t: { name: string; prompt: string } | null) => void }) {
  const tpl = useTemplates();
  const items = tpl.list?.map((t) => ({ id: t.id, name: t.name, line: "", text: t.prompt })) ?? null;
  return <Menu label="The prompt's template" value={value} items={items} loading={tpl.list === null} onPick={(it) => onPick({ name: it.name, prompt: it.text })} onNone={() => onPick(null)} />;
}
