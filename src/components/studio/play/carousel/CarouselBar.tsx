"use client";

// The Carousel engine's bar (CB2, 2026-12-01 — the owner: "carousels usually just need a face"; "you just put in the
// picture you want … then in the carousel you select different positions you want"; "For now, just put those that we had
// before"; "very similar" to Character swap): Character swap's panel look (composer/PicsPanel SlotsPanel) — Her picture
// (ONE place: a drop or a + replaces it; a click shows it bigger), then her face pictures (★ her default first, the one
// that goes ringed; a tap picks another). Then Positions: her pose's four (now · big · moment · pro) in CR1's order and
// words, each on / off with − n + (1–6, now ≤ 2), and CB4's Grid on its own row (× 1–3 grids, four slides each; without
// her bust picture the row says so); the count of slides and "Default · 4 × 2 + Grid". Angle · Spot · Prop are not offered
// (CB4). The foot: the count and the model, Generate with its price. No Tries (CR1 had none: one press = one carousel).
// CB5b (2026-12-02): the Positions are the Carousel templates — the built-ins the account keeps (an edited one with a
// small dot, its title says so), its own positions after Pro, the Grid's row last; "Templates" in the header opens the
// Templates dialog on Carousels (on the first position).
// CM1 (2026-12-12 — the owner: "we should have freedom to … change the models"; "the grid doesn't have a good UI or good
// control"): Describe & generate's pickers, in plain view, its rows exactly (DescribePicks: cs-sets dg-picks, cs-setr
// rows, LlmMenu, EnginePicker models only image-to-image, the Quality Seg, dg-usd, dg-why):
//   the foot      Prompts written by (the reader, both readings) · Slides made by · Quality — then why Generate can't go
//   The grid      (the Positions' Grid group, under its row) Grid made by · Quality (a model with no 4K: the line says
//                 at what it goes) · Sends (her picture · her face · her bust) · Grid prompt (its template, Edit)
// The Positions header's door is "Edit": the template manager (TemplateManager.tsx — Describe & generate's MetaEditor).

import { useState } from "react";
import { Icon, Seg } from "@/components/blueprints/bits";
import EnginePicker from "../EnginePicker";
import LlmMenu from "../tools/LlmMenu";
import type { HelperApi } from "../tools/useHelper";
import { CAROUSEL_WORDS, faceThumbsOf, isDefaultPlan, positionsOf, type PositionView } from "@/lib/studio/carouselEngine";
import { CAROUSEL_READ_USD } from "@/lib/carousel/types";
import { isEditedCopy } from "@/lib/studio/carouselTemplates";
import { usd, type SwapQuality } from "@/lib/studio/characterSwap";
import { SlotsPanel, type PicSlot, type SlotGroup } from "../composer/PicsPanel";
import TemplateManager from "./TemplateManager";
import type { CarouselApi, CarouselCallView } from "./useCarousel";

/** CB5a: the bar's bust group (the Grid on) */
const BUST_WORDS = {
  title: "Her bust · for the Grid",
  note: "sent with every grid",
  label: "Bust, clothes grey",
  open: "Her bust picture, clothes grey — the Grid's third picture. See it bigger.",
  none: "No grey bust picture — the Grid can't run",
} as const;

