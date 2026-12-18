"use client";

// A shape setting (size / aspect_ratio / ratio) as rectangles in their shape, the ratio under each (Bartolic,
// 2026-11-26: "the sizes should show rectangles and aspect ratio"). A model with several sizes of one shape (Seedream's
// 2048*2048 · 1536*1536 · 1024*1024) gets one rectangle per shape and the sizes under them. "Picture 1" (the setting
// follows picture 1's shape) comes first where the model's own default does not adapt; an option that is not a shape
// ("adaptive") is a dashed one. PS1 (2026-11-27 — "can you change so in the playground it always show the format in
// normal size like 16:9 etc... automatically for all models?"): the Playground uses it too, through InputsPanel's
// Setting, with `noPicture` (no "Picture 1": there the model's own default stands).

// AR1 (2026-11-29, Adam): the most-used shapes first by kind (play.ts SHAPE_ORDER; AR2 2026-11-30: auto / adaptive
// first, then "Picture 1", then the most-used — play.ts orderShapeTiles),
// a hover tip on each tile (the ratio, its use, the sizes; a mouse only — a touch never shows one, so a tap selects on
// the first touch), and with `start` (the Studios) an unset shape starts on 3:4 for pictures, 9:16 for videos.

import { useEffect, useState, type FocusEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { FieldSpec } from "@/lib/models/types";
import {
  LIKE_PICTURE, SHAPE_USES, followsPicture, isLikePicture, likePictureAt, likeShapeOf, likeTierOf, likeTiersOf, nearestShape, orderShapeTiles, ratioOf, shapeKeyOf, shapeOf, shapeRank, startShapeOf, type ShapeKind, type StudioValue,
} from "@/lib/studio/play";
import { Seg } from "@/components/blueprints/bits";
import { classicLabels, offeredSizeField, offeredSizeValue, sizeKindOf, type SizeKind, type SizeMode } from "@/lib/models/sizeClass";
import { STUDIO_SHAPES, tierRank } from "@/lib/studio/settingsLayout";

type Opt = { value: string | number; label: string };
type Group = { key: string; label: string; r: number | null; opts: Opt[]; use: string | null; at: number };
type Tip = { id: string; head: string; use: string | null; sizes: string | null; x: number; top: number; bottom: number };

/** the tile's tip, on the popup glass, portalled to <body> above the tile (below it when there is no room); it never
 *  takes a pointer */
function TipPop({ tip }: { tip: Tip }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const h = el?.offsetHeight ?? 0;
  const w = el?.offsetWidth ?? 0;
  const above = tip.top - h - 6 >= 8;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, tip.x - w / 2));
  return createPortal(
    <div ref={setEl} id={tip.id} role="tooltip" className="hl-pop st-tip" style={{ left, top: above ? tip.top - h - 6 : tip.bottom + 6, visibility: el ? "visible" : "hidden" }}>
      <b>{tip.head}</b>
      {tip.use ? <span>{tip.use}</span> : null}
      {tip.sizes ? <span className="z">{tip.sizes}</span> : null}
    </div>,
    document.body,
  );
}

/** a shape written as its ratio ("9:16", "9:19.5"), not as pixels */
const RATIO_TEXT = /^\d+(?:\.\d+)?:\d+(?:\.\d+)?$/;

const BOX = 26;
function Rect({ r, dashed, box = BOX }: { r: number | null; dashed?: boolean; box?: number }) {
  const w = r === null ? box * 0.8 : r >= 1 ? box : box * r;
  const h = r === null ? box * 0.8 : r >= 1 ? box / r : box;
  const least = box < BOX ? 5 : 8;
  return (
    <span className="rc" aria-hidden>
      <span className={dashed ? "d" : undefined} style={{ width: Math.max(least, Math.round(w)), height: Math.max(least, Math.round(h)) }} />
    </span>
  );
}
/** LY1: a slot tile's rectangle, a little smaller (eight in a row) */
const SLOT_BOX = 20;
/** a ratio's width ÷ height ("9:16" → 0.5625); null = not a ratio */
const ratioNumber = (key: string): number | null => {
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(key);
  return m ? Number(m[1]) / Number(m[2]) : null;
};

