"use client";

// The Carousel's template manager (CM1, 2026-12-12 — the owner: "this needs to match the design of the current
// studio"): Describe & generate's MetaEditor (DescribeBar.tsx — rs-modal-ov · rs-dialog dg-editor), its structure and
// classes, for the positions' templates (lib/studio/carouselTemplates.ts; the store useCarouselTemplates, shared with
// the bar and Studio › Templates):
//   left    every template in the bar's order — Now, Big, Moment, Pro, the account's own, the Grid — each with its Shown
//           tick (Shown = in the bar: a built-in deleted for the account / brought back, one of its own kept out / back);
//           "in use" = on in the bar; + New template (a copy of the picked pose, or of Big)
//   right   its name and every part's whole text, editable, each titled with the model it goes to (the models picked in
//           the bar): What the prompt model is asked · the picture prompt · with her face hidden — the Grid: its reader
//           prompt and its grid prompt. Save changes (one of its own in place; a built-in → the account's edited copy) ·
//           Save as new template (a new position of her pose) · Back to the original (an edited built-in) · Close · Use
//           this one (on in the bar). The prompt texts themselves are the templates' — nothing here rewrites them.
// CT1 (2026-12-18, the owner: "when someone makes a template, it should also attach a model to it"): under the name,
// the template's Model — the Engine picker (the model's mark and name) and its Quality — saved with it (a new one starts
// on the model of the one it is copied from); each part's title names it.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Menu } from "@/components/blueprints/bits";
import EnginePicker from "../EnginePicker";
import { useMakerPicks } from "../useMakerPick";
import { CAROUSEL_MAKER } from "@/lib/carousel/makers";
import { makerNameOf } from "@/lib/describeGenerate/generators";
import { CAROUSEL_SLIDE_MODEL, modelAt, qualityIn } from "@/lib/studio/carouselEngine";
import type { SwapQuality } from "@/lib/studio/characterSwap";
import { TEMPLATE_LIMITS } from "@/lib/carousel/templates";
import { isEditedCopy, partsOf, type ManagedTemplate, type PartKey } from "@/lib/studio/carouselTemplates";
import { TickBox } from "../swapVideo/SwapVideoBar";
import { formOf, newFrom, type Form } from "./CarouselTemplates";
import { positionOn, type CarouselApi } from "./useCarousel";

const NEW = "new";

