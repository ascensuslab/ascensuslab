// CSW7 golden (2026-12-01) — offline, free, pure: her pictures follow her, and the Studio's work is kept.
//   H  the switch of character (lib/studio/herSwitch.ts): a slot's kind; each of the previous character's pictures becomes
//      the new one's in the same slot, else of the same kind (★ first), in the same place with the same tick; a made
//      sheet → the same sheet; an extra → the same label; no match → taken out, with the toast's words; the rest (a
//      Trending frame, an upload, a try, a depth map, another character's picture) untouched; a picture without its mark
//      is found by its file; nothing doubles; no change of character → nothing
//   D  the draft restore (lib/studio/play.ts readDraft): the pictures' mark, ticks and order, the prompt, the template,
//      the settings come back as they were written (TR1 2026-12-17: no Tries any more); a bad mark is dropped
//   K  the keeping (lib/studio/keep.ts): whose key, a key from before taken over once, the view read back part by part
//   S  the seams: Her photos marks her pictures; the character menu switches through followHer; the bar, the feeds and
//      the tools keep per account
//   npm run studio:keep-golden        exit 0 = all passed; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import type { CharacterAsset, CharacterRole } from "@/lib/characters";
import { herSwitchWords, roleOfSlot, switchHerPictures, switchHerRefs, type Her } from "@/lib/studio/herSwitch";
import { describeHerRefs, describeRefsOf } from "@/lib/studio/describeEngine";
import { keeperOf, keptKey, newKeptView, readAdopt, readKeptView } from "@/lib/studio/keep";
import { STARTS_V, newDraft, readDraft, type StudioDraft, type StudioPic } from "@/lib/studio/play";

let pass = 0;
const fails: string[] = [];
const eq = (name: string, got: unknown, want: unknown) => {
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a === b) pass++;
  else fails.push(`${name}\n    got  ${a}\n    want ${b}`);
};

const S = "https://storage.ascensuslab.com";
const ARIA = "11111111-1111-4111-8111-111111111111";
const ELENA = "22222222-2222-4222-8222-222222222222";
const BELLA = "33333333-3333-4333-8333-333333333333";
const ACCT = "99999999-9999-4999-8999-999999999999";
let n = 0;
const asset = (cid: string, file: string, o: Partial<CharacterAsset> = {}): CharacterAsset => ({
  id: `a${++n}`, character_id: cid, role: "extra", url: `${S}/characters/${ACCT}/${cid}/${file}`, name: null, width: null, height: null, is_default: false, sort: n, created_at: "", ...o,
});
const her = (id: string, name: string, list: CharacterAsset[], templates: Record<string, string> = {}): Her => {
  const assets: Record<CharacterRole, CharacterAsset[]> = { face: [], body: [], expressions: [], extra: [] };
  for (const a of list) assets[a.role].push(a);
  return { id, name, assets, templates };
};
const slot = (cid: string, s: number, o: Partial<CharacterAsset> = {}) => asset(cid, `s${s}.png`, { slot: s, role: s === 1 ? "face" : s === 8 ? "body" : "extra", is_default: s === 1 || s === 8, ...o });
const url = (cid: string, file: string) => `${S}/characters/${ACCT}/${cid}/${file}`;

// Aria: face front, left profile, bust-up, body front, two expressions, an extra "Beach", the Faces sheet
const aria = her(ARIA, "Aria", [slot(ARIA, 1), slot(ARIA, 2), slot(ARIA, 6), slot(ARIA, 8), slot(ARIA, 14), slot(ARIA, 15), asset(ARIA, "beach.png", { label: "Beach" })], { faces: url(ARIA, "faces.png") });
// Elena: face front, right profile (no left), half body (no bust-up), body front, one expression,
// the same "Beach" extra, no Faces sheet
const elena = her(ELENA, "Elena", [slot(ELENA, 1), slot(ELENA, 3), slot(ELENA, 7), slot(ELENA, 8), slot(ELENA, 16), asset(ELENA, "beach.png", { label: "beach " })]);
// Bella: a face only
const bella = her(BELLA, "Bella", [slot(BELLA, 1)]);

