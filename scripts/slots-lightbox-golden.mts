// The references' lightbox golden (UI3, 2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI3-lightbox.md; the
// handoff design/2026-11-11-reference-slots-brief/handoff/reference-slots-round-1/CHANGES.md §7, drawn 18, 19 and 14;
// DECISIONS.md 8, 9). Offline, free, NO network (any fetch throws). Renders the lightbox the way
// scripts/characters-ui-golden.mts does (react-dom/server, static markup: no DOM, no effects — the state is the first
// render's, seeded through props: Lightbox `originalOpen`, PhoneLightbox `infoOpen` / `original`). Pins:
//   A  the set (characters/slotLightbox.ts slotLightboxItems): her filled slots in number order, then her extras in row
//      order (an old face with no slot in none); each the ORIGINAL as url, the no-background copy as reference.cut and the
//      thumb, the asset's id as key and Copy id; "{nn} · {name}" (an extra: its label), "{Character}", ratio ""; the card;
//      the rows Slot (an extra: Label) · Size · File (the name it came with) · Added ("11 November", the year when not
//      this year's) · Added by (team accounts only, the name alone) — no Kind, no Use; the phone's actions bound to the
//      picture (an extra: Remove only; none without the page's handlers; none on a picture the page holds — UI3 repair)
//   B  the model (lightboxModel.ts): refStageOf (the copy first, Original, no copy, not a reference), pageIdOf (MI1),
//      tabWrapOf (Tab kept inside the dialog)
//   C  1440: the stage on the copy (.lb-media.cut) and on Original; the top bar — "{nn} · {name}", "{Character} · {i} /
//      {total}", the switch No background · Original (radiogroup "Show") after the spacer and before the keys, Details ·
//      Download original · Close with §7's titles; the strip (whole on the floor, an extra's on --m-sel); the panel — the
//      card, the rows, the note, Download original + JPG, Download no background + PNG (outline), Open original, Copy id;
//      no copy → no switch, no Download no background; an extra; team mode's Added by; one picture alone
//   D  390: Close · "{nn} · {name}" · "{i} / {total}" · (i); the switch centred under the bar; the box (the copy on the
//      floor, or the original on #000); the strip; the (i) sheet — the Info rows, a separator, Replace · Move to Extras ·
//      Download original · Copy id · Remove picture (red) — an extra's, a page with no handlers, a held picture's
//   E  every other lightbox as it was: a picture with no `reference` (desktop and phone), UI7's templates (three since TP1,
//      2026-11-13: the one TP1 REPIN)
//   F  focus and keys (Lightbox.tsx, every page): open = an item drawn (a key that left the set is closed: the resets run),
//      the roots take the focus (tabIndex −1), the opener gets it back, Tab
//      cycles inside, Enter / Space on the stage stay the lightbox's, the confirm dialog over it owns its keys
//   G  the CSS (lightbox.css) and the words (SLOT_COPY, never a literal)
//   LS1 REPIN (2026-12-14, his "images take longer time to load when in lightbox"): every stage — the copy, Original, no copy,
//      a plain picture, desktop and phone — first draws its file's screen-sized picture (displayUrl, lb-light), the file over
//      it in the browser (StagePicture), so the server's markup names that screen picture (feed-light-golden D pins the rule)
//   npx tsx scripts/slots-lightbox-golden.mts        exit 0 = N/N OK; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import LightboxMod from "@/components/lightbox/Lightbox";
import PhoneLightboxMod from "@/components/lightbox/PhoneLightbox";
import { LB_COPY, pageIdOf, refStageOf, tabWrapOf, type LbItem } from "@/components/lightbox/lightboxModel";
import { slotLightboxItems } from "@/components/characters/slotLightbox";
import * as TemplatesNs from "@/components/characters/TemplatesView";
import { SLOT_COPY, lightboxOrder, slotAssets, templatesFor } from "@/components/characters/slotsModel";
import { SLOTS, SLOT_TEMPLATES, slotIsDefault, slotRole } from "@/lib/characterSlots";
import { emptyAssets, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { BRAND } from "@/lib/brand";
import { displayUrl, thumbUrl } from "@/lib/thumb";
/** LS1: the stage's first paint — the file's screen-sized picture (the file itself follows in the browser) */
const lit = (u: string, cls: string, alt = "") => `<img src="${displayUrl(u)}" alt="${alt}" class="${cls} lb-light" draggable="false" decoding="async" data-light="true"/>`;

globalThis.fetch = (async (input: unknown) => {
  throw new Error(`the golden tried the network: ${String(input).slice(0, 80)}`);
}) as typeof fetch;

/** the component itself: tsx may hand a "use client" module's default on the namespace, or wrapped once more */
const fnOf = (m: unknown): unknown => {
  let x = m;
  for (let i = 0; i < 3 && x && typeof x !== "function"; i++) x = (x as { default?: unknown }).default;
  return x;
};
const named = <T,>(m: unknown, k: string): T => {
  const o = m as Record<string, unknown>;
  return (o[k] ?? (o.default as Record<string, unknown> | undefined)?.[k]) as T;
};
const Lightbox = fnOf(LightboxMod) as (p: Record<string, unknown>) => null;
const PhoneLightbox = fnOf(PhoneLightboxMod) as (p: Record<string, unknown>) => null;
const templateLightboxItems = named<typeof TemplatesNs.templateLightboxItems>(TemplatesNs, "templateLightboxItems");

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
const between = (x: string, a: string, b: string) => {
  const i = x.indexOf(a);
  if (i < 0) return "";
  const j = x.indexOf(b, i + a.length);
  return j < 0 ? x.slice(i) : x.slice(i, j);
};
const all = (x: string, re: RegExp) => [...x.matchAll(re)].map((m) => (m.length > 2 ? m.slice(1) : m[1]));
const noop = () => {};

// ── fixtures: Ember (a team's character) with five slots filled and two extras ──
const S = BRAND.storageUrl;
const CID = "6e1f0c2a-0000-4000-8000-000000000001";
const NOW = Date.parse("2026-11-11T14:00:00Z");
const nnOf = (n: number) => String(n).padStart(2, "0");
const orig = (n: number) => `${S}/characters/team/${CID}/refs/set-2026-11-10-${nnOf(n)}.jpg`;
const copyOf = (n: number) => `${S}/characters/team/${CID}/refs/set-2026-11-10-${nnOf(n)}-nobg.png`;
const slotted = (n: number, over: Partial<CharacterAsset> = {}): CharacterAsset => ({
  id: `5a000000-0000-4000-8000-0000000000${nnOf(n)}`,
  character_id: CID,
  role: slotRole(n),
  url: orig(n),
  name: `${nnOf(n)}.jpg`,
  width: 768,
  height: 1024,
  is_default: slotIsDefault(n),
  sort: n,
  created_at: "2026-11-11T13:30:00Z",
  for_use: "any",
  label: slotRole(n) === "extra" ? SLOTS[n - 1].name : null,
  slot: n,
  nobg_url: copyOf(n),
  added_by: "p-sam",
  ...over,
});
const X1: CharacterAsset = {
  ...slotted(3),
  id: "5a000000-0000-4000-8000-0000000000e1",
  role: "extra",
  url: `${S}/characters/team/${CID}/refs/tattoo-0a1b.jpg`,
  name: "tattoo.jpg",
  width: 1080,
  height: 1080,
  is_default: false,
  sort: 30,
  label: "Tattoo",
  slot: null,
  nobg_url: `${S}/characters/team/${CID}/refs/tattoo-0a1b-nobg.png`,
  added_by: "p-dan",
};
const X2: CharacterAsset = {
  ...X1,
  id: "5a000000-0000-4000-8000-0000000000e2",
  url: `${S}/characters/team/${CID}/refs/IMG_2041-77aa.jpg`,
  name: "IMG_2041.HEIC",
  width: null,
  height: null,
  sort: 31,
  created_at: "2025-03-03T09:00:00Z",
  label: null,
  for_use: "qwen21-bfs",
  nobg_url: null,
  added_by: null,
};
// today's ★ face with no slot (DECISIONS 4: in no set)
const OLD: CharacterAsset = { ...slotted(1), id: "5a000000-0000-4000-8000-0000000000f0", slot: null, nobg_url: null, sort: 0 };
const NO_COPY = 6;
const FILLED = [14, 2, 8, 1, NO_COPY]; // given out of order: the set is in number order
const ember = (assets: CharacterAsset[]): CharacterWithAssets => {
  const grouped = emptyAssets();
  for (const a of assets) grouped[a.role].push(a);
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
    agency_names: [],
    created_at: "2026-11-01T10:00:00Z",
    updated_at: "2026-11-11T10:00:00Z",
    assets: grouped,
    default_outfit: null,
  };
};
const c = ember([X2, ...FILLED.map((n) => slotted(n, n === NO_COPY ? { nobg_url: null } : {})), OLD, X1]);
const names = { "qwen21-bfs": "Qwen 2.1" };
const TEAM = { mode: true, people: { "p-sam": "Sam", "p-dan": "daniel" } };
const calls: string[] = [];
const handlers = {
  onReplace: (a: CharacterAsset, file: File) => calls.push(`replace:${a.id}:${file.name}`),
  onMoveToExtras: (a: CharacterAsset) => calls.push(`move:${a.id}`),
  onRemove: (a: CharacterAsset) => calls.push(`remove:${a.id}`),
};
const set = slotLightboxItems(c, names, handlers, undefined, NOW);
const teamSet = slotLightboxItems(c, names, handlers, TEAM, NOW);
const bare = slotLightboxItems(c, names, {}, undefined, NOW);
const rowsOf = (x: LbItem) => x.info.map((r) => `${r.label}: ${r.value}${r.who ? " (who)" : ""}`);
const SET_IDS = [1, 2, 6, 8, 14].map((n) => slotted(n).id).concat([X1.id, X2.id]);

