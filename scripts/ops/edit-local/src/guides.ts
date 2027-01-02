// What Claude LOOKS at to aim a change: the picture with a 10 % grid (labelled 0.1 … 0.9, the same numbers the settings
// use), the zones the app found (head, breasts, waist, hips, thighs, arms, shoulders, legs, neck) and any mesh / pins
// in the settings. Plain canvas 2D; no engine.

import type { BodyAnalysis, V2Recipe } from "@/components/lightbox/retouch/v2/types";

type Ell = { cx: number; cy: number; rx: number; ry: number };

/** the zones, as plain numbers (fractions of the picture) — what `analyze` prints and what `settings.zones` replaces */
export function zonesOf(a: BodyAnalysis): Record<string, unknown> {
  const r4 = (v: number) => Math.round(v * 10000) / 10000;
  const round = (o: unknown): unknown => {
    if (typeof o === "number") return r4(o);
    if (Array.isArray(o)) return o.map(round);
    if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v)]));
    return o;
  };
  return round({
    head: a.head,
    chest: a.chest,
    waist: a.waist,
    hips: a.hips,
    thighs: a.thighs,
    arms: a.arms,
    shoulders: a.shoulders,
    legsBand: a.legsBand,
    neckBand: a.neckBand,
  }) as Record<string, unknown>;
}

