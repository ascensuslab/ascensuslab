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
// CB7 (2026-12-16, the owner: "i like the shorter bar"; "idk about the little thumbnails on the carousel options"; "it
// should just be able to do more at once … no special UI for the bulk"; 10:03Z: "her picture should be above, references
// below, just like before"): her pictures on top (up to 20, Pose control's Bulk mark and "one carousel each" with several,
// "Drop more · 4 of 20" last), her face and her bust-up below as before; the Positions as before (text rows); the models
// one row each — Prompts (the reader, ≈ one reading) · Slides · Grid (the Grid on), each model's Quality beside it, so the
// folded Settings row is gone. The foot: "4 carousels · 48 slides", Generate 4 with the whole press's price.
// CT1 (2026-12-18 — the owner: "we have the prompt, the method, right? And we assign that prompt a model … whenever we
// have a prompt template … we have a default model assigned to it. And obviously we should be able to change it"; 05:32Z:
// "change the … carousel engine"): each position row carries its model under its name — the Engine picker (the model's
// mark and name) and its Quality, its template's model until one is picked here ("Reset" back to it); a model that goes
// at another quality, or cannot go, says so under its row. The foot keeps Prompts (the reader) only.
import { useState } from "react";
import { Icon, Menu } from "@/components/blueprints/bits";
import EnginePicker from "../EnginePicker";
import LlmMenu from "../tools/LlmMenu";
import { CAROUSEL_MAX, CAROUSEL_WORDS, faceThumbsOf, isDefaultPlan, modelAt, positionsOf, type PositionView } from "@/lib/studio/carouselEngine";
import type { SwapQuality } from "@/lib/studio/characterSwap";
import { CAROUSEL_READ_USD } from "@/lib/carousel/types";
import { generateWords, usd } from "@/lib/studio/characterSwap";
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
  /** DZ1: the pictures on their way into the place (a waiting tile each) */
  incoming: number;
  /** a click on the add place: the right side's last source */
  onAdd: () => void;
  /** the picture bigger */
  onOpen: (url: string) => void;
  /** no character: a click on her face asks for her */
  onPickHer: () => void;
}) {
  const pictures = c.state.pictures;
  const bulk = pictures.length > 1;
  const full = pictures.length >= CAROUSEL_MAX;
  // CB7: her pictures (one carousel each), the ones on their way, then the add place ("Drop more · 4 of 20")
  const placed = pictures.map((pic): PicSlot => ({
    key: `place:${pic.url}`,
    pic,
    tag: "",
    onClick: () => onOpen(pic.url),
    clickLabel: `Her picture${pic.from ? ` · ${pic.from}` : ""} — see it bigger`,
    empty: "",
    onRemove: () => c.removePicture(pic.url),
    onBack: null,
  }));
  const waiting = Array.from({ length: incoming }, (_, i): PicSlot => ({ key: `place:incoming:${i}`, pic: null, tag: "", onClick: null, clickLabel: "Bringing the picture over", empty: "Bringing it over…", onRemove: null, onBack: null, busy: true }));
  const more: PicSlot = {
    key: "place:more",
    pic: null,
    tag: "",
    onClick: onAdd,
    clickLabel: full ? CAROUSEL_WORDS.full : CAROUSEL_WORDS.pictureTip,
    empty: pictures.length ? (full ? "The most at once" : CAROUSEL_WORDS.more) : CAROUSEL_WORDS.pictureEmpty,
    count: pictures.length ? CAROUSEL_WORDS.moreCount(pictures.length) : null,
    onRemove: null,
    onBack: null,
    add: true,
    drop: true,
  };
  const thumbs = faceThumbsOf(c.faces, c.state.face);
  const faces: PicSlot[] = !hasHer
    ? [{ key: "face:pick", pic: null, tag: "", onClick: onPickHer, clickLabel: "Pick her", empty: "Pick her", onRemove: null, onBack: null }]
    : thumbs.length
      ? thumbs.map((t) => ({
          key: `face:${t.id}`,
          pic: { url: t.url, kind: "image", label: t.title, from: "" },
          tag: t.star ? "★" : "",
          onClick: () => c.chooseFace(t.id),
          clickLabel: `${t.title}${t.on ? ` — sent with ${bulk ? "every" : "this"} carousel` : " — send this one"}`,
          empty: "",
          onRemove: null,
          onBack: null,
          on: t.on,
        }))
      : [{ key: "face:none", pic: null, tag: "", onClick: null, clickLabel: CAROUSEL_WORDS.noFace, empty: "No face yet", onRemove: null, onBack: null }];
  const groups: SlotGroup[] = [
    {
      key: "picture",
      title: bulk ? CAROUSEL_WORDS.pictures : CAROUSEL_WORDS.picture,
      bulk,
      note: bulk ? CAROUSEL_WORDS.picturesNote : CAROUSEL_WORDS.pictureNote,
      slots: [...placed, ...waiting, more],
    },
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
      <SlotsPanel label={bulk ? `Her pictures (${pictures.length}) and her face` : "Her picture and her face"} groups={groups} ready={ready} />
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
      <button type="button" aria-label={`${t.name}: ${CAROUSEL_WORDS.oneMore}`} aria-disabled={!t.canInc} className={t.canInc ? undefined : "fade"} onClick={() => t.canInc && c.step(t.style, 1)} data-inc={t.style}>
        +
      </button>
    </div>
  );
}