const hers = (cid: string, file: string, ref: string, label = "x", off = false): StudioPic => ({ url: url(cid, file), kind: "image", label, from: "x", ...(off ? { off: true as const } : {}), her: { id: cid, ref } });
const other = (file: string, label: string, from: string): StudioPic => ({ url: `${S}/${file}`, kind: "image", label, from });

// ── H ──
eq("H slot kinds: 01–05 face, 06–07 bust, 08–13 body, 14–18 expressions", Array.from({ length: 18 }, (_, i) => roleOfSlot(i + 1)), [
  "face", "face", "face", "face", "face", "bust", "bust", "body", "body", "body", "body", "body", "body", "expressions", "expressions", "expressions", "expressions", "expressions",
]);
eq("H no slot → no kind", [roleOfSlot(0), roleOfSlot(19)], [null, null]);

const frame = other("trending/r1-frame.jpg", "Frame 0:04.00", "Trending");
const upload = other("uploads/me.png", "me.png", "Upload");
const tryPic = other("generations/t1.png", "Try 3", "Seedream 5.5 Edit");
const depth = other("generations/d1.png", "Depth map", "Try 4");
const bar: StudioPic[] = [
  hers(ARIA, "s1.png", "slot:1", "Face front"),
  frame,
  hers(ARIA, "s14.png", "slot:14", "Soft smile", true),
  upload,
  hers(ARIA, "s8.png", "slot:8", "Body front"),
  tryPic,
  depth,
];
const r1 = switchHerPictures(bar, aria, elena);
eq("H the same slot, the same place, the same tick; the rest untouched", r1.pics.map((p) => [p.url.replace(S, ""), p.off ?? false, p.her?.ref ?? null]), [
  [`/characters/${ACCT}/${ELENA}/s1.png`, false, "slot:1"],
  ["/trending/r1-frame.jpg", false, null],
  [`/characters/${ACCT}/${ELENA}/s16.png`, true, "slot:16"],
  ["/uploads/me.png", false, null],
  [`/characters/${ACCT}/${ELENA}/s8.png`, false, "slot:8"],
  ["/generations/t1.png", false, null],
  ["/generations/d1.png", false, null],
]);
eq("H a replaced picture is hers now: her name, the slot's name, her mark", r1.pics[0], { url: url(ELENA, "s1.png"), kind: "image", label: "Face front", from: "Elena", her: { id: ELENA, ref: "slot:1" } });
eq("H the untouched ones are the very same", [r1.pics[1] === frame, r1.pics[3] === upload, r1.pics[5] === tryPic, r1.pics[6] === depth], [true, true, true, true]);
eq("H counts", [r1.replaced, r1.out], [3, []]);

// no exact slot → the same kind, ★ first
const r2 = switchHerPictures([hers(ARIA, "s2.png", "slot:2", "Left profile"), hers(ARIA, "s6.png", "slot:6", "Bust-up")], aria, elena);
eq("H left profile → her face ★ (no left profile); bust-up → her half body", r2.pics.map((p) => p.her?.ref), ["slot:1", "slot:7"]);
const r2b = switchHerPictures([hers(ARIA, "s1.png", "slot:1"), hers(ARIA, "s2.png", "slot:2")], aria, elena);
eq("H face front keeps face front; the left profile takes her next face (right profile), never the same twice", r2b.pics.map((p) => p.her?.ref), ["slot:1", "slot:3"]);

