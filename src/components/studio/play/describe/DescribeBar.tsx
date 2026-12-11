"use client";

// Describe & generate's bar (DG1, 2026-12-03), in Character swap's look (composer/PicsPanel SlotsPanel; the foot's rows):
//   The originals       Character swap's place (BK1): a drop or + ADDS; several = one run each, marked Bulk
//   References          DG2 (the owner: "there should be like 2 drop fields one for images we wanna describe and generate
//                       with bulk and then one for model references, we dont need the model references to be present"):
//                       a plain drop field like a model's, empty until he fills it — a drag let go over it, or + on a
//                       Library picture or one of Her photos; numbered in order = Seedream's Image 1, 2 …; × takes one out
//   The foot            The reader sees the references, Settings folded (Quality, Shape, and DG7's Describe model and
//                       Meta prompt), Stop before generating, Tries, Generate with the press's price

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useFold } from "../useFold";
import AnchoredPop from "@/components/ui/AnchoredPop";
import EnginePicker from "../EnginePicker";
import LlmMenu from "../tools/LlmMenu";
import { Icon, Seg } from "@/components/blueprints/bits";
import { PICTURE_READERS, readerNameOf } from "@/lib/llm-models";
import { DESCRIBE_METAS, META_TEXT_MAX, ownMeta, type DescribeSettings } from "@/lib/studio/describeEngine";
import { MAKER_DEFAULT } from "@/lib/describeGenerate/generators";
import { TRIES, type StudioPic } from "@/lib/studio/play";
import { SWAP_BULK_MAX, SWAP_SHAPES, countOf, generateWords, swapSettingsLine, usd, type SwapQuality, type SwapShape } from "@/lib/studio/characterSwap";
import { DESCRIBE_MAX_REFS } from "@/lib/describeGenerate/definition";
import { SWAP_PLACE } from "@/lib/studio/source";
import { SlotsPanel, type PicSlot, type SlotGroup } from "../composer/PicsPanel";
import { placeSlots } from "../swap/SwapPics";
import { TickBox } from "../swapVideo/SwapVideoBar";
import type { useDescribePress } from "./useDescribePress";

export type DescribeApi = ReturnType<typeof useDescribePress>;

/** DG2: the references field's bar place (aimed: a drag let go over the field lands there) */
export const DESCRIBE_REFS_PLACE = "describe-refs";
/** DG4: the clothing slots' bar place; each slot is the spot "describe-clothing#<the picture's url>" */
export const DESCRIBE_CLOTHING_PLACE = "describe-clothing";
export const clothingSpot = (of: string) => `${DESCRIBE_CLOTHING_PLACE}#${of}`;
export const clothingOfSpot = (at: string | null | undefined): string | null => (at?.startsWith(`${DESCRIBE_CLOTHING_PLACE}#`) ? at.slice(DESCRIBE_CLOTHING_PLACE.length + 1) : null);