export function CarouselBlock({ c, herName, hasHer, ready, onAdd, onOpen, onPickHer }: {
  c: CarouselApi;
  herName: string | null;
  hasHer: boolean;
  /** a drag the place takes is on */
  ready: boolean;
  /** a click on the empty place: the right side's last source */
  onAdd: () => void;
  /** the picture bigger */
  onOpen: (url: string) => void;
  /** no character: a click on her face asks for her */
  onPickHer: () => void;
  /** CB5b: the Prompt tool's helper (CM1: the bar's own manager needs none; Studio › Templates keeps the dialog) */
  helper?: HelperApi | null;
}) {
  const pic = c.state.picture;
  const place: PicSlot = pic
    ? {
        key: `place:${pic.url}`,
        pic,
        tag: "Picture",
        onClick: () => onOpen(pic.url),
        clickLabel: `Her picture${pic.from ? ` · ${pic.from}` : ""} — see it bigger. A drop replaces it.`,
        empty: "",
        onRemove: () => c.setPicture(null),
        onBack: null,
      }
    : { key: "place:empty", pic: null, tag: "", onClick: onAdd, clickLabel: CAROUSEL_WORDS.pictureTip, empty: CAROUSEL_WORDS.pictureEmpty, onRemove: null, onBack: null, add: true, drop: true };
  const thumbs = faceThumbsOf(c.faces, c.state.face);
  const faces: PicSlot[] = !hasHer
    ? [{ key: "face:pick", pic: null, tag: "", onClick: onPickHer, clickLabel: "Pick her", empty: "Face", onRemove: null, onBack: null }]
    : thumbs.length
      ? thumbs.map((t) => ({
          key: `face:${t.id}`,
          pic: { url: t.url, kind: "image", label: t.title, from: "" },
          tag: t.star ? "★" : "",
          onClick: () => c.chooseFace(t.id),
          clickLabel: `${t.title}${t.on ? " — sent with this carousel" : " — send this one"}`,
          empty: "",
          onRemove: null,
          onBack: null,
          on: t.on,
        }))
      : [{ key: "face:none", pic: null, tag: "", onClick: null, clickLabel: CAROUSEL_WORDS.noFace, empty: "No face yet", onRemove: null, onBack: null }];
  const groups: SlotGroup[] = [
    { key: "picture", title: CAROUSEL_WORDS.picture, note: CAROUSEL_WORDS.pictureNote, slots: [place] },
    { key: "face", title: herName ? `${herName}'s face` : CAROUSEL_WORDS.face, note: CAROUSEL_WORDS.faceNote, slots: faces },
  ];
  // CB5a (the owner: "I think we don't even have the bust photo, or maybe we do, but it doesn't show on the left that it's
  // being used. For the grid, at least."): the Grid on → her grey bust picture, the Grid's third picture, shown here (a
  // click: bigger); none → the slot says the Grid can't run. The Grid off → not shown.
  if (c.grids > 0) {
    const b = hasHer ? c.bust : null;
    groups.push({
      key: "bust",
      title: BUST_WORDS.title,
      note: b ? BUST_WORDS.note : null,
      slots: [
        b
          ? { key: `bust:${b.id}`, pic: { url: b.url, kind: "image", label: BUST_WORDS.label, from: "" }, tag: "", onClick: () => onOpen(b.url), clickLabel: BUST_WORDS.open, empty: "", onRemove: null, onBack: null }
          : hasHer
            ? { key: "bust:none", pic: null, tag: "", onClick: null, clickLabel: CAROUSEL_WORDS.noBustBlock, empty: BUST_WORDS.none, onRemove: null, onBack: null }
            : { key: "bust:pick", pic: null, tag: "", onClick: onPickHer, clickLabel: "Pick her", empty: "Bust", onRemove: null, onBack: null },
      ],
    });
  }
  return (
    <>
      <SlotsPanel label="Her picture and her face" groups={groups} ready={ready} />
      <Positions c={c} hasHer={hasHer} />
    </>
  );
}

/** − n + (− fades at 1, + at the cap) */
function Stepper({ c, t }: { c: CarouselApi; t: PositionView }) {
  return (
    <div className="sc-step">
      <button type="button" aria-label={`${t.name}: ${CAROUSEL_WORDS.fewer}`} aria-disabled={!t.canDec} className={t.canDec ? undefined : "fade"} onClick={() => t.canDec && c.step(t.style, -1)} data-dec={t.style}>
        −
      </button>
      <span className="v" data-count={t.style}>
        {t.count}
      </span>
      <button type="button" aria-label={`${t.name}: ${CAROUSEL_WORDS.more}`} aria-disabled={!t.canInc} className={t.canInc ? undefined : "fade"} onClick={() => t.canInc && c.step(t.style, 1)} data-inc={t.style}>
        +
      </button>
    </div>
  );
}

/** the positions: her pose (the camera and her place stay), then the Grid on its own row (CB4; without her bust picture,
 *  a line under it says so) and, CM1, its model, quality, pictures and prompt under it */