const area = (o: Opt) => {
  const s = shapeOf(o.value);
  return s ? s.w * s.h : 0;
};
// SZ1 (2026-11-30, Adam: classic resolution names only): a size reads its class — pictures 1K / 2K / 4K, videos 480p …
// 4K (lib/models/sizeClass) — the pixels only in its tooltip. SZ1b (Adam: "garde le vrai 2K"): one size per class in a
// shape — the in-between ones are not offered (offeredSizeField), and a value pointing at one (an old try, a template,
// the model's default) shows and selects the kept one of its class. SZ1c (`mode` "playground"): every option of the
// schema, a twin of the same label told apart by its detail, small beside it ("2K" "1536²"), an upscale "1080p upscale" "ESR"
type Shown = { label: string; title: string | null; detail?: string };
const shownOf = (opts: readonly Opt[], kind: SizeKind, field: string, mode: SizeMode, tiers = false): Map<Opt, Shown> => {
  const ls = classicLabels(opts, kind, field, mode, tiers);
  return new Map(opts.map((o, i) => [o, ls[i]]));
};
/** a size as plain text, its detail after a dot ("2K · 1536²") */
const plain = (x: Shown) => (x.detail ? `${x.label} · ${x.detail}` : x.label);
/** a tile tip's sizes: "4K (2160×2880) · 1K (768×1024)" */
const tipSizes = (opts: readonly Opt[], shown: Map<Opt, Shown>) =>
  opts.map((o) => {
    const x = shown.get(o)!;
    return x.title ? `${plain(x)} (${x.title.replace(/ px$/, "")})` : plain(x);
  }).join(" · ");