export function DescribeBlock({ d, ready, refsOver, clothingOver, incoming, onAdd, onAddRefs, onAddClothing, onOpen, onRemove, onFrame }: {
  d: DescribeApi;
  /** a drag the originals' place takes is on */
  ready: boolean;
  /** a drag is over the references field */
  refsOver: boolean;
  /** DG4: the picture whose clothing slot a drag is over */
  clothingOver: string | null;
  /** DG4: a click on an empty clothing slot: the Library on the right, the next + lands in it */
  onAddClothing: () => void;
  /** originals on their way into the place */
  incoming: number;
  onAdd: () => void;
  /** a click on the empty references tile: Her photos on the right */
  onAddRefs: () => void;
  onOpen: (url: string) => void;
  onRemove: (url: string) => void;
  onFrame: (pic: StudioPic) => (() => void) | null;
}) {
  const items = d.places;
  const bulk = items.length > 1;
  // DG9: the cap is the picked model's (Qwen Image 3.0 takes 3, MAI 2.6 five …), shown on the field
  const cap = d.refCap;
  const full = d.refs.length >= cap;
  const refs: PicSlot[] = [
    ...d.refs.map((r, i): PicSlot => ({
      key: `ref:${r.url}`,
      pic: { url: r.url, kind: "image", label: r.label, from: "" },
      // DG5 (the owner: "remove the little tags … slide 1 … face front, body sheet … useless"): no tags; the order is the Seedream order
      tag: "",
      onClick: () => onOpen(r.url),
      clickLabel: `${r.label}: Image ${i + 1} for ${d.maker.name} — see it bigger`,
      empty: "",
      onRemove: () => d.removeRef(r.url),
      onBack: null,
    })),
    {
      key: "ref:more",
      pic: null,
      tag: "",
      onClick: onAddRefs,
      clickLabel: full ? `${d.maker.name} takes at most ${cap} reference${cap > 1 ? "s" : ""}` : "The Library and Her photos on the right: drag one here, or press + on it",
      empty: full ? `${d.maker.name} takes ${cap}` : "Drop references here, or add",
      count: `${d.refs.length} of ${cap}`,
      onRemove: null,
      onBack: null,
      add: true,
      place: DESCRIBE_REFS_PLACE,
      over: refsOver,
    },
  ];
  // DG4: under each picture its clothing slot (optional: empty = the picture's own outfit, as before)
  const originals = placeSlots({ video: false, items, incoming, seconds: () => null, max: SWAP_BULK_MAX, what: "original", onAdd, onOpen, onRemove, onFrame }).map((slot) => {
    const of = slot.pic && slot.key === `place:${slot.pic.url}` ? slot.pic.url : null;
    if (!of) return slot;
    // DG5: no "Slide 1/4" / "Original" tag (a frame's Frame tag stays: it is the button that picks another frame)
    const bare = slot.onTag ? slot : { ...slot, tag: "" };
    const c = d.clothing[of];
    const picking = d.clothingFor === of;
    const under: PicSlot = c
      ? { key: `cloth:${of}`, pic: { url: c.url, kind: "image", label: c.label, from: "" }, tag: "", onClick: () => onOpen(c.url), clickLabel: `${c.label}: she wears it in this picture — see it bigger`, empty: "", onRemove: () => d.removeClothing(of), onBack: null, place: clothingSpot(of), over: clothingOver === of }
      : {
          key: `cloth:${of}`,
          pic: null,
          tag: "",
          onClick: () => (picking ? d.setClothingFor(null) : (d.setClothingFor(of), onAddClothing())),
          clickLabel: picking ? "Press + on a picture on the right (Library, Saved …) — or click here to stop" : "The outfit she wears in this picture (optional): drop one here, or click, then + on the right",
          empty: picking ? "Pick on the right" : "Clothing",
          count: picking ? "click to stop" : "optional",
          onRemove: null,
          onBack: null,
          add: !picking,
          on: picking,
          place: clothingSpot(of),
          over: clothingOver === of,
        };
    return { ...bare, under };
  });
  const groups: SlotGroup[] = [
    {
      key: "originals",
      title: bulk ? `To describe · ${countOf(items.length, "picture")}` : "To describe",
      bulk,
      note: bulk ? "one run each · clothing optional per picture" : `${readerNameOf(d.settings.reader || null)} describes it · ${d.maker.name} never sees it · clothing optional`,
      place: SWAP_PLACE,
      slots: originals,
    },
    {
      key: "refs",
      title: "References",
      note: `${d.maker.name} takes up to ${cap}${d.refs.length ? ` · sent in this order${bulk ? " for every picture" : ""}` : " · from the Library or Her photos"}`,
      place: DESCRIBE_REFS_PLACE,
      slots: refs,
    },
  ];
  return <SlotsPanel label={`The pictures to describe (${countOf(items.length, "picture")}), and the references`} groups={groups} ready={ready} />;
}

export function DescribeFoot({ d, tries, onTries, onGenerate }: {
  d: DescribeApi;
  tries: number;
  onTries: (n: number) => void;
  onGenerate: () => void;
}) {
  const s = d.settings;
  return (
    <div className="bp-foot st-foot st-s3 cs-foot dg-foot" aria-label="Settings, tries and Generate">
      <DescribePicks d={d} />
      <DescribeSets d={d} />
      <TickBox on={s.stop} onChange={(v) => d.setSettings((x) => ({ ...x, stop: v }))} label="Stop before generating" />
      {/* DG9 (the owner: "at least tell me why I can't generate"): the reason in plain view, never only a grey button */}
      {d.blocked ? <div className="dg-why" role="status">{d.blocked}</div> : null}
      <div className="st-gen">
        <span className="st-tries">
          <span className="l">Tries</span>
          <Seg label="Tries per press" value={String(tries)} options={TRIES.map((n) => ({ value: String(n), label: String(n) }))} onPick={(x) => onTries(Number(x))} />
        </span>
        <span className="sp" />
        <button type="button" className="bp-gen" onClick={onGenerate} disabled={!!d.blocked} title={d.blocked ?? `≈ ${usd(d.price)} on your Atlas and OpenRouter keys for ${countOf(d.tries, "try", "tries")}${s.stop ? " — each stops before Seedream for a look" : ""}`}>
          {Icon.spark(14)}
          {generateWords(d.tries)}
          <span className="pr">≈ {usd(d.price)}</span>
          <span className="k">⌘↵</span>
        </button>
      </div>
    </div>
  );
}