function Positions({ c, hasHer }: { c: CarouselApi; hasHer: boolean }) {
  const rows = positionsOf(c.state.plan, !hasHer || !!c.bust, c.tpl.defs);
  const need = rows.find((r) => r.grid)?.need ?? null;
  /** the manager open on this position's template */
  const [open, setOpen] = useState<string | null>(null);
  const group = (grid: boolean) => (
    <div className="cb-group">
      <div className="cb-ghd" title={grid ? CAROUSEL_WORDS.gridTip : CAROUSEL_WORDS.poseTip}>
        {grid ? CAROUSEL_WORDS.gridGroup : CAROUSEL_WORDS.poseGroup}
      </div>
      <div className={`sc-styles${grid ? " cb-gridrow" : ""}`} data-group={grid ? "grid" : "pose"}>
        {rows
          .filter((t) => t.grid === grid)
          .map((t) => (
            <div key={t.style} className={`sc-style${t.on ? " on" : " off"}${t.need ? " need" : ""}`} data-tile={t.style} data-on={t.on} title={t.need ?? (t.edited ? CAROUSEL_WORDS.edited(t.name) : t.own ? CAROUSEL_WORDS.own(t.name) : t.meaning)}>
              <button type="button" role="checkbox" aria-checked={t.on} className="sc-check" onClick={() => c.toggle(t.style)} data-toggle={t.style}>
                <span className={`sc-box${t.on ? "" : " off"}`}>{t.on ? Icon.check(10) : null}</span>
                <span className="n">
                  <span className="nm">{t.name}</span>
                  {t.edited ? <span className="cb-edited" aria-label="edited" data-edited={t.style} /> : null}
                </span>
                <span className="h">{t.phone}</span>
              </button>
              <Stepper c={c} t={t} />
            </div>
          ))}
      </div>
      {grid && need ? (
        <div className="cb-gnote" data-grid-need>
          {need}
        </div>
      ) : null}
      {grid ? <GridPicks c={c} onEdit={() => setOpen("grid")} /> : null}
    </div>
  );
  return (
    <section className="bp-sec st-step cp-panel cb-pos" aria-label={CAROUSEL_WORDS.positions} data-section="positions">
      <div className="cp-ghd cb-hd">
        <b>{CAROUSEL_WORDS.positions}</b>
        <span className="n" data-plan-count>
          {CAROUSEL_WORDS.count(c.n)}
        </span>
        <span className="sp" />
        <button type="button" className="lnk" disabled={isDefaultPlan(c.state.plan, c.tpl.defs)} onClick={c.reset} data-plan-reset>
          {CAROUSEL_WORDS.reset}
        </button>
        <button type="button" className="lnk cb-tpl" aria-haspopup="dialog" onClick={() => setOpen(rows[0]?.style ?? "now")} title={CAROUSEL_WORDS.templatesTip} data-open-templates>
          {CAROUSEL_WORDS.templates}
        </button>
      </div>
      {group(false)}
      {rows.some((r) => r.grid) ? group(true) : null}
      {open ? <TemplateManager c={c} start={open} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

/** a call's Quality row (the model's qualities; a model that picks its own size says so) */
function QualityRow({ v, which, onPick }: { v: CarouselCallView; which: "slides" | "grid"; onPick: (q: SwapQuality) => void }) {
  if (v.pick.maker.size === "none") {
    return (
      <div className="cs-setr" data-quality={which}>
        <span className="l">{CAROUSEL_WORDS.sizeRow}</span>
        <span>{CAROUSEL_WORDS.ownSize(v.name)}</span>
      </div>
    );
  }
  return (
    <div className="cs-setr" data-quality={which}>
      <span className="l">{CAROUSEL_WORDS.qualityRow}</span>
      <Seg label={`${which === "grid" ? "The grid's" : "The slides'"} quality`} value={v.quality ?? v.asked} options={v.pick.qualities.map((q) => ({ value: q, label: q }))} onPick={(q) => onPick(q as SwapQuality)} />
    </div>
  );
}

/** CM1: the Grid's own rows, under its row — its model, its quality, the pictures it sends, its prompt (Edit = the
 *  manager on the Grid's template) */
function GridPicks({ c, onEdit }: { c: CarouselApi; onEdit: () => void }) {
  const g = c.grid;
  const tpl = c.tpl.list.find((t) => t.kind === "grid") ?? null;
  return (
    <div className="cs-sets dg-picks cb-gset" aria-label="The grid's model and prompt" data-grid-models>
      <div className="dg-engine" data-pick="grid">
        <EnginePicker kind="image" modelsOnly task="image-to-image" label={CAROUSEL_WORDS.gridRow} value={g.pick.maker.id} onPick={(id) => c.setPick("gridMaker", id)} />
      </div>
      <QualityRow v={g} which="grid" onPick={(q) => c.setPick("gridQuality", q)} />
      {g.note ? (
        <div className="cb-gnote" data-note="grid">
          {g.note}
        </div>
      ) : null}
      {c.grids > 0 && g.why ? (
        <div className="dg-why" role="status" data-why="grid">
          {g.why}
        </div>
      ) : null}
      <div className="cs-setr dg-setr" data-grid-sends>
        <span className="l">{CAROUSEL_WORDS.sendsRow}</span>
        <span className="dg-ctl">{CAROUSEL_WORDS.gridSends}</span>
      </div>
      <div className="cs-setr dg-setr" data-grid-prompt>
        <span className="l">{CAROUSEL_WORDS.gridPromptRow}</span>
        <span className="dg-ctl">
          <span className="cb-tname">{tpl ? `${tpl.name}${isEditedCopy(tpl) ? " · edited" : ""}` : CAROUSEL_WORDS.gridGone}</span>
          <button type="button" className="dg-reset" aria-haspopup="dialog" onClick={onEdit} data-edit-grid>
            Edit
          </button>
        </span>
      </div>
    </div>
  );
}

/** CM1: the foot's models — Describe & generate's rows: the reader with ≈ one reading, the slides' model, its quality */
function CarouselModels({ c }: { c: CarouselApi }) {
  const s = c.slide;
  return (
    <div className="cs-sets dg-picks" aria-label="The models" data-carousel-models>
      <div className="cs-setr dg-setr" data-pick="reader">
        <span className="l">{CAROUSEL_WORDS.readerRow}</span>
        <span className="dg-ctl">
          <LlmMenu llms={c.llms} value={c.readerId} pics={[{ kind: "image" }]} onPick={(id) => c.setPick("reader", id)} />
          <span className="dg-usd" title="One reading of her picture; the Grid's is another">≈ {usd(c.readUsd ?? CAROUSEL_READ_USD)}</span>
        </span>
      </div>
      <div className="dg-engine" data-pick="slides">
        <EnginePicker kind="image" modelsOnly task="image-to-image" label={CAROUSEL_WORDS.slidesRow} value={s.pick.maker.id} onPick={(id) => c.setPick("maker", id)} />
      </div>
      <QualityRow v={s} which="slides" onPick={(q) => c.setPick("quality", q)} />
      {s.note ? (
        <div className="cb-gnote" data-note="slides">
          {s.note}
        </div>
      ) : null}
    </div>
  );
}

/** the foot: CM1's models, why Generate can't go (in plain view, DG9's dg-why — a grid's reason sits in its own rows),
 *  the count and the model (its breakdown on hover), Generate with the press's price */
export function CarouselFoot({ c, onGenerate }: { c: CarouselApi; onGenerate: () => void }) {
  const why = c.blocked && !(c.grids > 0 && c.blocked === c.grid.why) ? c.blocked : null;
  return (
    <div className="bp-foot st-foot st-s3 cs-foot cb-foot" aria-label="Models and Generate">
      <CarouselModels c={c} />
      {why ? (
        <div className="dg-why" role="status" data-blocked>
          {why}
        </div>
      ) : null}
      <div className="st-gen">
        <span className="cb-line" title={c.price.tip} data-price>
          {CAROUSEL_WORDS.foot(c.n, c.slide.name)}
        </span>
        <span className="sp" />
        <button type="button" className="bp-gen" onClick={onGenerate} disabled={!!c.blocked} title={c.blocked ?? `${c.price.tip}`} data-run>
          {Icon.spark(14)}
          Generate
          {c.n > 0 ? <span className="pr">≈ {usd(c.price.usd)}</span> : null}
          <span className="k">⌘↵</span>
        </button>
      </div>
    </div>
  );
}
