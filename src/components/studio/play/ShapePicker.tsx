"use client";

// A shape setting (size / aspect_ratio / ratio) as rectangles in their shape, the ratio under each (Bartolic,
// 2026-11-26: "the sizes should show rectangles and aspect ratio"). A model with several sizes of one shape (Seedream's
// 2048*2048 · 1536*1536 · 1024*1024) gets one rectangle per shape and the sizes under them. "Picture 1" (the setting
// follows picture 1's shape) comes first where the model's own default does not adapt; an option that is not a shape
// ("adaptive") is a dashed one. PS1 (2026-11-27 — "can you change so in the playground it always show the format in
// normal size like 16:9 etc... automatically for all models?"): the Playground uses it too, through InputsPanel's
// Setting, with `noPicture` (no "Picture 1": there the model's own default stands).

import type { FieldSpec } from "@/lib/models/types";
import { LIKE_PICTURE, followsPicture, nearestShape, ratioOf, shapeOf, type StudioValue } from "@/lib/studio/play";
import { Seg } from "@/components/blueprints/bits";

type Opt = { value: string | number; label: string };
type Group = { key: string; label: string; r: number | null; opts: Opt[] };

const BOX = 26;
function Rect({ r, dashed }: { r: number | null; dashed?: boolean }) {
  const w = r === null ? BOX * 0.8 : r >= 1 ? BOX : BOX * r;
  const h = r === null ? BOX * 0.8 : r >= 1 ? BOX / r : BOX;
  return (
    <span className="rc" aria-hidden>
      <span className={dashed ? "d" : undefined} style={{ width: Math.max(8, w), height: Math.max(8, h) }} />
    </span>
  );
}

const area = (o: Opt) => {
  const s = shapeOf(o.value);
  return s ? s.w * s.h : 0;
};
const sizeLabel = (o: Opt) => {
  const s = shapeOf(o.value);
  return s && String(o.value).match(/[*x×]/) ? `${s.w}×${s.h}` : o.label;
};

export default function ShapePicker({ field, value, first, onPick, noPicture }: {
  field: FieldSpec;
  /** no "Picture 1" choice: unset = the model's own default (the Playground) */
  noPicture?: boolean;
  /** the hand-set value (undefined = the default) */
  value: StudioValue | undefined;
  /** picture 1's size (undefined = still reading, null = no picture) */
  first: { w: number; h: number } | null | undefined;
  onPick: (v: StudioValue) => void;
}) {
  const opts: Opt[] = field.options ?? [];
  const groups: Group[] = [];
  for (const o of opts) {
    const s = shapeOf(o.value);
    const key = s ? ratioOf(s.w, s.h) : `v:${o.value}`;
    const g = groups.find((x) => x.key === key);
    if (g) g.opts.push(o);
    else groups.push({ key, label: s ? key : o.label, r: s ? s.r : null, opts: [o] });
  }
  for (const g of groups) g.opts.sort((a, b) => area(b) - area(a));

  const follows = !noPicture && followsPicture(field);
  const cur = value ?? (follows ? LIKE_PICTURE : (field.default as StudioValue | undefined));
  const like = cur === LIKE_PICTURE;
  const resolved = like && first ? nearestShape(opts, first.w, first.h) : null;
  const curOpt = like ? resolved : (opts.find((o) => String(o.value) === String(cur)) ?? null);
  const curGroup = curOpt ? groups.find((g) => g.opts.includes(curOpt)) : undefined;
  const firstR = first ? first.w / first.h : null;

  return (
    <div className="st-shape">
      <div className="st-shapes" role="group" aria-label={field.label}>
        {follows ? (
          <button type="button" className={like ? "on" : undefined} aria-pressed={like} onClick={() => onPick(LIKE_PICTURE)} title="The shape of picture 1">
            <Rect r={firstR ?? 0.75} dashed />
            <span className="lb">Picture 1</span>
            <span className="sb">{first ? ratioOf(first.w, first.h) : first === null ? "no picture" : "…"}</span>
          </button>
        ) : null}
        {groups.map((g) => {
          const on = !like && !!curGroup && curGroup.key === g.key;
          const pick = () => {
            if (on) return;
            // the same size rank in the new shape (the largest when coming from elsewhere)
            const rank = curGroup && !like ? Math.max(0, curGroup.opts.indexOf(curOpt!)) : 0;
            onPick(g.opts[Math.min(rank, g.opts.length - 1)].value);
          };
          return (
            <button key={g.key} type="button" className={on ? "on" : undefined} aria-pressed={on} onClick={pick} title={g.opts.map(sizeLabel).join(" · ")}>
              <Rect r={g.r} dashed={g.r === null} />
              <span className="lb">{g.label}</span>
            </button>
          );
        })}
      </div>
      {like && resolved ? <div className="st-shapenote">Like picture 1: {sizeLabel(resolved)}</div> : null}
      {!like && curGroup && curGroup.opts.length > 1 ? (
        <div className="st-shapesize">
          <span className="l">Size</span>
          {noPicture ? (
            <div className="pg-seg" role="group" aria-label={`${field.label} size`}>
              {curGroup.opts.map((o) => (
                <button key={String(o.value)} type="button" aria-pressed={o === curOpt} className={o === curOpt ? "on" : undefined} onClick={() => onPick(o.value)}>
                  {sizeLabel(o)}
                </button>
              ))}
            </div>
          ) : (
            <Seg label={`${field.label} size`} value={String(curOpt!.value)} options={curGroup.opts.map((o) => ({ value: String(o.value), label: sizeLabel(o) }))} onPick={(x) => onPick(curGroup.opts.find((o) => String(o.value) === x)!.value)} />
          )}
        </div>
      ) : null}
    </div>
  );
}