// ── A the set ──
check("A the order: her filled slots in number order (01 02 06 08 14), then her extras in row order (Tattoo, then the unlabelled one); today's ★ face with no slot in none — lightboxOrder's", [
  set.map((x) => x.key), set.map((x) => x.key).join() === lightboxOrder(slotAssets(c)).map((a) => a.id).join(), set.some((x) => x.key === OLD.id),
], [SET_IDS, true, false]);
check("A the top bar's words: \"{nn} · {name}\" (an extra: its label; none: \"Extras\"), the character's name, ratio \"\" (the meta reads \"Ember · {i} / {total}\")", [
  set.map((x) => x.id), [...new Set(set.map((x) => x.name))], [...new Set(set.map((x) => x.ratio))], set.every((x) => !x.sub && !x.facts),
], [["01 · Face front", "02 · Left profile", "06 · Bust-up", "08 · Body front", "14 · Soft smile", "Tattoo", "Extras"], ["Ember"], [""], true]);
check("A the files: url = the ORIGINAL (Download original, Open original ↗, the Original view); the copy is reference.cut and the strip's thumb (no copy: the original, cut null); Copy id = the asset's uuid", [
  set.map((x) => x.url), set.map((x) => x.reference?.cut ?? null), set.map((x) => x.thumb), set.map((x) => x.reference?.copyId), set.map((x) => x.link),
], [
  [orig(1), orig(2), orig(6), orig(8), orig(14), X1.url, X2.url],
  [copyOf(1), copyOf(2), null, copyOf(8), copyOf(14), X1.nobg_url, null],
  [copyOf(1), copyOf(2), orig(6), copyOf(8), copyOf(14), X1.nobg_url, X2.url],
  SET_IDS,
  [orig(1), orig(2), orig(6), orig(8), orig(14), X1.url, X2.url].map((href) => ({ href, external: true })),
]);
check("A the Details card: \"{Character} · {nn}\" over \"{name}\"; an extra \"{Character} · Extras\" over its label (none: its use, \"For Qwen 2.1\"); extras marked", [
  set.map((x) => x.reference && `${x.reference.card.a} / ${x.reference.card.b}`), set.map((x) => !!x.reference?.extra),
], [
  ["Ember · 01 / Face front", "Ember · 02 / Left profile", "Ember · 06 / Bust-up", "Ember · 08 / Body front", "Ember · 14 / Soft smile", "Ember · Extras / Tattoo", "Ember · Extras / For Qwen 2.1"],
  [false, false, false, false, false, true, true],
]);
check("A the Info rows (CHANGES §7): Slot · Size · File (the name it came with) · Added; an extra: Label in Slot's place; no size known → no Size row; a date of another year carries it; no Kind, no Use", [
  rowsOf(set[0]), rowsOf(set[5]), rowsOf(set[6]), set.some((x) => x.info.some((r) => r.label === "Kind" || r.label === "Use")),
], [
  ["Slot: 01 · Face front", "Size: 768 × 1024", "File: 01.jpg", "Added: 11 November"],
  ["Label: Tattoo", "Size: 1080 × 1080", "File: tattoo.jpg", "Added: 11 November"],
  ["File: IMG_2041.HEIC", "Added: 3 March 2025"],
  false,
]);
check("A the shape and the format: the original's width / height (3:4 when not known); Download original's format from the stored file (\"JPG\" — the .HEIC it came as is only its name); a picture, never a video; nothing Made from", [
  set.map((x) => Math.round(x.ar * 1000) / 1000), set.map((x) => x.file), set.every((x) => !x.video && x.seconds === 0 && x.sources.length === 0),
], [[0.75, 0.75, 0.75, 0.75, 0.75, 1, 0.75], Array(7).fill({ type: "JPG", bytes: null }), true]);
check("A team mode: Added by last, the person's name alone (WD1's who row; the Added row says when); a person the seed does not name, or nobody recorded → no row; an individual account → never", [
  rowsOf(teamSet[0]).slice(-2), rowsOf(teamSet[5]).slice(-1), rowsOf(teamSet[6]).slice(-1),
  rowsOf(slotLightboxItems(ember([slotted(1, { added_by: "p-gone" })]), names, {}, TEAM, NOW)[0]).slice(-1), set.some((x) => x.info.some((r) => r.who)),
], [["Added: 11 November", "Added by: Sam (who)"], ["Added by: daniel (who)"], ["Added: 3 March 2025"], ["Added: 11 November"], false]);
{
  const r0 = set[0].reference?.actions ?? {};
  r0.replace?.(new File(["x"], "new-01.jpg", { type: "image/jpeg" }));
  r0.moveToExtras?.();
  r0.remove?.();
  const rx = set[5].reference?.actions ?? {};
  rx.remove?.();
  check("A the phone's actions are the page's handlers bound to the picture: a slot's Replace (with the file the lightbox's picker chose) · Move to Extras · Remove picture → 01's asset; an extra's Remove picture only; a page that gives none → none", [
    Object.keys(r0), calls, Object.keys(rx), bare.map((x) => Object.keys(x.reference?.actions ?? {}).length),
    Object.keys(slotLightboxItems(c, names, { onRemove: handlers.onRemove }, undefined, NOW)[0].reference?.actions ?? {}),
  ], [["replace", "moveToExtras", "remove"], [`replace:${SET_IDS[0]}:new-01.jpg`, `move:${SET_IDS[0]}`, `remove:${SET_IDS[0]}`, `remove:${X1.id}`], ["remove"], Array(7).fill(0), ["remove"]]);
}
// UI3 repair: a held picture (the page's `held` — a Replace going up to its slot, a write in flight) offers none of the three
const HELD = new Set([SET_IDS[0], X1.id]);
const heldAsked: string[] = [];
const heldSet = slotLightboxItems(c, names, { ...handlers, held: (a) => (heldAsked.push(a.id), HELD.has(a.id)) }, undefined, NOW);
check("A a HELD picture (handlers.held — UI3 repair: as its tile's Options are off while a picture goes up to its slot or a write is in flight) offers none of the page's actions, a slot's or an extra's; the others keep theirs; asked once per picture; nothing else changes", [
  Object.keys(heldSet[0].reference?.actions ?? {}), Object.keys(heldSet[5].reference?.actions ?? {}), Object.keys(heldSet[1].reference?.actions ?? {}), Object.keys(heldSet[6].reference?.actions ?? {}),
  heldAsked, JSON.stringify(heldSet.map(({ reference, ...x }) => ({ ...x, reference: { ...reference, actions: undefined } }))) === JSON.stringify(set.map(({ reference, ...x }) => ({ ...x, reference: { ...reference, actions: undefined } }))),
], [[], [], ["replace", "moveToExtras", "remove"], ["remove"], SET_IDS, true]);
check("A no slot and no extra (her old face / body rows only) → an empty set", slotLightboxItems(ember([OLD, { ...OLD, id: "b1", role: "body" }]), names, handlers, TEAM, NOW), []);

