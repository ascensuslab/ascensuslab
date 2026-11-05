"use client";

// Background and Props, two rows (round 11 — slice SR2, 2026-10-31; handoff studio-round-11 CHANGES §3.5,
// Studio-Wan.dc.html): one section, rows 30 high, the label 82 wide, the value, `Library` (a quiet button, no "…" —
// RULE-actions). `Background · The clip’s` (a picked one: its thumb, its name, its token; the Library's None puts the
// clip's back) · `Props · None · up to 6` (the props picked: their tiles under the row — the picture with its @Image
// token and a ×, its label under it, edited in place, red when Wan would refuse it — ST3's props; the paragraph is gone).
// The 6 are shared with her extras (the grid's): `room` = what is left. Wan only. A plain props contract (the bulk, SR4,
// passes `clipsLabel` "Each clip’s own").
// SR6 (2026-11-05 — BRIEF-SR6-less-text.md): a picked background shows its picture and its token — its name is the
// picture's title (drawn only when it has no picture); `The clip’s` stays (a state), the props' label inputs stay (Wan reads
// them), `None · up to 6` / `2 of 6` stay (a count one acts on).

import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { STUDIO_COPY, propLabelValid, type Prop } from "@/components/studio/studioView";

export type BackgroundPropsRowsProps = {
  /** the picked background; null = the clip's own */
  background: { url: string; name: string } | null;
  backgroundToken: string | null;
  /** the hand-added props and their tokens (after her extras) */
  props: readonly Prop[];
  propTokens: readonly string[];
  /** how many more fit (6 − her extras − the props) */
  room: number;
  onBackground: () => void;
  onProps: () => void;
  onPropLabel: (i: number, label: string) => void;
  onPropRemove: (i: number) => void;
  /** the background's value with none picked (default "The clip’s") */
  clipsLabel?: string;
  theme?: "light" | "dark";
  /** round 11 (SR4 — CHANGES §3.6, §6): a bulk reel's own background / props — `Only this reel` before Library */
  backgroundTag?: string | null;
  propsTag?: string | null;
};

export default function BackgroundPropsRows({ background, backgroundToken, props, propTokens, room, onBackground, onProps, onPropLabel, onPropRemove, clipsLabel, backgroundTag = null, propsTag = null }: BackgroundPropsRowsProps) {
  return (
    <section className="sv-sec bp" data-section="background-props">
      <div className="bp-row" data-section="background">
        <span className="l">{STUDIO_COPY.background}</span>
        {background ? (
          <span className="v" title={background.name} data-bg-picked>
            {background.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(background.url, 200)} alt={background.name} onError={thumbFallback} />
            ) : (
              <span className="n">{background.name}</span>
            )}
            {backgroundToken && <span className="tok">{backgroundToken}</span>}
          </span>
        ) : (
          <span className="v">{clipsLabel ?? STUDIO_COPY.bgClips}</span>
        )}
        {backgroundTag && (
          <span className="sv-own" data-only-this-reel="background">
            {backgroundTag}
          </span>
        )}
        <button type="button" className="sv-ol q" onClick={onBackground} data-bg-library>
          {STUDIO_COPY.library}
        </button>
      </div>
      <div className="bp-row" data-section="props">
        <span className="l">{STUDIO_COPY.props}</span>
        <span className={`v${props.length ? "" : " mute"}`}>{props.length ? STUDIO_COPY.propsOf(props.length, props.length + Math.max(0, room)) : STUDIO_COPY.propsNone(Math.max(0, room))}</span>
        {propsTag && (
          <span className="sv-own" data-only-this-reel="props">
            {propsTag}
          </span>
        )}
        <button type="button" className="sv-ol q" disabled={room <= 0} title={room <= 0 ? STUDIO_COPY.refsFull : undefined} onClick={onProps} data-prop-library>
          {STUDIO_COPY.library}
        </button>
      </div>
      {props.length > 0 && (
        <div className="sv-props" data-props={props.length}>
          {props.map((p, i) => {
            const ok = propLabelValid(p.label);
            return (
              <div key={`${i}:${p.url}`} className="sv-prop" data-prop={i}>
                <div className="pic" title={`${propTokens[i] ?? ""} — ${p.label}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbUrl(p.url, 200)} alt="" onError={thumbFallback} draggable={false} />
                  {propTokens[i] && <span className="tg">{propTokens[i]}</span>}
                  <button type="button" className="x" aria-label={STUDIO_COPY.propRemove(p.label)} onClick={() => onPropRemove(i)} data-remove-prop={i}>
                    ×
                  </button>
                </div>
                <input
                  className={`lb${ok ? "" : " bad"}`}
                  value={p.label}
                  maxLength={120}
                  aria-label={`${STUDIO_COPY.propLabel} ${propTokens[i] ?? ""}`.trim()}
                  title={ok ? STUDIO_COPY.propLabelTip : STUDIO_COPY.propLabelBad}
                  onChange={(e) => onPropLabel(i, e.target.value)}
                  data-prop-label={i}
                />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