export default function ShapePicker({ field, value, first, onPick, noPicture, kind, start, mode = "studio", likeFrom, likeSize, ownSizes, slots }: {
  field: FieldSpec;
  /** LY1 (the Studios' Settings): the everyday shapes in fixed places (STUDIO_SHAPES — one not offered greyed), the rest
   *  behind +N, and the sizes of a shape as the Resolution row, low to high (one this shape lacks greyed) */
  slots?: boolean;
  /** pictures or videos: the most-used shapes of that kind first (none = the model's own order) */
  kind?: ShapeKind;
  /** unset starts on the kind's first shape when the model has it (the Studios; sentSettings' `start` alike) */
  start?: boolean;
  /** no "Picture 1" choice: unset = the model's own default (the Playground) */
  noPicture?: boolean;
  /** SZ1c: whose size rule — "studio" (SZ1b: one true size per class in a shape, the default) or "playground" (every
   *  size of the schema, twins told apart) */
  mode?: SizeMode;
  /** the hand-set value (undefined = the default) */
  value: StudioValue | undefined;
  /** picture 1's size (undefined = still reading, null = no picture) */
  first: { w: number; h: number } | null | undefined;
  onPick: (v: StudioValue) => void;
  /** CS3: the sizes Like picture 1 picks among (default: every size offered) */
  likeFrom?: <O extends { value: string | number }>(opts: readonly O[]) => O[];
  /** PL1: Like picture 1's size, picked under it (Pose control on Seedream: 2K · 1.5K · 1K); none = no Size row there */
  likeSize?: { value: string; options: readonly string[]; onPick: (v: string) => void };
  /** PL2: the model's own sizes and their names in place of the Studio's one-per-class rows (Pose control on Seedream
   *  5.5 Edit: 4K · 2K · 1.5K · 1K in every shape; SZ1b hides its 1.5K) */
  ownSizes?: { options: readonly Opt[]; nameOf: (value: string | number) => string };
}) {
  const offered = offeredSizeField(field, kind, mode);
  const opts: Opt[] = ownSizes ? [...ownSizes.options] : (offered.options ?? []);
  const groups: Group[] = [];
  for (const o of opts) {
    const s = shapeOf(o.value);
    // LY1: a ratio the model writes as text keeps its own words (Grok's 9:19.5 read as 9:20 and hid inside it)
    const key = s ? (RATIO_TEXT.test(String(o.value).trim()) ? String(o.value).trim() : ratioOf(s.w, s.h)) : `v:${o.value}`;
    const g = groups.find((x) => x.key === key);
    if (g) g.opts.push(o);
    else {
      const k = shapeKeyOf(o.value);
      groups.push({ key, label: s ? key : o.label, r: s ? s.r : null, opts: [o], use: k ? (SHAPE_USES[k] ?? null) : null, at: shapeRank(k, kind) });
    }
  }
  for (const g of groups) g.opts.sort((a, b) => area(b) - area(a));
  const sizeKind = sizeKindOf(opts, kind);
  // a shape's sizes told apart within the shape; a tile that is not a shape ("1.5K", "auto") reads as the list's
  const shown = new Map<Opt, Shown>();
  // PL3: a model with its own size tiers (Seedream) reads them by name ("1.5K")
  const tiers = !!field.ownTiers;
  for (const g of groups) if (g.r !== null) for (const [o, x] of shownOf(g.opts, sizeKind, field.name, mode, tiers)) shown.set(o, x);
  const loose = groups.filter((g) => g.r === null).flatMap((g) => g.opts);
  for (const [o, x] of shownOf(loose, sizeKind, field.name, mode, tiers)) shown.set(o, x);
  // PL2: the model's own names, the pixels in the tip
  if (ownSizes)
    for (const o of opts) {
      const sh = shapeOf(o.value);
      shown.set(o, { label: ownSizes.nameOf(o.value) || o.label, title: sh ? `${sh.w}×${sh.h} px` : null });
    }
  for (const g of groups) if (g.r === null) g.label = plain(shown.get(g.opts[0])!);
  const sizeLabel = (o: Opt) => {
    const x = shown.get(o);
    return x ? plain(x) : o.label;
  };
  const follows = !noPicture && followsPicture(field);
  const begin = start && value === undefined ? startShapeOf(offered, kind) : undefined;
  // PL2: a size of the model's own list stands as picked (the Studio's rule would read a hidden one as its class's)
  const own = ownSizes && value !== undefined && opts.some((o) => String(o.value) === String(value)) ? value : undefined;
  const cur = own ?? offeredSizeValue(field, value ?? begin ?? (follows ? LIKE_PICTURE : (field.default as StudioValue | undefined)), kind, mode);
  const like = isLikePicture(cur);
  // PL3: on a model with its own tiers (Seedream) Like picture 1 is kept to the tier picked under it ("match@1.5K") —
  // unless an engine picks it its own way (likeFrom / likeSize: Pose control)
  const ownTier = tiers && !likeFrom && !likeSize;
  const likeTier = ownTier ? likeTierOf(cur) : null;
  // CS3: an engine may keep Like picture 1 to some of the sizes (Character swap: Seedream's 2K tier); PL1: it picks among
  // the model's own sizes (its 1.5K tier is one the Studio's rows do not offer)
  const resolved = like && first ? (likeFrom ? nearestShape(likeFrom((field.options ?? opts) as Opt[]), first.w, first.h) : likeShapeOf(opts, first.w, first.h, likeTier, field)) : null;
  // PL3: the tiers Picture 1 can be kept to, largest first (the shape it lands on; every shape's while there is none)
  const likeTiers = like && ownTier ? likeTiersOf(opts, first, field) : [];
  const likeTierShown = likeTier && likeTiers.includes(likeTier) ? likeTier : resolved ? (shown.get(resolved)?.label ?? likeTiers[0]) : likeTiers[0];
  const curOpt = like ? resolved : (opts.find((o) => String(o.value) === String(cur)) ?? null);
  const curGroup = curOpt ? groups.find((g) => g.opts.includes(curOpt)) : undefined;
  const firstR = first ? first.w / first.h : null;
  // AR2: auto / adaptive first, then "Picture 1", then the most-used, then the rest in the model's order
  const tiles = orderShapeTiles(groups, kind, follows);

  const [tip, setTip] = useState<Tip | null>(null);
  // LY1: the niche shapes' row — null = open only while the shape picked is one of them
  const [extrasOpen, setExtrasOpen] = useState<boolean | null>(null);
  useEffect(() => {
    if (!tip) return;
    const off = () => setTip(null);
    window.addEventListener("scroll", off, true);
    window.addEventListener("resize", off);
    return () => {
      window.removeEventListener("scroll", off, true);
      window.removeEventListener("resize", off);
    };
  }, [tip]);
  const tipId = `st-tip-${field.name}`;
  const tipProps = (key: string, head: string, use: string | null, sizes: string | null) => {
    const show = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      setTip({ id: `${tipId}-${key}`, head, use, sizes, x: r.left + r.width / 2, top: r.top, bottom: r.bottom });
    };
    return {
      "aria-describedby": tip?.id === `${tipId}-${key}` ? tip.id : undefined,
      // a mouse only: a touch or a pen never opens a tip, so nothing covers the next tap
      onPointerEnter: (e: PointerEvent<HTMLButtonElement>) => {
        if (e.pointerType === "mouse") show(e.currentTarget);
      },
      onPointerLeave: () => setTip(null),
      onFocus: (e: FocusEvent<HTMLButtonElement>) => {
        if (e.currentTarget.matches(":focus-visible")) show(e.currentTarget);
      },
      onBlur: () => setTip(null),
    };
  };
  const picTile = follows ? (
    <button
      key="picture-1"
      type="button"
      className={like ? "on" : undefined}
      aria-pressed={like}
      onClick={() => {
        // PL3: a tap on Picture 1 while it is on keeps its tier
        if (!like) onPick(LIKE_PICTURE);
      }}
      {...tipProps("picture-1", "Picture 1", "The shape of picture 1", null)}
    >
      <Rect r={firstR ?? 0.75} dashed />
      <span className="lb">Picture 1</span>
      <span className="sb">{first ? ratioOf(first.w, first.h) : first === null ? "no picture" : "…"}</span>
    </button>
  ) : null;

  if (slots) {
    // ── LY1 · the everyday shapes in fixed places, the rest behind +N, the Resolution row under them ──
    const basics = STUDIO_SHAPES[kind ?? "image"];
    // Auto = the model's own (auto / adaptive), else like picture 1 (then Picture 1 has no tile of its own)
    const ownAuto = groups.find((g) => g.r === null && shapeKeyOf(g.opts[0].value) === "auto") ?? null;
    const autoIsPicture = !ownAuto && follows;
    const placed = basics.slice(1).map((k) => ({ key: k, g: groups.find((g) => g.r !== null && g.key === k) ?? null }));
    const used = new Set<Group>([...(ownAuto ? [ownAuto] : []), ...placed.flatMap((x) => (x.g ? [x.g] : []))]);
    const extras = orderShapeTiles(groups.filter((g) => !used.has(g)), kind, follows && !autoIsPicture);
    const ownAutoOn = !like && !!ownAuto && curGroup === ownAuto;
    const curExtra = (like && !autoIsPicture && follows) || (!like && !!curGroup && !used.has(curGroup));
    const extrasShown = extras.length > 0 && (extrasOpen ?? curExtra);
    // the tier (Resolution) a shape is in: its sizes' names, low to high; a shape keeps the tier when it changes
    const tierOf = (o: Opt) => shown.get(o)?.label ?? o.label;
    const shapeGroups = groups.filter((g) => g.r !== null);
    const ranked = (names: readonly string[]) => {
      const out = [...new Set(names)];
      return out.every((t) => tierRank(t) !== null) ? out.sort((a, b) => tierRank(a)! - tierRank(b)!) : out;
    };
    // only sizes are tiers (a shape written as a ratio — Grok's "9:16" — has none: its resolution is a row of its own)
    const allTiers = ranked(shapeGroups.flatMap((g) => g.opts.map(tierOf)).filter((t) => tierRank(t) !== null));
    const curTier = curOpt ? tierOf(curOpt) : null;
    const pickGroup = (g: Group) => {
      if (!like && curGroup === g) return;
      if (curTier && g.r !== null) {
        const same = g.opts.find((o) => tierOf(o) === curTier);
        if (same) return onPick(same.value);
        const want = tierRank(curTier);
        if (want !== null) {
          // the nearest tier this shape has (the lower of two as near)
          const near = [...g.opts].sort((a, b) => Math.abs((tierRank(tierOf(a)) ?? 0) - want) - Math.abs((tierRank(tierOf(b)) ?? 0) - want) || (tierRank(tierOf(a)) ?? 0) - (tierRank(tierOf(b)) ?? 0))[0];
          if (near) return onPick(near.value);
        }
      }
      // the same size rank in the new shape (the largest when coming from elsewhere)
      const rank = curGroup && !like ? Math.max(0, curGroup.opts.indexOf(curOpt!)) : 0;
      onPick(g.opts[Math.min(rank, g.opts.length - 1)].value);
    };
    const pickPicture = () => {
      // PL3: a tap on Picture 1 while it is on keeps its tier
      if (!like) onPick(LIKE_PICTURE);
    };
    const tile = (key: string, label: string, r: number | null, dashed: boolean, on: boolean, pick: () => void, head: string, use: string | null, sizes: string | null) => (
      <button key={key} type="button" className={on ? "on" : undefined} aria-pressed={on} onClick={pick} {...tipProps(key, head, use, sizes)}>
        <Rect r={r} dashed={dashed} box={SLOT_BOX} />
        <span className="lb">{label}</span>
      </button>
    );
    const off = (key: string, label: string, r: number | null, dashed: boolean) => (
      <button key={key} type="button" className="off" disabled aria-disabled title={`This model has no ${label === "Auto" ? "Auto shape" : label}`}>
        <Rect r={r} dashed={dashed} box={SLOT_BOX} />
        <span className="lb">{label}</span>
      </button>
    );
    const groupTile = (g: Group) => {
      const sizes = tipSizes(g.opts, shown);
      return tile(g.key, g.label, g.r, g.r === null, !like && curGroup === g, () => pickGroup(g), g.label, g.use, sizes !== g.label ? sizes : null);
    };
    const autoTile = ownAuto
      ? tile("auto", "Auto", null, true, ownAutoOn, () => pickGroup(ownAuto), "Auto", "The model picks the shape", null)
      : autoIsPicture
        ? tile("auto", "Auto", firstR ?? 0.75, true, like, pickPicture, "Auto", "Like picture 1's shape", first ? ratioOf(first.w, first.h) : null)
        : off("auto", "Auto", null, true);
    const extraOn = curExtra && !extrasShown;
    const moreTile = extras.length ? (
      <button
        key="more"
        type="button"
        className={`more${extraOn ? " has" : ""}`}
        aria-expanded={extrasShown}
        onClick={() => setExtrasOpen(!extrasShown)}
        {...tipProps("more", extrasShown ? "Fewer shapes" : `${extras.length} more shapes`, null, null)}
      >
        <span className="big">{extrasShown ? "−" : `+${extras.length}`}</span>
        <span className="lb">{extrasShown ? "Less" : extraOn && curGroup ? curGroup.label : extraOn ? "Picture 1" : "More"}</span>
      </button>
    ) : null;
    // the note under the shapes: what Auto / Picture 1 lands on
    const likeRatio = resolved ? (() => {
      const sh = shapeOf(resolved.value);
      return sh ? ratioOf(sh.w, sh.h) : null;
    })() : null;
    // (a model whose Like picture 1 takes the shape's largest size — GPT Image — says which, there is no row to pick it)
    const likeTierWord = like && resolved && !ownTier && !likeSize && allTiers.length > 1 ? ` · ${tierOf(resolved)}` : "";
    const note = like
      ? `Like picture 1 · ${likeRatio ?? (first === null ? "no picture yet" : "…")}${likeTierWord}`
      : ownAutoOn
        ? "The model picks the shape"
        : null;
    // the Resolution row: the tiers of the model's shapes, low to high; one the shape picked lacks greyed
    type TierRow = { options: { value: string; label: string; off: boolean; title?: string }[]; value: string | null; pick: (v: string) => void };
    let res: TierRow | null = null;
    if (like && likeSize) {
      res = { options: ranked(likeSize.options).map((t) => ({ value: t, label: t, off: false })), value: likeSize.value, pick: likeSize.onPick };
    } else if (like && ownTier) {
      if (likeTiers.length > 1 && likeTierShown) {
        const have = new Set(likeTiers);
        res = {
          options: allTiers.map((t) => ({ value: t, label: t, off: !have.has(t), title: have.has(t) ? undefined : `Picture 1's shape has no ${t}` })),
          value: likeTierShown,
          pick: (v) => onPick(likePictureAt(v === likeTiers[0] ? null : v)),
        };
      }
    } else if (curGroup && curGroup.r !== null && curGroup.opts.length > 1 && curGroup.opts.some((o) => tierRank(tierOf(o)) === null)) {
      // sizes that are not tiers (rare): the shape's own, as the schema names them
      res = { options: curGroup.opts.map((o) => ({ value: String(o.value), label: sizeLabel(o), off: false, title: shown.get(o)?.title ?? undefined })), value: curOpt ? String(curOpt.value) : null, pick: (v) => onPick(curGroup.opts.find((o) => String(o.value) === v)!.value) };
    } else if (curGroup && curGroup.r !== null && allTiers.length > 1) {
      const have = new Map(curGroup.opts.map((o) => [tierOf(o), o]));
      const list = [...have.keys()].join(" or ");
      res = {
        options: allTiers.map((t) => ({ value: t, label: t, off: !have.has(t), title: have.has(t) ? (shown.get(have.get(t)!)?.title ?? undefined) : `${curGroup.label} comes in ${list}` })),
        value: curTier,
        pick: (v) => {
          const o = have.get(v);
          if (o) onPick(o.value);
        },
      };
    }
    return (
      <div className="st-shape st-slots">
        <div className="st-shapes" role="group" aria-label="Shape">
          {autoTile}
          {placed.map((x) => (x.g ? groupTile(x.g) : off(x.key, x.key, ratioNumber(x.key), false)))}
          {moreTile}
        </div>
        {extrasShown ? (
          <div className="st-shapes st-extras" role="group" aria-label="More shapes">
            {extras.map((g) => (g === "picture-1" ? tile("picture-1", "Pic 1", firstR ?? 0.75, true, like, pickPicture, "Picture 1", "The shape of picture 1", first ? ratioOf(first.w, first.h) : null) : groupTile(g)))}
          </div>
        ) : null}
        {tip ? <TipPop key={tip.id} tip={tip} /> : null}
        {note ? (
          <div className="st-shapenote" title={resolved ? (shown.get(resolved)?.title ?? `${String(resolved.value).replace(/[*x]/, "×")} px`) : undefined}>
            {note}
          </div>
        ) : null}
        {res ? (
          <div className="st-shapesize">
            <span className="l">Resolution</span>
            <div className="pg-seg" role="group" aria-label="Resolution">
              {res.options.map((o) => {
                const on = !o.off && o.value === res!.value;
                return (
                  <button key={o.value} type="button" aria-pressed={on} className={on ? "on" : o.off ? "off" : undefined} disabled={o.off} title={o.title} onClick={() => res!.pick(o.value)}>
                    {o.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="st-shape">
      <div className="st-shapes" role="group" aria-label={field.label}>
        {tiles.map((g) => {
          if (g === "picture-1") return picTile;
          const on = !like && !!curGroup && curGroup.key === g.key;
          const pick = () => {
            if (on) return;
            // the same size rank in the new shape (the largest when coming from elsewhere)
            const rank = curGroup && !like ? Math.max(0, curGroup.opts.indexOf(curOpt!)) : 0;
            onPick(g.opts[Math.min(rank, g.opts.length - 1)].value);
          };
          const sizes = tipSizes(g.opts, shown);
          return (
            <button key={g.key} type="button" className={on ? "on" : undefined} aria-pressed={on} onClick={pick} {...tipProps(g.key, g.label, g.use, sizes !== g.label ? sizes : null)}>
              <Rect r={g.r} dashed={g.r === null} />
              <span className="lb">{g.label}</span>
            </button>
          );
        })}
      </div>
      {tip ? <TipPop key={tip.id} tip={tip} /> : null}
      {like && resolved ? (
        <div className="st-shapenote" title={shown.get(resolved)?.title ?? `${String(resolved.value).replace(/[*x]/, "×")} px`}>
          Like picture 1: {likeSize ? likeSize.value : sizeLabel(resolved)}
        </div>
      ) : null}
      {like && likeSize ? (
        <div className="st-shapesize">
          <span className="l">Size</span>
          <Seg label={`${field.label} size`} value={likeSize.value} options={likeSize.options.map((v) => ({ value: v, label: v }))} onPick={likeSize.onPick} />
        </div>
      ) : null}
      {like && likeTiers.length > 1 && likeTierShown ? (
        <div className="st-shapesize">
          <span className="l">Size</span>
          <Seg label={`${field.label} size`} value={likeTierShown} options={likeTiers.map((v) => ({ value: v, label: v }))} onPick={(v) => onPick(likePictureAt(v === likeTiers[0] ? null : v))} />
        </div>
      ) : null}
      {!like && curGroup && curGroup.opts.length > 1 ? (
        <div className="st-shapesize">
          <span className="l">Size</span>
          {noPicture ? (
            <div className="pg-seg" role="group" aria-label={`${field.label} size`}>
              {curGroup.opts.map((o) => (
                <button key={String(o.value)} type="button" aria-pressed={o === curOpt} className={o === curOpt ? "on" : undefined} title={shown.get(o)?.title ?? undefined} onClick={() => onPick(o.value)}>
                  {shown.get(o)?.label ?? o.label}
                  {shown.get(o)?.detail ? <span className="pg-dt">{shown.get(o)!.detail}</span> : null}
                </button>
              ))}
            </div>
          ) : (
            <Seg label={`${field.label} size`} value={String(curOpt!.value)} options={curGroup.opts.map((o) => ({ value: String(o.value), label: sizeLabel(o), title: shown.get(o)?.title ?? undefined }))} onPick={(x) => onPick(curGroup.opts.find((o) => String(o.value) === x)!.value)} />
          )}
        </div>
      ) : null}
    </div>
  );
}
