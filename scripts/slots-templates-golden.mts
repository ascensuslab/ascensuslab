// The Templates view golden (UI7, 2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI7-templates.md; the handoff
// design/2026-11-11-reference-slots-brief/handoff/reference-slots-round-1/CHANGES.md §12, drawn 28). Offline, free, NO network
// (any fetch throws). Renders src/components/characters/TemplatesView.tsx the way scripts/characters-ui-golden.mts renders the
// page's parts (react-dom/server, static markup; the Lightbox on document.body renders nothing on the server, so it is
// rendered on its own with the view's items). Pins:
//   A  all eight made (her 18 slots filled, eight pictures): at 1440 the eight cards in the order drawn (Face · Angles ·
//      Expressions · Body · Poses · Upper body · Character · Everything), each a button "{Name} · made from {numbers}" /
//      "Open the {name} template" on a 400 px preview of the stored picture, its name and numbers ("01–18" for Everything),
//      the 24 px Download — a real <a href download> to the stored file, "Download" / "Download the {name} template"; at 390
//      the same cards with no Download
//   B  some missing (slots 01–11 filled; five made, one made but now missing 14–18, two not made): the waiting cards' dashed
//      chips in their template's order (Everything: the first five and "+2"), their titles, no button, no picture, no
//      Download; the ready ones as in A; 1440 and 390. A template with nothing missing but no picture: no chips. A new
//      character (no slot, templates null): eight waiting cards, nothing opens
//   C  the lightbox: the set = the ready templates in the order drawn (the eight / the five), each the ORIGINAL file, 16:9,
//      "Face · 02 01 03", "Ember · Templates", the card's title, File, JPG, Open original ↗; rendered open on the second one:
//      the stored file on the stage (never the preview), "Ember · Templates · 16:9 · 2 / 8", the strip, Download original
//   D  the wiring (the source): a card → the lightbox's open key; the Lightbox on document.body (Portal); Download saves our
//      storage's file through downloadUrl (CORS), anything else follows the link; no fetch, no References / CharacterPage
//   E  the CSS it draws on (characters.css, UI1): the grid 4 / 2 to a row, 16:9 on #fff with the hairline, the waiting look,
//      the name and numbers, the Download corner (hidden at 390)
//   npx tsx scripts/slots-templates-golden.mts        exit 0 = N/N OK; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as TemplatesNs from "@/components/characters/TemplatesView";
import LightboxMod from "@/components/lightbox/Lightbox";
import { SLOT_COPY, templatesFor } from "@/components/characters/slotsModel";
import { SLOTS, SLOT_TEMPLATES, slotIsDefault, slotRole } from "@/lib/characterSlots";
import { emptyAssets, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { BRAND } from "@/lib/brand";
import { thumbUrl } from "@/lib/thumb";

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
const TEMPLATE_AR = named<number>(TemplatesNs, "TEMPLATE_AR");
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
const tplUrl = (key: string) => `${S}/characters/team/${CID}/templates/set-2026-11-10-${key}-0a1b2c3d.jpg`;
const ALL_URLS = Object.fromEntries(SLOT_TEMPLATES.map((t) => [t.key, tplUrl(t.key)]));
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
// slots 01–11 filled; made: face, angles, body, upper-body, character — and expressions (made before 14–18 left: it waits);
// poses and everything not made
const half = ember(
  ALL.filter((n) => n <= 11),
  { face: tplUrl("face"), angles: tplUrl("angles"), expressions: tplUrl("expressions"), body: tplUrl("body"), "upper-body": tplUrl("upper-body"), character: tplUrl("character") },
  // an extra of no slot (labelled with a missing slot's name): never a template's picture, never fills a slot
  [{ ...slotted(12), id: "5a000000-0000-4000-8000-000000000099", url: `${S}/characters/team/${CID}/refs/beach.png`, name: "beach.png", label: "Relaxed, hand on hip 2", slot: null, nobg_url: null }],
);
const fresh = ember([], null);

const NAMES = ["Face", "Angles", "Expressions", "Body", "Poses", "Upper body", "Character", "Everything"];
const KEYS = ["face", "angles", "expressions", "body", "poses", "upper-body", "character", "everything"];
const NUMS = ["02 01 03", "04 01 05 02 03", "01 14 18 15 17 16", "08 09 11 10", "08 12 13", "01 06 07", "08 09 11 01 02 03", "01–18"];
const TITLES = [
  "Face · made from 02, 01, 03",
  "Angles · made from 04, 01, 05, 02, 03",
  "Expressions · made from 01, 14, 18, 15, 17, 16",
  "Body · made from 08, 09, 11, 10",
  "Poses · made from 08, 12, 13",
  "Upper body · made from 01, 06, 07",
  "Character · made from 08, 09, 11, 01, 02, 03",
  "Everything · made from all 18",
];
const OPEN = NAMES.map((n) => `Open the ${n.toLowerCase()} template`);
const DOWNLOAD = NAMES.map((n) => `Download the ${n.toLowerCase()} template`);

const render = (c: CharacterWithAssets, phone: boolean) => renderToStaticMarkup(h(TemplatesView, { c, phone }));

// ── A · all eight made ──
{
  const d = render(full, false);
  const p = render(full, true);
  check("A the view: its own sheet (.ch-sheet, the design's .dsheet) holding the grid (.ch-tgrid), nothing else", [
    d.startsWith('<div class="ch-sheet" data-testid="templates"><div class="ch-tgrid">'), d.endsWith("</div></div>"), count(d, 'class="ch-sheet"'), count(d, 'class="ch-tgrid"'),
  ], [true, true, 1, 1]);
  check("A 1440: the eight cards in the order drawn, every one ready (no .wait)", [attrs(d, "data-template"), count(d, 'class="ch-tcard"'), count(d, "ch-tcard wait")], [KEYS, 8, 0]);
  check("A 1440: each card's picture is a button with CHANGES §12's title and aria-label", [
    [...d.matchAll(/<button type="button" class="tpic" title="([^"]*)" aria-label="([^"]*)" data-template-open="">/g)].map((m) => [m[1], m[2]]),
  ], [TITLES.map((t, i) => [esc(t), OPEN[i]])]);
  check("A 1440: the picture = a 400 px preview of the stored file (alt empty: the button names it), lazy, contained by the CSS", [
    [...d.matchAll(/<img src="([^"]*)" alt="" loading="lazy" decoding="async" draggable="false"\/>/g)].map((m) => m[1]),
  ], [KEYS.map((k) => esc(thumbUrl(tplUrl(k), 400)))]);
  check("A 1440: the name (12 / 500) and its numbers (mono, --m-mute) under each — Everything \"01–18\"", [
    [...d.matchAll(/<span class="tname">([^<]*)<span class="u">([^<]*)<\/span><\/span>/g)].map((m) => [m[1], m[2]]),
  ], [NAMES.map((n, i) => [n, NUMS[i]])]);
  check("A 1440: Download on each card — a real <a href download> to the STORED file (never the preview), its own name, a new tab otherwise; title \"Download\", aria-label \"Download the {name} template\"", [
    [...d.matchAll(/<a class="dl" href="([^"]*)" download="([^"]*)" target="_blank" rel="noopener noreferrer" title="([^"]*)" aria-label="([^"]*)" data-template-download="">/g)].map((m) => [m[1], m[2], m[3], m[4]]),
  ], [KEYS.map((k, i) => [esc(tplUrl(k)), `set-2026-11-10-${k}-0a1b2c3d.jpg`, "Download", DOWNLOAD[i]])]);
  check("A 1440: the Download glyph (13 px, the design's arrow into a tray, aria-hidden) — one per card, after the picture", [
    count(d, '<path d="M12 4v11 M7 10l5 5 5-5 M5 20h14"></path>'), count(d, 'aria-hidden="true"'), /class="tpic"[\s\S]*?<\/button><a class="dl"/.test(card(d, "face")),
  ], [8, 8, true]);
  check("A 390: the same eight cards, buttons, previews, names and numbers — and no Download", [
    attrs(p, "data-template"), count(p, 'class="ch-tcard"'), count(p, 'data-template-open=""'), attrs(p, "aria-label"), count(p, "<img "), count(p, 'class="dl"'), count(p, "download"), count(p, 'class="tname"'),
  ], [KEYS, 8, 8, OPEN, 8, 0, 0, 8]);
  check("A no chips and no waiting card when all eight are made", [count(d, "ch-needs"), count(p, "ch-needs"), count(d, "miss")], [0, 0, 0]);
}

// ── B · some missing ──
{
  const d = render(half, false);
  const p = render(half, true);
  const READY = ["face", "angles", "body", "upper-body", "character"];
  const WAIT = ["expressions", "poses", "everything"];
  check("B 1440: ready = nothing missing AND made — five ready; Expressions (made, but 14–18 are empty now), Poses and Everything wait", [
    attrs(d, "data-template"), KEYS.filter((k) => d.includes(`<div class="ch-tcard wait" data-template="${k}">`)),
    count(d, 'class="ch-tcard"'), count(d, 'class="ch-tcard wait"'),
  ], [KEYS, WAIT, 5, 3]);
  const chipsOf = (html: string, key: string) => [...card(html, key).matchAll(/<span class="n miss">([^<]*)<\/span>/g)].map((m) => m[1]);
  check("B 1440: a waiting card's missing numbers as dashed chips, in its template's order — Everything more than six: the first five and \"+2\"", [
    chipsOf(d, "expressions"), chipsOf(d, "poses"), chipsOf(d, "everything"),
  ], [["14", "18", "15", "17", "16"], ["12", "13"], ["12", "13", "14", "15", "16", "+2"]]);
  check("B 1440: a waiting card = a plain box with the template's title (the chips in .ch-needs), its name and numbers (the name --m-mute by the CSS); no button, no picture, no Download", [
    WAIT.map((k) => {
      const x = card(d, k);
      const i = KEYS.indexOf(k);
      return [x.includes(`<div class="tpic" title="${esc(TITLES[i])}"><span class="ch-needs">`), x.includes("<button"), x.includes("<img"), x.includes('class="dl"'), x.includes(`<span class="tname">${NAMES[i]}<span class="u">${NUMS[i]}</span></span>`)];
    }),
  ], [WAIT.map(() => [true, false, false, false, true])]);
  check("B 1440: the ready ones exactly as in A (button, preview, Download), in order", [
    attrs(d, "data-template-open").length, [...d.matchAll(/aria-label="(Open the [^"]*)"/g)].map((m) => m[1]), [...d.matchAll(/<a class="dl" href="([^"]*)"/g)].map((m) => m[1]),
  ], [5, READY.map((k) => OPEN[KEYS.indexOf(k)]), READY.map((k) => esc(tplUrl(k)))]);
  check("B 390: the same eight, the same chips and waiting cards; the five ready open; no Download", [
    attrs(p, "data-template"), count(p, 'class="ch-tcard wait"'), chipsOf(p, "everything"), chipsOf(p, "poses"), count(p, 'data-template-open=""'), count(p, 'class="dl"'),
  ], [KEYS, 3, ["12", "13", "14", "15", "16", "+2"], ["12", "13"], 5, 0]);
  // made from nothing missing, but no picture yet (Poses not made on a full set): it waits, with no chips
  const noPoses = render(ember(ALL, { ...ALL_URLS, poses: "" }), false);
  check("B nothing missing but not made (no picture, or an empty URL): it waits with no chips; the other seven ready", [
    card(noPoses, "poses").startsWith('data-template="poses"><div class="tpic" title="Poses · made from 08, 12, 13"></div>'), count(noPoses, "ch-needs"), count(noPoses, 'class="ch-tcard"'), count(noPoses, 'class="ch-tcard wait"'),
  ], [true, 0, 7, 1]);
  const f = render(fresh, false);
  const fp = render(fresh, true);
  check("B a new character (no slot, templates null): eight waiting cards, every one's numbers as chips; nothing opens, nothing to download (1440, 390)", [
    count(f, 'class="ch-tcard wait"'), chipsOf(f, "face"), chipsOf(f, "angles"), chipsOf(f, "expressions"), chipsOf(f, "character"), chipsOf(f, "everything"),
    count(f, "<button"), count(f, "<img"), count(f, "<a "), count(fp, 'class="ch-tcard wait"'), count(fp, "<button"),
  ], [8, ["02", "01", "03"], ["04", "01", "05", "02", "03"], ["01", "14", "18", "15", "17", "16"], ["08", "09", "11", "01", "02", "03"], ["01", "02", "03", "04", "05", "+13"], 0, 0, 0, 8, 0]);
}

// ── C · the lightbox ──
{
  const items = templateLightboxItems("Ember", templatesFor(full));
  check("C the set: the eight in the order drawn, keyed by template; each the ORIGINAL stored file (the thumb is derived from it, never a stored preview)", [
    items.map((x) => x.key), items.map((x) => x.url), items.map((x) => x.thumb), items.every((x) => !x.url.includes("/cdn-cgi/")),
  ], [KEYS, KEYS.map(tplUrl), KEYS.map(tplUrl), true]);
  check("C an item: 16:9 (\"16:9\"), a picture, \"Face · 02 01 03\" (the top bar, Copy id), \"Ember · Templates\", the card's title under it, File, JPG, Open original ↗ (the file); nothing compares", [
    items[0].ar, TEMPLATE_AR, items[0].ratio, items[0].video, items[0].seconds, items[0].id, items[0].name, items[0].sub, items[0].info, items[0].file, items[0].link, items[0].sources,
    items.map((x) => x.id), items.map((x) => x.sub),
  ], [
    16 / 9, 16 / 9, "16:9", false, 0, "Face · 02 01 03", "Ember · Templates", "Face · made from 02, 01, 03", [{ label: "File", value: "set-2026-11-10-face-0a1b2c3d.jpg" }], { type: "JPG", bytes: null }, { href: tplUrl("face"), external: true }, [],
    NAMES.map((n, i) => `${n} · ${NUMS[i]}`), TITLES,
  ]);
  check("C the set with some missing = the ready ones only (a waiting template opens nothing), in the order drawn; a new character: none", [
    templateLightboxItems("Ember", templatesFor(half)).map((x) => x.key), templateLightboxItems("Ember", templatesFor(fresh)).length,
  ], [["face", "angles", "body", "upper-body", "character"], 0]);
  check("C templateFileName: the stored file's own name (no query, no hash, decoded); the type from it, JPG when it has none", [
    templateFileName(`${S}/t/a%20b.jpg?x=1#y`), templateFileName(`${S}/t/sheet.png`),
    templateLightboxItems("Ember", templatesFor(ember(ALL, { ...ALL_URLS, face: `${S}/t/face.png` })))[0].file.type,
    templateLightboxItems("Ember", templatesFor(ember(ALL, { ...ALL_URLS, face: `${S}/t/face` })))[0].file.type,
  ], ["a b.jpg", "sheet.png", "PNG", "JPG"]);
  const noop = () => {};
  const lb = renderToStaticMarkup(h(Lightbox, { items, openKey: "angles", onOpen: noop }));
  check("C the lightbox open on the second: the stored file on the stage (never the preview), \"Angles · 04 01 05 02 03\", \"Ember · Templates · 16:9 · 2 / 8\", the arrows and the strip of eight, Download original, Open original ↗ (the file)", [
    lb.includes(`<img src="${esc(tplUrl("angles"))}" alt="" class="lb-img" draggable="false"/>`), lb.includes('aria-label="Angles · 04 01 05 02 03"'), lb.includes('<span class="meta">Ember · Templates · 16:9 · 2 / 8</span>'),
    count(lb, 'class="lb-arrow"'), count(lb, 'class="lb-th'), lb.includes("Download original"), lb.includes(`href="${esc(tplUrl("angles"))}" target="_blank"`),
  ], [true, true, true, 2, 8, true, true]);
}

// ── D · the wiring ──
{
  const src = readFileSync("src/components/characters/TemplatesView.tsx", "utf8");
  const code = src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");
  check("D a card's picture → the lightbox's open key = that template; the Lightbox on document.body (Portal) with the view's items; a template that stops showing a picture closes it", [
    /onClick=\{\(\) => setOpen\(t\.key\)\}/.test(code), /<Portal>\s*<Lightbox items=\{items\} openKey=\{openKey\} onOpen=\{setOpen\} \/>\s*<\/Portal>/.test(code),
    /templateLightboxItems\(c\.name, views\)/.test(code), /items\.some\(\(x\) => x\.key === open\) \? open : null/.test(code),
  ], [true, true, true, true]);
  check("D Download: our storage's file is saved through downloadUrl (CORS — a browser ignores `download` across origins); anything else follows the link; the 1440 only", [
    /if \(!isOwnStorageUrl\(url\)\) return;\s*e\.preventDefault\(\);\s*void downloadUrl\(url\);/.test(code), /\{!phone && \(\s*<a\s/.test(code), /onClick=\{save\(t\.url\)\}/.test(code),
  ], [true, true, true]);
  check("D it fetches nothing and owns no data (no fetch, no effect, no API path, no write), reads the model (templatesFor, SLOT_COPY), touches neither References nor CharacterPage", [
    /\bfetch\(/.test(code), /useEffect/.test(code), /\/api\//.test(code), /from "\.\/slotsModel"/.test(code) && /templatesFor\(c\)/.test(code),
    /from "\.\/References"|from "\.\/CharacterPage"/.test(code),
  ], [false, false, false, true, false]);
  check("D the words are the model's (CHANGES §12 via SLOT_COPY / templateViews), no literal title or aria-label in the component", [
    /title=\{t\.title\}/.test(code), /aria-label=\{t\.aria\}/.test(code), /aria-label=\{t\.downloadAria\}/.test(code), /title=\{SLOT_COPY\.download\}/.test(code), SLOT_COPY.download,
    /(title|aria-label)="/.test(code),
  ], [true, true, true, true, "Download", false]);
}

// ── E · the CSS it draws on (characters.css, UI1) ──
{
  const css = readFileSync("src/components/characters/characters.css", "utf8");
  const at = css.indexOf("@media (max-width:700px){\n  /* the section full bleed ON ITS OWN");
  const phone = at < 0 ? "" : css.slice(at);
  check("E the grid 4 to a row, 22 / 14 apart; a card a column 7 apart; the picture 16:9 on #fff with the hairline, contained; hover and focus rings", [
    css.includes(".ch-tgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:22px 14px;align-content:start}"), css.includes(".ch-tcard{position:relative;display:flex;flex-direction:column;gap:7px;min-width:0}"),
    /\.ch-tcard \.tpic\{[^}]*aspect-ratio:16\/9;[^}]*background:#fff;\s*box-shadow:0 0 0 1px var\(--m-edge\)/.test(css), css.includes(".ch-tcard .tpic img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:contain}"),
    css.includes(".ch-tcard .tpic:hover{box-shadow:0 0 0 2px var(--m-edge-2)}"), css.includes(".ch-tcard .tpic:focus-visible{outline:none;box-shadow:0 0 0 2px var(--m-ink)}"),
  ], [true, true, true, true, true, true]);
  check("E waiting: a dashed --m-faint box (no white, no pointer), the chips in its middle (dashed, --m-ink), the name --m-mute; the name 12 / 500 and the numbers mono 10.5 --m-mute", [
    css.includes(".ch-tcard.wait .tpic{display:flex;align-items:center;justify-content:center;background:none;box-shadow:none;border:1px dashed var(--m-faint);cursor:default}"),
    css.includes(".ch-tcard.wait .ch-needs{position:static;max-width:84%}"), css.includes(".ch-needs .n.miss{border:1px dashed var(--m-faint);background:none;color:var(--m-ink);line-height:16px}"),
    css.includes(".ch-tcard.wait .tname{color:var(--m-mute)}"), /\.ch-tcard \.tname\{[^}]*font-size:12px;font-weight:500/.test(css), /\.ch-tcard \.tname \.u\{[^}]*font-family:var\(--font-num\);font-size:10\.5px/.test(css),
  ], [true, true, true, true, true, true]);
  check("E Download: 24 × 24 at the card's top right (6 / 6), on the panel glass with the hairline, shown on the card's hover and on focus; 390: 2 to a row (14 / 8) and no Download", [
    /\.ch-tcard \.dl\{position:absolute;top:6px;right:6px;[^}]*width:24px;height:24px;[^}]*border-radius:5px;background:var\(--m-panel\)/.test(css), css.includes(".ch-tcard:hover .dl,.ch-tcard .dl:focus-visible{opacity:1}"),
    phone.includes(".ch-tgrid{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 8px}"), phone.includes(".ch-tcard .dl{display:none}"),
  ], [true, true, true, true]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
