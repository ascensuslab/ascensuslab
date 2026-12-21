// MK1 (2026-12-21): a market's flag — a small 3:2 SVG (radius 2, a hairline edge so the white of a flag reads on any
// background), drawn here rather than as an emoji so it looks the same on every computer (an emoji flag is two letters
// on Windows). `size` = its height in px; the name is its tooltip and its accessible name.

import { useId, type ReactNode } from "react";
import { marketName, type MarketKey } from "@/lib/markets";

const W = 30;
const H = 20;

/** vertical thirds (France, Italy) */
const vertical = (a: string, b: string, c: string) => (
  <>
    <rect width={10} height={H} fill={a} />
    <rect x={10} width={10} height={H} fill={b} />
    <rect x={20} width={10} height={H} fill={c} />
  </>
);
/** horizontal bands, heights in twentieths (Germany, the Netherlands, Spain) */
const bands = (rows: readonly (readonly [string, number])[]) => {
  let y = 0;
  return rows.map(([fill, h]) => {
    const r = <rect key={y} y={y} width={W} height={h} fill={fill} />;
    y += h;
    return r;
  });
};

const STRIPE = H / 13;
const DRAWN: Record<MarketKey, ReactNode> = {
  us: (
    <>
      <rect width={W} height={H} fill="#fff" />
      {Array.from({ length: 7 }, (_, i) => (
        <rect key={i} y={i * 2 * STRIPE} width={W} height={STRIPE} fill="#B22234" />
      ))}
      <rect width={12} height={STRIPE * 7} fill="#3C3B6E" />
    </>
  ),
  fr: vertical("#0055A4", "#fff", "#EF4135"),
  it: vertical("#009246", "#fff", "#CE2B37"),
  de: bands([
    ["#000", 20 / 3],
    ["#DD0000", 20 / 3],
    ["#FFCE00", 20 / 3],
  ]),
  nl: bands([
    ["#AE1C28", 20 / 3],
    ["#fff", 20 / 3],
    ["#21468B", 20 / 3],
  ]),
  es: bands([
    ["#AA151B", 5],
    ["#F1BF00", 10],
    ["#AA151B", 5],
  ]),
  pt: (
    <>
      <rect width={W} height={H} fill="#FF0000" />
      <rect width={12} height={H} fill="#006600" />
      <circle cx={12} cy={10} r={3.6} fill="#FFCC00" />
    </>
  ),
  uk: (
    <>
      <rect width={W} height={H} fill="#012169" />
      <path d={`M0 0L${W} ${H}M${W} 0L0 ${H}`} stroke="#fff" strokeWidth={4} />
      <path d={`M0 0L${W} ${H}M${W} 0L0 ${H}`} stroke="#C8102E" strokeWidth={1.4} />
      <path d={`M${W / 2} 0V${H}M0 ${H / 2}H${W}`} stroke="#fff" strokeWidth={6} />
      <path d={`M${W / 2} 0V${H}M0 ${H / 2}H${W}`} stroke="#C8102E" strokeWidth={3.4} />
    </>
  ),
};

export default function Flag({ market, size = 12, className }: { market: MarketKey; size?: number; className?: string }) {
  const name = marketName(market);
  // the clip's id is unique per flag drawn (several of one country on a page)
  const id = `flag-${useId().replace(/:/g, "")}`;
  return (
    <svg width={(size * W) / H} height={size} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={name} className={className ? `flag ${className}` : "flag"} style={{ flex: "none", display: "inline-block", verticalAlign: "-1px" }}>
      <title>{name}</title>
      <clipPath id={id}>
        <rect width={W} height={H} rx={2.6} />
      </clipPath>
      <g clipPath={`url(#${id})`}>{DRAWN[market]}</g>
      <rect x={0.5} y={0.5} width={W - 1} height={H - 1} rx={2.2} fill="none" stroke="rgba(0,0,0,.18)" strokeWidth={1} />
    </svg>
  );
}
