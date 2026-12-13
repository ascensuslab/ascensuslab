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
// control"; 07:57Z on the first screens: "try again better"): the Positions panel keeps its look (the Grid is its row, on /
// off × n); every model control sits in the foot, in Describe & generate's order and look (DescribePicks + DescribeSets):
//   Prompts with   the reader (LlmMenu, both readings) and ≈ one reading      — Describe with
//   Slides with    the Engine picker (models only, image-to-image)            — Generate with
//   Grid with      the same picker for the grid (only while the Grid is on)
//   Settings       one row, "Slides 1K · Grid 4K · 3:4"; open: each one's Quality (a model with no 4K: a line says at
//                  what it goes; one that picks its own size says so)
//   then why Generate can't go (dg-why), the count and Generate.
// "Edit" in the Positions header opens the template manager (TemplateManager.tsx — Describe & generate's MetaEditor):
// every position's prompts, the Grid's included.

import { useState } from "react";
import { useFold } from "../useFold";
import { Icon, Seg } from "@/components/blueprints/bits";
import EnginePicker from "../EnginePicker";
import LlmMenu from "../tools/LlmMenu";
import type { HelperApi } from "../tools/useHelper";
import { CAROUSEL_WORDS, faceThumbsOf, isDefaultPlan, positionsOf, type PositionView } from "@/lib/studio/carouselEngine";
import { CAROUSEL_READ_USD } from "@/lib/carousel/types";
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

export function CarouselBlock({ c, hasHer, ready, incoming, onAdd, onOpen, onPickHer }: {
  c: CarouselApi;
  hasHer: boolean;
  /** a drag the place takes is on */
  ready: boolean;
  /** DZ1: a picture on its way into the place (shown on it) */
  incoming: number;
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
        tag: "",
        onClick: () => onOpen(pic.url),
        clickLabel: `Her picture${pic.from ? ` · ${pic.from}` : ""} — see it bigger. A drop replaces it.`,
        empty: "",
        onRemove: () => c.setPicture(null),
        onBack: null,
        bringing: incoming,
      }
    : { key: "place:empty", pic: null, tag: "", onClick: onAdd, clickLabel: CAROUSEL_WORDS.pictureTip, empty: CAROUSEL_WORDS.pictureEmpty, onRemove: null, onBack: null, add: true, drop: true, bringing: incoming };
  const thumbs = faceThumbsOf(c.faces, c.state.face);
  const faces: PicSlot[] = !hasHer
    ? [{ key: "face:pick", pic: null, tag: "", onClick: onPickHer, clickLabel: "Pick her", empty: "Pick her", onRemove: null, onBack: null }]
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
    { key: "face", title: "Face", note: CAROUSEL_WORDS.faceNote, slots: faces },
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
            : { key: "bust:pick", pic: null, tag: "", onClick: onPickHer, clickLabel: "Pick her", empty: "Pick her", onRemove: null, onBack: null },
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
 *  a line under it says so) */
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

/** a call's Quality row in Settings (the model's qualities; a model that picks its own size says so) */
function QualityRow({ v, which, onPick }: { v: CarouselCallView; which: "slides" | "grid"; onPick: (q: SwapQuality) => void }) {
  const l = which === "grid" ? "Grid" : "Slides";
  return (
    <div className="cs-setr" data-quality={which}>
      <span className="l">{l}</span>
      {v.pick.maker.size === "none" ? (
        <span>{CAROUSEL_WORDS.ownSize(v.name)}</span>
      ) : (
        <Seg label={`${l} quality`} value={v.quality ?? v.asked} options={v.pick.qualities.map((q) => ({ value: q, label: q }))} onPick={(q) => onPick(q as SwapQuality)} />
      )}
    </div>
  );
}

/** the Settings row (Describe & generate's: folded, its line says what is set) — each call's Quality */
function CarouselSets({ c }: { c: CarouselApi }) {
  const [open, toggleOpen] = useFold("settings");
  const q = (v: CarouselCallView) => (v.pick.maker.size === "none" ? "auto" : (v.quality ?? v.asked));
  const grid = c.grids > 0;
  return (
    <div className={`st-sets${open ? " open" : ""}`} data-carousel-settings>
      <button type="button" className="st-setsbtn" aria-expanded={open} onClick={toggleOpen}>
        <span className="l">Settings</span>
        <span className="c">{CAROUSEL_WORDS.settingsLine(q(c.slide), grid ? q(c.grid) : null)}</span>
        <span className="ch">{Icon.chevron(12)}</span>
      </button>
      {open ? (
        <div className="cs-sets">
          <QualityRow v={c.slide} which="slides" onPick={(x) => c.setPick("quality", x)} />
          {grid ? <QualityRow v={c.grid} which="grid" onPick={(x) => c.setPick("gridQuality", x)} /> : null}
        </div>
      ) : null}
    </div>
  );
}

/** the models (Describe & generate's DescribePicks): the reader with ≈ one reading, the slides' model, the grid's model
 *  while the Grid is on; a model going at another quality than asked says so under its picker */
function CarouselPicks({ c }: { c: CarouselApi }) {
  const s = c.slide;
  const g = c.grid;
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
      {s.note ? <div className="cb-gnote" data-note="slides">{s.note}</div> : null}
      {c.grids > 0 ? (
        <>
          <div className="dg-engine" data-pick="grid">
            <EnginePicker kind="image" modelsOnly task="image-to-image" label={CAROUSEL_WORDS.gridRow} value={g.pick.maker.id} onPick={(id) => c.setPick("gridMaker", id)} />
          </div>
          {g.note ? <div className="cb-gnote" data-note="grid">{g.note}</div> : null}
        </>
      ) : null}
    </div>
  );
}

/** the foot: CM1's models and Settings, why Generate can't go (in plain view, DG9's dg-why), the count and the model (its
 *  breakdown on hover), Generate with the press's price */
export function CarouselFoot({ c, onGenerate }: { c: CarouselApi; onGenerate: () => void }) {
  return (
    <div className="bp-foot st-foot st-s3 cs-foot dg-foot cb-foot" aria-label="Models and Generate">
      <CarouselPicks c={c} />
      <CarouselSets c={c} />
      {c.blocked ? (
        <div className="dg-why" role="status" data-blocked>
          {c.blocked}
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