/** CT1: a row's model — the picker (its mark and name) and its Quality; "Reset" when it is not its template's */
function RowModel({ c, t }: { c: CarouselApi; t: PositionView }) {
  const v = c.views[t.style];
  if (!v) return null;
  const changed = v.pick.maker.id !== t.model.id || (v.quality ?? v.asked) !== t.model.quality;
  const back = modelAt(t.model.id === v.pick.maker.id ? v.name : t.model.name, t.model.quality);
  return (
    <>
      <div className="cb-pm" data-row-model={t.style} data-model-id={v.pick.maker.id}>
        <span className="cb-eng">
          <EnginePicker compact kind="image" modelsOnly task="image-to-image" label={CAROUSEL_WORDS.positionModel(t.name)} value={v.pick.maker.id} onPick={(id) => c.setRowModel(t, { id })} />
        </span>
        <Quality v={v} label={t.name} onPick={(q) => c.setRowModel(t, { quality: q as SwapQuality })} />
        {changed ? (
          <button type="button" className="lnk cb-pmback" title={CAROUSEL_WORDS.changedModel(modelAt(v.name, v.quality), back)} onClick={() => c.setRowModel(t, { id: t.model.id, quality: t.model.quality })} data-row-model-reset={t.style}>
            Reset
          </button>
        ) : null}
      </div>
      {v.why || v.note ? (
        <div className={`cb-gnote cb-pmnote${v.why ? " why" : ""}`} data-note={t.style}>
          {v.why ?? v.note}
        </div>
      ) : null}
    </>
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
      <div className={`sc-styles cb-rows${grid ? " cb-gridrow" : ""}`} data-group={grid ? "grid" : "pose"}>
        {rows
          .filter((t) => t.grid === grid)
          .map((t) => (
            <div key={t.style} className={`sc-style cb-prow${t.on ? " on" : " off"}${t.need ? " need" : ""}`} data-tile={t.style} data-on={t.on}>
              <button type="button" role="checkbox" aria-checked={t.on} className="sc-check" onClick={() => c.toggle(t.style)} data-toggle={t.style} title={t.need ?? (t.edited ? CAROUSEL_WORDS.edited(t.name) : t.own ? CAROUSEL_WORDS.own(t.name) : t.meaning)}>
                <span className={`sc-box${t.on ? "" : " off"}`}>{t.on ? Icon.check(10) : null}</span>
                <span className="n">
                  <span className="nm">{t.name}</span>
                  {t.edited ? <span className="cb-edited" aria-label="edited" data-edited={t.style} /> : null}
                </span>
                <span className="h">{t.phone}</span>
              </button>
              <Stepper c={c} t={t} />
              <RowModel c={c} t={t} />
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
          {CAROUSEL_WORDS.countEach(c.n, c.count)}
        </span>
        <span className="sp" />
        <button type="button" className="lnk" disabled={isDefaultPlan(c.state.plan, c.tpl.defs) && !c.state.picks?.pos} onClick={() => (c.reset(), c.resetModels())} data-plan-reset>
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

/** CB7: a model's Quality beside its picker (a model that picks its own size: "auto", the words why) */
function Quality({ v, label, onPick }: { v: CarouselCallView; label: string; onPick: (q: string) => void }) {
  const own = v.pick.maker.size === "none";
  const on = own ? "auto" : (v.quality ?? v.asked);
  // (a model whose sizes are still being read: the quality it goes at, alone)
  const qs = own ? ["auto"] : v.pick.qualities.length ? v.pick.qualities : [on];
  return (
    <span className="cb-q" title={own ? CAROUSEL_WORDS.ownSize(v.name) : undefined} data-quality={label.toLowerCase()}>
      <Menu label={`${label} quality`} value={on} options={qs.map((x) => ({ value: x, label: x }))} onPick={(x) => void (x !== "auto" && onPick(x))} />
    </span>
  );
}

/** the models, one row each (CB7, the shorter bar): Prompts (the reader, ≈ one reading). CT1: the slides' and the grid's
 *  models are each position's, on its row */
function CarouselPicks({ c }: { c: CarouselApi }) {
  return (
    <div className="cs-sets dg-picks cb-picks" aria-label="The models" data-carousel-models>
      <div className="cs-setr dg-setr cb-mrow" data-pick="reader">
        <span className="l">{CAROUSEL_WORDS.readerRow}</span>
        <span className="dg-ctl">
          <LlmMenu llms={c.llms} value={c.readerId} pics={[{ kind: "image" }]} onPick={(id) => c.setPick("reader", id)} />
          <span className="dg-usd" title="One reading of her picture; the Grid's is another">≈ {usd(c.readUsd ?? CAROUSEL_READ_USD)}</span>
        </span>
      </div>
    </div>
  );
}

/** CB6 (2026-12-14, the owner: "the same ui thing as the motion control and character swap"): the foot IS the plain
 *  model's (composer/PromptFoot), as Motion control's and Character swap's — the models on top, why Generate can't go, the
 *  count, the Inputs popup and Generate with the press's price. No prompt box: Gemini writes each slide's prompt from its
 *  position's template. CB7: each Quality sits beside its model (no Settings row); several pictures → "4 carousels · 48
 *  slides" and "Generate 4", the price the whole press's. */
export function CarouselFoot({ c, shared }: { c: CarouselApi; shared: FootShared }) {
  return (
    <PromptFoot
      {...shared}
      top={<CarouselPicks c={c} />}
      settings={{ panel: null, values: {}, shapes: {}, line: "", first: null, noPicture: true, kind: "image", onValue: () => {}, label: "Carousel settings" }}
      blocked={c.blocked}
      left={
        <span className="l" data-plan-count>
          {CAROUSEL_WORDS.bulkCount(c.count, c.n)}
        </span>
      }
      gen={{ disabled: !!c.blocked, title: c.blocked ?? c.price.tip, price: c.n > 0 ? `≈ ${usd(c.price.usd)}` : null, label: generateWords(c.count), lines: c.n > 0 ? c.price.lines : null }}
      sent={c.sent}
    />
  );
}