// no match → taken out
const r3 = switchHerPictures([upload, hers(ARIA, "s6.png", "slot:6"), hers(ARIA, "s14.png", "slot:14")], aria, bella);
eq("H Bella has no bust, no expression: both taken out, the upload stays", [r3.pics.map((p) => p.url.replace(S, "")), r3.out], [["/uploads/me.png"], [{ what: "Bust picture", other: false }, { what: "Expressions picture", other: false }]]);
eq("H the toast: one out", herSwitchWords(switchHerPictures([hers(ARIA, "s14.png", "slot:14")], aria, bella), "Aria", "Bella"), { title: "Bella has no Expressions picture: it was taken out." });
eq("H the toast: two out", herSwitchWords(r3, "Aria", "Bella"), { title: "Bella has no Bust picture or Expressions picture: they were taken out." });
const r4 = switchHerPictures([hers(ARIA, "s14.png", "slot:14"), hers(ARIA, "s15.png", "slot:15")], aria, elena);
eq("H two expressions, Elena has one: one replaced, the other out as 'other'", [r4.pics.map((p) => p.her?.ref), r4.out], [["slot:16"], [{ what: "Expressions picture", other: true }]]);
eq("H the toast: out + replaced", herSwitchWords(r4, "Aria", "Elena"), { title: "Elena has no other Expressions picture: it was taken out.", detail: "Aria's picture is now Elena's, in the same place." });
eq("H the toast: replaced only", herSwitchWords(r1, "Aria", "Elena"), { title: "Elena's pictures are in the bar", detail: "3 of Aria's pictures are now Elena's, in the same places." });
eq("H the toast: none of hers → none", herSwitchWords(switchHerPictures([upload], aria, elena), "Aria", "Elena"), null);

// sheets and extras
const r5 = switchHerPictures([{ url: url(ARIA, "faces.png"), kind: "image", label: "Faces sheet", from: "Aria", her: { id: ARIA, ref: "template:faces" } }, hers(ARIA, "beach.png", `url:${url(ARIA, "beach.png")}`, "Beach")], aria, elena);
eq("H the Faces sheet: Elena has none → out; the 'Beach' extra → hers of the same label", [r5.pics.map((p) => p.url.replace(S, "")), r5.out], [[`/characters/${ACCT}/${ELENA}/beach.png`], [{ what: "Faces sheet", other: false }]]);

// without the mark: found by its file among Aria's
const legacy: StudioPic = { url: url(ARIA, "s8.png"), kind: "image", label: "Body front", from: "Aria" };
eq("H a picture without the mark, one of Aria's files → Elena's body front", switchHerPictures([legacy], aria, elena).pics[0]?.her, { id: ELENA, ref: "slot:8" });
// another character's picture stays; the new character's own picture stays and is not doubled
const bellaFace = hers(BELLA, "s1.png", "slot:1");
const elenaFace = hers(ELENA, "s1.png", "slot:1");
const r6 = switchHerPictures([bellaFace, elenaFace, hers(ARIA, "s1.png", "slot:1")], aria, elena);
eq("H Bella's stays, Elena's own stays, Aria's face takes Elena's next face", [r6.pics[0] === bellaFace, r6.pics[1] === elenaFace, r6.pics[2]?.her?.ref], [true, true, "slot:3"]);
eq("H no change of character, or none → as they are", [switchHerPictures(bar, aria, aria).pics, switchHerPictures(bar, null, elena).pics, switchHerPictures(bar, aria, null).pics].map((x) => x.length === bar.length && x.every((p, i) => p === bar[i])), [true, true, true]);

