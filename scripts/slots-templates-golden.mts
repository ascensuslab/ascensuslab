// The Templates view golden (UI7, 2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI7-templates.md; the handoff
// design/2026-11-11-reference-slots-brief/handoff/reference-slots-round-1/CHANGES.md §12, drawn 28). Offline, free, NO network
// (any fetch throws). Renders src/components/characters/TemplatesView.tsx the way scripts/characters-ui-golden.mts renders the
// page's parts (react-dom/server, static markup; the Lightbox on document.body renders nothing on the server, so it is
// rendered on its own with the view's items).
//
// TP1 (2026-11-13 — opus5-changes/2026-11-13-three-templates/BRIEF.md; Daniel: "now remove all other templates and just add
// these 3"): the eight 16:9 sheets became three pictures of their own ratio — Bodies (08 09 11) · Face (01) · Faces (14 02 03),
// new keys `bodies` · `face-front` · `faces`; the ratio read from the stored file's name (kit-2026-11-13-<key>-<W>x<H>-<sha8>.png),
// else the template's own; 3 to a row at both widths, the picture box square. The fixtures are the kit's names now. Every check
// whose expectation moved is named "TP1 REPIN" (A2–A9, B1–B7, C1, C2, C4–C6, E1, E3; what it was is in its name); T1–T3, B8,
// B9, C3 and D5 are new. Pins:
//   T  the three in this order (keys, names, slots, default ratios); no old key reused; the ratio reader (templateRatioOf)
//   A  all three made (her 18 slots filled, three pictures): at 1440 the three cards in the order drawn (Bodies · Face ·
//      Faces), each a button "{Name} · made from {numbers}" / "Open the {name} template" on a 400 px preview of the stored
//      picture, its name and numbers, the 24 px Download — a real <a href download> to the stored file, "Download" /
//      "Download the {name} template"; at 390 the same cards with no Download
//   B  some missing (03 and 14 empty; Bodies made, Face not made, Faces made but now missing 14 and 03): the waiting cards'
//      dashed chips in their template's order, their titles, no button, no picture, no Download; the ready one as in A; 1440
//      and 390. A template with nothing missing but no picture: no chips. A new character (no slot, templates null): three
//      waiting cards, nothing opens. The eight old keys in `characters.templates`: ignored (alone, or beside the three)
//   C  the lightbox: the set = the ready templates in the order drawn, each the ORIGINAL file at its own ratio (the file
//      name's W × H, else the template's), "Bodies · 08 09 11", "Ember · Templates", the card's title, File, PNG, Open
//      original ↗; nothing says 16:9; rendered open on the second one: the stored file on the stage (never the preview),
//      "Ember · Templates · 3:4 · 2 / 3", the strip, Download original
//   D  the wiring (the source): a card → the lightbox's open key; the Lightbox on document.body (Portal); Download saves our
//      storage's file through downloadUrl (CORS), anything else follows the link; no fetch, no References / CharacterPage;
//      the item's ratio is the view's; the preview is CrispImg (IMG1 2026-12-13 — VID4's srcSet let the browser take the
//      multi-MB original and downscale it itself, stair-stepped): the 400 px thumb first, then the picture resized by
//      Cloudflare (q90, sharpen 1) to the width the card draws it × the density, capped at the file's width (its name)
//   E  the CSS it draws on (characters.css, UI1): the grid 3 to a row (390 too), a square on #fff with the hairline, the
//      picture contained, the waiting look, the name and numbers, the Download corner (hidden at 390)
//   npx tsx scripts/slots-templates-golden.mts        exit 0 = N/N OK; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as TemplatesNs from "@/components/characters/TemplatesView";
import LightboxMod from "@/components/lightbox/Lightbox";
import { SLOT_COPY, templateRatioOf, templatesFor } from "@/components/characters/slotsModel";
import { SLOTS, SLOT_TEMPLATES, isSlot, slotIsDefault, slotRole } from "@/lib/characterSlots";
import { emptyAssets, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { BRAND } from "@/lib/brand";
import { crispSrcSet, crispUrl, displayUrl, thumbUrl } from "@/lib/thumb";

globalThis.fetch = (async (input: unknown) => {
  throw new Error(`the golden tried the network: ${String(input).slice(0, 80)}`);
}) as typeof fetch;

// a "use client" module: tsx may hand its exports on the namespace or under `default`
const named = <T,>(m: unknown, k: string): T => {
  const o = m as Record<string, unknown>;
  return (o[k] ?? (o.default as Record<string, unknown> | undefined)?.[k]) as T;
};
const comp = <T,>(m: T): T => (typeof m === "function" ? m : (m as unknown as { default: T }).default);
/** the component itself: tsx may wrap a CommonJS-shaped module's default once more (ns.default.default) */
const fnOf = (m: unknown): unknown => {
  let x = m;
  for (let i = 0; i < 3 && x && typeof x !== "function"; i++) x = (x as { default?: unknown }).default;
  return x;
};
const TemplatesView = fnOf(TemplatesNs) as typeof TemplatesNs.default;
const templateLightboxItems = named<typeof TemplatesNs.templateLightboxItems>(TemplatesNs, "templateLightboxItems");
const templateFileName = named<typeof TemplatesNs.templateFileName>(TemplatesNs, "templateFileName");
// TP1: TEMPLATE_AR (16 / 9) is gone — read here only to pin that it is
const TEMPLATE_AR = named<number | undefined>(TemplatesNs, "TEMPLATE_AR");
const Lightbox = comp(LightboxMod);

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const count = (html: string, needle: string) => html.split(needle).length - 1;
const attrs = (x: string, name: string) => [...x.matchAll(new RegExp(` ${name}="([^"]*)"`, "g"))].map((m) => m[1]);
/** the markup of one card (from its data-template to the next card or the grid's end) */
const card = (html: string, key: string) => {
  const i = html.indexOf(`data-template="${key}"`);
  if (i < 0) return "";
  const j = html.indexOf('<div class="ch-tcard', i);
  return j < 0 ? html.slice(i) : html.slice(i, j);
};
/** what React writes for an attribute's text (the en dash and the middle dot are plain characters; & < > " are escaped) */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ── fixtures: Ember with slotted pictures (CHANGES §1's names; 01 face ★, 08 body ★, else extras labelled with the name) ──
const S = BRAND.storageUrl;
const CID = "6e1f0c2a-0000-4000-8000-000000000001";
const nnOf = (n: number) => String(n).padStart(2, "0");
const slotted = (n: number): CharacterAsset => ({
  id: `5a000000-0000-4000-8000-0000000000${nnOf(n)}`,
  character_id: CID,
  role: slotRole(n),
  url: `${S}/characters/team/${CID}/refs/set-2026-11-10-${nnOf(n)}.png`,
  name: `${nnOf(n)}.png`,
  width: 768,
  height: 1024,
  is_default: slotIsDefault(n),
  sort: n,
  created_at: "2026-11-11T13:30:00Z",
  for_use: "any",
  label: slotRole(n) === "extra" ? SLOTS[n - 1].name : null,
  slot: n,
  nobg_url: `${S}/characters/team/${CID}/refs/set-2026-11-10-${nnOf(n)}-nobg.png`,
});
// TP1: the kit's names (scripts/references/import-kit.mts) carry the picture's size — sizes kit.py makes, none equal to the
// template's own ratio, so the name is seen to win
const SIZE: Record<string, readonly [number, number]> = { bodies: [2400, 2070], "face-front": [1500, 1950], faces: [2030, 2530] };
const tplName = (key: string) => `kit-2026-11-13-${key}-${SIZE[key][0]}x${SIZE[key][1]}-0a1b2c3d.png`;
const tplUrl = (key: string) => `${S}/characters/team/${CID}/templates/${tplName(key)}`;
/** a name with no size in it (the sheets of before) */
const oldUrl = (key: string) => `${S}/characters/team/${CID}/templates/set-2026-11-10-${key}-0a1b2c3d.jpg`;
const ALL_URLS = Object.fromEntries(SLOT_TEMPLATES.map((t) => [t.key, tplUrl(t.key)]));
/** the eight keys of before (UI7) — still in `characters.templates` until Fable removes them after the deploy */
const OLD_KEYS = ["face", "angles", "expressions", "body", "poses", "upper-body", "character", "everything"];
const OLD_URLS = Object.fromEntries(OLD_KEYS.map((k) => [k, oldUrl(k)]));
const ember = (slots: readonly number[], templates: Record<string, string> | null, extras: CharacterAsset[] = []): CharacterWithAssets => {
  const assets = emptyAssets();
  for (const a of [...slots.map(slotted), ...extras]) assets[a.role].push(a);
  return {
    id: CID,
    user_id: "u",
    name: "Ember",
    gender: "woman",
    template_id: null,
    notes: "",
    extra: "",
    settings: {},
    default_outfit_id: null,
    avatar_url: null,
    agency_names: ["Isa"],
    height_cm: 165,
    turn: null,
    templates,
    created_at: "2026-09-25T10:00:00Z",
    updated_at: "2026-11-11T13:30:00Z",
    assets,
    default_outfit: null,
  };
};
const ALL = SLOTS.map((s) => s.n);
const full = ember(ALL, ALL_URLS);
// 03 and 14 empty; made: bodies, and faces (made before 03 / 14 left: it waits); face-front not made
const half = ember(
  ALL.filter((n) => n !== 3 && n !== 14),
  { bodies: tplUrl("bodies"), faces: tplUrl("faces") },
  // an extra of no slot (labelled with a missing slot's name): never a template's picture, never fills a slot
  [{ ...slotted(14), id: "5a000000-0000-4000-8000-000000000099", role: "extra", is_default: false, url: `${S}/characters/team/${CID}/refs/beach.png`, name: "beach.png", label: "Soft smile 2", slot: null, nobg_url: null }],
);
const fresh = ember([], null);

const NAMES = ["Bodies", "Face", "Faces"];
const KEYS = ["bodies", "face-front", "faces"];
const NUMS = ["08 09 11", "01", "14 02 03"];
const TITLES = ["Bodies · made from 08, 09, 11", "Face · made from 01", "Faces · made from 14, 02, 03"];
const OPEN = NAMES.map((n) => `Open the ${n.toLowerCase()} template`);
const DOWNLOAD = NAMES.map((n) => `Download the ${n.toLowerCase()} template`);

const render = (c: CharacterWithAssets, phone: boolean) => renderToStaticMarkup(h(TemplatesView, { c, phone }));

// ── T · the three (TP1, new) ──
{
  check("T1 TP1 the three templates, in this order: bodies · Bodies · 08 09 11 · 1.2 / face-front · Face · 01 · 0.77 / faces · Faces · 14 02 03 · 0.8", SLOT_TEMPLATES, [
    { key: "bodies", name: "Bodies", slots: [8, 9, 11], ar: 1.2 },
    { key: "face-front", name: "Face", slots: [1], ar: 0.77 },
    { key: "faces", name: "Faces", slots: [14, 2, 3], ar: 0.8 },
  ]);
  check("T2 TP1 new keys on purpose: none of the eight old keys is reused (each side ignores the other's); every number a real slot", [
    SLOT_TEMPLATES.filter((t) => OLD_KEYS.includes(t.key)).map((t) => t.key), SLOT_TEMPLATES.every((t) => t.slots.every((n) => isSlot(n))),
  ], [[], true]);
  check("T3 TP1 templateRatioOf: a kit name → W / H; a URL (query and hash aside) the same; an old name (set-2026-11-10-face-0a1b2c3d.jpg) → null; 7 hex, a non-hex, no extension, a zero size, no dash before the size, empty → null", [
    templateRatioOf("kit-2026-11-13-bodies-2400x2070-0a1b2c3d.png"), templateRatioOf(`${tplUrl("faces")}?v=2#x`), templateRatioOf("KIT-2026-11-13-FACES-2030X2530-0A1B2C3D.PNG"),
    templateRatioOf("set-2026-11-10-face-0a1b2c3d.jpg"), templateRatioOf(oldUrl("bodies")),
    templateRatioOf("kit-2026-11-13-faces-2030x2530-0a1b2c3.png"), templateRatioOf("kit-2026-11-13-faces-2030x2530-0a1b2c3g.png"), templateRatioOf("kit-2026-11-13-faces-2030x2530-0a1b2c3d"),
    templateRatioOf("kit-2026-11-13-faces-0x2530-0a1b2c3d.png"), templateRatioOf("2030x2530-0a1b2c3d.png"), templateRatioOf(""),
  ], [2400 / 2070, 2030 / 2530, 2030 / 2530, null, null, null, null, null, null, null, null]);
}

// ── A · all three made ──
{
  const d = render(full, false);
  const p = render(full, true);
  check("A1 the view: its own sheet (.ch-sheet, the design's .dsheet) holding the grid (.ch-tgrid), nothing else", [
    d.startsWith('<div class="ch-sheet" data-testid="templates"><div class="ch-tgrid">'), d.endsWith("</div></div>"), count(d, 'class="ch-sheet"'), count(d, 'class="ch-tgrid"'),
  ], [true, true, 1, 1]);
  check("A2 TP1 REPIN (was the eight) 1440: the three cards in the order drawn, every one ready (no .wait)", [attrs(d, "data-template"), count(d, 'class="ch-tcard"'), count(d, "ch-tcard wait")], [KEYS, 3, 0]);
  check("A3 TP1 REPIN (the eight's words) 1440: each card's picture is a button with CHANGES §12's title and aria-label", [
    [...d.matchAll(/<button type="button" class="tpic" title="([^"]*)" aria-label="([^"]*)" data-template-open="">/g)].map((m) => [m[1], m[2]]),
  ], [TITLES.map((t, i) => [esc(t), OPEN[i]])]);
  // IMG1 REPIN (2026-12-13, Adam: the Bodies card still looked pixelated — VID4's srcSet sent a 2× screen the multi-MB
  // original, downscaled ~3× by the browser): the server render = the 400 px thumb (lazy, async); once mounted CrispImg lays
  // the Cloudflare-resized picture over it at the card's drawn width × 1 / 2 / 3 (snapped, capped at the file's width from
  // its name; q90, sharpen 1, fit scale-down, format auto); not our storage, a video or an unmeasured card → no set
  const BODIES = `${S}/characters/team/x/templates/kit-2026-11-13-bodies-2564x2070-0a1b2c3d.png`;
  check("A4 TP1 IMG1 REPIN 1440: the server render = the 400 px thumb, lazy (alt empty: the button names it), contained by the CSS; the crisp set: a 393 px card → 400w · 800w · 1200w, a 1000 px one capped at the file (1000 · 2000 · 2564), the variant's options; other hosts / videos / unmeasured: none", [
    [...d.matchAll(/<img alt="" src="([^"]*)" loading="lazy" decoding="async" draggable="false"\/>/g)].map((m) => m[1]),
    crispSrcSet(BODIES, 393, 2564).split(", ").map((x) => x.split(" ")[1]),
    crispSrcSet(BODIES, 1000, 2564).split(", ").map((x) => x.split(" ")[1]),
    crispUrl(BODIES, 800),
    crispSrcSet("https://x.example/a.png", 393), crispSrcSet(`${S}/characters/team/x/v.mp4`, 393), crispSrcSet(BODIES, 0),
  ], [
    KEYS.map((k) => esc(thumbUrl(tplUrl(k), 400))),
    ["400w", "800w", "1200w"], ["1000w", "2000w", "2564w"],
    `${S}/cdn-cgi/image/width=800,quality=90,fit=scale-down,sharpen=1,format=auto/characters/team/x/templates/kit-2026-11-13-bodies-2564x2070-0a1b2c3d.png`,
    "", "", "",
  ]);
  check("A5 TP1 REPIN (was Everything \"01–18\" among eight) 1440: the name (12 / 500) and its numbers (mono, --m-mute) under each", [
    [...d.matchAll(/<span class="tname">([^<]*)<span class="u">([^<]*)<\/span><\/span>/g)].map((m) => [m[1], m[2]]),
  ], [NAMES.map((n, i) => [n, NUMS[i]])]);
  check("A6 TP1 REPIN (the kit's file names) 1440: Download on each card — a real <a href download> to the STORED file (never the preview), its own name, a new tab otherwise; title \"Download\", aria-label \"Download the {name} template\"", [
    [...d.matchAll(/<a class="dl" href="([^"]*)" download="([^"]*)" target="_blank" rel="noopener noreferrer" title="([^"]*)" aria-label="([^"]*)" data-template-download="">/g)].map((m) => [m[1], m[2], m[3], m[4]]),
  ], [KEYS.map((k, i) => [esc(tplUrl(k)), tplName(k), "Download", DOWNLOAD[i]])]);
  check("A7 TP1 REPIN (was 8) 1440: the Download glyph (13 px, the design's arrow into a tray, aria-hidden) — one per card, after the picture", [
    count(d, '<path d="M12 4v11 M7 10l5 5 5-5 M5 20h14"></path>'), count(d, 'aria-hidden="true"'), /class="tpic"[\s\S]*?<\/button><a class="dl"/.test(card(d, "bodies")),
  ], [3, 3, true]);
  check("A8 TP1 REPIN (was 8) 390: the same three cards, buttons, previews, names and numbers — and no Download", [
    attrs(p, "data-template"), count(p, 'class="ch-tcard"'), count(p, 'data-template-open=""'), attrs(p, "aria-label"), count(p, "<img "), count(p, 'class="dl"'), count(p, "download"), count(p, 'class="tname"'),
  ], [KEYS, 3, 3, OPEN, 3, 0, 0, 3]);
  check("A9 TP1 REPIN (was \"all eight\") no chips and no waiting card when all three are made", [count(d, "ch-needs"), count(p, "ch-needs"), count(d, "miss")], [0, 0, 0]);
}

// ── B · some missing ──
{
  const d = render(half, false);
  const p = render(half, true);
  const READY = ["bodies"];
  const WAIT = ["face-front", "faces"];
  check("B1 TP1 REPIN (was five ready of eight) 1440: ready = nothing missing AND made — Bodies ready; Face (nothing missing, not made) and Faces (made, but 14 and 03 are empty now) wait", [
    attrs(d, "data-template"), KEYS.filter((k) => d.includes(`<div class="ch-tcard wait" data-template="${k}">`)),
    count(d, 'class="ch-tcard"'), count(d, 'class="ch-tcard wait"'),
  ], [KEYS, WAIT, 1, 2]);
  const chipsOf = (html: string, key: string) => [...card(html, key).matchAll(/<span class="n miss">([^<]*)<\/span>/g)].map((m) => m[1]);
  check("B2 TP1 REPIN (was Expressions / Poses / Everything's \"+2\") 1440: a template whose slot is missing still shows its missing numbers as dashed chips, in its template's order; one with nothing missing none", [
    chipsOf(d, "faces"), chipsOf(d, "face-front"), chipsOf(d, "bodies"),
  ], [["14", "03"], [], []]);
  check("B3 TP1 REPIN (the waiting three of before) 1440: a waiting card = a plain box with the template's title (the chips, when any, in .ch-needs), its name and numbers (the name --m-mute by the CSS); no button, no picture, no Download", [
    WAIT.map((k) => {
      const x = card(d, k);
      const i = KEYS.indexOf(k);
      return [x.includes(`<div class="tpic" title="${esc(TITLES[i])}">`), x.includes('<span class="ch-needs">'), x.includes("<button"), x.includes("<img"), x.includes('class="dl"'), x.includes(`<span class="tname">${NAMES[i]}<span class="u">${NUMS[i]}</span></span>`)];
    }),
  ], [[[true, false, false, false, false, true], [true, true, false, false, false, true]]]);
  check("B4 TP1 REPIN (was the five) 1440: the ready one exactly as in A (button, preview, Download)", [
    attrs(d, "data-template-open").length, [...d.matchAll(/aria-label="(Open the [^"]*)"/g)].map((m) => m[1]), [...d.matchAll(/<a class="dl" href="([^"]*)"/g)].map((m) => m[1]),
  ], [1, READY.map((k) => OPEN[KEYS.indexOf(k)]), READY.map((k) => esc(tplUrl(k)))]);
  check("B5 TP1 REPIN (was the eight) 390: the same three, the same chips and waiting cards; the one ready opens; no Download", [
    attrs(p, "data-template"), count(p, 'class="ch-tcard wait"'), chipsOf(p, "faces"), chipsOf(p, "face-front"), count(p, 'data-template-open=""'), count(p, 'class="dl"'),
  ], [KEYS, 2, ["14", "03"], [], 1, 0]);
  // nothing missing, but no picture yet (Faces not made on a full set): it waits, with no chips
  const noFaces = render(ember(ALL, { ...ALL_URLS, faces: "" }), false);
  check("B6 TP1 REPIN (was Poses, the other seven) nothing missing but not made (no picture, or an empty URL): it waits with no chips; the other two ready", [
    card(noFaces, "faces").startsWith('data-template="faces"><div class="tpic" title="Faces · made from 14, 02, 03"></div>'), count(noFaces, "ch-needs"), count(noFaces, 'class="ch-tcard"'), count(noFaces, 'class="ch-tcard wait"'),
  ], [true, 0, 2, 1]);
  const f = render(fresh, false);
  const fp = render(fresh, true);
  check("B7 TP1 REPIN (was eight) a new character (no slot, templates null): three waiting cards, every one's numbers as chips; nothing opens, nothing to download (1440, 390)", [
    count(f, 'class="ch-tcard wait"'), chipsOf(f, "bodies"), chipsOf(f, "face-front"), chipsOf(f, "faces"),
    count(f, "<button"), count(f, "<img"), count(f, "<a "), count(fp, 'class="ch-tcard wait"'), count(fp, "<button"),
  ], [3, ["08", "09", "11"], ["01"], ["14", "02", "03"], 0, 0, 0, 3, 0]);
  // TP1: the old keys stay in characters.templates until Fable removes them after the deploy
  const oldOnly = ember(ALL, OLD_URLS);
  const o = render(oldOnly, false);
  check("B8 TP1 the eight OLD keys alone in characters.templates (every slot filled): ignored — the three wait with no chips, nothing opens, no old picture anywhere, the lightbox's set empty", [
    attrs(o, "data-template"), count(o, 'class="ch-tcard wait"'), count(o, "ch-needs"), count(o, "<button"), count(o, "<img"), count(o, "<a "), count(o, "/templates/set-2026-11-10-"),
    templatesFor(oldOnly).map((t) => t.url), templateLightboxItems("Ember", templatesFor(oldOnly)).length,
  ], [KEYS, 3, 0, 0, 0, 0, 0, [null, null, null], 0]);
  const both = ember(ALL, { ...OLD_URLS, ...ALL_URLS });
  const b = render(both, false);
  check("B9 TP1 (IMG1: the server-rendered src is the 400 px thumb) the old keys beside the three: only the three, in their order, each its own picture; the old ones nowhere (cards, previews, Downloads, the lightbox)", [
    attrs(b, "data-template"), count(b, 'class="ch-tcard"'), [...b.matchAll(/<img alt="" src="([^"]*)"/g)].map((m) => m[1]), count(b, "/templates/set-2026-11-10-"),
    templateLightboxItems("Ember", templatesFor(both)).map((x) => [x.key, x.url]),
  ], [KEYS, 3, KEYS.map((k) => esc(thumbUrl(tplUrl(k), 400))), 0, KEYS.map((k) => [k, tplUrl(k)])]);
}

// ── C · the lightbox ──
{
  const items = templateLightboxItems("Ember", templatesFor(full));
  check("C1 TP1 REPIN (was the eight) the set: the three in the order drawn, keyed by template; each the ORIGINAL stored file (the thumb is derived from it, never a stored preview)", [
    items.map((x) => x.key), items.map((x) => x.url), items.map((x) => x.thumb), items.every((x) => !x.url.includes("/cdn-cgi/")),
  ], [KEYS, KEYS.map(tplUrl), KEYS.map(tplUrl), true]);
  check("C2 TP1 REPIN (was 16:9, TEMPLATE_AR, \"Face · 02 01 03\", JPG) an item: its own ratio from the file's name (2400 × 2070 → \"1.16:1\"), a picture, \"Bodies · 08 09 11\" (the top bar, Copy id), \"Ember · Templates\", the card's title under it, File, PNG, Open original ↗ (the file); nothing compares; TEMPLATE_AR gone", [
    items[0].ar, TEMPLATE_AR === undefined, items[0].ratio, items[0].video, items[0].seconds, items[0].id, items[0].name, items[0].sub, items[0].info, items[0].file, items[0].link, items[0].sources,
    items.map((x) => x.ar), items.map((x) => x.ratio), items.map((x) => x.id), items.map((x) => x.sub),
  ], [
    2400 / 2070, true, "1.16:1", false, 0, "Bodies · 08 09 11", "Ember · Templates", "Bodies · made from 08, 09, 11", [{ label: "File", value: tplName("bodies") }], { type: "PNG", bytes: null }, { href: tplUrl("bodies"), external: true }, [],
    [2400 / 2070, 1500 / 1950, 2030 / 2530], ["1.16:1", "3:4", "4:5"], NAMES.map((n, i) => `${n} · ${NUMS[i]}`), TITLES,
  ]);
  const olds = templateLightboxItems("Ember", templatesFor(ember(ALL, Object.fromEntries(KEYS.map((k) => [k, oldUrl(k)])))));
  check("C3 TP1 a name with no size in it (set-2026-11-10-<key>-0a1b2c3d.jpg on the new keys) → the template's own ratio (1.2 · 0.77 · 0.8 → \"1.20:1\" · \"3:4\" · \"4:5\"); a template not made yet carries its own too; nothing says 16:9", [
    olds.map((x) => x.ar), olds.map((x) => x.ratio), templatesFor(fresh).map((t) => t.ar), [...items, ...olds].some((x) => x.ratio === "16:9" || Math.abs(x.ar - 16 / 9) < 0.01),
  ], [[1.2, 0.77, 0.8], ["1.20:1", "3:4", "4:5"], [1.2, 0.77, 0.8], false]);
  check("C4 TP1 REPIN (was the five) the set with some missing = the ready ones only (a waiting template opens nothing), in the order drawn; a new character: none", [
    templateLightboxItems("Ember", templatesFor(half)).map((x) => x.key), templateLightboxItems("Ember", templatesFor(fresh)).length,
  ], [["bodies"], 0]);
  check("C5 TP1 REPIN (the key face → bodies) templateFileName: the stored file's own name (no query, no hash, decoded); the type from it, JPG when it has none", [
    templateFileName(`${S}/t/a%20b.jpg?x=1#y`), templateFileName(`${S}/t/sheet.png`),
    templateLightboxItems("Ember", templatesFor(ember(ALL, { ...ALL_URLS, bodies: `${S}/t/bodies.webp` })))[0].file.type,
    templateLightboxItems("Ember", templatesFor(ember(ALL, { ...ALL_URLS, bodies: `${S}/t/bodies` })))[0].file.type,
  ], ["a b.jpg", "sheet.png", "WEBP", "JPG"]);
  const noop = () => {};
  const lb = renderToStaticMarkup(h(Lightbox, { items, openKey: "face-front", onOpen: noop }));
  check("C6 TP1 REPIN (was Angles, \"16:9 · 2 / 8\", a strip of eight) the lightbox open on the second: the stored file on the stage (never the preview), \"Face · 01\", \"Ember · Templates · 3:4 · 2 / 3\", the arrows and the strip of three, Download original, Open original ↗ (the file)", [
    // LS1 REPIN (2026-12-14): the stored file's screen-sized picture first (never the 400 px preview), the file over it in the browser
    lb.includes(`<img src="${esc(displayUrl(tplUrl("face-front")))}" alt="" class="lb-img lb-light" draggable="false" decoding="async" data-light="true"/>`), lb.includes('aria-label="Face · 01"'), lb.includes('<span class="meta">Ember · Templates · 3:4 · 2 / 3</span>'),
    count(lb, 'class="lb-arrow"'), count(lb, 'class="lb-th'), lb.includes("Download original"), lb.includes(`href="${esc(tplUrl("face-front"))}" target="_blank"`),
  ], [true, true, true, 2, 3, true, true]);
}

// ── D · the wiring ──
{
  const src = readFileSync("src/components/characters/TemplatesView.tsx", "utf8");
  const code = src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");
  check("D1 a card's picture → the lightbox's open key = that template; the Lightbox on document.body (Portal) with the view's items; a template that stops showing a picture closes it", [
    /onClick=\{\(\) => setOpen\(t\.key\)\}/.test(code), /<Portal>\s*<Lightbox items=\{items\} openKey=\{openKey\} onOpen=\{setOpen\} back="templates" \/>\s*<\/Portal>/.test(code), // BK1 REPIN: Back reopens the picture
   
    /templateLightboxItems\(c\.name, views\)/.test(code), /items\.some\(\(x\) => x\.key === open\) \? open : null/.test(code),
  ], [true, true, true, true]);
  check("D2 Download: our storage's file is saved through downloadUrl (CORS — a browser ignores `download` across origins); anything else follows the link; the 1440 only", [
    /if \(!isOwnStorageUrl\(url\)\) return;\s*e\.preventDefault\(\);\s*void downloadUrl\(url\);/.test(code), /\{!phone && \(\s*<a\s/.test(code), /onClick=\{save\(t\.url\)\}/.test(code),
  ], [true, true, true]);
  check("D3 it fetches nothing and owns no data (no fetch, no effect, no API path, no write), reads the model (templatesFor, SLOT_COPY), touches neither References nor CharacterPage", [
    /\bfetch\(/.test(code), /useEffect/.test(code), /\/api\//.test(code), /from "\.\/slotsModel"/.test(code) && /templatesFor\(c\)/.test(code),
    /from "\.\/References"|from "\.\/CharacterPage"/.test(code),
  ], [false, false, false, true, false]);
  check("D4 the words are the model's (CHANGES §12 via SLOT_COPY / templateViews), no literal title or aria-label in the component", [
    /title=\{t\.title\}/.test(code), /aria-label=\{t\.aria\}/.test(code), /aria-label=\{t\.downloadAria\}/.test(code), /title=\{SLOT_COPY\.download\}/.test(code), SLOT_COPY.download,
    /(title|aria-label)="/.test(code),
  ], [true, true, true, true, "Download", false]);
  check("D5 TP1 the lightbox item's ratio is the view's (ar: t.ar, its words ratioWords(t.ar)); no TEMPLATE_AR and no 16:9 left in the code; the card's preview is CrispImg with the file's size from its name, eager (IMG1 REPIN — was VID4's srcSet with the original in it)", [
    /ar: t\.ar,\s*ratio: ratioWords\(t\.ar\),/.test(code), /TEMPLATE_AR/.test(code), /16\s*\/\s*9|16:9/.test(code), /<CrispImg url=\{t\.url\} fileWidth=\{templateSizeOf\(t\.url\)\?\.\[0\] \?\? null\} fileHeight=\{templateSizeOf\(t\.url\)\?\.\[1\] \?\? null\} eager lazyThumb/.test(code) && !/<img|srcSet|sharp/.test(code),
  ], [true, false, false, true]);
}

// ── E · the CSS it draws on (characters.css, UI1) ──
{
  const css = readFileSync("src/components/characters/characters.css", "utf8");
  const at = css.indexOf("@media (max-width:700px){\n  /* the section full bleed ON ITS OWN");
  const phone = at < 0 ? "" : css.slice(at);
  check("E1 TP1 REPIN (was 4 to a row, 16:9) the grid 3 to a row, 22 / 14 apart; a card a column 7 apart; the picture box square on #fff with the hairline, the picture contained; hover and focus rings; no 16:9 on a template rule", [
    css.includes(".ch-tgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px 14px;align-content:start}"), css.includes(".ch-tcard{position:relative;display:flex;flex-direction:column;gap:7px;min-width:0}"),
    /\.ch-tcard \.tpic\{[^}]*aspect-ratio:1\/1;[^}]*background:#fff;\s*box-shadow:0 0 0 1px var\(--m-edge\)/.test(css), css.includes(".ch-tcard .tpic img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:contain}"),
    css.includes(".ch-tcard .tpic:hover{box-shadow:0 0 0 2px var(--m-edge-2)}"), css.includes(".ch-tcard .tpic:focus-visible{outline:none;box-shadow:0 0 0 2px var(--m-ink)}"),
    /\.ch-t(grid|card)[^{]*\{[^}]*16\/9/.test(css),
  ], [true, true, true, true, true, true, false]);
  check("E2 waiting: a dashed --m-faint box (no white, no pointer), the chips in its middle (dashed, --m-ink), the name --m-mute; the name 12 / 500 and the numbers mono 10.5 --m-mute", [
    css.includes(".ch-tcard.wait .tpic{display:flex;align-items:center;justify-content:center;background:none;box-shadow:none;border:1px dashed var(--m-faint);cursor:default}"),
    css.includes(".ch-tcard.wait .ch-needs{position:static;max-width:84%}"), css.includes(".ch-needs .n.miss{border:1px dashed var(--m-faint);background:none;color:var(--m-ink);line-height:16px}"),
    css.includes(".ch-tcard.wait .tname{color:var(--m-mute)}"), /\.ch-tcard \.tname\{[^}]*font-size:12px;font-weight:500/.test(css), /\.ch-tcard \.tname \.u\{[^}]*font-family:var\(--font-num\);font-size:10\.5px/.test(css),
  ], [true, true, true, true, true, true]);
  check("E3 TP1 REPIN (was 2 to a row at 390) Download: 24 × 24 at the card's top right (6 / 6), on the panel glass with the hairline, shown on the card's hover and on focus; 390: 3 to a row (14 / 8, the three in one row) and no Download", [
    /\.ch-tcard \.dl\{position:absolute;top:6px;right:6px;[^}]*width:24px;height:24px;[^}]*border-radius:5px;background:var\(--m-panel\)/.test(css), css.includes(".ch-tcard:hover .dl,.ch-tcard .dl:focus-visible{opacity:1}"),
    phone.includes(".ch-tgrid{grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 8px}"), phone.includes(".ch-tcard .dl{display:none}"),
  ], [true, true, true, true]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