// ── B the model ──
const plain: LbItem = {
  key: "out-1#0", url: `${S}/outputs/u/r/output_0.png`, video: false, ar: 9 / 16, ratio: "9:16", id: "fde5/c-001", name: "Qwen 2.1 swap", seconds: 0,
  sources: [], info: [{ label: "File", value: "output_0.png" }], file: { type: "PNG", bytes: null }, link: { href: "/workflows/fde5" }, thumb: `${S}/outputs/u/r/output_0.png`,
};
check("B refStageOf: a reference opens on its copy (cut, the switch); Original → the original file; no copy → the original and no switch, whatever is asked; not a reference → its own file, no switch", [
  refStageOf(set[0], false), refStageOf(set[0], true), refStageOf(set[2], false), refStageOf(set[2], true), refStageOf(plain, false), refStageOf(plain, true),
], [
  { url: copyOf(1), cut: true, canSwitch: true }, { url: orig(1), cut: false, canSwitch: true },
  { url: orig(6), cut: false, canSwitch: false }, { url: orig(6), cut: false, canSwitch: false },
  { url: plain.url, cut: false, canSwitch: false }, { url: plain.url, cut: false, canSwitch: false },
]);
// MI1 REPIN (2026-12-14, Bartolic: every item in the Lightbox has ONE id, the row that stores it): copyValueOf → pageIdOf —
// a reference still copies its asset uuid; any other item's id is read by its file (null here), never its words ("fde5/c-001")
check("B pageIdOf (DECISIONS 9 + MI1): a reference → the asset's uuid (not \"01 · Face front\"); every other item → null (its file's row is read)", [pageIdOf(set[0]), pageIdOf(set[5]), pageIdOf(plain)], [SET_IDS[0], X1.id, null]);
check("B tabWrapOf: Tab on the last stop or from outside → the first; Shift+Tab on the first, the dialog or outside → the last; in between → the browser's own step; no stop → the dialog itself", [
  tabWrapOf(5, 4, false), tabWrapOf(5, -1, false), tabWrapOf(5, 2, false), tabWrapOf(5, 0, true), tabWrapOf(5, -1, true), tabWrapOf(5, 3, true), tabWrapOf(0, -1, false), tabWrapOf(0, -1, true), tabWrapOf(1, 0, false), tabWrapOf(1, 0, true),
], [0, 0, null, 4, 4, null, -1, -1, 0, 0]);

