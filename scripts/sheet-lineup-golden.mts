// C3 (2026-12-13): the References sheet lines each group up ONCE (sheetFit.ts nextLineUps, useSubjectBoxes.ts
// useSheetBoxes). Pins: (1) for the same boxes the line-up is the one sheetFits always gave (today's fit and the new one
// run on the same inputs, desktop + phone, 300 seeded cases), (2) at most one re-line per group while her boxes land,
// (3) a failed or slow box never holds its group past the cap, the group then fits as today without that box, and a box
// that lands later does not re-line it; the pictures show at once (the plain fit); a repeat visit lines up at once; the
// per-URL read and its cache are as before.
// Run: npm run sheet-lineup:golden
import { readFileSync } from "node:fs";

let ok = 0;
let bad = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) ok++;
  else {
    bad++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const F = await import("@/components/characters/sheetFit");
const { slotDef, SLOT_COUNT } = await import("@/lib/characterSlots");
type Box = import("@/lib/subjectBox").SubjectBox;
if (typeof F.nextLineUps !== "function") {
  check("sheetFit.ts has the line-up (nextLineUps, lineUpBoxes, fitGroupsOf)", false, true);
  console.log(`sheet-lineup golden: ${ok} ok, ${bad} failing`);
  process.exit(1);
}
const SLOTS = Array.from({ length: SLOT_COUNT }, (_, i) => i + 1);
const urlOf = (n: number, v = 0) => `https://storage.ascensuslab.com/characters/c/${n}-${v}.png`;
const allTiles = (v = 0): Record<number, string> => Object.fromEntries(SLOTS.map((n) => [n, urlOf(n, v)]));
const FIT = SLOTS.filter((n) => F.FIT_SIZES.includes(slotDef(n)!.size));
const HEAD = SLOTS.filter((n) => slotDef(n)!.size === "head");
const FULL = SLOTS.filter((n) => slotDef(n)!.size === "full");

// a seeded PRNG: the same 300 cases every run
let seed = 1213;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const boxRnd = (): Box => {
  const ar = [0.5, 0.75, 1, 1.33, 0.6, 2][Math.floor(rnd() * 6)];
  const x0 = rnd() * 0.3, y0 = rnd() * 0.3, x1 = 0.6 + rnd() * 0.4, y1 = 0.6 + rnd() * 0.4;
  return { ar, box: [x0, y0, x1, y1] };
};

// ── the groups
{
  const g = F.fitGroupsOf(allTiles());
  check("groups: the heads (01-05, 14-18) and the bodies (08-13), in slot order; bust-up 06 and half body 07 never line up", [g.head?.map((t) => t.n), g.full?.map((t) => t.n), Object.keys(g)], [HEAD, FULL, ["head", "full"]]);
  check("groups: an empty slot is no tile", F.fitGroupsOf({ 1: urlOf(1), 2: "", 8: urlOf(8) }).head?.map((t) => t.n), [1]);
  check("the cap is 3 s", F.SHEET_FIT_CAP_MS, 3_000);
}

// ── (1) the same final layout as today's for the same boxes (all settled; a failed box = none, as today)
{
  let same = 0;
  let cases = 0;
  const diffs: unknown[] = [];
  for (let i = 0; i < 300; i++) {
    const tiles = allTiles(i);
    const known = new Map<string, Box | null>();
    for (const n of SLOTS) if (tiles[n] && rnd() > 0.08) known.set(tiles[n], rnd() < 0.07 ? null : boxRnd());
    // every one settled: the misses above are settled as failed (null) too — today a failed read is the fallback's answer
    for (const n of SLOTS) if (!known.has(tiles[n])) known.set(tiles[n], null);
    const groups = F.fitGroupsOf(tiles);
    const lu = F.nextLineUps({}, groups, (u) => known.has(u));
    for (const layout of ["desktop", "phone"] as const) {
      cases++;
      // today: References handed sheetFits every slot's known box (bust / half included; sheetFits leaves them out)
      const today: Record<number, Box | undefined> = {};
      for (const n of SLOTS) today[n] = known.get(tiles[n]) ?? undefined;
      const a = JSON.stringify(F.sheetFits(today, layout));
      const b = JSON.stringify(F.sheetFits(F.lineUpBoxes(groups, lu, (u) => known.get(u)), layout));
      if (a === b) same++;
      else if (diffs.length < 2) diffs.push({ i, layout, a, b });
    }
  }
  check("(1) all boxes settled: the line-up = today's sheetFits on the same boxes (300 seeded cases × desktop + phone)", [same, cases, diffs], [600, 600, []]);
  // and today's fit itself, frozen (main's sheetFits on two fixed sets, desktop + phone): a change to the fit is red here
  const b = (ar: number, x0: number, y0: number, x1: number, y1: number): Box => ({ ar, box: [x0, y0, x1, y1] });
  const FIXED: Record<number, Box>[] = [
    { 1: b(0.75, 0.2, 0.05, 0.8, 0.98), 2: b(0.75, 0.25, 0.1, 0.75, 1), 8: b(0.5, 0.3, 0.02, 0.7, 0.99), 9: b(0.6, 0.2, 0.05, 0.85, 0.97), 10: b(1.33, 0.1, 0.1, 0.9, 0.9), 14: b(1, 0.3, 0.2, 0.7, 0.8) },
    { 3: b(0.75, 0, 0, 1, 1), 4: b(2, 0.1, 0.1, 0.9, 0.9), 11: b(0.5, 0.35, 0.01, 0.65, 1), 12: b(0.5, 0.3, 0.05, 0.72, 0.95), 13: b(0.4, 0.2, 0, 0.8, 1) },
  ];
  const TODAY = [{"1":{"left":0.538,"top":3.054,"width":98.925,"height":98.925},"2":{"left":-1.111,"top":-2.222,"width":102.222,"height":102.222},"8":{"left":-10.798,"top":11.4,"width":121.597,"height":89.495},"9":{"left":-30.769,"top":8.472,"width":153.846,"height":94.359},"10":{"left":-12.5,"top":68.872,"width":125,"height":34.586},"14":{"left":-52.222,"top":-22.667,"width":204.444,"height":153.333}},{"1":{"left":0.538,"top":3.054,"width":98.925,"height":98.925},"2":{"left":-1.111,"top":-2.222,"width":102.222,"height":102.222},"8":{"left":2.577,"top":6.103,"width":94.845,"height":94.845},"9":{"left":-13,"top":3,"width":120,"height":100},"10":{"left":-12.5,"top":57.707,"width":125,"height":46.992},"14":{"left":-52.222,"top":-22.667,"width":204.444,"height":153.333}},{"3":{"left":4,"top":8,"width":92,"height":92},"4":{"left":-12.5,"top":57.813,"width":125,"height":46.875},"11":{"left":-13.131,"top":7.071,"width":126.263,"height":92.929},"12":{"left":-20.833,"top":2.889,"width":138.889,"height":102.222},"13":{"left":0,"top":8,"width":100,"height":92}},{"3":{"left":4,"top":8,"width":92,"height":92},"4":{"left":-12.5,"top":57.813,"width":125,"height":46.875},"11":{"left":3.535,"top":7.071,"width":92.929,"height":92.929},"12":{"left":-2.133,"top":2.889,"width":102.222,"height":102.222},"13":{"left":13.2,"top":8,"width":73.6,"height":92}}];
  const viaLineUp = FIXED.flatMap((set) => {
    const tiles = Object.fromEntries(Object.keys(set).map((n) => [Number(n), urlOf(Number(n), 5)]));
    const groups = F.fitGroupsOf(tiles);
    const byUrl = new Map(Object.entries(set).map(([n, x]) => [tiles[Number(n)], x]));
    const lu = F.nextLineUps({}, groups, (u) => byUrl.has(u));
    const used = F.lineUpBoxes(groups, lu, (u) => byUrl.get(u));
    return [F.sheetFits(used, "desktop"), F.sheetFits(used, "phone")];
  });
  check("(1) the line-up's final layout = main's sheetFits, frozen (two fixed sets × desktop + phone)", viaLineUp, TODAY);
  // capped: = today's fit with the settled boxes only (the slow one absent, as today before it landed)
  let capSame = 0;
  let endSame = 0;
  let settledOnce = 0;
  for (let i = 0; i < 100; i++) {
    const tiles = allTiles(1000 + i);
    const known = new Map<string, Box | null>();
    for (const n of FIT) if (rnd() > 0.3) known.set(tiles[n], boxRnd());
    const groups = F.fitGroupsOf(tiles);
    let lu = F.nextLineUps({}, groups, (u) => known.has(u), "head");
    lu = F.nextLineUps(lu, groups, (u) => known.has(u), "full");
    const today: Record<number, Box | undefined> = {};
    for (const n of SLOTS) today[n] = known.get(tiles[n]) ?? undefined;
    if (JSON.stringify(F.sheetFits(today, "desktop")) === JSON.stringify(F.sheetFits(F.lineUpBoxes(groups, lu, (u) => known.get(u)), "desktop"))) capSame++;
    // (a) the rest land later: once more, and the end = today's with every box (a failed one = none, as today)
    for (const n of FIT) if (!known.has(tiles[n])) known.set(tiles[n], rnd() < 0.1 ? null : boxRnd());
    const end = F.nextLineUps(lu, groups, (u) => known.has(u));
    for (const n of SLOTS) today[n] = known.get(tiles[n]) ?? undefined;
    for (const layout of ["desktop", "phone"] as const) if (JSON.stringify(F.sheetFits(today, layout)) === JSON.stringify(F.sheetFits(F.lineUpBoxes(groups, end, (u) => known.get(u)), layout))) endSame++;
    if (F.nextLineUps(end, groups, (u) => known.has(u)) === end && F.nextLineUps(end, groups, (u) => known.has(u), "full") === end) settledOnce++;
  }
  check("(3) at the cap: the group fits as today without the missing boxes (100 seeded cases)", capSame, 100);
  check("(1)/(3) capped, then the rest land: the end = today's with every box (100 × desktop + phone), and nothing after it", [endSame, settledOnce], [200, 100]);
}

// ── (2) + (3) the steps, pure
{
  const tiles = allTiles();
  const groups = F.fitGroupsOf(tiles);
  const known = new Map<string, Box | null>();
  const st = (u: string) => known.has(u);
  let lu = F.nextLineUps({}, groups, st);
  check("(2) nothing settled: no line-up (the plain fit), the same object on every step", [lu, F.nextLineUps(lu, groups, st) === lu, F.lineUpBoxes(groups, lu, (u) => known.get(u))], [{}, true, {}]);
  for (const n of HEAD.slice(0, -1)) known.set(tiles[n], boxRnd());
  const partial = F.nextLineUps(lu, groups, st);
  check("(2) 9 of the 10 heads settled: still none (no partial re-line)", [partial === lu, F.lineUpBoxes(groups, partial, (u) => known.get(u))], [true, {}]);
  known.set(tiles[HEAD[HEAD.length - 1]], boxRnd());
  lu = F.nextLineUps(lu, groups, st);
  check("(2) the last head settles: the heads line up once (all 10), the bodies still wait", [lu.head?.urls.length, lu.full, Object.keys(F.lineUpBoxes(groups, lu, (u) => known.get(u))).map(Number), F.waitingGroups(groups, lu)], [10, undefined, HEAD, ["full"]]);
  const once = lu;
  for (const n of FULL.slice(0, 4)) known.set(tiles[n], boxRnd());
  check("(2) the bodies' boxes landing one by one: no change until the last (the same object)", F.nextLineUps(once, groups, st) === once, true);
  // the cap: the bodies line up with the 4 settled; the 2 that land later change nothing
  lu = F.nextLineUps(once, groups, st, "full");
  check("(3) a slow body at the cap: the bodies line up with the 4 settled, the other 2 keep the plain fit", [lu.full?.urls.length, Object.keys(F.lineUpBoxes(groups, lu, (u) => known.get(u))).length, F.waitingGroups(groups, lu)], [4, 14, []]);
  known.set(tiles[FULL[4]], boxRnd());
  check("(3) after the cap, 5 of the 6 in: no change (the same object), and never a second cap", [F.nextLineUps(lu, groups, st) === lu, F.nextLineUps(lu, groups, st, "full") === lu, Object.keys(F.lineUpBoxes(groups, lu, (u) => known.get(u))).length], [true, true, 14]);
  known.set(tiles[FULL[5]], boxRnd());
  const capped = lu;
  lu = F.nextLineUps(lu, groups, st);
  const todayAll: Record<number, Box | undefined> = {};
  for (const n of SLOTS) todayAll[n] = known.get(tiles[n]) ?? undefined;
  check("(a) the last body lands after the cap: the bodies line up ONCE more (all 6), = today's with every box; the heads untouched", [lu === capped, lu.full?.urls.length, lu.head === capped.head, JSON.stringify(F.sheetFits(F.lineUpBoxes(groups, lu, (u) => known.get(u)), "desktop")) === JSON.stringify(F.sheetFits(todayAll, "desktop"))], [false, 6, true, true]);
  check("(a) …then nothing more (the same object, with or without a cap)", [F.nextLineUps(lu, groups, st) === lu, F.nextLineUps(lu, groups, st, "full") === lu], [true, true]);
  check("(3) a cap names one group: the other is untouched", F.nextLineUps({}, groups, () => false, "head").full, undefined);
  // a failed box (the read's fallback answered null): settled, so it never holds the group; its tile keeps the plain fit
  const k2 = new Map<string, Box | null>(FIT.map((n) => [tiles[n], n === 9 ? null : boxRnd()]));
  const lu2 = F.nextLineUps({}, groups, (u) => k2.has(u));
  check("(3) a failed box is settled: the group lines up at once without it", [lu2.full?.urls.length, F.lineUpBoxes(groups, lu2, (u) => k2.get(u))[9], Object.keys(F.lineUpBoxes(groups, lu2, (u) => k2.get(u))).length], [6, undefined, 15]);
  // her tiles change (a picture replaced): the group waits for its new box, keeping its last line-up for the others
  const t2 = { ...tiles, 10: urlOf(10, 9) };
  const g2 = F.fitGroupsOf(t2);
  const all = new Map<string, Box | null>(FIT.map((n) => [tiles[n], boxRnd()]));
  const full = F.nextLineUps({}, groups, (u) => all.has(u));
  const waiting = F.nextLineUps(full, g2, (u) => all.has(u));
  const kept = F.lineUpBoxes(g2, waiting, (u) => all.get(u));
  check("a replaced picture: its group waits (its last line-up kept for the pictures still there, the new one plain)", [waiting === full, F.waitingGroups(g2, waiting), kept[10], Object.keys(kept).length], [true, ["full"], undefined, 15]);
  all.set(t2[10], boxRnd());
  const after = F.nextLineUps(waiting, g2, (u) => all.has(u));
  check("…and lines up once when its box is in", [after.full?.key === F.groupKeyOf(g2.full), Object.keys(F.lineUpBoxes(g2, after, (u) => all.get(u))).length, after.head === full.head], [true, 16, true]);
}

// ── useSheetBoxes by behaviour (a real React render, a fake fetch, a fake Image for the fallback)
const g = globalThis as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
const noop = () => {};
const doc = { nodeType: 9, activeElement: null, body: null, visibilityState: "visible", addEventListener: noop, removeEventListener: noop };
g.window ??= globalThis;
g.document ??= doc;
g.HTMLIFrameElement ??= class {};
g.addEventListener ??= noop;
g.removeEventListener ??= noop;
// the fallback's picture: loads as 3:4 unless its URL says "broken"
g.Image = class {
  naturalWidth = 0;
  naturalHeight = 0;
  decoding = "";
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(u: string) {
    setTimeout(() => {
      if (u.includes("broken")) this.onerror?.();
      else {
        this.naturalWidth = 300;
        this.naturalHeight = 400;
        this.onload?.();
      }
    }, 1);
  }
};
type Asked = { url: string; answer: (body: unknown, status?: number) => void };
const asked: Asked[] = [];
g.fetch = (url: unknown) =>
  new Promise((resolve) => {
    asked.push({ url: String(url), answer: (body, status = 200) => resolve(new Response(JSON.stringify(body), { status })) });
  });
const sb = (ar = 0.75): Box => ({ ar, box: [0.2, 0.05, 0.8, 0.98] });
{
  const { act, createElement: h } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const B = await import("@/components/characters/useSubjectBoxes");
  const container = () => ({ nodeType: 1, tagName: "DIV", nodeName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", ownerDocument: doc, addEventListener: noop, removeEventListener: noop });
  // every distinct boxes answer the sheet rendered, per group
  let trail: { head: string; full: string }[] = [];
  function Probe({ tiles }: { tiles: Record<number, string> }) {
    const boxes = B.useSheetBoxes(tiles);
    const head = JSON.stringify(F.sheetFits(Object.fromEntries(HEAD.filter((n) => boxes[n]).map((n) => [n, boxes[n]])), "desktop"));
    const full = JSON.stringify(F.sheetFits(Object.fromEntries(FULL.filter((n) => boxes[n]).map((n) => [n, boxes[n]])), "desktop"));
    const last = trail[trail.length - 1];
    if (!last || last.head !== head || last.full !== full) trail.push({ head, full });
    return null;
  }
  const tick = (ms = 5) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
  const mount = async (tiles: Record<number, string>) => {
    const root = createRoot(container() as unknown as Element);
    trail = [];
    await act(async () => root.render(h(Probe, { tiles })));
    await tick();
    return root;
  };
  const changes = (k: "head" | "full") => trail.reduce((n, x, i) => n + (i && x[k] !== trail[i - 1][k] ? 1 : 0), 0);
  const answerFor = async (u: string, body: unknown, status = 200) => {
    const i = asked.findIndex((a) => a.url.includes(encodeURIComponent(u)));
    if (i < 0) throw new Error(`not asked: ${u}`);
    const [a] = asked.splice(i, 1);
    await act(async () => a.answer(body, status));
    await tick(10);
  };

  // a first visit: 16 reads (one per lined-up picture), the plain fit first
  const tiles = allTiles(77);
  let root = await mount(tiles);
  check("first visit: one box read per lined-up picture (16: bust-up and half body are never lined up, so not read)", [asked.length, asked.every((a) => a.url.startsWith("/api/characters/subject-box?u=")), new Set(asked.map((a) => a.url)).size], [16, true, 16]);
  check("first visit: the pictures show at once in the plain fit (no box used yet)", [trail.length, trail[0].head, trail[0].full], [1, "{}", "{}"]);
  // the heads land one by one (one failed: 500 → its fallback picture), the bodies 5 of 6
  for (const n of HEAD) await answerFor(tiles[n], n === 3 ? { error: "x" } : sb(), n === 3 ? 500 : 200);
  check("(2) the heads land one by one (one failed → its fallback): the heads re-line ONCE, when the last is in", [changes("head"), changes("full")], [1, 0]);
  for (const n of FULL.slice(0, 5)) await answerFor(tiles[n], sb(0.5));
  check("(2) 5 of the 6 bodies in: the bodies have not moved", changes("full"), 0);
  await act(async () => { await new Promise((r) => setTimeout(r, F.SHEET_FIT_CAP_MS + 150)); });
  await tick();
  check("(3) the 6th body is slow: at the cap the bodies line up with the 5 (once)", changes("full"), 1);
  const known: Record<number, Box> = {};
  for (const n of FIT) known[n] = n === 3 ? { ar: 0.75, box: [0, 0, 1, 1] } : slotDef(n)!.size === "full" ? (n === FULL[5] ? sb(0.6) : sb(0.5)) : sb();
  const fitOf = (ns: number[], k: Record<number, Box>) => JSON.stringify(F.sheetFits(Object.fromEntries(ns.filter((n) => k[n]).map((n) => [n, k[n]])), "desktop"));
  await answerFor(tiles[FULL[5]], sb(0.6));
  check("(a) the slow box landing after the cap: the bodies line up once more (2 moves in the capped case, the heads still 1), ending as today's", [changes("full"), changes("head"), trail.length, trail[trail.length - 1].full === fitOf(FULL, known), trail[trail.length - 1].head === fitOf(HEAD, known)], [2, 1, 4, true, true]);
  await act(async () => { await new Promise((r) => setTimeout(r, F.SHEET_FIT_CAP_MS + 150)); });
  check("(a) …and nothing after that (no second cap)", trail.length, 4);
  await act(async () => root.unmount());

  // a repeat visit (the page again in this page life): every box known → lined up in the first render, no plain frame
  root = await mount(tiles);
  const want = { head: JSON.stringify(F.sheetFits(Object.fromEntries(HEAD.map((n) => [n, known[n]])), "desktop")), full: JSON.stringify(F.sheetFits(Object.fromEntries(FULL.map((n) => [n, known[n]])), "desktop")) };
  check("a repeat visit: no read, lined up in the very first render (0 moves), the full line-up = today's for the same boxes", [asked.length, trail.length, trail[0].head === want.head, trail[0].full === want.full], [0, 1, true, true]);
  // (b) a picture replaced by one whose box is already known (here: head 01's picture into body 10): no read, no timer —
  // the group still lines up again, for its new tiles
  const t4 = { ...tiles, 10: tiles[1] };
  await act(async () => root.render(h(Probe, { tiles: t4 })));
  await tick(20);
  const k4 = { ...known, 10: known[1] };
  check("(b) a picture replaced by one whose box is known: its group lines up again in that render (no read, no plain frame between), as today's for the new boxes", [asked.length, trail[trail.length - 1].full === fitOf(FULL, k4), trail[trail.length - 1].head === want.head, changes("full")], [0, true, true, 1]);
  await act(async () => root.unmount());

  // (b) a box that lands between the render and its effect (seeded here during the render, after the hook read it):
  // the effect asks nothing and sets no timer for it, and the group still lines up (once)
  {
    const t6 = allTiles(80);
    const seeded: Record<string, Box> = Object.fromEntries(FIT.filter((n) => n !== 13).map((n) => [t6[n], slotDef(n)!.size === "full" ? sb(0.5) : sb()]));
    B.seedSubjectBoxes(seeded);
    let late = true;
    trail = [];
    function Late({ tiles: tt }: { tiles: Record<number, string> }) {
      const boxes = B.useSheetBoxes(tt);
      if (late) {
        late = false;
        B.seedSubjectBoxes({ [tt[13]]: sb(0.6) });
      }
      const full = JSON.stringify(F.sheetFits(Object.fromEntries(FULL.filter((n) => boxes[n]).map((n) => [n, boxes[n]])), "desktop"));
      const last = trail[trail.length - 1];
      if (!last || last.full !== full) trail.push({ head: "", full });
      return null;
    }
    const r6 = createRoot(container() as unknown as Element);
    await act(async () => r6.render(h(Late, { tiles: t6 })));
    await tick(20);
    const k6: Record<number, Box> = Object.fromEntries(FULL.map((n) => [n, n === 13 ? sb(0.6) : sb(0.5)]));
    check("(b) a box landing between the render and its effect: no read, no timer, and the group still lines up (once)", [asked.length, trail.length, trail[trail.length - 1].full === fitOf(FULL, k6)], [0, 2, true]);
    await act(async () => r6.unmount());
  }

  // a failed read whose fallback picture fails too: null = settled → no box, never holds the group
  const t3: Record<number, string> = { ...allTiles(78), 8: "https://storage.ascensuslab.com/characters/c/broken.png" };
  root = await mount(t3);
  for (const n of FULL) await answerFor(t3[n], n === 8 ? { error: "x" } : sb(0.5), n === 8 ? 404 : 200);
  check("(3) a box with no answer at all (the route and the picture both fail): the group lines up at once without it", [changes("full"), JSON.parse(trail[trail.length - 1].full)[8], Object.keys(JSON.parse(trail[trail.length - 1].full)).length], [1, undefined, 5]);
  for (const a of asked.splice(0)) a.answer(sb());
  await tick(20);
  await act(async () => root.unmount());

  // (c) the cap counts from the group's first wait, across re-renders: a new `tiles` object with the same pictures at
  // ~2 s (a focus refresh hands a new character) does not push the cap to ~5 s
  const t5 = allTiles(79);
  root = await mount(t5);
  for (const n of HEAD) await answerFor(t5[n], sb());
  for (const n of FULL.slice(0, 5)) await answerFor(t5[n], sb(0.5));
  await act(async () => { await new Promise((r) => setTimeout(r, 2_000)); });
  await act(async () => root.render(h(Probe, { tiles: { ...t5 } })));
  await tick();
  const atRerender = changes("full");
  await act(async () => { await new Promise((r) => setTimeout(r, F.SHEET_FIT_CAP_MS - 2_000 + 250)); });
  await tick();
  check("(c) a re-render with the same pictures at ~2 s: the bodies still line up at ~3 s from their first wait (not ~5 s)", [atRerender, changes("full"), asked.length], [0, 1, 1]);
  for (const a of asked.splice(0)) a.answer(sb(0.5));
  await tick(20);
  await act(async () => root.unmount());
}

// ── the wiring
{
  const refs = src("src/components/characters/References.tsx");
  const hook = src("src/components/characters/useSubjectBoxes.ts");
  check("wiring: References takes its boxes from useSheetBoxes and fits them with sheetFits (no other box path)", [
    /const boxes = useSheetBoxes\(tileUrls\);\s*const fits = useMemo\(\(\) => sheetFits\(boxes, phone \? "phone" : "desktop"\), \[boxes, phone\]\);/.test(refs),
    /useSubjectBoxes\(/.test(refs),
  ], [true, false]);
  check("wiring: the box read is the same per-URL GET, asked once per URL per page life (no new route, no batch)", [
    /fetch\(`\/api\/characters\/subject-box\?u=\$\{encodeURIComponent\(url\)\}`\)/.test(hook), /const going = asking\.get\(url\);\s*if \(going\) return going;/.test(hook), /subject-box\?u=.*&u=|\/api\/characters\/subject-boxes/.test(hook),
  ], [true, true, false]);
  check("wiring: the route still answers private, a year, immutable (the browser keeps each box)", /"Cache-Control": "private, max-age=31536000, immutable"/.test(src("src/app/api/characters/subject-box/route.ts")), true);
  check("wiring: one state change per group (setLineUps through nextLineUps), never one per answer", [/setLineUps\(\(prev\) => nextLineUps\(prev, groups, settled, capped\)\)/.test(hook), /setTick/.test(hook)], [true, false]);
}

console.log(`sheet-lineup golden: ${ok} ok, ${bad} failing`);
process.exit(bad ? 1 : 0);
