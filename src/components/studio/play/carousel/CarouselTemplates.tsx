"use client";

// The Templates dialog's Carousels (CB5b, 2026-12-02 — the owner: "It shows the method. So, if we wanted to, we could
// realistically edit the template and do something else."): the Carousel engine's positions as templates. Left, the
// list (Now, Big, Moment, Pro, Grid — an edited one marked —, then the account's own; "Deleted defaults" at the end).
// Right, the chosen one: its name and line, Edit · New · Delete; its parts in the order the run uses them — "What Gemini
// is asked" (Gemini 3.8 Flash, with her picture) and the picture prompt (Nano Banana 2 at 1K, or the Grid's at 4K cut
// into four), the slots as chips and a [ ] part (left out when its slot has nothing) in a lighter tone; the slots' words.
// Edit opens the form in place (a built-in's edit = the account's copy; "Back to the original" drops it); New = a copy
// of this one under a new name — a new position of her pose (from Now or the Grid: a copy of Big's texts). The rules:
// src/lib/studio/carouselTemplates.ts; the store: useCarouselTemplates (shared with the bar).

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/blueprints/bits";
import { GRID_SLOTS, POSE_SLOTS, SLOT_RE, SLOT_WORDS, TEMPLATE_LIMITS } from "@/lib/carousel/templates";
import { CAROUSEL_BUILTINS, defaultTemplateModel, isEditedCopy, partsOf, type CarouselTemplate, type PartKey } from "@/lib/studio/carouselTemplates";
import { useCarouselTemplates } from "./useCarouselTemplates";
import "./templates.css";

const PART_RE = /\[([^[\]]*)\]|\{(shot [1-4]|shot|framing|holding|keep|face|pose|place)\}/g;

/** a text with its slots as chips and its [ ] parts lighter (read-only) */
export function CarouselSlotText({ text, kind }: { text: string; kind: CarouselTemplate["kind"] }) {
  const known = new Set<string>(kind === "grid" ? GRID_SLOTS : POSE_SLOTS);
  const slotsIn = (s: string, at: number): ReactNode[] => {
    const out: ReactNode[] = [];
    let last = 0;
    for (const m of s.matchAll(SLOT_RE)) {
      if (m.index! > last) out.push(s.slice(last, m.index));
      out.push(
        known.has(m[1]) ? (
          <span key={`${at}-${m.index}`} className="cp-chip ct-slot" title={SLOT_WORDS[m[1]]}>
            <span className="t">{m[1]}</span>
          </span>
        ) : (
          m[0]
        ),
      );
      last = m.index! + m[0].length;
    }
    if (last < s.length) out.push(s.slice(last));
    return out;
  };
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(PART_RE)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    if (m[2] !== undefined) out.push(...slotsIn(m[0], m.index!));
    else if (![...(m[1] ?? "").matchAll(SLOT_RE)].length) out.push(m[0]);
    else
      out.push(
        <span key={`opt-${m.index}`} className="ct-opt" title="Left out when its slot has nothing">
          <span className="br">[</span>
          {slotsIn(m[1], m.index!)}
          <span className="br">]</span>
        </span>,
      );
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <div className="hb-slots ct-text">{out}</div>;
}

/** CT1: `model` = the template's model (kept with it) */
export type Form = {
  id: string | null; builtin: string | null; kind: CarouselTemplate["kind"]; key: string | null; from: string | null; name: string; line: string; ask: string; prompt: string; promptNoFace: string;
  model: CarouselTemplate["model"];
};
export const formOf = (t: CarouselTemplate): Form => ({
  id: t.id, builtin: t.builtin, kind: t.kind, key: t.key, from: null, name: t.name, line: t.line, ask: t.ask, prompt: t.prompt, promptNoFace: t.promptNoFace, model: t.model ?? defaultTemplateModel(t.kind),
});
/** New: a copy of `t` under a new name — a pose position (Now's ask is the reading's start, the Grid is no pose: Big's) */
export function newFrom(t: CarouselTemplate, list: readonly CarouselTemplate[]): Form {
  const big = list.find((x) => x.key === "big") ?? CAROUSEL_BUILTINS.find((x) => x.key === "big")!;
  const src = t.kind === "pose" ? t : big;
  return {
    id: null, builtin: null, kind: "pose", key: null, from: src.name, name: "", line: t.kind === "pose" && t.key !== "now" ? t.line : "", ask: t.kind === "pose" && t.key !== "now" ? t.ask : big.ask, prompt: src.prompt, promptNoFace: src.promptNoFace,
    // CT1: a new position starts on the model of the one it is copied from (a pose's; the Grid's → Nano Banana 2 at 1K)
    model: t.kind === "pose" ? (t.model ?? defaultTemplateModel("pose")) : defaultTemplateModel("pose"),
  };
}