// ── C 1440 ──
const desk = (items: readonly LbItem[], key: string, extra: Record<string, unknown> = {}) => renderToStaticMarkup(h(Lightbox as never, { items, openKey: key, onOpen: noop, ...extra } as never));
const d = desk(set, SET_IDS[0]);
const dOrig = desk(set, SET_IDS[0], { originalOpen: true });
const topOf = (x: string) => between(x, '<div class="lb-top"', '<div class="lb-mid"');
const panelOf = (x: string) => between(x, '<aside class="lb-panel"', "</aside>");
const stageOf = (x: string) => between(x, '<div class="lb-media', "</div>");
const SEG = (cutOn: boolean) =>
  `<div class="lb-seg" role="radiogroup" aria-label="Show" data-ref-show=""><button type="button" role="radio" aria-checked="${cutOn}" data-show="cut">No background</button><button type="button" role="radio" aria-checked="${!cutOn}" data-show="original">Original</button></div>`;
check("C 1440 the stage opens on the no-background copy, standing on the floor on --m-tile (.lb-media.cut — the copy whole, never a thumb)", [
  stageOf(d), count(d, 'class="lb-media"'),
], [`<div class="lb-media cut" style="height:min(620px, 100%);aspect-ratio:0.75"><div class="lb-zoom"><div class="lb-zoom-in">${lit(copyOf(1), "lb-img")}`, 0]); // LS1 REPIN
check("C 1440 Original: the file as it came, contained on #000 as every picture (.lb-media, no .cut); the switch says so", [stageOf(dOrig), count(topOf(dOrig), SEG(false))], [
  `<div class="lb-media" style="height:min(620px, 100%);aspect-ratio:0.75"><div class="lb-zoom"><div class="lb-zoom-in">${lit(orig(1), "lb-img")}`, 1, // LS1 REPIN
]);
// MI1 REPIN (2026-12-14): the top bar's mono id is the asset's uuid (the row that stores it — one id per picture, every
// page); "01 · Face front" stays the panel card's words
check("C 1440 the top bar: the asset's uuid (mono .id, MI1), \"Ember · 1 / 7\", the spacer, the switch No background · Original (radiogroup \"Show\", the copy on), then the keys \"← → · i · esc\"", [
  topOf(d).startsWith(`<div class="lb-top"><span class="id" title="${SET_IDS[0]}" data-media-id="${SET_IDS[0]}">${SET_IDS[0]}</span><span class="meta">Ember · 1 / 7</span><span class="sp"></span>`),
  between(topOf(d), '<span class="sp"></span>', '<button type="button" class="lb-btn').replace('<span class="sp"></span>', ""),
], [true, `${SEG(true)}<span class="keys">← → · i · esc</span>`]);
check("C 1440 the top bar's buttons, CHANGES §7's titles: Details (\"Details · i\"), Download original, Close (\"Close · esc\")", all(topOf(d), /<button type="button" class="lb-btn[^"]*" title="([^"]*)" aria-label="([^"]*)"/g), [
  ["Details · i", "Details"], ["Download original", "Download original"], ["Close · esc", "Close"],
]);
check("C 1440 the dialog: named by its id (MI1 REPIN: the asset's uuid, was \"{nn} · {name}\"), modal, focusable (tabindex -1, for the focus — F)", count(d, `<div class="lb-root panel" role="dialog" aria-modal="true" aria-label="${SET_IDS[0]}" tabindex="-1" data-lightbox="true">`), 1);
{
  const strip = between(d, '<div class="lb-strip-in"', '</div></div></div>');
  check("C 1440 the strip: all seven (← →), whole on the floor (.ref), the current ringed (.on), the extras on --m-sel (.x); each the copy's 200 px preview (the original's when there is no copy)", [
    all(strip, /<button type="button" class="(lb-th[^"]*)"/g), all(strip, /<img src="([^"]*)"/g),
  ], [
    ["lb-th on ref", "lb-th ref", "lb-th ref", "lb-th ref", "lb-th ref", "lb-th ref x", "lb-th ref x"],
    [copyOf(1), copyOf(2), orig(6), copyOf(8), copyOf(14), X1.nobg_url as string, X2.url].map((u) => thumbUrl(u, 200)),
  ]);
}
{
  const p = panelOf(d);
  check("C 1440 the panel's row: the copy's 64 px preview standing whole (.th.fit), \"Ember · 01\" over \"Face front\"; Info Slot · Size · File · Added; no Kind, no Use, nothing Made from", [
    count(p, `<div class="cur"><img src="${thumbUrl(copyOf(1), 64)}" alt="" class="th fit"`), count(p, '<div class="tx"><span class="a">Ember · 01</span><span class="b">Face front</span></div>'),
    all(p, /<div class="kv"><span class="l">([^<]*)<\/span>/g), count(p, '<span class="l">Kind</span>') + count(p, '<span class="l">Use</span>'), count(p, LB_COPY.madeFrom),
    count(p, '<span class="l">Slot</span><span class="v" title="01 · Face front">01 · Face front</span>'),
  ], [1, 1, ["Slot", "Size", "File", "Added"], 0, 0, 1]);
  const at = (s: string) => p.indexOf(s);
  check("C 1440 the panel's foot: the note (§7); Download original + JPG; Download no background + PNG (outline); Open original (the original, a new tab); Copy id — in that order", [
    count(p, `<span class="note">${SLOT_COPY.note}</span>`), /<button type="button" class="dl"><svg[\s\S]*?<\/svg>Download original<span class="m">JPG<\/span><\/button>/.test(p),
    /<button type="button" class="dl ol" data-download-cut=""><svg[\s\S]*?<\/svg>Download no background<span class="m">PNG<\/span><\/button>/.test(p),
    count(p, `<a class="row" href="${orig(1)}" target="_blank" rel="noopener noreferrer">`), />Copy id<\/button>$/.test(p),
    at(">Download original<") < at(">Download no background<") && at(">Download no background<") < at(">Open original<") && at(">Open original<") < at(">Copy id<"),
  ], [1, true, true, 1, true, true]);
}
{
  const noCopy = desk(set, SET_IDS[2]);
  const noCopyOrig = desk(set, SET_IDS[2], { originalOpen: true });
  check("C 1440 a picture with no copy (06): the original on #000 and no switch (Original asked or not), no Download no background; the rest as any reference", [
    stageOf(noCopy), stageOf(noCopyOrig) === stageOf(noCopy), count(noCopy, "lb-seg"), count(noCopy, "data-download-cut"), count(noCopy, "Download no background"),
    between(topOf(noCopy), '<span class="sp"></span>', "<button"), count(panelOf(noCopy), '<span class="a">Ember · 06</span><span class="b">Bust-up</span>'),
  ], [`<div class="lb-media" style="height:min(620px, 100%);aspect-ratio:0.75"><div class="lb-zoom"><div class="lb-zoom-in">${lit(orig(6), "lb-img")}`, true, 0, 0, 0, /* LS1 REPIN */ '<span class="sp"></span><span class="keys">← → · i · esc</span>', 1]);
}
{
  const ex = desk(set, X1.id);
  check("C 1440 an extra: its asset's uuid in the bar (MI1 REPIN, was \"Tattoo\"), \"Ember · 6 / 7\", its copy on the floor, the switch; the card \"Ember · Extras\" over \"Tattoo\", Label in Slot's place", [
    count(topOf(ex), `<span class="id" title="${X1.id}" data-media-id="${X1.id}">${X1.id}</span><span class="meta">Ember · 6 / 7</span>`), stageOf(ex).includes(`<img src="${displayUrl(X1.nobg_url as string)}"`) /* LS1 REPIN: its copy's screen picture first */ && stageOf(ex).startsWith('<div class="lb-media cut"'), count(topOf(ex), SEG(true)),
    count(panelOf(ex), '<span class="a">Ember · Extras</span><span class="b">Tattoo</span>'), all(panelOf(ex), /<div class="kv"><span class="l">([^<]*)<\/span>/g),
  ], [1, true, 1, 1, ["Label", "Size", "File", "Added"]]);
}
check("C 1440 team mode: Added by last, the name alone (data-who — WD1's row); an individual account: none", [
  />Added<\/span><span class="v" title="11 November">11 November<\/span><\/div><div class="kv" data-who=""><span class="l">Added by<\/span><span class="v" title="Sam">Sam<\/span><\/div><span class="fill">/.test(panelOf(desk(teamSet, SET_IDS[0]))),
  count(d, "data-who"), count(d, "Added by"),
], [true, 0, 0]);
{
  const one = desk(slotLightboxItems(ember([slotted(1)]), names, {}, undefined, NOW), slotted(1).id);
  check("C 1440 her only picture: \"Ember\" alone (no count), the keys \"i · esc\", no arrows, no strip; the switch still there", [
    count(one, '<span class="meta">Ember</span>'), count(one, '<span class="keys">i · esc</span>'), count(one, "lb-arrow"), count(one, "lb-strip"), count(one, SEG(true)),
  ], [1, 1, 0, 0, 1]);
}

