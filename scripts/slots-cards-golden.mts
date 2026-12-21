// UI4 golden (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI4-cards-avatar.md; DECISIONS.md 6 and 12; the
// handoff's CHANGES §8–§10): the Characters card, her avatar, the New character dialog. Offline, no DOM: the parts are rendered
// with renderToStaticMarkup, the wiring is read from the source. What it pins:
//   A  characterAvatar (src/lib/characters.ts) — THE rule: slot 01's ORIGINAL (never the no-background copy), else her
//      thumbnail (avatar_url), else null; an unslotted ★ face is no avatar; another slot never is; no assets read = avatar_url
//   B  the card (Characters.tsx Card), desktop and phone: the chips "Set · {n} of 18" (title "References: {n} of 18") /
//      "No set" (off, "References: none of the 18 yet"), "360°" ("She has 360° videos") only with her 360° videos (VID4 2026-12-13 —
//      was "Turn" / "She has a turn" with an image turn, no longer drawn), then Voice as before —
//      no Face / Body / Sheet chip; the picture = 01's original at the 400 thumb (lazy), else the 01 figure (.ch-avf .ch-fig
//      f01, no img), a man the tile alone; the meta line under it unchanged
//   C  CharacterPic at the header's 200 and the switcher's 64: the picture or the figure, a man nothing; the page draws it in
//      both places (the smallest edit) and its meta line reads pageMeta ("Not used yet" for a new character)
//   D  the New character dialog: the line "A face is all it needs. Body and expressions are optional." is gone; New character,
//      "Name, e.g. Anna", Woman · Man, Cancel, Create stay
//   E  the CSS: the header's and the switcher's crop 50% 30%, the card's 50% 25%, the tile under each, the figure at 14 % / 10 %
//   F  (the review's repair → INT1 REPIN, 2026-11-11) the settings sheet has no Thumbnail row at all (with 01 as her avatar a
//      picked thumbnail showed nowhere — BRIEF-INT1-integration.md §2): no field, no picker, no words, whoever she is; was "the
//      row only while 01 is empty" with its hint and "Remove the thumbnail"
//   H  (INT1) the ambient: her avatar, else her first picture on the page (slotsModel.ambientPicture — CHANGES §8: off only for a
//      character with no pictures); her page and the list use it
//   I  (INT1) ⌘K's avatar (search/SearchViews.tsx + search.css — CHANGES §8 "Her avatar (header, switcher, search) … cropped
//      50% 30%. With no 01, the 01 figure on --m-tile"): the picture at the 200 thumb, cropped 50% 30%; a lead with `figure` and
//      no picture → the 01 figure (its two masks, top 14 %); none → the empty tile; desktop and phone
//   G  (the review's repair) the server's one slot-01 read (src/lib/characterAvatarServer.ts slotFaces + avatarOf), used by ⌘K
//      (search/server.ts): its query, its chunks, a failed read = no faces
//                                                                       npx tsx scripts/slots-cards-golden.mts   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as CharactersMod from "@/components/characters/Characters";
import { BRAND } from "@/lib/brand";
import { characterAvatar, emptyAssets, type CharacterAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { thumbUrl } from "@/lib/thumb";
import type { AgencyVoice } from "@/lib/trending/agencyVoices";
import type { WanGender } from "@/lib/wan/types";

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

// a named export of a "use client" module (tsx may hand it on the namespace or under `default`)
const named = <T,>(m: unknown, k: string): T => {
  const o = m as Record<string, unknown>;
  return (o[k] ?? (o.default as Record<string, unknown> | undefined)?.[k]) as T;
};
const Card = named<typeof CharactersMod.Card>(CharactersMod, "Card");
const CharacterPic = named<typeof CharactersMod.CharacterPic>(CharactersMod, "CharacterPic");
const NewCharacterDialog = named<typeof CharactersMod.NewCharacterDialog>(CharactersMod, "NewCharacterDialog");

const ST = BRAND.storageUrl.replace(/\/+$/, "");
const REFS = `${ST}/characters/u/isa/refs`;
let n = 0;
const asset = (role: CharacterRole, over: Partial<CharacterAsset> = {}): CharacterAsset => ({
  id: `a${++n}`,
  character_id: "isa",
  role,
  url: `${REFS}/${role}-${n}.jpg`,
  name: `${role}-${n}.jpg`,
  width: 768,
  height: 1024,
  is_default: false,
  sort: n,
  created_at: "2026-11-11T10:00:00Z",
  for_use: "any",
  label: null,
  ...over,
});
/** a slotted picture as SL1 stores it (M1): 01 = the face ★, 08 = the body ★, the rest extras labelled with the slot's name */
const inSlot = (slot: number, over: Partial<CharacterAsset> = {}): CharacterAsset =>
  asset(slot === 1 ? "face" : slot === 8 ? "body" : "extra", { slot, is_default: slot === 1 || slot === 8, url: `${REFS}/${String(slot).padStart(2, "0")}.jpg`, nobg_url: `${REFS}/${String(slot).padStart(2, "0")}-nobg.png`, ...over });
const character = (name: string, assets: CharacterAsset[], over: Partial<CharacterWithAssets> = {}): CharacterWithAssets => {
  const grouped = emptyAssets();
  for (const a of assets) grouped[a.role].push(a);
  return {
    id: `id-${name.toLowerCase()}`,
    user_id: "u",
    name,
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
    ...over,
  };
};
const THUMB = `${ST}/characters/u/isa/thumb.jpg`;
// VID4 REPIN: her turn carries a 360° video (the chip is the videos' now)
const TURN = { base: `${ST}/characters/u/isa/turn/r1`, frames: 60, width: 390, height: 1244, videos: [{ url: `${ST}/characters/u/isa/turn-videos/body-360-ef567890.mp4`, label: "Full body 360°" }] };
// Isa: nine slots (01–09) with their copies, an extra, a thumbnail, her turn, an agency name with a voice
const isa = character("Isa", [...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((s) => inSlot(s)), asset("extra", { label: "Tattoo" })], { avatar_url: THUMB, turn: TURN, agency_names: ["Isa"] });
// Valentine before her set goes in: today's ★ face and body with no slot, no thumbnail
const valentine = character("Valentine", [asset("face", { is_default: true }), asset("body", { is_default: true })]);
// a new character (nothing yet), and a man with nothing
const fresh = character("Mia", []);
const man = character("Leo", [], { gender: "man" });
const VOICES: AgencyVoice[] = [
  { model: "Isa", market: "US", voice_id: "vIsa", voice_name: "Isa", tags: [], note: null, sample_url: `${ST}/voiceovers/samples/vIsa.mp3`, updated_at: "2026-11-01T09:12:00.000Z" },
];

// ── A · characterAvatar ──
check("A the avatar: slot 01's ORIGINAL (not its no-background copy, not the thumbnail she also has)", characterAvatar(isa), `${REFS}/01.jpg`);
check("A no 01: the thumbnail; no 01 and no thumbnail: null — an unslotted ★ face is no avatar (Valentine before her set)", [
  characterAvatar({ ...valentine, avatar_url: THUMB }), characterAvatar(valentine), characterAvatar(fresh),
], [THUMB, null, null]);
check("A another slot is never the avatar (02 only → the thumbnail / null); a 01 in another kind's list is still found", [
  characterAvatar(character("Ana", [inSlot(2)], { avatar_url: THUMB })), characterAvatar(character("Ana", [inSlot(2)])),
  characterAvatar(character("Ana", [inSlot(1, { role: "extra", is_default: false })])),
], [THUMB, null, `${REFS}/01.jpg`]);
check("A no assets read (a caller's partial row — the Feed's { avatar_url, assets: {} }): the thumbnail, or null", [
  characterAvatar({ avatar_url: THUMB, assets: {} as CharacterWithAssets["assets"] }), characterAvatar({ avatar_url: null, assets: undefined as unknown as CharacterWithAssets["assets"] }),
  characterAvatar({ avatar_url: THUMB, assets: { ...emptyAssets(), face: [asset("face", { slot: 0 }), asset("face", { slot: 19 })] } }),
], [THUMB, null, THUMB]);

// ── B · the card ──
const card = (c: CharacterWithAssets, phone = false, voices: readonly AgencyVoice[] = []) =>
  renderToStaticMarkup(h(Card, { c, videos: 12, last: "Last used today", voices, phone }));
const chipsOf = (html: string) => [...html.matchAll(/<span class="(chip(?: off)?)"(?: title="([^"]*)")?>([^<]*)<\/span>/g)].map((m) => [m[3], m[1] === "chip", m[2] ?? null]);
const isaCard = card(isa, false, VOICES);
check("B VID4 REPIN Isa's chips: Set · 9 of 18 (its title), 360° (its title — was Turn), then Voice as before (no title) — no Face / Body / Sheet; a turn without videos: no chip", [chipsOf(isaCard), chipsOf(card({ ...isa, turn: { ...TURN, videos: [] } } as CharacterWithAssets, false, VOICES)).map((c) => c[0])], [
  [["Set · 9 of 18", true, "References: 9 of 18"], ["360°", true, "She has 360° videos"], ["Voice", true, null]],
  ["Set · 9 of 18", "Voice"],
]);
check("B Valentine (no slot, today's ★ face and body): No set (off, its title), no 360°, No voice", chipsOf(card(valentine)), [
  ["No set", false, "References: none of the 18 yet"], ["No voice", false, null],
]);
check("B no Face · n / Body · n / Sheet · n / No face / No body / No sheet on any card", [isaCard, card(valentine), card(fresh), card(man)].map((x) => /Face ·|Body ·|Sheet ·|No face|No body|No sheet/.test(x)), [false, false, false, false]);
// COVERS REPIN (2026-12-13): the card's picture carries the 1200 variant as a srcset (a 2× screen gets it, not the 400 enlarged)
const srcset = (u: string) => `srcSet="${thumbUrl(u, 400)} 400w, ${thumbUrl(u, 1200)} 1200w" sizes="(max-width: 700px) 50vw, 20vw"`;
check("B the picture: 01's original at the 400 thumb + the 1200 in a srcset, lazy, no figure; the thumb is the storage transform", [
  count(isaCard, `<span class="pic"><img src="${thumbUrl(`${REFS}/01.jpg`, 400)}" ${srcset(`${REFS}/01.jpg`)} alt="" loading="lazy"/></span>`), count(isaCard, "ch-avf"), count(isaCard, "-nobg.png"),
  thumbUrl(`${REFS}/01.jpg`, 400),
], [1, 0, 0, `${ST}/cdn-cgi/image/width=400,quality=78,format=auto/characters/u/isa/refs/01.jpg`]);
// COVERS (2026-12-13, characterCover.ts): settings.card_cover → the card shows it (centred, on the covers' background); her 01 is not shown there
const COVER = `${ST}/characters/u/isa/cover/card-1.jpg`;
const covered = card({ ...isa, settings: { card_cover: COVER } });
check("B a card cover: shown instead of 01 (400 + 1200 srcset), centred, the box on the covers' background; a blank one = 01 as before", [
  count(covered, `<span class="pic" style="background:#e4e4e6"><img src="${thumbUrl(COVER, 400)}" ${srcset(COVER)} alt="" loading="lazy" style="object-position:50% 50%"/></span>`),
  count(covered, "refs/01.jpg"), count(card({ ...isa, settings: { card_cover: " " } }), `<img src="${thumbUrl(`${REFS}/01.jpg`, 400)}"`),
], [1, 0, 1]);
check("B no 01, no thumbnail (Valentine, a new character): the 01 figure on the tile, no img; a man: the tile alone", [
  count(card(valentine), '<span class="pic"><span class="ch-avf" aria-hidden="true"><span class="ch-fig f01"><i></i><b></b></span></span></span>'), count(card(valentine), "<img"),
  count(card(fresh), '<span class="ch-fig f01">'), card(man).includes('<span class="pic"></span>'), count(card(man), "ch-fig"),
], [1, 0, 1, true, 0]);
check("B no 01 but a thumbnail: the thumbnail (DECISIONS 6), no figure", [count(card({ ...valentine, avatar_url: THUMB }), `<img src="${thumbUrl(THUMB, 400)}"`), count(card({ ...valentine, avatar_url: THUMB }), "ch-avf")], [1, 0]);
check("B the rest of the card as built: the link, the name + count line, the last line", [
  isaCard.startsWith('<a class="ch-card" data-id="id-isa" title="Isa" href="/characters/id-isa">'), count(isaCard, '<span class="nameline"><span class="name">Isa</span><span class="n tnum">12 videos</span></span>'),
  count(isaCard, '<span class="last">Last used today</span>'),
], [true, 1, 1]);
const isaPhone = card(isa, true, VOICES);
check("B the phone card: the same picture and chips; the name and count on their own lines", [
  chipsOf(isaPhone), count(isaPhone, `<span class="pic"><img src="${thumbUrl(`${REFS}/01.jpg`, 400)}"`), count(isaPhone, '<span class="body"><span class="pname"><span class="name">Isa</span></span><span class="n tnum">12 videos</span>'),
  count(card(valentine, true), '<span class="ch-fig f01">'), count(isaPhone, "nameline"),
], [chipsOf(isaCard), 1, 1, 1, 0]);

// MK1 (2026-12-21): her market's flag right after her name (desktop: before the count; phone: on the name's line)
const french = card({ ...isa, settings: { market: "fr" } });
const frenchPhone = card({ ...isa, settings: { market: "fr" } }, true);
check("B MK1 her market: the flag after her name (France), none without a market or with an unknown one", [
  count(french, '<span class="name">Isa</span><svg width="16.5" height="11" viewBox="0 0 30 20" role="img" aria-label="France" class="flag"'),
  count(french, '<title>France</title>'), count(frenchPhone, '<span class="name">Isa</span><svg width="18" height="12" viewBox="0 0 30 20" role="img" aria-label="France" class="flag"'),
  count(isaCard, 'class="flag"'), count(card({ ...isa, settings: { market: "xx" } as never }), 'class="flag"'),
], [1, 1, 1, 0, 0]);

// ── C · CharacterPic (her header, the switcher) and the page's wiring ──
// React 19's server render hoists a <link rel="preload" as="image"> before a non-lazy <img> (its resource hint, not our
// markup — the old header img got the same): dropped here
const pic = (src: string | null, gender: WanGender, px: 64 | 200 | 400) =>
  renderToStaticMarkup(h(CharacterPic, { src, gender, px })).replace(/<link rel="preload" as="image" href="[^"]*"\/>/g, "");
check("C the header's 200 and the switcher's 64: the picture (no lazy); none: the 01 figure; a man: nothing", [
  pic(characterAvatar(isa), "woman", 200), pic(characterAvatar(isa), "woman", 64), pic(null, "woman", 200), pic(null, "man", 64),
], [
  `<img src="${thumbUrl(`${REFS}/01.jpg`, 200)}" alt=""/>`, `<img src="${thumbUrl(`${REFS}/01.jpg`, 64)}" alt=""/>`,
  '<span class="ch-avf" aria-hidden="true"><span class="ch-fig f01"><i></i><b></b></span></span>', "",
]);
const page = readFileSync("src/components/characters/CharacterPage.tsx", "utf8");
const list = readFileSync("src/components/characters/Characters.tsx", "utf8");
// INT1 REPIN (2026-11-11 — CHANGES §8, the UI4 review's nit): the ambient is ambientPicture(c) — her avatar, else her first picture
// (was useAmbient over the avatar alone: a character with 02–18 or extras but no 01 and no thumbnail had none); H pins the rule
check("C the page draws CharacterPic in the header (200, her gender) and in each switcher row (64, that character's gender); thumbFallback lives in CharacterPic; INT1 REPIN: the ambient blurs ambientPicture(c)", [
  /<span className="av">\s*<CharacterPic src=\{avatar\} gender=\{c\.gender\} px=\{200\} \/>\s*<\/span>/.test(page), /const av = characterAvatar\(x\);[\s\S]*?<span className="av">\s*<CharacterPic src=\{av\} gender=\{x\.gender\} px=\{64\} \/>\s*<\/span>/.test(page),
  /import \{ CharacterPic \} from "\.\/Characters";/.test(page), /thumbFallback/.test(page), /const avatar = c \? characterAvatar\(c\) : null;/.test(page),
  /const ambient = c \? ambientPicture\(c\) : null;\s*useAmbient\(ambient \? thumbUrl\(ambient, 400\) : null\);/.test(page),
], [true, true, true, false, true, true]);
check("C the page's meta line (desktop and phone) is pageMeta — a new character reads \"Not used yet\" — and no oneMeta is left there", [
  (page.match(/\{st \? pageMeta\(st\.videos, st\.last, now\) : ""\}/g) ?? []).length, /oneMeta/.test(page),
], [2, false]);
// INT1 REPIN: the list's ambient is the first character's ambientPicture (was her characterAvatar alone)
check("C the list: the card's chips are setChips(c, voices), its picture CharacterPic at 400 lazy (COVERS REPIN: her card cover first, the srcset sizes); refChips not used here; INT1 REPIN: the ambient = the first character's ambientPicture", [
  /setChips\(c, voices\)\.map\(\(r\) => \(\s*<span key=\{r\.label\} className=\{r\.ok \? "chip" : "chip off"\} title=\{r\.title\}>/.test(list), /<CharacterPic src=\{cover \?\? characterAvatar\(c\)\} gender=\{c\.gender\} px=\{400\} sizes=\{CARD_SIZES\} cover=\{!!cover\} lazy \/>/.test(list),
  /refChips/.test(list.replace(/^\s*\/\/.*$/gm, "")), /const first = list\?\.\[0\] \? ambientPicture\(list\[0\]\) : null;\s*useAmbient\(first \? thumbUrl\(first, 400\) : null\);/.test(list),
], [true, true, false, true]);
const lib = readFileSync("src/lib/characters.ts", "utf8");
check("C characterAvatar reads the slot through slotOfAsset (FACE_SLOT), then avatar_url — one place", [
  /export function characterAvatar\(c: Pick<CharacterWithAssets, "assets" \| "avatar_url">\): string \| null \{\s*return allAssetsOf\(c\)\.find\(\(a\) => slotOfAsset\(a\) === FACE_SLOT\)\?\.url \?\? c\.avatar_url \?\? null;\s*\}/.test(lib),
], [true]);

// ── D · the New character dialog ──
const dlg = renderToStaticMarkup(h(NewCharacterDialog, { onClose: () => {}, onCreated: () => {} }));
check("D the dialog: the line is gone; New character, the name field, Woman · Man, Cancel, Create stay", [
  /A face is all it needs|Body and expressions are optional/.test(dlg), count(dlg, '<span class="s">'), count(dlg, '<span class="t">New character</span>'), count(dlg, 'placeholder="Name, e.g. Anna"'),
  [...dlg.matchAll(/role="radio" aria-checked="(true|false)"[^>]*>([^<]+)</g)].map((m) => `${m[2]}${m[1] === "true" ? "*" : ""}`), count(dlg, ">Cancel</button>"), count(dlg, ">Create</button>"),
  count(dlg, 'role="dialog" aria-modal="true" aria-label="New character"'),
], [false, 0, 1, 1, ["Woman*", "Man"], 1, 1, 1]);
check("D the source: no such line anywhere in Characters.tsx's markup", /A face is all it needs/.test(list.replace(/^\s*\/\/.*$/gm, "")), false);

// ── E · the CSS ──
const css = readFileSync("src/components/characters/characters.css", "utf8");
check("E the crops: the header's and the switcher's avatar 50% 30%, the card's 50% 25% (as built); the tile under each; the figure 14 % / 10 %", [
  css.includes(".ch-who .av img{width:100%;height:100%;object-fit:cover;object-position:50% 30%;display:block}"), css.includes(".ch-swpop .av img{width:100%;height:100%;object-fit:cover;object-position:50% 30%;display:block}"),
  css.includes(".ch-card .pic img{width:100%;height:100%;object-fit:cover;object-position:50% 25%;display:block}"),
  /\.ch-who \.av\{[^}]*background:var\(--m-tile\)/.test(css), /\.ch-swpop \.av\{[^}]*background:var\(--m-tile\)/.test(css), /\.ch-card \.pic\{[^}]*background:var\(--m-tile\)/.test(css),
  css.includes(".ch-avf{position:relative;display:block;width:100%;height:100%}"), css.includes(".ch-avf .ch-fig{top:14%}"), css.includes(".ch-card .ch-avf .ch-fig{top:10%}"),
], [true, true, true, true, true, true, true, true, true]);

// ── F · the settings sheet's Thumbnail — INT1 REPIN (2026-11-11 — BRIEF-INT1-integration.md §2; DECISIONS 6): the row is gone for
//    everyone (with 01 as her avatar a picked thumbnail showed nowhere). RETIRED: "F 01 filled …", "F 01 empty with a thumbnail …",
//    "F 01 empty, no thumbnail …" and "F the words and the gate …" (the row behind slotAssets(c).bySlot[FACE_SLOT], its hint and
//    "Remove the thumbnail"); in their place one check: no row, no picker, no words, whoever she is. The column avatar_url stays in the
//    data (A pins characterAvatar's fallback to it). ──
{
  const SetMod = (await import("@/components/characters/CharacterSettings")) as unknown as Record<string, unknown>;
  const Settings = (typeof SetMod.default === "function" ? SetMod.default : (SetMod.default as Record<string, unknown>).default) as never;
  const SET = named<Record<string, unknown>>(SetMod, "SET_COPY");
  const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
  const router = { push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {}, back: () => {}, forward: () => {} };
  const sheet = (c: CharacterWithAssets) =>
    renderToStaticMarkup(h(AppRouterContext.Provider, { value: router as never }, h(Settings, { c, onSaved: () => {}, onClose: () => {} } as never)));
  const labels = (html: string) => [...html.matchAll(/<span class="l">([^<]+)<\/span>/g)].map((m) => m[1]).slice(0, 4);
  const sheets = [sheet(isa), sheet({ ...valentine, avatar_url: THUMB }), sheet(valentine), sheet(fresh)];
  const setSrc = readFileSync("src/components/characters/CharacterSettings.tsx", "utf8").replace(/^\s*\/\/.*$/gm, "");
  check("F INT1 REPIN no Thumbnail row for anyone — Isa (01 filled, a thumbnail too), Valentine with a thumbnail and without, a new character: Name · Gender · Defaults · Body; no picker, no thumbnail, no initial, no words; SET_COPY without thumbnail / thumbnailHint / thumbnailClear; the source neither uploads nor clears avatar_url", [
    sheets.map(labels), sheets.map((x) => [count(x, 'id="ch-set-avatar"'), count(x, "thumb.jpg"), count(x, "Thumbnail"), count(x, "Remove the thumbnail"), count(x, 'class="none"'), count(x, "thumbrow")]),
    Object.keys(SET).filter((k) => /^thumbnail/.test(k)), /avatar_url|uploadFile|setAvatarFile|thumbShown/.test(setSrc),
  ], [Array(4).fill(["Name", "Gender", "Defaults for her videos", "Body"]), Array(4).fill([0, 0, 0, 0, 0, 0]), [], false]);
}

// ── H · the ambient (INT1, 2026-11-11 — CHANGES §8 "The ambient background stays. On a character with no pictures it is off") ──
{
  const { ambientPicture } = await import("@/components/characters/slotsModel");
  const no01 = character("Ana", [inSlot(4), inSlot(2), asset("extra", { label: "Tattoo" })]);
  const extraOnly = character("Bo", [asset("extra", { label: "Tattoo", url: `${REFS}/tattoo.jpg` })]);
  check("H ambientPicture: her avatar (01's original — not its copy; no 01: the thumbnail), else her first picture on the page (the lowest slot's ORIGINAL, then her first extra); no picture (an unslotted ★ face counts for nothing) → null", [
    ambientPicture(isa), ambientPicture({ ...no01, avatar_url: THUMB }), ambientPicture(no01), ambientPicture(extraOnly), ambientPicture(valentine), ambientPicture(fresh),
  ], [`${REFS}/01.jpg`, THUMB, `${REFS}/02.jpg`, `${REFS}/tattoo.jpg`, null, null]);
}

// ── G · the server's reads (the review's repair): ⌘K's characters use ONE slot-01 read ──
{
  const { slotFaces, avatarOf } = await import("@/lib/characterAvatarServer");
  const helper = readFileSync("src/lib/characterAvatarServer.ts", "utf8");
  const searchSrc = readFileSync("src/lib/search/server.ts", "utf8");
  check("G the one read: character_assets by user and slot 01 (FACE_SLOT), 100 ids a read; search uses it, has no own read", [
    /\.from\("character_assets"\)\s*\.select\("character_id, url"\)\s*\.eq\("user_id", userId\)\s*\.eq\("slot", FACE_SLOT\)\s*\.in\("character_id", list\.slice\(i, i \+ IDS_PER_READ\)\)/.test(helper),
    /const IDS_PER_READ = 100;/.test(helper),
    /slotFaces\(admin, userId, list\.map\(\(c\) => c\.id\)\)/.test(searchSrc),
    /\.from\("character_assets"\)/.test(searchSrc),
  ], [true, true, true, false]);
  check("G avatarOf: the 01, else a non-empty avatar_url, else null", [
    avatarOf(`${REFS}/01.jpg`, THUMB), avatarOf(undefined, THUMB), avatarOf(null, ""), avatarOf(undefined, null), avatarOf("", 7),
  ], [`${REFS}/01.jpg`, THUMB, null, null, null]);
  // a minimal client: records each read's filters and answers the rows that match them (or fails, before phase-cf)
  type Row = Record<string, unknown>;
  const fake = (all: Row[], fails = false) => {
    const reads: string[][] = [];
    const client = {
      from: (t: string) => {
        const f: [string, (r: Row) => boolean][] = [];
        const q = {
          select: () => q,
          eq: (k: string, v: unknown) => (f.push([`${k}=${String(v)}`, (r) => r[k] === v]), q),
          in: (k: string, vs: unknown[]) => (f.push([`${k} in ${vs.length}`, (r) => vs.includes(r[k])]), q),
          limit: () => q,
          then: (ok: (v: unknown) => unknown) => {
            reads.push([t, ...f.map((x) => x[0])]);
            return Promise.resolve(fails ? { data: null, error: { message: "column character_assets.slot does not exist" } } : { data: all.filter((r) => f.every((x) => x[1](r))), error: null }).then(ok);
          },
        };
        return q;
      },
    };
    return { client: client as never, reads };
  };
  const ids = Array.from({ length: 205 }, (_, i) => `c${i}`);
  const rowsAll: Row[] = [
    { character_id: "c0", user_id: "u", slot: 1, url: `${REFS}/c0-01.jpg` }, { character_id: "c0", user_id: "u", slot: 2, url: `${REFS}/c0-02.jpg` },
    { character_id: "c150", user_id: "u", slot: 1, url: `${REFS}/c150-01.jpg` }, { character_id: "c204", user_id: "o", slot: 1, url: `${REFS}/o-01.jpg` },
  ];
  const a = fake(rowsAll);
  const got = await slotFaces(a.client, "u", [...ids, "c0"]);
  check("G slotFaces: 205 ids (one repeated) → 3 reads of ≤ 100, each by user and slot 1; 01 only, the user's only", [
    a.reads, [...got.entries()],
  ], [
    [["character_assets", "user_id=u", "slot=1", "character_id in 100"], ["character_assets", "user_id=u", "slot=1", "character_id in 100"], ["character_assets", "user_id=u", "slot=1", "character_id in 5"]],
    [["c0", `${REFS}/c0-01.jpg`], ["c150", `${REFS}/c150-01.jpg`]],
  ]);
  const b = fake(rowsAll, true);
  check("G before phase-cf (the read fails) → no faces, no throw; no ids → no read", [(await slotFaces(b.client, "u", ids)).size, b.reads.length, (await slotFaces(a.client, "u", [])).size, a.reads.length], [0, 3, 0, 3]);
}

// ── I · ⌘K's avatar (INT1, 2026-11-11) ──
{
  const SV = await import("@/components/search/SearchViews");
  const row = (key: string, lead: Record<string, unknown>) => ({ key, kind: "character", label: key, mono: false, sub: "", failed: false, href: `/characters/${key}`, lead, chip: key });
  const groups = [{ key: "characters", label: "Characters", more: false, rows: [
    row("isa", { type: "avatar", src: `${REFS}/01.jpg` }), row("mia", { type: "avatar", src: null, figure: true }), row("leo", { type: "avatar", src: null }),
  ] }];
  const desk = renderToStaticMarkup(h(SV.PaletteResults as never, { q: "a", groups, sel: -1, now: 0, settled: true } as never));
  const phone = renderToStaticMarkup(h(SV.PhoneResults as never, { q: "a", groups, now: 0, settled: true } as never));
  const leads = (x: string) => [...x.matchAll(/<span class="lead">([\s\S]*?)<\/span><span class="(?:lb|txt)/g)].map((m) => m[1]);
  const FIG = '<span class="av fig" aria-hidden="true"><span class="f"><i></i><b></b></span></span>';
  check("I the leads, desktop and phone: her picture at the 200 thumb (class av); no picture with a figure → the 01 figure (av fig: the two masks); none → the empty tile", [leads(desk), leads(phone)], [
    [`<img class="av" src="${thumbUrl(`${REFS}/01.jpg`, 200)}" alt=""/>`, FIG, '<span class="av"></span>'],
    [`<img class="av" src="${thumbUrl(`${REFS}/01.jpg`, 200)}" alt=""/>`, FIG, '<span class="av"></span>'],
  ]);
  const scss = readFileSync("src/components/search/search.css", "utf8");
  // MQ1 REPIN (2026-12-13): the 01 figure is the 01 mannequin render on <i> (was 01's shape + tone masks), <b> not drawn
  check("I MQ1 REPIN search.css: the avatar cropped 50% 30% (desktop and phone); the figure — the box clips, top 14 %, the 01 mannequin render on <i> (bottom-aligned, contained, --slot-fig), <b> not drawn, no mask left", [
    scss.includes(".hl-pal .lead .av,.hl-psearch .lead .av{object-position:50% 30%}"), scss.includes(".lead .av.fig{position:relative;overflow:hidden}"),
    /\.lead \.av\.fig \.f\{[^}]*top:14%;/.test(scss),
    scss.includes(".lead .av.fig i{position:absolute;inset:0;display:block;background:url(/figures/mannequin/01.webp) no-repeat 50% 100%/contain;opacity:var(--slot-fig)}"),
    scss.includes(".lead .av.fig b{display:none}"),
    /mask-image:url\(\/figures\//.test(scss),
  ], [true, true, true, true, true, false]);
}

console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
