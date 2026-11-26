"use client";

// The prompt's template (ST2, 2026-11-26 — Bartolic: "a way to add prompt templates … they can even be edited a little
// bit as long as that prompt template is selected and we can add and delete any amount of prompt templates"). A menu
// above the prompt: no template, the saved ones (a tap fills the prompt with its text, word for word), each with
// Rename and Delete; "Save this prompt as a template"; a link to every template with what it made (/studio/templates).
// With one picked, the prompt can still be edited for this try; an edited
// prompt shows "Save to template" and "Back to template". The box is what is sent — nothing is added behind it.

import Link from "next/link";
import { useRef, useState } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { toast } from "@/components/ui/feedback";
import { Icon } from "@/components/blueprints/bits";
import type { StudioTemplate, StudioTemplateRef } from "@/lib/studio/play";

const firstLine = (s: string) => s.split("\n").find((l) => l.trim())?.trim() ?? "";
/** a pencil (12 px stroke) */
export const pencil = (n = 12) => (
  <svg width={n} height={n} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M10.5 2.5l3 3L6 13H3v-3z" />
  </svg>
);

export default function TemplatePicker({ list, value, prompt, onPick, onSave, onRemove }: {
  list: StudioTemplate[] | null;
  value: StudioTemplateRef | null;
  prompt: string;
  /** a template picked (its text goes in the box), or none; `keepPrompt` = a rename: the name changes, the box stays */
  onPick: (t: StudioTemplate | null, keepPrompt?: boolean) => void;
  onSave: (t: { id?: string; name: string; prompt: string }) => Promise<StudioTemplate>;
  onRemove: (id: string) => Promise<void>;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  /** the template being renamed, and the name typed */
  const [ren, setRen] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const cur = value ? (list?.find((t) => t.id === value.id) ?? null) : null;
  const gone = !!value && list !== null && !cur;
  const edited = !!cur && cur.prompt !== prompt;

  const run = async (f: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await f();
    } catch (e) {
      toast({ kind: "err", title: "Not saved", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  const saveNew = () =>
    run(async () => {
      const t = await onSave({ name: naming ?? "", prompt });
      setNaming(null);
      setOpen(false);
      onPick(t);
      toast({ kind: "ok", title: `Template “${t.name}” saved` });
    });
  const saveBack = () =>
    run(async () => {
      if (!cur) return;
      const t = await onSave({ id: cur.id, name: cur.name, prompt });
      onPick(t);
      toast({ kind: "ok", title: `“${t.name}” updated`, detail: "The template now holds this prompt." });
    });
  const rename = () =>
    run(async () => {
      const t = list?.find((x) => x.id === ren?.id);
      if (!t || !ren) return;
      const out = await onSave({ id: t.id, name: ren.name, prompt: t.prompt });
      setRen(null);
      if (value?.id === t.id) onPick(out, true);
      toast({ kind: "ok", title: `Renamed “${out.name}”` });
    });
  const remove = (t: StudioTemplate) =>
    run(async () => {
      await onRemove(t.id);
      setSure(null);
      if (value?.id === t.id) onPick(null);
      toast({ kind: "ok", title: `Template “${t.name}” deleted`, detail: "Tries made with it keep its name." });
    });

  return (
    <div className="st-tpl">
      <button
        ref={btn}
        type="button"
        className={`bp-mbtn st-tplbtn${value ? " on" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
          setSure(null);
        }}
        title="Prompt templates"
      >
        <span className="l">Template</span>
        <span className="v">{value ? value.name : "None"}</span>
        {Icon.chevron(10)}
      </button>
      {edited ? (
        <span className="st-tplst">
          <span className="m">edited</span>
          <button type="button" className="lnk" onClick={() => void saveBack()} disabled={busy}>
            Save to template
          </button>
          <button type="button" className="lnk" onClick={() => onPick(cur)}>
            Back to template
          </button>
        </span>
      ) : gone ? (
        <span className="st-tplst">
          <span className="m">deleted</span>
        </span>
      ) : null}
      <AnchoredPop anchor={btn} open={open} onClose={() => (setOpen(false), setNaming(null), setSure(null), setRen(null))} align="left" className="bp-menu st-tplmenu" label="Prompt templates">
        <button type="button" className={!value ? "on" : undefined} onClick={() => (onPick(null), setOpen(false))}>
          <span className="v">No template</span>
          <span className="ck">{!value ? Icon.check(12) : null}</span>
        </button>
        {list === null ? <div className="bp-mnone">Loading the templates…</div> : null}
        {list?.length ? <div className="bp-mgrp">Templates · {list.length}</div> : null}
        {(list ?? []).map((t) =>
          ren?.id === t.id ? (
            <form
              key={t.id}
              className="st-tplname"
              onSubmit={(e) => {
                e.preventDefault();
                void rename();
              }}
            >
              <input autoFocus value={ren.name} maxLength={80} onChange={(e) => setRen({ id: t.id, name: e.target.value })} aria-label={`New name for ${t.name}`} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setRen(null))} />
              <button type="submit" className="ok" disabled={busy || !ren.name.trim() || ren.name.trim() === t.name}>
                Rename
              </button>
            </form>
          ) : sure === t.id ? (
            <div key={t.id} className="st-tplsure">
              <span className="v">Delete “{t.name}”?</span>
              <button type="button" className="bad" onClick={() => void remove(t)} disabled={busy}>
                Delete
              </button>
              <button type="button" onClick={() => setSure(null)}>
                Keep
              </button>
            </div>
          ) : (
            <div key={t.id} className={`st-tplrow${value?.id === t.id ? " on" : ""}`}>
              <button type="button" className="bp-mrow" onClick={() => (onPick(t), setOpen(false))} title={t.prompt}>
                <span className="tx">
                  <span className="n">{t.name}</span>
                  <span className="s">{firstLine(t.prompt)}</span>
                </span>
                <span className="ck">{value?.id === t.id ? Icon.check(13) : null}</span>
              </button>
              <button type="button" className="del" aria-label={`Rename the template ${t.name}`} title="Rename" onClick={() => (setSure(null), setRen({ id: t.id, name: t.name }))}>
                {pencil(12)}
              </button>
              <button type="button" className="del" aria-label={`Delete the template ${t.name}`} title="Delete" onClick={() => (setRen(null), setSure(t.id))}>
                {Icon.x(12)}
              </button>
            </div>
          ),
        )}
        {naming === null ? (
          <button type="button" className="st-tpladd" disabled={!prompt.trim()} onClick={() => setNaming("")} title={prompt.trim() ? "Keep the prompt in the box as a template" : "Write a prompt first"}>
            {Icon.plus(12)}
            <span className="v">Save this prompt as a template</span>
          </button>
        ) : (
          <form
            className="st-tplname"
            onSubmit={(e) => {
              e.preventDefault();
              void saveNew();
            }}
          >
            <input autoFocus value={naming} maxLength={80} placeholder="Template name" onChange={(e) => setNaming(e.target.value)} aria-label="Template name" />
            <button type="submit" className="ok" disabled={busy || !naming.trim()}>
              Save
            </button>
          </form>
        )}
        <Link className="st-tplall" href={value ? `/studio/templates?t=${value.id}` : "/studio/templates"} onClick={() => setOpen(false)}>
          <span className="v">All templates and what they made</span>
          {Icon.arrow(12)}
        </Link>
      </AnchoredPop>
    </div>
  );
}