// ── D 390 ──
const ph = (items: readonly LbItem[], index: number, extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(h(PhoneLightbox as never, { items, index, onOpen: noop, onOriginal: noop, ...extra } as never));
const p0 = ph(set, 0);
const pOpen = ph(set, 0, { infoOpen: true });
const pTop = (x: string) => between(x, '<div class="plb-top">', '<div class="plb-');
const sheetOf = (x: string) => between(x, '<div class="plb-sheet', "</section>");
const acts = (x: string) => all(sheetOf(x), /<button type="button" class="(act[^"]*)" data-act="([^"]*)"[^>]*>([^<]*)<\/button>/g);
check("D 390 the top bar: Close at left · the asset's uuid (MI1 REPIN, was \"01 · Face front\") · \"1 / 7\" · the spacer · (i) at right", [
  all(pTop(p0), /aria-label="([^"]*)"/g), pTop(p0).includes(`<span class="id" title="${SET_IDS[0]}" data-media-id="${SET_IDS[0]}">${SET_IDS[0]}</span><span class="pos">1 / 7</span><span class="sp"></span><button type="button" class="plb-44" aria-label="Details" aria-pressed="false">`),
  pTop(p0).indexOf('aria-label="Close"') < pTop(p0).indexOf('class="id"'),
], [["Close", "Details"], true, true]);
check("D 390 the switch centred in its own row under the bar (before the picture); the dialog focusable", [
  between(p0, '<div class="plb-segrow">', '<div class="plb-media'), p0.indexOf('<div class="plb-segrow">') > p0.indexOf('<div class="plb-top">') && p0.indexOf('<div class="plb-segrow">') < p0.indexOf('<div class="plb-media'),
  count(p0, `<section class="plb-root" role="dialog" aria-modal="true" aria-label="${SET_IDS[0]}" tabindex="-1" data-lightbox="true" data-phone="true">`),
], [`<div class="plb-segrow">${SEG(true)}</div>`, true, 1]);
check("D 390 the picture: a box at its shape — the copy standing on the floor on --m-tile (.plb-box.cut); Original → the original on #000 (.plb-box)", [
  between(p0, '<div class="plb-media', "</div></div>"), between(ph(set, 0, { original: true }), '<div class="plb-media', "</div></div>"), count(ph(set, 0, { original: true }), SEG(false)),
], [
  // LS1 REPIN: the box's first paint = the file's screen picture (the phone's RefStage draws StagePicture too)
  `<div class="plb-media ref"><div class="plb-box cut" style="--ar:0.75">${lit(copyOf(1), "plb-img", "01 · Face front")}`,
  `<div class="plb-media ref"><div class="plb-box" style="--ar:0.75">${lit(orig(1), "plb-img", "01 · Face front")}`, 1,
]);
check("D 390 no copy (06): the original in the box, no switch row; the strip: all seven, whole on the floor, the extras on --m-sel", [
  between(ph(set, 2), '<div class="plb-media', "</div></div>"), count(ph(set, 2), "plb-segrow"), all(p0, /<button type="button" class="(plb-th[^"]*)"/g),
], [
  `<div class="plb-media ref"><div class="plb-box" style="--ar:0.75">${lit(orig(6), "plb-img", "06 · Bust-up")}`, 0, // LS1 REPIN
  ["plb-th on ref", "plb-th ref", "plb-th ref", "plb-th ref", "plb-th ref", "plb-th ref x", "plb-th ref x"],
]);
check("D 390 (i) closed: no sheet; open: (i) lit, the sheet after the strip — the Info rows (Slot · Size · File · Added), a separator, then the actions", [
  count(p0, "data-ref-sheet"), count(pOpen, '<button type="button" class="plb-44 on" aria-label="Details" aria-pressed="true">'), pOpen.indexOf("data-ref-sheet") > pOpen.indexOf('<div class="plb-strip"'),
  all(sheetOf(pOpen), /<div class="kv"><span class="l">([^<]*)<\/span>/g), count(sheetOf(pOpen), '<span class="sep" aria-hidden="true"></span>'),
  sheetOf(pOpen).indexOf('<span class="sep"') > sheetOf(pOpen).lastIndexOf('class="kv"') && sheetOf(pOpen).indexOf('<span class="sep"') < sheetOf(pOpen).indexOf('class="act'),
], [0, 1, true, ["Slot", "Size", "File", "Added"], 1, true]);
check("D 390 the sheet's actions (CHANGES §7, DECISIONS 8): Replace · Move to Extras · Download original · Copy id · Remove picture (red)", acts(pOpen), [
  ["act", "replace", "Replace"], ["act", "move", "Move to Extras"], ["act", "download", "Download original"], ["act", "copy", "Copy id"], ["act bad", "remove", "Remove picture"],
]);
check("D 390 an extra's sheet: Label · Size · File · Added, then Download original · Copy id · Remove picture (no Replace, no Move to Extras); a page with no handlers: Download original · Copy id", [
  all(sheetOf(ph(set, 5, { infoOpen: true })), /<div class="kv"><span class="l">([^<]*)<\/span>/g), acts(ph(set, 5, { infoOpen: true })).map((a) => a[1]), acts(ph(bare, 0, { infoOpen: true })).map((a) => a[1]),
], [["Label", "Size", "File", "Added"], ["download", "copy", "remove"], ["download", "copy"]]);
check("D 390 a HELD picture's sheet (UI3 repair — a Replace going up to that slot, a write in flight): no Replace, no Move to Extras, no Remove picture — Download original · Copy id only (a slot's and an extra's); the rows as ever; the next picture's sheet keeps all five", [
  acts(ph(heldSet, 0, { infoOpen: true })).map((a) => a[1]), acts(ph(heldSet, 5, { infoOpen: true })).map((a) => a[1]),
  all(sheetOf(ph(heldSet, 0, { infoOpen: true })), /<div class="kv"><span class="l">([^<]*)<\/span>/g), acts(ph(heldSet, 1, { infoOpen: true })).map((a) => a[1]),
], [["download", "copy"], ["download", "copy"], ["Slot", "Size", "File", "Added"], ["replace", "move", "download", "copy", "remove"]]);
{
  // UI3 repair: Replace's picker is the lightbox's (the page's handler gets the file — it touches no ref while the set is built)
  const INPUT = '<input type="file" accept="image/*" hidden="" data-ref-replace-input=""/>';
  const plb = readFileSync("src/components/lightbox/PhoneLightbox.tsx", "utf8").replace(/^\s*\/\/.*$/gm, "");
  check("D 390 Replace's picker (UI3 repair): one picture (image/*), hidden, OUTSIDE the sheet (mounted while the picture offers Replace — sheet shut or open — so the chosen file still lands after the sheet closed); none on an extra, a held picture, a page with no handlers, or any other item", [
    count(p0, INPUT), count(pOpen, INPUT), pOpen.indexOf(INPUT) < pOpen.indexOf("data-ref-sheet"), count(ph(set, 5, { infoOpen: true }), "data-ref-replace-input"),
    count(ph(heldSet, 0, { infoOpen: true }), "data-ref-replace-input"), count(ph(bare, 0, { infoOpen: true }), "data-ref-replace-input"),
    count(renderToStaticMarkup(h(PhoneLightbox as never, { items: [plain], index: 0, onOpen: noop, infoOpen: true } as never)), "data-ref-replace-input"),
  ], [1, 1, true, 0, 0, 0, 0]);
  check("D 390 Replace closes the sheet and opens the picker in the same tap (iOS); the file chosen goes to the item's handler (none chosen → nothing)", [
    /const replacePick = \(\) => \{\s*setInfo\(false\);\s*const el = replaceInput\.current;\s*if \(!el\) return;\s*el\.value = "";\s*el\.click\(\);\s*\};/.test(plb),
    /data-act="replace" onClick=\{replacePick\}>/.test(plb), /const file = e\.target\.files\?\.\[0\];\s*e\.target\.value = "";\s*if \(file\) rf\.actions\?\.replace\?\.\(file\);/.test(plb),
  ], [true, true, true]);
}
check("D 390 team mode: Added by in the sheet's rows, the name alone (data-who); the reference sheet is not the outputs' (no name line, no Download button, no Copy id · Open pair)", [
  /<div class="kv" data-who=""><span class="l">Added by<\/span><span class="v">Sam<\/span><\/div><\/div><span class="sep"/.test(sheetOf(ph(teamSet, 0, { infoOpen: true }))),
  count(sheetOf(pOpen), 'class="hd"'), count(sheetOf(pOpen), 'class="dl'), count(sheetOf(pOpen), 'class="two'), count(pOpen, 'class="plb-sheet"'), count(pOpen, 'class="plb-sheet ref"'),
], [true, 0, 0, 0, 0, 1]);