export default function TemplateManager({ c, start, onClose }: { c: CarouselApi; start: string; onClose: () => void }) {
  const ct = c.tpl;
  const all = ct.all;
  const firstOf = (k: string) => all.find((t) => t.key === k) ?? all[0] ?? null;
  const [sel, setSel] = useState<string>(firstOf(start)?.key ?? NEW);
  const cur: ManagedTemplate | null = sel === NEW ? null : firstOf(sel);
  const [form, setForm] = useState<Form | null>(() => (cur ? formOf(cur) : null));
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const shape = form ?? (cur ? formOf(cur) : null);

  const pick = (k: string) => {
    const t = k === NEW ? null : firstOf(k);
    setSel(k);
    setForm(t ? formOf(t) : newFrom(cur ?? all[0], all));
    setWhy(null);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const changed = !!form && (cur
    ? form.name.trim() !== cur.name || form.ask !== cur.ask || form.prompt !== cur.prompt || (cur.kind === "pose" && form.promptNoFace !== cur.promptNoFace)
      || form.model.id !== cur.model.id || form.model.quality !== cur.model.quality
    : !!form.name.trim());
  // CT1: the template's model — its picker and the qualities it offers
  const model = (form ?? shape)?.model ?? null;
  const picks = useMakerPicks(true, model ? [model.id] : []);
  const modelPick = model ? picks[model.id] : null;
  const setModel = (change: { id?: string; quality?: SwapQuality }) => {
    const f = form ?? (cur ? formOf(cur) : null);
    if (!f) return;
    const id = change.id ?? f.model.id;
    const name = change.id ? (id === CAROUSEL_MAKER ? CAROUSEL_SLIDE_MODEL : makerNameOf(id)) : f.model.name;
    setForm({ ...f, model: { id, name, quality: change.quality ?? f.model.quality } });
  };
  const qualities = modelPick?.qualities.length ? modelPick.qualities : model ? [model.quality] : [];
  const quality = model ? (qualityIn(model.quality, qualities) ?? model.quality) : null;
  const save = async (asNew: boolean) => {
    if (!form) return;
    setBusy(true);
    const got = await ct.save({
      id: asNew ? null : cur?.builtin ? (cur && isEditedCopy(cur) ? cur.id : null) : (cur?.id ?? null),
      builtin: asNew ? null : (cur?.builtin ?? null),
      name: form.name.trim(), line: asNew ? "" : (cur?.line ?? ""), ask: form.ask, prompt: form.prompt, promptNoFace: form.kind === "grid" && !asNew ? "" : form.promptNoFace,
      // CT1: the model it goes on (as picked; a quality the model lacks → the nearest it has)
      model: { ...form.model, quality: quality ?? form.model.quality },
    });
    setBusy(false);
    if (!got) return setWhy("Not saved: try again");
    setWhy(null);
    setSel(got.key);
    setForm(formOf(got));
  };
  /** Back to the original: the account's copy goes, the built-in's texts show */
  const original = async () => {
    if (!cur || !isEditedCopy(cur)) return;
    setBusy(true);
    const gone = await ct.remove(cur);
    setBusy(false);
    if (!gone) return;
    setForm(null);
  };
  const use = () => {
    if (cur) c.turnOn(cur.key);
    onClose();
  };
  const set = (k: PartKey | "name") => (v: string) => setForm({ ...(form ?? formOf(cur!)), [k]: v });
  /** a grid copy can't be a new position (the Grid is one); a pose can */
  const canNew = !!form && form.kind === "pose" && !!form.name.trim() && (sel === NEW || (!!cur && form.name.trim() !== cur.name));

  return createPortal(
    <div className="rs-modal-ov" onClick={onClose}>
      <div className="rs-dialog dg-editor" role="dialog" aria-label="Carousel templates" onClick={(e) => e.stopPropagation()} data-carousel-manager>
        <div className="dg-edhd">
          <h3>Carousel templates</h3>
          <span className="dg-edsub">Each position&apos;s prompts: what the prompt model is asked, then the picture prompts. Shown ones are in the bar.</span>
        </div>
        <div className="dg-edbody">
          <div className="dg-edlist" role="listbox" aria-label="Templates">
            <button type="button" className={`dg-edrow dg-ednew${sel === NEW ? " on" : ""}`} onClick={() => pick(NEW)} data-template-new>
              + New template
            </button>
            {all.map((t) => (
              <div key={t.key} className={`dg-edrow${t.key === sel ? " on" : ""}`} data-template={t.key}>
                <button type="button" className="dg-ednm" role="option" aria-selected={t.key === sel} onClick={() => pick(t.key)}>
                  {t.name}
                  {/* CT1: its model under its name */}
                  <span className="dg-edin" data-template-row-model={t.model.id}>
                    {[modelAt(t.model.name, t.model.quality), positionOn(c.state, t.key) && t.shown ? "in use" : isEditedCopy(t) ? "edited" : null].filter(Boolean).join(" · ")}
                  </span>
                </button>
                <TickBox on={t.shown} onChange={(v) => void ct.setShown(t, v)} label="Shown" />
              </div>
            ))}
          </div>
          <div className="dg-edmain cb-edmain">
            <div className="cb-edscroll">
            {cur?.builtin ? (
              <div className="dg-edsub">{isEditedCopy(cur) ? `Your edited copy of ${cur.name}: Back to the original drops it.` : `${cur.name} is built in: Save changes keeps your edited copy.`}</div>
            ) : sel === NEW ? (
              <div className="dg-edsub">A new position of her pose{form?.from ? `, from ${form.from}'s texts` : ""}: name it, change its words, save it.</div>
            ) : null}
            <input className="dg-savename" aria-label="The template's name" placeholder="Name" value={form?.name ?? cur?.name ?? ""} maxLength={TEMPLATE_LIMITS.name} onChange={(e) => set("name")(e.target.value)} />
            {model ? (
              <div className="cb-edmodel" data-template-model={model.id}>
                <span className="dg-edsub">Model · its {shape?.kind === "grid" ? "grid goes" : "slides go"} on it (the bar can change it for one carousel)</span>
                <div className="cb-pm">
                  <span className="cb-eng">
                    <EnginePicker compact kind="image" modelsOnly task="image-to-image" label="The template's model" value={model.id} onPick={(id) => setModel({ id })} />
                  </span>
                  <span className="cb-q" data-quality="template">
                    <Menu label="The template's quality" value={quality ?? "auto"} options={(qualities.length ? qualities : ["auto"]).map((x) => ({ value: x, label: x }))} onPick={(x: string) => void (x !== "auto" && setModel({ quality: x as SwapQuality }))} />
                  </span>
                </div>
              </div>
            ) : null}
            {shape
              ? partsOf({ kind: shape.kind, key: shape.key ?? "", model: model ? { ...model, quality: quality ?? model.quality } : undefined }, c.names).map((p) => (
                  <label key={p.key} className="cb-edpart" data-part={p.key}>
                    <span className="dg-edsub">
                      {p.title} · {p.model}
                    </span>
                    <textarea className="dg-edtext" aria-label={p.title} value={(form ?? shape)[p.key]} maxLength={TEMPLATE_LIMITS.text} spellCheck={false} onChange={(e) => set(p.key)(e.target.value)} />
                  </label>
                ))
              : null}
            </div>
            {why ? <div className="dg-why">{why}</div> : null}
            <div className="dg-edft">
              {cur ? (
                <button type="button" className="dg-reset" disabled={busy || !changed || !form?.name.trim()} onClick={() => void save(false)} data-save>
                  {busy ? "Saving…" : "Save changes"}
                </button>
              ) : null}
              {sel === NEW || canNew ? (
                <button type="button" className="dg-reset" disabled={busy || !canNew} onClick={() => void save(true)} data-save-new>
                  {busy ? "Saving…" : "Save as new template"}
                </button>
              ) : null}
              {cur && isEditedCopy(cur) ? (
                <button type="button" className="dg-reset" disabled={busy} onClick={() => void original()} data-original>
                  Back to the original
                </button>
              ) : null}
              <span className="sp" />
              <button type="button" className="dg-reset" onClick={onClose}>
                Close
              </button>
              {cur ? (
                <button type="button" className="dg-reset dg-use" disabled={changed || !cur.shown} title={changed ? "Save it first" : !cur.shown ? "Tick Shown first" : undefined} onClick={use} data-use>
                  Use this one
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
