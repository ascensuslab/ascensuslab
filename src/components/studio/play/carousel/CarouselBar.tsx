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
// CB6 (2026-12-14, the owner: "the carousel mode must have the same ui thing as the motion control and character swap"):
// the foot is PromptFoot as Motion control's and Character swap's — the models on top, Settings folded with each call's
// Quality as a model's settings rows, the count, the Inputs popup (lib/studio/carouselEngine carouselSentView) and Generate.

import { useState } from "react";
import { Icon } from "@/components/blueprints/bits";
import EnginePicker from "../EnginePicker";
import LlmMenu from "../tools/LlmMenu";
import type { Panel, SettingRow } from "@/components/playground/modelPageView";
import { CAROUSEL_WORDS, faceThumbsOf, isDefaultPlan, positionsOf, type PositionView } from "@/lib/studio/carouselEngine";
import { CAROUSEL_READ_USD } from "@/lib/carousel/types";
import { usd } from "@/lib/studio/characterSwap";
import { SlotsPanel, type PicSlot, type SlotGroup } from "../composer/PicsPanel";
import PromptFoot, { type FootShared } from "../composer/PromptFoot";
import TemplateManager from "./TemplateManager";
import type { CarouselApi, CarouselCallView } from "./useCarousel";

/** CB5a: the bar's bust group (the Grid on) */
const BUST_WORDS = {
  title: "Her bust · for the Grid",
  note: "sent with every grid",
  // NG1 (2026-12-15): her bust-up 06, no longer her grey bust picture
  label: "Bust-up",
  open: "Her bust-up picture (06) — the Grid's third picture. See it bigger.",
  none: "No bust-up picture (06) — the Grid can't run",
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

/** CB6: the Settings rows — each call's Quality, drawn as a model's own rows in the foot (PromptFoot: Settings folded,
 *  its line "Slides 1K · Grid 4K · 3:4"); a model that picks its own size has no row (its line says "auto") */
function qualityPanel(c: CarouselApi): Panel {
  const row = (name: "slides" | "grid", v: CarouselCallView): SettingRow => {
    // a model that picks its own size: one "auto", and the words why (nothing to choose)
    const own = v.pick.maker.size === "none";
    const on = own ? "auto" : (v.quality ?? v.asked);
    // (a model whose sizes are still being read: the quality it goes at, alone)
    const qs = own ? ["auto"] : v.pick.qualities.length ? v.pick.qualities : [on];
    return {
      field: { name, label: name === "grid" ? "Grid" : "Slides", description: "", kind: "select", required: true, options: qs.map((q) => ({ value: q, label: q })) },
      label: name === "grid" ? "Grid" : "Slides",
      hint: own ? CAROUSEL_WORDS.ownSize(v.name) : "",
      control: "seg",
      options: qs.map((q) => ({ value: q, label: q, on: q === on })),
    };
  };
  const rows: SettingRow[] = [];
  if (c.slides > 0) rows.push(row("slides", c.slide));
  if (c.grids > 0) rows.push(row("grid", c.grid));
  return { prompt: null, media: [], settings: rows, seed: null, fixed: [] };
}

/** the models (Describe & generate's DescribePicks): the reader with ≈ one reading, the slides' model, the grid's model
 *  while the Grid is on; a model going at another quality than asked says so under its picker */
function CarouselPicks({ c }: { c: CarouselApi }) {
  const s = c.slide;
  const g = c.grid;
  return (
    <div className="cs-sets dg-picks cb-picks" aria-label="The models" data-carousel-models>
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

/** CB6 (2026-12-14, the owner: "the same ui thing as the motion control and character swap"): the foot IS the plain
 *  model's (composer/PromptFoot), as Motion control's and Character swap's — the models on top (CM1's pickers), Settings
 *  folded (each call's Quality), why Generate can't go, the count, the Inputs popup and Generate with the press's price.
 *  No prompt box: Gemini writes each slide's prompt from its position's template. */
export function CarouselFoot({ c, shared }: { c: CarouselApi; shared: FootShared }) {
  const panel = qualityPanel(c);
  const q = (v: CarouselCallView) => (v.pick.maker.size === "none" ? "auto" : (v.quality ?? v.asked));
  return (
    <PromptFoot
      {...shared}
      top={<CarouselPicks c={c} />}
      settings={{
        panel,
        values: { slides: q(c.slide), grid: q(c.grid) },
        shapes: {},
        line: CAROUSEL_WORDS.settingsLine(q(c.slide), c.grids > 0 ? q(c.grid) : null),
        first: null,
        noPicture: true,
        kind: "image",
        onValue: (name, v) => void (v !== "auto" && c.setPick(name === "grid" ? "gridQuality" : "quality", String(v))),
        label: "Carousel settings",
      }}
      blocked={c.blocked}
      left={
        <span className="l" data-plan-count>
          {CAROUSEL_WORDS.count(c.n)}
        </span>
      }
      gen={{ disabled: !!c.blocked, title: c.blocked ?? c.price.tip, price: c.n > 0 ? `≈ ${usd(c.price.usd)}` : null }}
      sent={c.sent}
    />
  );
}