// ── E every other lightbox as it was ──
{
  const items = [plain, { ...plain, key: "out-2#0", id: "fde5/c-002", url: `${S}/outputs/u/r/output_1.png`, thumb: `${S}/outputs/u/r/output_1.png` }];
  const pd = desk(items, "out-1#0");
  check("E 1440 a picture with no reference: the stage as before (.lb-media, the file on #000), no switch, Download \"Download\", Close \"Close · esc\", today's note, its own thumb (.th), the strip's plain thumbs, no Download no background", [
    stageOf(pd), count(pd, "lb-seg"), all(topOf(pd), /<button type="button" class="lb-btn[^"]*" title="([^"]*)" aria-label="([^"]*)"/g), count(pd, `<span class="note">${LB_COPY.note}</span>`),
    count(pd, 'class="th fit"'), all(pd, /<button type="button" class="(lb-th[^"]*)"/g), count(pd, "data-download-cut"), count(pd, '<span class="a">Qwen 2.1 swap</span><span class="b">…</span>') /* MI1 REPIN: the stored id (being read here), never the page's "fde5/c-001" */,
  ], [
    `<div class="lb-media" style="height:min(680px, 100%);aspect-ratio:0.5625"><div class="lb-zoom"><div class="lb-zoom-in">${lit(plain.url, "lb-img")}`, 0, // LS1 REPIN
    [["Details · i", "Details"], ["Download", "Download"], ["Close · esc", "Close · esc"]], 1, 0, ["lb-th on", "lb-th"], 0, 1,
  ]);
  const pp = renderToStaticMarkup(h(PhoneLightbox as never, { items, index: 0, onOpen: noop, infoOpen: true } as never));
  check("E 390 a picture with no reference: no switch row, the picture as before (.plb-media > .plb-img), the outputs' sheet (its name, Download, Copy id · Open workflow), no reference sheet", [
    // LS1 REPIN: the picture in its .plb-lit box, its screen picture first
    count(pp, "plb-segrow"), count(pp, `<div class="plb-media"><div class="plb-lit">${lit(plain.url, "plb-img", "fde5/c-001")}</div></div>`), count(pp, '<div class="plb-sheet"'), count(pp, "data-ref-sheet"),
    count(pp, '<div class="two"><button type="button" class="ol" data-copy="true">Copy id</button>'), all(pp, /<button type="button" class="(plb-th[^"]*)"/g),
  ], [0, 1, 1, 0, 1, ["plb-th on", "plb-th"]]);
}
{
  // UI7's templates open the same lightbox with plain items. TP1 REPIN (2026-11-13): the set is three (was 8) — SLOT_TEMPLATES holds
  // bodies · face-front · faces now; these names carry no size, so each item takes its template's own ratio (never 16:9)
  const tplC: CharacterWithAssets = { ...ember(SLOTS.map((s) => slotted(s.n))), templates: Object.fromEntries(SLOT_TEMPLATES.map((t) => [t.key, `${S}/characters/team/${CID}/templates/${t.key}.jpg`])) };
  const tpl = templateLightboxItems("Ember", templatesFor(tplC));
  const td = desk(tpl, tpl[1].key);
  check("E TP1 REPIN UI7's templates (three, was 8): no reference on any item, so the lightbox draws them as before (no switch, the file on #000, Copy id = its id); each at its template's own ratio", [
    tpl.length, tpl.some((x) => "reference" in x), count(td, "lb-seg"), stageOf(td).startsWith('<div class="lb-media" '), pageIdOf(tpl[1]) === null /* MI1 REPIN: read by its file */, tpl.map((x) => x.ar),
  ], [3, false, 0, true, true, [1.2, 0.77, 0.8]]);
}