// RS1: a references field kept as { url, label } (Describe & generate) — matched by file; hers follow, the rest stay
const refsR = switchHerRefs([{ url: url(ARIA, "s1.png"), label: "Face front" }, { url: frame.url, label: "Frame" }, { url: url(ARIA, "s14.png"), label: "Soft smile" }], aria, bella);
eq("H refs field: face → Bella's, a frame stays, no expressions → out", [refsR.refs.map((r) => r.url), refsR.replaced, refsR.out.length], [[url(BELLA, "s1.png"), frame.url], 1, 1]);
eq("H refs field: empty stays empty", switchHerRefs([], aria, elena).refs, []);
// RS2 (2026-12-14): the field keeps no mark — a picture of hers replaced since, another character's, or one of a character
// not listed is still found (by her folder, then by name); hers of today and the rest as before
const S2 = switchHerRefs([
  { url: url(ARIA, "old-body-front.png"), label: "Body front" }, // Aria's, replaced since: by name → Elena's body front
  { url: url(ARIA, "old-thing.png"), label: "Old thing" }, // Aria's, replaced, no such place → out
  { url: url(BELLA, "s1.png"), label: "Face front" }, // Bella's face (listed) → Elena's face
  { url: url(ELENA, "s7.png"), label: "Half body" }, // Elena's own → stays
  { url: `${S}/uploads/${ACCT}/me.png`, label: "Upload" }, // nobody's → stays
], aria, elena, [aria, elena, bella]);
eq("H RS2 refs field: replaced → by name, unknown → out, another's → hers, her own and an upload stay", [S2.refs.map((r) => r.url.replace(S, "")), S2.replaced, S2.out], [
  [`/characters/${ACCT}/${ELENA}/s8.png`, `/characters/${ACCT}/${ELENA}/s1.png`, `/characters/${ACCT}/${ELENA}/s7.png`, `/uploads/${ACCT}/me.png`],
  2,
  [{ what: "“Old thing” picture", other: false }],
]);
const S3 = switchHerRefs([{ url: url(BELLA, "s1.png"), label: "Face front" }], aria, elena);
eq("H RS2 refs field: a character not listed → the place of that name among the one before's", S3.refs.map((r) => r.url.replace(S, "")), [`/characters/${ACCT}/${ELENA}/s1.png`]);
eq("H RS2 refs field: the same character → as they are", switchHerRefs([{ url: url(ARIA, "old.png"), label: "Body front" }], aria, aria, [aria]).refs, [{ url: url(ARIA, "old.png"), label: "Body front" }]);
// DG11 (2026-12-14): an empty field shows her three (Motion control's defaults: face ★, bust-up 06, body front 08), as
// many as the model takes; one emptied by hand for her stays empty; a kept field stays as it is
const A3 = describeHerRefs(aria as never);
eq("H DG11 her three: face front, bust-up, body front, named as Her photos", A3.map((r) => [r.url.replace(S, ""), r.label]), [
  [`/characters/${ACCT}/${ARIA}/s1.png`, "Face front"], [`/characters/${ACCT}/${ARIA}/s6.png`, "Bust-up"], [`/characters/${ACCT}/${ARIA}/s8.png`, "Body front"],
]);
// KU1 (the owner 12-15: "I want the default to be the knee-up instead of the full body for the third image"): her
// knee-up 07 ("Half body") in place of her body front 08 when she has one
eq("H KU1 her three: the third is her knee-up 07 when she has one", describeHerRefs(elena as never).slice(-1).map((r) => [r.url.replace(S, ""), r.label]), [
  [`/characters/${ACCT}/${ELENA}/s7.png`, "Half body"],
]);
eq("H DG11 empty → her three; the model's cap trims them, her face first", [describeRefsOf({ refs: [], refsFor: "" }, aria as never, 8).length, describeRefsOf({ refs: [], refsFor: ELENA }, aria as never, 2).map((r) => r.label)], [3, ["Face front", "Bust-up"]]);
eq("H DG11 emptied for her stays empty; a kept field and Nobody stay as they are", [describeRefsOf({ refs: [], refsFor: ARIA }, aria as never, 8), describeRefsOf({ refs: [{ url: "u", label: "x" }], refsFor: "" }, aria as never, 8).length, describeRefsOf({ refs: [], refsFor: "" }, null, 8)], [[], 1, []]);