export default function CarouselTemplates({ q, first, onForm }: { q: string; first?: string | null; onForm?: (open: boolean) => void }) {
  const ct = useCarouselTemplates();
  const [sel, setSel] = useState<string | null>(first ?? null);
  const [form, setFormState] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const setForm = (f: Form | null) => {
    setFormState(f);
    onForm?.(!!f);
  };

  useEffect(() => {
    if (!form) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFormState(null);
        onForm?.(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [form, onForm]);

  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return ct.list.filter((t) => !n || `${t.name} ${t.line}`.toLowerCase().includes(n));
  }, [ct.list, q]);
  const cur = ct.list.find((t) => t.key === sel) ?? list[0] ?? null;

  const save = async () => {
    if (!form) return;
    setBusy(true);
    const got = await ct.save({ id: form.id, builtin: form.builtin, name: form.name, line: form.line, ask: form.ask, prompt: form.prompt, promptNoFace: form.kind === "grid" ? "" : form.promptNoFace, model: form.model });
    setBusy(false);
    if (!got) return;
    setSel(got.key);
    setForm(null);
  };
  /** Delete: the account's own to the Trash; a built-in (or its copy) hidden, back from the list's end */
  const deleteCur = async (t: CarouselTemplate) => {
    setBusy(true);
    const gone = t.builtin ? await ct.hide(t) : await ct.remove(t);
    setBusy(false);
    if (!gone) return;
    setSel(null);
    setForm(null);
  };
  /** Back to the original: the account's copy goes, the built-in shows */
  const original = async (t: CarouselTemplate) => {
    setBusy(true);
    const gone = await ct.remove(t);
    setBusy(false);
    if (!gone) return;
    setSel(t.key);
    setForm(null);
  };

  const field = (k: PartKey, title: string, model: string) =>
    form ? (
      <label className="grow ct-field" key={k}>
        <span className="k">
          {title}
          <span className="ct-model">{model}</span>
        </span>
        <textarea value={form[k]} maxLength={TEMPLATE_LIMITS.text} onChange={(e) => setForm({ ...form, [k]: e.target.value })} rows={k === "ask" ? 6 : 9} aria-label={title} spellCheck={false} />
      </label>
    ) : null;

  return (
    <div className="hb-dlg-body ct-body" data-carousel-templates>
      <div className="hb-tlist" role="listbox" aria-label="Carousel templates">
        {list.map((t) => (
          <button
            key={t.id}
            type="button"
            role="option"
            aria-selected={cur?.id === t.id}
            className={`hb-trow ct-row${cur?.id === t.id ? " on" : ""}`}
            onClick={() => {
              setSel(t.key);
              setForm(null);
            }}
            data-template={t.key}
          >
            <span className="ct-mk" aria-hidden>
              {t.kind === "grid" ? <GridMark /> : Icon.image(16)}
            </span>
            <span className="tx">
              <span className="nm">
                {t.name}
                {isEditedCopy(t) ? <span className="ct-tag" title="Your edited copy of the built-in">Edited</span> : !t.builtin ? <span className="ct-tag" title="A position of your own">Yours</span> : null}
              </span>
              {t.line ? <span className="ln">{t.line}</span> : null}
              <span className="rd">{t.kind === "grid" ? "2×2 grid · 4K · four slides" : "Her pose · 1K · a slide each"}</span>
            </span>
          </button>
        ))}
        {!list.length ? <div className="hb-empty">{ct.loaded ? "No position has that name." : "Loading…"}</div> : null}
        {ct.hidden.length ? (
          <div className="hb-gone">
            <div className="k">Deleted defaults</div>
            {ct.hidden.map((t) => (
              <div key={t.id} className="r">
                <span className="nm">{t.name}</span>
                <button type="button" className="hb-ghost sm" onClick={() => void ct.bringBack(t.key).then((ok) => ok && setSel(t.key))}>
                  {Icon.undo(11)} Bring back
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </div>
      <div className="hb-tdetail ct-detail">
        {form ? (
          <div className="hb-form ct-form">
            <div className="ct-fhd">{form.id ? (form.builtin ? `Editing ${form.name || "the template"}` : `Editing your ${form.name || "position"}`) : `A new position · a copy of ${form.from}`}</div>
            <label>
              <span className="k">Name</span>
              <input value={form.name} maxLength={TEMPLATE_LIMITS.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="A new position, e.g. Pool" autoFocus />
            </label>
            <label>
              <span className="k">One line</span>
              <input value={form.line} maxLength={TEMPLATE_LIMITS.line} onChange={(e) => setForm({ ...form, line: e.target.value })} placeholder="What she does in it" />
            </label>
            {partsOf({ kind: form.kind, key: form.key ?? "" }).map((p) => field(p.key, p.title, p.model))}
            <div className="ct-legend">
              <span className="k">Slots</span>
              {(form.kind === "grid" ? GRID_SLOTS : POSE_SLOTS).map((k) => (
                <span key={k} className="cp-chip ct-slot" title={SLOT_WORDS[k]}>
                  <span className="t">{`{${k}}`}</span>
                </span>
              ))}
              <span className="ct-hint">[ … ] is left out when its slot has nothing.</span>
            </div>
            <div className="hb-dlg-ft">
              {form.id && cur ? (
                <button type="button" className="hb-ghost danger" onClick={() => void deleteCur(cur)} disabled={busy}>
                  Delete
                </button>
              ) : null}
              {form.id && cur && isEditedCopy(cur) ? (
                <button type="button" className="hb-ghost" onClick={() => void original(cur)} disabled={busy}>
                  Back to the original
                </button>
              ) : null}
              <span className="sp" />
              <button type="button" className="hb-ghost" onClick={() => setForm(null)} disabled={busy}>
                Cancel
              </button>
              <button type="button" className="hb-btn on" onClick={() => void save()} disabled={busy} data-template-save>
                {busy ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        ) : cur ? (
          <>
            <div className="hb-dhd">
              <div>
                <h3>{cur.name}</h3>
                <div className="sub">
                  {cur.line || (cur.kind === "grid" ? "Four new views of the same place." : "A position of her pose.")}
                  {isEditedCopy(cur) ? " · your edited copy" : !cur.builtin ? " · your own position" : ""}
                </div>
              </div>
              <button type="button" className="hb-ghost" onClick={() => setForm(formOf(cur))} data-template-edit>
                <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 20h4L19 9l-4-4L4 16z" />
                </svg>
                Edit
              </button>
              <button type="button" className="hb-ghost" onClick={() => setForm(newFrom(cur, ct.list))} title={`A new position: a copy of ${cur.kind === "pose" ? cur.name : "Big"} under a new name`} data-template-new>
                {Icon.plus(12)} New
              </button>
              <button type="button" className="hb-ghost" onClick={() => void deleteCur(cur)} disabled={busy} title={cur.builtin ? "Delete this default position (Deleted defaults, at the end of the list, brings it back)" : "Delete this position (it goes to the Trash)"}>
                <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                </svg>
                Delete
              </button>
            </div>
            {isEditedCopy(cur) ? (
              <div className="ct-edited">
                <span className="ct-dot" aria-hidden />
                Your edited copy replaces the built-in in every carousel you make.
                <span className="sp" />
                <button type="button" className="hb-ghost sm" onClick={() => void original(cur)} disabled={busy}>
                  {Icon.undo(11)} Back to the original
                </button>
              </div>
            ) : null}
            {partsOf(cur).map((p) => (
              <section key={p.key} className="ct-part" data-part={p.key}>
                <div className="ct-phd">
                  <span className="hb-sec">{p.title}</span>
                  <span className="ct-model">{p.model}</span>
                </div>
                <div className="ct-note">{p.note}</div>
                <div className="hb-dtext ct-dtext">
                  <CarouselSlotText text={cur[p.key]} kind={cur.kind} />
                </div>
              </section>
            ))}
          </>
        ) : (
          <div className="hb-none">No position chosen.</div>
        )}
      </div>
    </div>
  );
}

/** the Grid's mark: four panels */
function GridMark() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
      <rect x="4" y="4" width="7" height="7" rx="1" />
      <rect x="13" y="4" width="7" height="7" rx="1" />
      <rect x="4" y="13" width="7" height="7" rx="1" />
      <rect x="13" y="13" width="7" height="7" rx="1" />
    </svg>
  );
}