// ── F focus and keys (no DOM here: the wiring, by its source) ──
{
  const strip = (s: string) => s.replace(/^\s*\/\/.*$/gm, "");
  const lb = strip(readFileSync("src/components/lightbox/Lightbox.tsx", "utf8"));
  const plb = strip(readFileSync("src/components/lightbox/PhoneLightbox.tsx", "utf8"));
  check("F the roots take the focus: the desktop's and the phone's (tabIndex −1, the one ref — Lightbox hands it to PhoneLightbox)", [
    /<div ref=\{setRoot\} className=\{`lb-root[^\n]*role="dialog" aria-modal="true" aria-label=\{lid\.id \?\? item\.id\} tabIndex=\{-1\} data-lightbox/.test(lb),
    /<section ref=\{rootRef\} className="plb-root" role="dialog" aria-modal="true" aria-label=\{lid\.id \?\? item\.id\} tabIndex=\{-1\} data-lightbox data-phone>/.test(plb), /rootRef=\{setRoot\}/.test(lb),
  ], [true, true, true]);
  check("F on open: the opener remembered (what had the focus outside the dialog), the focus moved into the dialog (again after a desktop ↔ phone switch); on close: back to the opener when it is still there and nothing else took it", [
    /if \(at instanceof HTMLElement && at !== document\.body && !at\.closest\("\[data-lightbox\]"\)\) openerRef\.current = at;/.test(lb),
    /if \(root && !root\.contains\(document\.activeElement\)\) root\.focus\(\{ preventScroll: true \}\);\s*\}, \[drawn, phone\]\);/.test(lb),
    /if \(back\?\.isConnected && \(!at \|\| at === document\.body\)\) back\.focus\(\{ preventScroll: true \}\);\s*\}, \[drawn\]\);/.test(lb),
  ], [true, true, true]);
  // CR1 REPIN (2026-12-12): no Copy sheet in the Lightbox any more — nothing of it to reset
  check("F open = an item DRAWN, not openKey alone (UI3 repair: a removed picture leaves the set while the page's key still names it — nothing drawn, and the next open starts fresh: Side by side, Raw, Original reset, Details shown; the focus goes back)", [
    /const drawn = !!item;/.test(lb), /const \[wasOpen, setWasOpen\] = useState\(drawn\);/.test(lb),
    // SB1 REPIN (2026-12-03): Side by side resets to null = "nothing asked yet" (the item's pair decides — compareOnOf)
    // LD1 REPIN (2026-12-17, Adam): Details too — the panel shows again on the next open (setPanel(!compare))
    /if \(drawn !== wasOpen\) \{\s*setWasOpen\(drawn\);\s*if \(!drawn\) \{\s*setCompareWanted\(null\);\s*setRawWanted\(false\);\s*setOrigWanted\(false\);\s*setPanel\(!compare\);\s*\}\s*\}/.test(lb),
    /\(openKey !== null\) !== wasOpen/.test(lb), desk(set, "5a000000-0000-4000-8000-0000000000ff"), desk(set, "5a000000-0000-4000-8000-0000000000ff", { originalOpen: true }),
  ], [true, true, true, false, "", ""]);
  check("F Tab stays inside (tabWrapOf over the dialog's drawn stops, from a field too — before the fields' own return), not while a window is over it", [
    /if \(e\.key === "Tab" && root && !e\.metaKey && !e\.ctrlKey && !e\.altKey && !document\.querySelector\(OVER_LIGHTBOX\)\) \{/.test(lb), /const k = tabWrapOf\(stops\.length, /.test(lb),
    lb.indexOf('if (e.key === "Tab"') < lb.indexOf("if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;"), /\.filter\(\(el\) => el\.getClientRects\(\)\.length > 0\)/.test(lb),
  ], [true, true, true, true]);
  check("F Enter and Space on the stage (the dialog, the picture — or aimed behind it) are the lightbox's; its own controls keep theirs; a video's Space still plays / pauses", [
    /const onControl = !!ctl && !!root && root\.contains\(ctl\);/.test(lb), /\} else if \(e\.key === "Enter" && !onControl\) \{\s*own\(\);/.test(lb),
    /if \(v\.paused\) void v\.play\(\)\.catch\(\(\) => \{\}\);\s*else v\.pause\(\);\s*\} else if \(!onControl\) \{\s*own\(\);/.test(lb),
  ], [true, true, true]);
  check("F a window over the lightbox owns its keys — the Library, a menu, the Save picker and (UI3: the phone's Remove picture asks through it) the confirm dialog", [
    lb.includes('const OVER_LIGHTBOX = "[data-library-host] > *, .cs-menu, [data-save-picker], .rs-modal-ov";'), /if \(document\.querySelector\(OVER_LIGHTBOX\)\) return;/.test(lb),
  ], [true, true]);
  // MI1 REPIN: Copy id copies the stored id through useLightboxId (mediaIdStore.ts — media-ids:golden C2)
  check("F Copy id copies the stored id (desktop and phone); a sheet action closes the sheet, then runs the page's handler", [
    /lid\.copy\(e\.currentTarget\)/.test(lb), /lid\.copy\(e\.currentTarget\)/.test(plb), /const act = \(run: \(\) => void\) => \(\) => \{\s*setInfo\(false\);\s*run\(\);/.test(plb),
  ], [true, true, true]);
}

// ── G the CSS and the words ──
{
  const css = readFileSync("src/components/lightbox/lightbox.css", "utf8");
  const ui3 = css.slice(css.indexOf("/* UI3 (2026-11-11"));
  check("G the CSS (after every older rule): the dialog's own focus draws nothing; the copy on --m-tile with the hairline, the picture at top 5 %, bottom-aligned, on no black; Original keeps .lb-media's #000", [
    ui3.length > 0, ui3.includes(".lb-root:focus,.plb-root:focus{outline:none}"), ui3.includes(".lb-media.cut{background:var(--m-tile);box-shadow:inset 0 0 0 1px var(--m-edge)}"),
    ui3.includes(".lb-media.cut .lb-img{top:5%;height:95%;object-position:50% 100%;background:transparent}"), css.includes(".lb-media{position:relative;flex:none;max-width:calc(100% - 112px);border-radius:6px;overflow:hidden;background:#000;box-shadow:var(--m-shadow)}"),
  ], [true, true, true, true, true]);
  check("G the strip and the panel's thumb stand whole on the floor; an extra's thumb on --m-sel", [
    ui3.includes(".lb-th.ref>img,.plb-th.ref>img{top:6%;height:94%;object-fit:contain;object-position:50% 100%}"), ui3.includes(".lb-th.x,.plb-th.x{background:var(--m-sel)}"), ui3.includes(".lb-panel .th.fit{object-fit:contain;object-position:50% 100%}"),
  ], [true, true, true]);
  check("G the switch (the References head's control): 2 px on --m-sel, radius 6; 24 high, 12.5 / 500 --m-mute; the one shown on --m-glass-3 in ink 600 with the small shadow; the phone's row centred, 32 high, 13.5, a 44 px target", [
    ui3.includes(".lb-seg{display:flex;align-self:center;flex:none;padding:2px;border-radius:6px;background:var(--m-sel)}"),
    /\.lb-seg button\{height:24px;min-width:44px;padding:0 10px;[^}]*color:var\(--m-mute\);font-size:12\.5px;font-weight:500;/.test(ui3),
    ui3.includes('.lb-seg button[aria-checked="true"]{background:var(--m-glass-3);color:var(--m-ink);font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.15)}'),
    ui3.includes(".plb-segrow{flex:none;display:flex;justify-content:center;padding:10px 0 2px}"), ui3.includes(".plb-segrow .lb-seg button{position:relative;height:32px;padding:0 12px;font-size:13.5px}"),
    /\.plb-segrow \.lb-seg button::before\{[^}]*height:44px/.test(ui3),
  ], [true, true, true, true, true, true]);
  check("G the phone: the box keeps the picture's shape in the media area (container units), #000 for Original, the copy on --m-tile at top 5 %; the sheet's rows 32 / 14, the separator, the 44 px actions, Remove picture in --m-red", [
    ui3.includes(".plb-media.ref{container-type:size}"), ui3.includes("width:min(100cqw,calc(100cqh * var(--ar)));aspect-ratio:var(--ar);"), /\.plb-box\{[^}]*background:#000\}/.test(ui3),
    ui3.includes(".plb-box.cut{background:var(--m-tile);box-shadow:inset 0 0 0 1px var(--m-edge)}"), ui3.includes(".plb-box.cut .plb-img{top:5%;height:95%;object-position:50% 100%}"),
    ui3.includes(".plb-sheet.ref .kv{min-height:32px;padding:0 8px;box-shadow:none}"), ui3.includes(".plb-sheet.ref .sep{height:1px;flex:none;margin:8px;background:var(--m-edge)}"),
    /\.plb-root \.plb-sheet \.act\{height:44px;[^}]*font-size:15px;/.test(ui3), ui3.includes(".plb-root .plb-sheet .act.bad{color:var(--m-red)}"),
  ], [true, true, true, true, true, true, true, true, true]);
  const code = ["src/components/lightbox/Lightbox.tsx", "src/components/lightbox/PhoneLightbox.tsx", "src/components/lightbox/RefSwitch.tsx", "src/components/characters/slotLightbox.ts"]
    .map((f) => readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, ""))
    .join("\n");
  check("G the reference words come from SLOT_COPY (slotsModel.ts), never written out in the lightbox or the builder", [
    ["No background", "Original", "Download no background", "Move to Extras", "Remove picture", "Replace", "Added by", "11 November", "The download is the original file"].filter((w) => code.includes(`"${w}"`) || code.includes(`>${w}<`)),
    [SLOT_COPY.show, SLOT_COPY.noBackground, SLOT_COPY.original, SLOT_COPY.downloadNoBackground, SLOT_COPY.noBackgroundFormat, SLOT_COPY.replace, SLOT_COPY.moveToExtras, SLOT_COPY.downloadOriginal, SLOT_COPY.copyId, SLOT_COPY.removePicture],
  ], [[], ["Show", "No background", "Original", "Download no background", "PNG", "Replace", "Move to Extras", "Download original", "Copy id", "Remove picture"]]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