// CA1 (2026-12-13): a candid photo of hers → the new character's next candid photo not in the bar (her page's order),
// never one of her references; none left → out, said as "candid photo"; one of hers without the mark, found by its file
const cand = (cid: string, file: string, sort: number) => ({ ...asset(cid, file, { sort }), role: "candid" as const });
const ariaC = { ...aria, candids: [cand(ARIA, "c1.png", 1), cand(ARIA, "c2.png", 2)] };
const elenaC = { ...elena, candids: [cand(ELENA, "e1.png", 1)] };
const ariaCand = (file: string) => hers(ARIA, file, `candid:${ariaC.candids.find((x) => x.url.endsWith(file))?.id}`, "Candid photo");
const rc = switchHerPictures([ariaCand("c1.png"), ariaCand("c2.png"), hers(ARIA, "beach.png", `url:${url(ARIA, "beach.png")}`, "Beach")], ariaC, elenaC);
eq("H candid photos: the first → Elena's candid photo, the second out (she has no other), the extra as before", [
  rc.pics.map((p) => [p.url.replace(`${S}/characters/${ACCT}/`, ""), p.her?.ref.startsWith("candid:"), p.label]), rc.out, herSwitchWords(rc, "Aria", "Elena")?.title,
], [[[`${ELENA}/e1.png`, true, "Candid photo"], [`${ELENA}/beach.png`, false, "beach"]], [{ what: "candid photo", other: true }], "Elena has no other candid photo: it was taken out."]);
eq("H a candid photo never becomes one of her references (Bella has none: out); without the mark, found by its file", [
  switchHerPictures([ariaCand("c1.png")], ariaC, bella).out, switchHerPictures([{ url: url(ARIA, "c2.png"), kind: "image", label: "x", from: "Aria" }], ariaC, elenaC).pics[0]?.url === url(ELENA, "e1.png"),
], [[{ what: "candid photo", other: false }], true]);

// ── D ──
const draft: StudioDraft = {
  v: 1,
  model: "bytedance/seedream-v5.5/edit",
  prompt: "Put @img1 in @img2's place",
  pictures: [r1.pics[0], frame, r1.pics[2], upload],
  settings: { "bytedance/seedream-v5.5/edit": { size: "1536*2048" } },
  characterId: ELENA,
  template: { id: "44444444-4444-4444-8444-444444444444", name: "Swap" },
  starts: STARTS_V,
};
eq("D the draft written and read back is the same (marks, ticks, order, prompt, template, settings)", readDraft(JSON.parse(JSON.stringify(draft))), draft);
eq("D a bad mark is dropped, the picture stays", readDraft({ ...draft, pictures: [{ ...frame, her: { id: "nope", ref: "slot:1" } }, { ...upload, her: { id: ARIA, ref: "slot:40" } }] }).pictures, [frame, upload]);
eq("D junk → a fresh draft", readDraft("x"), newDraft());

