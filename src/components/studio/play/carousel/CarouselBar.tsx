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

import { useState } from "react";
import { Icon } from "@/components/blueprints/bits";
import TemplatesDialog from "../tools/TemplatesDialog";
import type { HelperApi } from "../tools/useHelper";
import { CAROUSEL_WORDS, faceThumbsOf, isDefaultPlan, positionsOf, type PositionView } from "@/lib/studio/carouselEngine";
import { usd } from "@/lib/studio/characterSwap";
import { SlotsPanel, type PicSlot, type SlotGroup } from "../composer/PicsPanel";
import type { CarouselApi } from "./useCarousel";

/** CB5a: the bar's bust group (the Grid on) */
const BUST_WORDS = {
  title: "Her bust · for the Grid",
  note: "sent with every grid",
  label: "Bust, clothes grey",
  open: "Her bust picture, clothes grey — the Grid's third picture. See it bigger.",
  none: "No grey bust picture — the Grid can't run",
} as const;

export function CarouselBlock({ c, herName, hasHer, ready, onAdd, onOpen, onPickHer, helper }: {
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
  /** CB5b: the Prompt tool's helper — the Templates dialog's other filters */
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
      <Positions c={c} hasHer={hasHer} helper={helper ?? null} herName={herName} />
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
function Positions({ c, hasHer, helper, herName }: { c: CarouselApi; hasHer: boolean; helper: HelperApi | null; herName: string | null }) {
  const rows = positionsOf(c.state.plan, !hasHer || !!c.bust, c.tpl.defs);
  const need = rows.find((r) => r.grid)?.need ?? null;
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
        {helper ? (
          <button type="button" className="lnk cb-tpl" onClick={() => setOpen(rows[0]?.style ?? "now")} title={CAROUSEL_WORDS.templatesTip} data-open-templates>
            {CAROUSEL_WORDS.templates}
          </button>
        ) : null}
      </div>
      {group(false)}
      {rows.some((r) => r.grid) ? group(true) : null}
      {open && helper ? <TemplatesDialog h={helper} onClose={() => setOpen(null)} lookName={herName ?? "Her"} start="carousel" carouselSel={open} /> : null}
    </section>
  );
}

/** the foot: the count and the model (its breakdown on hover), Generate with the press's price */
export function CarouselFoot({ c, onGenerate }: { c: CarouselApi; onGenerate: () => void }) {
  return (
    <div className="bp-foot st-foot st-s3 cs-foot cb-foot" aria-label="Generate">
      <div className="st-gen">
        <span className={`cb-line${c.blocked ? " why" : ""}`} title={c.price.tip} data-price>
          {c.blocked ?? CAROUSEL_WORDS.foot(c.n)}
        </span>
        <span className="sp" />
        <button type="button" className="bp-gen" onClick={onGenerate} disabled={!!c.blocked || c.sending} title={c.blocked ?? `${c.price.tip}`} data-run>
          {Icon.spark(14)}
          {c.sending ? "Sending…" : "Generate"}
          {c.n > 0 ? <span className="pr">≈ {usd(c.price.usd)}</span> : null}
          <span className="k">⌘↵</span>
        </button>
      </div>
    </div>
  );
}