export function guidesOnto(g: CanvasRenderingContext2D, W: number, H: number, a: BodyAnalysis, recipe: V2Recipe): void {
  const fs = Math.max(11, Math.round(Math.min(W, H) / 70));
  g.font = `${fs}px sans-serif`;
  g.textBaseline = "top";
  // the grid
  g.lineWidth = 1;
  for (let i = 1; i < 10; i++) {
    const t = i / 10;
    g.strokeStyle = "rgba(255,255,255,0.35)";
    g.beginPath();
    g.moveTo(t * W, 0);
    g.lineTo(t * W, H);
    g.moveTo(0, t * H);
    g.lineTo(W, t * H);
    g.stroke();
    g.fillStyle = "rgba(0,0,0,0.55)";
    g.fillRect(t * W + 1, 1, fs * 2.2, fs + 3);
    g.fillRect(1, t * H + 1, fs * 2.2, fs + 3);
    g.fillStyle = "#fff";
    g.fillText(t.toFixed(1), t * W + 3, 2);
    g.fillText(t.toFixed(1), 3, t * H + 2);
  }
  const label = (text: string, x: number, y: number, color: string) => {
    g.fillStyle = "rgba(0,0,0,0.65)";
    g.fillRect(x, y, g.measureText(text).width + 6, fs + 4);
    g.fillStyle = color;
    g.fillText(text, x + 3, y + 2);
  };
  const ell = (e: Ell, color: string, name: string) => {
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.setLineDash([6, 4]);
    g.beginPath();
    g.ellipse(e.cx * W, e.cy * H, Math.max(2, e.rx * W), Math.max(2, e.ry * H), 0, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    if (name) label(name, e.cx * W - e.rx * W, e.cy * H - e.ry * H - fs - 4, color);
  };
  if (a.head) ell({ cx: a.head.cx, cy: a.head.cy, rx: a.head.rx, ry: a.head.ry }, "#409cff", "head");
  if (a.chest) {
    ell({ cx: a.chest.leftCx, cy: a.chest.cy, rx: a.chest.rx * 0.68, ry: a.chest.ry * 0.85 }, "#ff69b4", "breasts");
    ell({ cx: a.chest.rightCx, cy: a.chest.cy, rx: a.chest.rx * 0.68, ry: a.chest.ry * 0.85 }, "#ff69b4", "");
  }
  if (a.waist) ell({ cx: a.waist.cx, cy: a.waist.cy, rx: a.waist.rx * 1.15, ry: a.waist.ry * 1.25 }, "#30d158", "waist");
  if (a.hips) ell({ cx: a.hips.cx, cy: a.hips.cy, rx: a.hips.rx * 1.25, ry: a.hips.ry * 1.15 }, "#ffcc4d", "hips");
  for (const [side, th] of [["thigh L", a.thighs.left], ["thigh R", a.thighs.right]] as const) {
    if (th) ell({ cx: th.cx, cy: th.cy, rx: th.rx * 1.15, ry: th.ry }, "#64d2ff", side);
  }
  for (const [side, arm] of [["arm L", a.arms.left], ["arm R", a.arms.right]] as const) {
    if (!arm) continue;
    g.strokeStyle = "#bf5af2";
    g.lineWidth = Math.max(14, arm.r * 2.2 * H);
    g.globalAlpha = 0.35;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(arm.x0 * W, arm.y0 * H);
    g.lineTo(arm.x1 * W, arm.y1 * H);
    g.stroke();
    g.globalAlpha = 1;
    label(side, arm.x0 * W, arm.y0 * H, "#bf5af2");
  }
  if (a.shoulders) {
    g.strokeStyle = "#409cff";
    g.lineWidth = 3;
    g.setLineDash([5, 4]);
    g.beginPath();
    g.moveTo(a.shoulders.leftX * W, a.shoulders.y * H);
    g.lineTo(a.shoulders.rightX * W, a.shoulders.y * H);
    g.stroke();
    g.setLineDash([]);
    label("shoulders", a.shoulders.leftX * W, a.shoulders.y * H + 4, "#409cff");
  }
  if (a.legsBand) {
    g.strokeStyle = "#30d158";
    g.lineWidth = 1.5;
    g.setLineDash([5, 4]);
    g.strokeRect(8, a.legsBand.hipY * H, W - 16, Math.max(10, (a.legsBand.footY - a.legsBand.hipY) * H));
    g.setLineDash([]);
    label("legs", 12, a.legsBand.hipY * H + 3, "#30d158");
  }
  if (a.neckBand) {
    g.strokeStyle = "#409cff";
    g.lineWidth = 1.5;
    g.strokeRect((a.neckBand.cx - a.neckBand.rx) * W, a.neckBand.chinY * H, a.neckBand.rx * 2 * W, Math.max(6, (a.neckBand.shoulderY - a.neckBand.chinY) * H));
    label("neck", (a.neckBand.cx + a.neckBand.rx) * W + 4, a.neckBand.chinY * H, "#409cff");
  }
  // the mesh the settings carry: the cage's grid, each moved node with an arrow to where it goes
  for (const c of recipe.cages) {
    const sx = (c.x1 - c.x0) / c.cols;
    const sy = (c.y1 - c.y0) / c.rows;
    g.strokeStyle = "#ffd60a";
    g.lineWidth = 1.5;
    for (let r = 0; r <= c.rows; r++) {
      g.beginPath();
      g.moveTo(c.x0 * W, (c.y0 + r * sy) * H);
      g.lineTo(c.x1 * W, (c.y0 + r * sy) * H);
      g.stroke();
    }
    for (let k = 0; k <= c.cols; k++) {
      g.beginPath();
      g.moveTo((c.x0 + k * sx) * W, c.y0 * H);
      g.lineTo((c.x0 + k * sx) * W, c.y1 * H);
      g.stroke();
    }
    for (let r = 1; r < c.rows; r++) {
      for (let k = 1; k < c.cols; k++) {
        const [dx, dy] = c.offsets[r * (c.cols + 1) + k] ?? [0, 0];
        const x = (c.x0 + k * sx) * W;
        const y = (c.y0 + r * sy) * H;
        g.fillStyle = "#ffd60a";
        g.fillRect(x - 3, y - 3, 6, 6);
        g.fillText(`${k},${r}`, x + 5, y + 2);
        if (Math.hypot(dx, dy) > 1e-4) {
          g.strokeStyle = "#ff453a";
          g.lineWidth = 2.5;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + dx * W, y + dy * H);
          g.stroke();
          g.fillStyle = "#ff453a";
          g.beginPath();
          g.arc(x + dx * W, y + dy * H, 4, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  }
  for (const p of recipe.pins) {
    g.fillStyle = p.locked ? "#8e8e93" : "#30d158";
    g.beginPath();
    g.arc(p.x * W, p.y * H, 5, 0, Math.PI * 2);
    g.fill();
    if (!p.locked) {
      g.strokeStyle = "#30d158";
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(p.x * W, p.y * H);
      g.lineTo(p.tx * W, p.ty * H);
      g.stroke();
    }
  }
}