// ── K ──
eq("K whose key: the account, the person in it, 'me' outside the shell", [
  keeperOf({ account: { id: ACCT }, actor: { id: ACCT } }),
  keeperOf({ account: { id: ACCT }, actor: { id: ARIA } }),
  keeperOf({ account: { id: "" }, actor: { id: "" } }),
], [ACCT, `${ACCT}~${ARIA}`, "me"]);
eq("K a key per keeper", [keptKey("studio-play:v1:image", ACCT), keptKey("studio-play:v1:image", "")], [`studio-play:v1:image@${ACCT}`, "studio-play:v1:image@me"]);
const store = (init: Record<string, string>) => {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const s1 = store({ "studio-play:v1:image": '{"a":1}', "studio-play:v1": '{"b":2}' });
eq("K a key from before is taken over once (copied, removed)", [readAdopt(s1, "k@A", ["studio-play:v1:image", "studio-play:v1"]), [...s1.m.keys()].sort()], [{ a: 1 }, ["k@A", "studio-play:v1"]]);
eq("K the second account finds only what is left", readAdopt(s1, "k@B", ["studio-play:v1:image"]), null);
eq("K its own key first", readAdopt(store({ "k@A": '{"own":1}', "old": '{"a":1}' }), "k@A", ["old"]), { own: 1 });
eq("K unreadable → null", readAdopt(store({ "k@A": "{" }), "k@A"), null);
// ST1 REPIN (2026-12-01, Bartolic: "the Trending section should have … the full Accounts, Account Types, and Profiles"):
// the Studio's Trending is the Hub — its kept filter is the Hub's whole query (`trq`), not the old feed's "Which"
const view = { v: 1, sel: "55555555-5555-4555-8555-555555555555#2", side: "trending", places: { trending: 2400, saved: 0, her: 310.6 }, trq: "view=profiles&network=instagram", folder: "66666666-6666-4666-8666-666666666666", svq: "folder=66666666-6666-4666-8666-666666666666&kind=video&from=ours", bar: 120, tplShow: "none", her: { cid: ELENA, pics: { face: url(ELENA, "x.png") } }, at: 4.25 };
eq("K the view read back", readKeptView(JSON.parse(JSON.stringify(view))), { ...view, places: { trending: 2400, her: 311 } });
eq("K bad parts → their defaults", readKeptView({ v: 1, sel: "<b>", side: "elsewhere", places: { trending: -4, nope: 9 }, trq: "a b<script>", folder: "a b", svq: "q=<img src=x>", bar: "9", tplShow: "x", her: { cid: "x", pics: { face: url(ELENA, "x.png") } }, at: -1 }), newKeptView());
eq("K CA1: a view kept on the old Templates source opens Her photos (Templates is one of its tabs now)", readKeptView({ ...view, side: "templates" }).side, "her");
eq("K junk → a fresh view", [readKeptView(null), readKeptView({ v: 2 })], [newKeptView(), newKeptView()]);
// ST1: a view kept before (the old feed's "Which", no query) reads safely — the query is the Studio's first one
eq("K an older view's Which → no query (the Studio's first)", [readKeptView({ ...view, trq: undefined, trending: "todo" }).trq, "trending" in readKeptView({ ...view, trending: "todo" })], ["", false]);
eq("K a query too long → none", readKeptView({ ...view, trq: `type=carousels&${"tag=x&".repeat(400)}` }).trq, "");
// SL2 (2026-12-16): the Studio's Saved is the Saved page — its kept filter is the page's whole query (`svq`), read like trq
eq("K SL2 a view kept before svq → no query (the folder alone opens it)", [readKeptView({ ...view, svq: undefined }).svq, readKeptView({ ...view, svq: undefined }).folder], ["", view.folder]);
eq("K SL2 a Saved query too long → none", readKeptView({ ...view, svq: `folder=x&${"with=x&".repeat(400)}` }).svq, "");

// ── S ──
const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
const play = src("components/studio/play/StudioPlay.tsx");
const pane = src("components/studio/play/source/SourcePane.tsx");
eq("S Her photos marks her pictures (whose, which place)", /her: \{ id: character\.id\.toLowerCase\(\), ref: p\.ref \}/.test(pane), true);
eq("S the character menu switches through followHer", /onPick=\{\(id\) => followHer\(/.test(play), true);
eq("S the draft, the tools, Neon's draft and the view are kept per account", [
  /readKept\(UNIFIED_STORE_KEY, who/.test(play),
  /readKept\(DRAFT_KEY\(studio\), who\)/.test(src("components/studio/play/tools/useTools.ts")),
  /readKept\(DRAFT_KEY\(kind\), who\)/.test(src("components/studio/play/tools/useHelper.ts")),
  /useKeptView\(VIEW_KEY, who,/.test(play),
], [true, true, true, true]);
// ST1 REPIN: Trending's kept start is the Hub's query, read by the Hub's host (source/trending/TrendingSource.tsx)
const hub = src("components/studio/play/source/trending/TrendingSource.tsx");
// SL2 REPIN: Saved's kept start is the Saved page's query (svq, else the kept folder), read by its host (source/saved/SavedSource.tsx)
const sv = src("components/studio/play/source/saved/SavedSource.tsx");
eq("S the feeds get their places and filters back", [/keep=\{srcKeep\}/.test(play), /keep\?\.onPlace\(on,/.test(pane), /firstTrq\(studio, keep\?\.start\.trq, old\)/.test(hub) && /set\?\.\(\{ trq: n \}\)/.test(hub), /useState\(\(\) => firstSvq\(keep\?\.start\)\)/.test(sv) && /set\?\.\(\{ svq: n \}\)/.test(sv) && /<SavedSource keep=\{keep\}/.test(pane)], [true, true, true, true]);

if (fails.length) {
  console.log(fails.join("\n"));
  console.log(`studio-keep golden: ${pass}/${pass + fails.length} — ${fails.length} failed`);
  process.exit(1);
}
console.log(`studio-keep golden: ${pass}/${pass} passed`);
