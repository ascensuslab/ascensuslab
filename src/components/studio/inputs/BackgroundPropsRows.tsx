"use client";

// Background and Props, two rows (Wan only): one section, rows 30 high, the label 82 wide, the value, `Library` (a quiet
// button, no "…"). `Background · The clip’s` (a picked one: its thumb and its token, its name the picture's title; the
// Library's None puts the clip's back) · `Props · None · up to 6` (the props picked: their tiles under the row — the
// picture with its @Image token and a ×, its label under it, edited in place — Wan reads it —, red when Wan would refuse
// it). The 6 are shared with her extras (the grid's): `room` = what is left. A plain props contract (the bulk passes
// `clipsLabel` "Each clip’s own").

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
  /** a bulk reel's own background / props — `Only this reel` before Library */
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