/** Settings, folded: Quality and Shape (Character swap's), DG7's Describe model (with ≈ a call) and Meta prompt */
function DescribeSets({ d }: { d: DescribeApi }) {
  const [open, toggleOpen] = useFold("settings");
  const s = d.settings;
  const set = (v: Partial<DescribeSettings>) => d.setSettings((x) => ({ ...x, ...v }));
  return (
    <div className={`st-sets${open ? " open" : ""}`}>
      <button type="button" className="st-setsbtn" aria-expanded={open} onClick={toggleOpen}>
        <span className="l">Settings</span>
        <span className="c">{swapSettingsLine(s)}</span>
        <span className="ch">{Icon.chevron(12)}</span>
      </button>
      {open && d.maker.size === "none" ? (
        <div className="cs-sets">
          <div className="cs-setr">
            <span className="l">Size</span>
            <span>{d.maker.name} picks its own size</span>
          </div>
        </div>
      ) : open ? (
        <div className="cs-sets">
          <div className="cs-setr">
            <span className="l">Quality</span>
            <Seg label="Quality" value={s.quality} options={d.qualities.map((q) => ({ value: q, label: q }))} onPick={(q) => set({ quality: q as SwapQuality })} />
          </div>
          <div className="cs-setr">
            <span className="l">Shape</span>
            <Seg label="Shape" value={s.shape} options={SWAP_SHAPES.map((x) => ({ value: x.value, label: x.label }))} onPick={(v) => set({ shape: v as SwapShape })} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** DG7c (the owner, 12-03: "I really don't like that … custom selection … more models … I still don't see the option
 *  to choose the meta prompt … only one way to select this"): the app's own pickers, always in view —
 *    Describe with   the Prompt tool's model menu (LlmMenu): the short list + "All models" (every one that sees pictures)
 *    Meta prompt     A (the photo only) · C (sees her references) · his own templates: the ONE control for whether the
 *                    reader sees her references (the old tick is gone)
 *    Generate with   the Studio's Engine picker, models only: the team's ★ favourites first, "Show all models", only
 *                    models that take her pictures (image-to-image) */
function DescribePicks({ d }: { d: DescribeApi }) {
  const s = d.settings;
  const [editing, setEditing] = useState(false);
  const set = (v: Partial<DescribeSettings>) => d.setSettings((x) => ({ ...x, ...v }));
  const readerId = s.reader || PICTURE_READERS[0].id;
  return (
    <div className="cs-sets dg-picks" aria-label="Models and meta prompt">
      <div className="cs-setr dg-setr">
        <span className="l">Describe with</span>
        <span className="dg-ctl">
          <LlmMenu llms={d.llms} value={readerId} pics={[{ kind: "image" }]} onPick={(id) => set({ reader: id === PICTURE_READERS[0].id ? "" : id })} />
          <span className="dg-usd">≈ {usd(d.readerUsd)}</span>
        </span>
      </div>
      <div className="cs-setr dg-setr">
        <span className="l">Reader sees</span>
        <span className="dg-ctl dg-sees">
          <TickBox on disabled onChange={() => {}} label="The original" />
          <TickBox on={s.neonRefs} onChange={(v) => set({ neonRefs: v })} label="References" />
          <TickBox on={s.neonClothing} onChange={(v) => set({ neonClothing: v })} label="Clothing" />
        </span>
      </div>
      <div className="cs-setr dg-setr">
        <span className="l">Meta prompt</span>
        <span className="dg-ctl">
          <MetaMenu value={s.meta} own={d.own} edited={!!s.metaText} hidden={d.hidden} onHide={d.setHidden} onPick={(meta) => set({ meta, metaText: "" })} />
          <button type="button" className="dg-reset" aria-haspopup="dialog" onClick={() => setEditing(true)}>
            Edit
          </button>
        </span>
      </div>
      {editing ? <MetaEditor d={d} onClose={() => setEditing(false)} /> : null}
      <div className="dg-engine">
        <EnginePicker kind="image" modelsOnly task="image-to-image" label="Generate with" value={d.maker.id} onPick={(id) => set({ maker: id === MAKER_DEFAULT.id ? "" : id })} />
      </div>
    </div>
  );
}

/** the Meta prompt menu, in the Prompt tool's chip-and-list look. DG12: each row's "Don't show" keeps it out of the
 *  menu (never deleted); "Hidden · n" at the foot lists those, each with "Show" to bring it back */
function MetaMenu({ value, own, edited, hidden, onHide, onPick }: { value: string; own: DescribeApi["own"]; edited: boolean; hidden: readonly string[]; onHide: (id: string, hide: boolean) => void; onPick: (meta: string) => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [seeHidden, setSeeHidden] = useState(false);
  const builtIn = DESCRIBE_METAS.find((m) => m.value === value);
  const mine = own.find((t) => ownMeta(t.id) === value);
  const name = builtIn?.label ?? mine?.name ?? (value.startsWith("own:") ? "A template (loading…)" : "A · the photo only");
  const all = [...DESCRIBE_METAS.map((m) => ({ v: m.value as string, label: m.label as string, line: m.line as string })), ...own.map((t) => ({ v: ownMeta(t.id), label: t.name, line: "Your instructions" }))];
  const shown = all.filter((m) => !hidden.includes(m.v));
  const off = all.filter((m) => hidden.includes(m.v));
  const row = (m: { v: string; label: string; line: string }, isOff: boolean) => (
    <div key={m.v} className={`dg-mline${isOff ? " off" : ""}`}>
      <button type="button" role="menuitemradio" aria-checked={m.v === value} className={`hb-row dg-mrow${m.v === value ? " on" : ""}`} onClick={() => { onPick(m.v); setOpen(false); }}>
        <span className="ck">{m.v === value ? Icon.check(12) : null}</span>
        <span className="nm">
          {m.label}
          <span className="ln">{m.line}</span>
        </span>
      </button>
      <button type="button" className="dg-hide" onClick={() => onHide(m.v, !isOff)} title={isOff ? "Show it in this menu again" : "Keep it out of this menu (nothing is deleted)"}>
        {isOff ? "Show" : "Don't show"}
      </button>
    </div>
  );
  return (
    <>
      <button ref={btn} type="button" className="hb-chip hb-model dg-meta" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="v">{name}{edited ? " · edited" : ""}</span>
        {Icon.chevron(11)}
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} className="hb-pop hb-llms dg-metas" role="menu" label="Meta prompt">
        <div className="hb-list">
          {shown.filter((m) => !m.v.startsWith("own:")).map((m) => row(m, false))}
          {shown.some((m) => m.v.startsWith("own:")) ? <div className="bp-mgrp">Your templates</div> : null}
          {shown.filter((m) => m.v.startsWith("own:")).map((m) => row(m, false))}
          {off.length ? (
            <button type="button" className="dg-hidden-btn" aria-expanded={seeHidden} onClick={() => setSeeHidden((x) => !x)}>
              Not shown · {off.length} {seeHidden ? "▴" : "▾"}
            </button>
          ) : null}
          {seeHidden ? off.map((m) => row(m, true)) : null}
        </div>
      </AnchoredPop>
    </>
  );
}

/** DG11 (the owner, 12-11: "it should just be an edit button that opens a new menu, where you actually see the full
 *  MetaPrompt. If you just want to make a new one, you just edit it through there"): the full meta prompt (A, C or one
 *  of his) in a panel over the Studio. The edit stays in the panel until he picks what to do with it:
 *    Use for these runs     this bar sends the edited words (the template itself is unchanged)
 *    Save as new template   named in place → one of his templates, picked (TV1: a template's text is never overwritten)
 *    Back to the template   drops the bar's edit */
function MetaEditor({ d, onClose }: { d: DescribeApi; onClose: () => void }) {
  const s = d.settings;
  const [text, setText] = useState(s.metaText || d.templateText);
  const [name, setName] = useState("");
  const [why, setWhy] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const builtIn = DESCRIBE_METAS.find((m) => m.value === s.meta);
  const title = builtIn?.label ?? d.own.find((t) => ownMeta(t.id) === s.meta)?.name ?? "Meta prompt";
  const changed = text !== d.templateText;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const use = () => {
    d.setSettings((x) => ({ ...x, metaText: changed ? text : "" }));
    onClose();
  };
  const save = async () => {
    setBusy(true);
    const no = await d.saveMeta(name, text);
    setBusy(false);
    if (no) return setWhy(no);
    onClose();
  };
  return createPortal(
    <div className="rs-modal-ov" onClick={onClose}>
      <div className="rs-dialog dg-editor" role="dialog" aria-label={`Edit the meta prompt: ${title}`} onClick={(e) => e.stopPropagation()}>
        <div className="dg-edhd">
          <h3>{title}</h3>
          <span className="dg-edsub">What the reader is told. Changes here never overwrite a template.</span>
        </div>
        <textarea className="dg-edtext" aria-label="The meta prompt" value={text} maxLength={META_TEXT_MAX} spellCheck={false} autoFocus onChange={(e) => setText(e.target.value)} />
        <div className="dg-save">
          <input className="dg-savename" aria-label="The new template's name" placeholder="Name it to keep it as a new template" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          <button type="button" className="dg-reset" disabled={busy || !name.trim() || !text.trim()} onClick={() => void save()}>
            {busy ? "Saving…" : "Save as new template"}
          </button>
        </div>
        {why ? <div className="dg-why">{why}</div> : null}
        <div className="dg-edft">
          {changed ? (
            <button type="button" className="dg-reset" onClick={() => setText(d.templateText)}>
              Back to the template
            </button>
          ) : null}
          <span className="sp" />
          <button type="button" className="dg-reset" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="dg-reset dg-use" onClick={use}>
            {changed ? "Use for these runs" : "Done"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
