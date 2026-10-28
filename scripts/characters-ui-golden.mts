// The Characters golden (Hairline U5, 2026-10-12 — Hairline README §6; round 7 CHANGES §9 "Agency names row + picker";
// docs/HAIRLINE_PLAN.md D7 / D8 / D14; the phone package CHANGES §6). Pins:
//   (a) the cards' reference chips for known asset sets ("Face · 2", "No body", "Sheet · 1", "No voice")
//   (b) the meta lines: "3 characters · 227 videos", "196 videos · last used today", the last-used words, the id chip
//   (c) the reference tiles and their tags from for_use ("Main · every model", "For Nano Banana 2", "Main · Wan 3.0",
//       "For Qwen 2.1", "Not used yet"), the main first, the tags asked once
//   (d) the agency picker's rows: free / "added" / "on {character}", alphabetical with the taken last, the search,
//       case aside; the not-listed dot; add / remove
//   (e) the agency row rendered: chips + × labels + tooltips, "none yet", the + (tooltip, label, --m-sel when open),
//       the open picker's search / section / rows / "Nothing matches"; the phone sizes' classes
//   (f) References rendered: the group labels, the add tiles' words, the tags, the tile menu's absence on the phone
//   (g) the server's for_use words (charactersUses) and readAgencyNames
//   (h) EX1 (2026-10-25 — was AR1's Solo / Full sheet sections): the Extras group (a label each, no ★, the label asked
//       before the upload), the four kinds, the soft failure before phase-bp, the migration
//   (i) MP1 (2026-10-27 — opus5-changes/2026-10-27-made-with-paging/BRIEF.md §A): "Made with" in pages of 200 —
//       mergePage (dedupe by id, newest first by the raw created_at then id, `hasMore` on a full page only, `oldest` /
//       `oldestId` = the last row's raw created_at with its microseconds and its id — twins share a created_at, an empty
//       page); the next page's query (below the cursor by created_at, then id; ordered so); the one match (src/lib/characterRows.ts,
//       re-exported by useCharacterData); the sentinel rendered (empty, "Reading…" while reading) and its CSS
//   (j) LG1 (2026-10-28 — opus5-changes/2026-10-28-feed-lag/BRIEF.md §D): the live tick reads only the in-flight rows —
//       isInflightRow (pending / processing; error / cancelled are final), inflightIds (newest first, ≤ 40), mergeById
//       (by id, in place, the order kept, nothing added or dropped, the same array when nothing changed — no `hasMore`,
//       no cursor); the hook's wiring (the tick's by-id read with the same match, `live` on the in-flight rows, the first
//       page on the mount and on focus ≤ once per 15 s — never on the tick)
//        npm run characters:ui-golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AgencyNamesMod from "@/components/characters/AgencyNames";
import ReferencesMod from "@/components/characters/References";
import {
  CH_COPY,
  agencyRows,
  lastUsedLine,
  lastUsedWords,
  notListed,
  oneMeta,
  ownerOfName,
  refChips,
  refTiles,
  shortCharacterId,
  tagsOf,
  withName,
  withoutName,
} from "@/components/characters/characterModel";
import { emptyAssets, groupAssets, type CharacterAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { familyOfId, forUseName, prettyModelName, sharedWords, workerUseName } from "@/lib/charactersUses";
import { readAgencyNames } from "@/lib/charactersServer";
import { INFLIGHT_READ_MAX, inflightIds, isInflightRow, mergeById, mergePage, newestFirst } from "@/components/characters/madeWithPages";
import { characterRowsFilter } from "@/lib/characterRows";
import MadeWithMod from "@/components/characters/MadeWith";
import type { GenRow } from "@/lib/jobs";

const comp = <T,>(m: T): T => (typeof m === "function" ? m : (m as unknown as { default: T }).default);
const AgencyNames = comp(AgencyNamesMod);
const References = comp(ReferencesMod);
const MadeWith = comp(MadeWithMod);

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

let n = 0;
const asset = (role: CharacterRole, over: Partial<CharacterAsset> = {}): CharacterAsset => ({
  id: `a${++n}`,
  character_id: "c1",
  role,
  url: `https://storage.realstagram.ai/characters/u/c1/refs/${role}-${n}.jpg`,
  name: `${role}-${n}.jpg`,
  width: 900,
  height: 1200,
  is_default: false,
  sort: n,
  created_at: `2026-10-0${n}T10:00:00Z`,
  for_use: "any",
  label: null,
  ...over,
});
const character = (id: string, name: string, assets: CharacterAsset[], agency: string[] = []): CharacterWithAssets => {
  const grouped = emptyAssets();
  for (const a of assets) grouped[a.role].push(a);
  return {
    id,
    user_id: "u",
    name,
    gender: "woman",
    template_id: null,
    notes: "",
    extra: "",
    settings: {},
    default_outfit_id: null,
    avatar_url: null,
    agency_names: agency,
    created_at: "2026-09-25T10:00:00Z",
    updated_at: "2026-10-12T10:00:00Z",
    assets: grouped,
    default_outfit: null,
  };
};

// Elena as drawn: face ★ any + a Nano Banana 2 version; body ★ Wan 3.0 + a Qwen 2.1 version; no sheet
const elena = character(
  "57ca70db-0000-4000-8000-000000000001",
  "Elena/Valentine",
  [
    asset("face", { is_default: true }),
    asset("face", { for_use: "google/nano-banana-2" }),
    asset("body", { is_default: true, for_use: "alibaba/wan-3.0" }),
    asset("body", { for_use: "qwen21-bfs" }),
  ],
  ["Valentine", "Elsa"],
);
const isabelle = character("a41c0e92-0000-4000-8000-000000000002", "Isabelle", [asset("face", { is_default: true })], ["Belle"]);
const aria = character("3d7b5f10-0000-4000-8000-000000000003", "Aria", [asset("face", { is_default: true }), asset("expressions", { is_default: true })], []);
const names = { "google/nano-banana-2": "Nano Banana 2", "alibaba/wan-3.0": "Wan 3.0", "qwen21-bfs": "Qwen 2.1" };

// (a) the chips
check("(a) Elena's chips", refChips(elena), [
  { label: "Face · 2", ok: true },
  { label: "Body · 2", ok: true },
  { label: "No sheet", ok: false },
  { label: "No voice", ok: false },
]);
check("(a) Isabelle's chips", refChips(isabelle).map((c) => c.label), ["Face · 1", "No body", "No sheet", "No voice"]);
check("(a) Aria's chips", refChips(aria).map((c) => c.label), ["Face · 1", "No body", "Sheet · 1", "No voice"]);
check("(a) no face", refChips(character("x", "X", [])).map((c) => c.label)[0], "No face");

// (b) meta lines
const NOW = new Date(2026, 9, 12, 15, 0).getTime();
check("(b) the title row's meta", [CH_COPY.allMeta(3, 227), CH_COPY.allMeta(1, 1)], ["3 characters · 227 videos", "1 character · 1 video"]);
check("(b) last used words", [
  lastUsedWords(new Date(2026, 9, 12, 9).toISOString(), NOW),
  lastUsedWords(new Date(2026, 9, 11, 22).toISOString(), NOW),
  lastUsedWords(new Date(2026, 9, 8, 9).toISOString(), NOW),
  lastUsedWords(new Date(2026, 8, 26, 9).toISOString(), NOW),
  lastUsedWords(new Date(2025, 8, 26, 9).toISOString(), NOW),
  lastUsedWords(null, NOW),
], ["today", "yesterday", "Thursday", "26 September", "26 September 2025", null]);
check("(b) the card's last line", [lastUsedLine(new Date(2026, 9, 12, 9).toISOString(), NOW), lastUsedLine(null, NOW)], ["Last used today", "Not used yet"]);
check("(b) the one-character meta", [oneMeta(196, new Date(2026, 9, 12, 9).toISOString(), NOW), oneMeta(1, null, NOW)], ["196 videos · last used today", "1 video"]);
check("(b) the id chip", shortCharacterId("57ca70db-0000-4000-8000-000000000001"), "57ca70db");

// (c) reference tiles + tags
check("(c) face tiles: main first, the tags", refTiles(elena, "face", names).map((t) => [t.main, t.tag]), [
  [true, "Main · every model"],
  [false, "For Nano Banana 2"],
]);
check("(c) body tiles", refTiles(elena, "body", names).map((t) => [t.main, t.tag]), [
  [true, "Main · Wan 3.0"],
  [false, "For Qwen 2.1"],
]);
check("(c) an untagged second version", refTiles(character("y", "Y", [asset("face", { is_default: true }), asset("face")]), "face", names).map((t) => t.tag), [
  "Main · every model",
  "Not used yet",
]);
check("(c) kinds + an unknown tag", refTiles(character("z", "Z", [asset("face", { is_default: true, for_use: "video" }), asset("face", { for_use: "image" }), asset("face", { for_use: "acme/x" })]), "face", {}).map((t) => t.tag), [
  "Main · videos",
  "For pictures",
  "For acme/x",
]);
check("(c) no ★: the first by sort is the main", refTiles(character("w", "W", [asset("body"), asset("body")]), "body", {}).map((t) => t.main), [true, false]);
check("(c) the tags to ask", tagsOf(elena).sort(), ["alibaba/wan-3.0", "google/nano-banana-2", "qwen21-bfs"]);

// (d) the picker's rows
const AGENCY = ["Valentine", "Elsa", "Belle", "Mila", "Nora", "Sasha", "Luna", "Ivy", "Jade", "Rosa"];
const owners = [elena, isabelle, aria].map((c) => ({ id: c.id, name: c.name, agency_names: c.agency_names }));
const rows = agencyRows(AGENCY, elena.id, owners, "");
check("(d) alphabetical, the taken last", rows.map((r) => r.name), ["Elsa", "Ivy", "Jade", "Luna", "Mila", "Nora", "Rosa", "Sasha", "Valentine", "Belle"]);
check("(d) the states + notes", rows.filter((r) => r.state !== "free").map((r) => [r.name, r.state, r.note]), [
  ["Elsa", "added", "added"],
  ["Valentine", "added", "added"],
  ["Belle", "other", "on Isabelle"],
]);
check("(d) from Isabelle: Valentine / Elsa on Elena/Valentine", agencyRows(AGENCY, isabelle.id, owners, "").filter((r) => r.state === "other").map((r) => r.note), ["on Elena/Valentine", "on Elena/Valentine"]);
check("(d) the search: trimmed, contained, case aside", agencyRows(AGENCY, aria.id, owners, "  LE ").map((r) => r.name), ["Belle", "Valentine"]);
check("(d) nothing matches", agencyRows(AGENCY, aria.id, owners, "zz").length, 0);
check("(d) a repeat in the list once", agencyRows(["Mila", "mila"], aria.id, owners, "").length, 1);
check("(d) the owner, case aside", [ownerOfName("valentine", owners)?.name, ownerOfName("Mila", owners)], ["Elena/Valentine", null]);
check("(d) not on the list (the dot)", [notListed("Valentine", AGENCY), notListed("Old", AGENCY), notListed("Old", null)], [false, true, false]);
check("(d) add at the end / remove", [withName(["Valentine"], "Elsa"), withName(["Valentine"], "valentine"), withoutName(["Valentine", "Elsa"], "VALENTINE")], [
  ["Valentine", "Elsa"],
  ["Valentine"],
  ["Elsa"],
]);

// (e) the agency row rendered
const noop = () => {};
const row = renderToStaticMarkup(h(AgencyNames, { me: elena.id, names: ["Valentine", "Elsa"], characters: owners, list: AGENCY, onAdd: noop, onRemove: noop }));
check("(e) the label + two chips, their × and tooltips", [
  count(row, ">Agency names<"),
  count(row, 'class="ag-chip"'),
  count(row, 'aria-label="Remove Valentine"'),
  count(row, 'title="What the agency calls her: Elsa"'),
  count(row, "none yet"),
], [1, 2, 1, 1, 0]);
check("(e) the +", [count(row, 'title="Add a name from the agency’s list"'), count(row, 'aria-label="Add an agency name"'), count(row, 'class="ag-add"')], [1, 1, 1]);
const emptyRow = renderToStaticMarkup(h(AgencyNames, { me: aria.id, names: [], characters: owners, list: AGENCY, onAdd: noop, onRemove: noop }));
check("(e) no names: none yet", [count(emptyRow, '<span class="none">none yet</span>'), count(emptyRow, 'class="ag-chip"')], [1, 0]);
const dropped = renderToStaticMarkup(h(AgencyNames, { me: aria.id, names: ["Old"], characters: owners, list: AGENCY, onAdd: noop, onRemove: noop }));
check("(e) a dropped name: the faint dot + not on the agency’s list", [count(dropped, 'class="dot"'), count(dropped, 'title="not on the agency’s list"')], [1, 1]);
const open = renderToStaticMarkup(h(AgencyNames, { me: elena.id, names: ["Valentine", "Elsa"], characters: owners, list: AGENCY, defaultOpen: true, onAdd: noop, onRemove: noop }));
check("(e) open: the + on, the picker's search + section", [
  count(open, 'class="ag-add on"'),
  count(open, 'placeholder="Search the agency’s names"'),
  count(open, ">From the agency’s list<"),
  count(open, 'class="ag-pop hl-pop"'),
], [1, 1, 1, 1]);
check("(e) open: the rows free / added / other", [count(open, 'data-state="free"'), count(open, 'data-state="added"'), count(open, 'data-state="other"'), count(open, ">on Isabelle<"), count(open, ">added<")], [7, 2, 1, 1, 2]);
const nothing = renderToStaticMarkup(h(AgencyNames, { me: elena.id, names: [], characters: owners, list: [], defaultOpen: true, onAdd: noop, onRemove: noop }));
check("(e) open with nothing to list: Nothing matches", count(nothing, ">Nothing matches<"), 1);
const phoneRow = renderToStaticMarkup(h(AgencyNames, { me: elena.id, names: ["Valentine"], characters: owners, list: AGENCY, phone: true, onAdd: noop, onRemove: noop }));
check("(e) the phone row", count(phoneRow, 'class="ag-row-wrap phone"'), 1);

// (f) References rendered
const refs = (phone: boolean) =>
  renderToStaticMarkup(
    h(References, {
      c: elena,
      names,
      uses: [{ tag: "qwen21-bfs", name: "Qwen 2.1" }],
      pending: [],
      working: new Set<string>(),
      phone,
      onAddFiles: noop,
      onMakeMain: noop,
      onSetUse: noop,
      onSetLabel: noop,
      onRemove: noop,
    }),
  );
const rd = refs(false);
check("(f) the heading + sub", [count(rd, ">References<"), count(rd, ">Each one can have a second version for the models it suits better<")], [1, 1]);
check("(f) the groups (EX1: + Extras)", [count(rd, ">Face<"), count(rd, ">Body<"), count(rd, ">Expression sheet<"), count(rd, ">Extras<"), count(rd, ">Solo sheet<"), count(rd, ">Full sheet<")], [1, 1, 1, 1, 0, 0]);
check("(f) the tags in order", [...rd.matchAll(/<span class="tag">([^<]*)<\/span>/g)].map((m) => m[1]), ["Main · every model", "For Nano Banana 2", "Main · Wan 3.0", "For Qwen 2.1"]);
check("(f) the add tiles (the empty sheet group is the big one)", [count(rd, "Add a face<"), count(rd, "Add a full-length body shot<"), count(rd, 'class="ch-addref big" title="Add an expression sheet"')], [1, 1, 1]);
check("(f) desktop tiles are buttons (the menu); the phone's are not", [count(rd, '<button type="button" class="pic"'), count(refs(true), '<button type="button" class="pic"')], [4, 0]);

// (h) EX1 (2026-10-25 — was AR1's two sheet sections): the Extras group — any number of her other pictures, a label each
// (required; shown and edited in place under the tile), no ★ (no "Main", all at the version size), the label asked
// before the file goes up; the four kinds; the soft failure before phase-bp; the migration
check("(h) EX1 the four groups in order: Face · Body · Expression sheet · Extras (data-role); the Extras group's line; its add tile (never the big one) with its words", [
  [...rd.matchAll(/class="ch-group(?: ch-xgroup)?" data-role="(\w+)"><span class="gl">([^<]+)</g)].map((m) => `${m[1]}:${m[2]}`),
  count(rd, `<span class="gs">${CH_COPY.extrasSub}</span>`),
  count(rd, 'class="ch-addref" title="Add an extra" data-add="extra"'), count(rd, 'id="ch-file-extra"'), count(rd, 'id="ch-file-solo"') + count(rd, 'id="ch-file-full"'),
], [["face:Face", "body:Body", "expressions:Expression sheet", "extra:Extras"], 1, 1, 1, 0]);
{
  const withExtras: CharacterWithAssets = { ...elena, assets: { ...elena.assets, extra: [asset("extra", { label: "Full sheet", sort: 0 }), asset("extra", { label: "Tattoo", sort: 1, for_use: "qwen21-bfs" })] } };
  const rs = renderToStaticMarkup(h(References, { c: withExtras, names, uses: [], pending: [], working: new Set<string>(), onAddFiles: noop, onMakeMain: noop, onSetUse: noop, onSetLabel: noop, onRemove: noop }));
  const group = rs.slice(rs.indexOf('data-role="extra"'));
  check("(h) EX1 extras: every tile at the version size (no \"main\"), in sort order, each with its label in place (an input) and its tag — untagged \"Every model\", tagged \"For Qwen 2.1\"", [
    count(group, 'class="ch-ref main"'), count(group, 'class="ch-ref"'),
    [...group.matchAll(/<input class="ch-xlbl"[^>]*? value="([^"]*)"/g)].map((m) => m[1]),
    [...group.matchAll(/<span class="tag">([^<]*)<\/span>/g)].map((m) => m[1]),
  ], [0, 2, ["Full sheet", "Tattoo"], ["Every model", "For Qwen 2.1"]]);
  const phone = renderToStaticMarkup(h(References, { c: withExtras, names, uses: [], pending: [], working: new Set<string>(), phone: true, onAddFiles: noop, onMakeMain: noop, onSetUse: noop, onSetLabel: noop, onRemove: noop }));
  check("(h) EX1 the phone: the labels as text under the tiles", [...phone.slice(phone.indexOf('data-role="extra"')).matchAll(/<span class="ch-xlbl t">([^<]*)<\/span>/g)].map((m) => m[1]), ["Full sheet", "Tattoo"]);
  // a picture chosen for Extras waits for its label: its preview, the label field (required), Add (off until typed) · Cancel
  const asking = renderToStaticMarkup(h(References, { c: elena, names, uses: [], pending: [], working: new Set<string>(), labelling: [{ uid: 7, preview: "blob:x", name: "tattoo.png" }], onAddFiles: noop, onMakeMain: noop, onSetUse: noop, onSetLabel: noop, onRemove: noop }));
  check("(h) EX1 the label asked before the upload: a card in the Extras group with the preview, the field (\"What is it? (required)\"), Add aria-disabled until a label is typed, Cancel", [
    count(asking, 'data-label-ask="7"'), count(asking, 'placeholder="What is it? (required)"'), count(asking, 'aria-disabled="true"'), count(asking, ">Cancel<"),
    asking.indexOf('data-label-ask="7"') > asking.indexOf('data-role="extra"'),
  ], [1, 1, 1, 1, true]);
  // an extra's tile menu: no "Make it the main one", no Name field (the label is edited under the tile)
  const legacy = groupAssets([{ ...asset("face"), role: "solo" as CharacterRole, is_default: true, label: null }, { ...asset("face"), role: "full" as CharacterRole, label: "Mine" }]);
  check("(h) EX1 a row still carrying an AR1 sheet role (before phase-bp) reads as an extra: \"Solo sheet\" (its own label kept: \"Mine\"), no ★; no solo / full key", [
    legacy.extra.map((a) => [a.role, a.label, a.is_default]), "solo" in legacy, "full" in legacy,
  ], [[["extra", "Solo sheet", false], ["extra", "Mine", false]], false, false]);
}
{
  const C = await import("@/lib/characters");
  check("(h) EX1 the kinds: CHARACTER_ROLES = the four (the routes, the MCP's character tools); JOB_ROLES = the three slots; the words before phase-bp / for a missing label; emptyAssets has every kind", [
    C.CHARACTER_ROLES, C.JOB_ROLES, C.EXTRAS_MIGRATION, C.EXTRA_NEEDS_LABEL, Object.keys(emptyAssets()), "SHEET_ROLES" in C,
  ], [["face", "body", "expressions", "extra"], ["face", "body", "expressions"], "the extras migration is not applied yet", "An extra needs a label.", ["face", "body", "expressions", "extra"], false]);
  const page = readFileSync("src/components/characters/CharacterPage.tsx", "utf8");
  check("(h) EX1 the soft failure: the page reads GET /api/characters/roles and, for an extra while it answers false, says the words in a toast BEFORE anything is asked or uploaded (no label card, no uploadFile, no record); an extra waits for its label first", [
    /apiCall<[^>]*>\("GET", "\/api\/characters\/roles"/.test(page),
    /if \(role === EXTRA_ROLE && extrasReady\.ready === false\) \{\s*toast\(\{ title: CH_COPY\.extrasNotYet, detail: extrasReady\.words \}\);\s*return;/.test(page),
    page.indexOf("extrasReady.ready === false") < page.indexOf("setLabelling((l) => [...l") && page.indexOf("setLabelling((l) => [...l") < page.indexOf("await uploadFile(file"),
  ], [true, true, true]);
  const server = readFileSync("src/lib/charactersServer.ts", "utf8");
  check("(h) EX1 the server: the role check's 23514 on an extra → the words (409), never a thrown 500; an extra needs a label and never takes the ★ (add + update); the probe writes nothing (CHECK before the foreign key)", [
    /error\?\.code === "23514" && extra\) return \{ ok: false, status: 409, error: EXTRAS_MIGRATION \}/.test(server),
    /if \(extra && !input\.label\?\.trim\(\)\) return \{ ok: false, status: 400, error: EXTRA_NEEDS_LABEL \}/.test(server) && /let isDefault = !extra &&/.test(server),
    /a\.role === EXTRA_ROLE && change\.isDefault === true\) throw new AssetRefusal\(EXTRA_NO_DEFAULT\)/.test(server) && /a\.role === EXTRA_ROLE && change\.label !== undefined && !change\.label\?\.trim\(\)\) throw new AssetRefusal\(EXTRA_NEEDS_LABEL\)/.test(server),
    /character_id: NO_CHARACTER_ID/.test(server) && /role: EXTRA_ROLE, url: "about:blank"/.test(server) && /error\.code === "23503"/.test(server),
  ], [true, true, true, true]);
  const sql = readFileSync("supabase/phase-bp-extras.sql", "utf8");
  check("(h) EX1 the migration: FOR DANIEL TO REVIEW AND RUN, one transaction; the old check dropped first, solo → extra \"Solo sheet\" / full → extra \"Full sheet\" (a label kept, no ★), then the four kinds", [
    /FOR DANIEL TO REVIEW AND RUN/.test(sql), /^begin;$/m.test(sql) && /^commit;$/m.test(sql),
    sql.indexOf("drop constraint if exists character_assets_role_check") < sql.indexOf("where role = 'solo'") && sql.indexOf("where role = 'full'") < sql.indexOf("add constraint character_assets_role_check"),
    /set role = 'extra', label = coalesce\(label, 'Solo sheet'\), is_default = false\s+where role = 'solo';/.test(sql) && /set role = 'extra', label = coalesce\(label, 'Full sheet'\), is_default = false\s+where role = 'full';/.test(sql),
    /check \(role in \('face', 'body', 'expressions', 'extra'\)\)/.test(sql), !/\bdelete\b/i.test(sql.replace(/--.*$/gm, "")),
  ], [true, true, true, true, true, true]);
}

// (g) the server's words + readAgencyNames
check("(g) family + names", [familyOfId("alibaba/wan-3.0-prime/reference-to-video"), familyOfId("veed/lipsync"), prettyModelName("Wan-3.0-Prime"), sharedWords(["Nano Banana 2 Edit", "Nano Banana 2 Text-to-Image"]), workerUseName("Qwen 2.1 swap")], [
  "alibaba/wan-3.0-prime",
  "veed/lipsync",
  "Wan 3.0 Prime",
  "Nano Banana 2",
  "Qwen 2.1",
]);
check("(g) forUseName from the catalog", ["any", "video", "image", "qwen21-bfs", "alibaba/wan-3.0", "google/nano-banana-2"].map((t) => forUseName(t)), [
  null,
  "videos",
  "pictures",
  "Qwen 2.1",
  "Wan 3.0",
  "Nano Banana 2",
]);
check("(g) readAgencyNames: trimmed, blanks out, repeats out (first spelling kept)", readAgencyNames([" Valentine ", "", "valentine", "Elsa"]), { names: ["Valentine", "Elsa"] });
check("(g) readAgencyNames: absent / refused", [readAgencyNames(undefined), "error" in readAgencyNames("x"), "error" in readAgencyNames(["a".repeat(81)])], [{}, true, true]);

// VT2 (2026-10-25 — round 11 §2 + §4, open point 4): the character page's rows / squares · − · + float (+ the sound); the
// list has no control and the phone's strip "+" went (the dashed New character tile is the way in)
{
  const page = readFileSync("src/components/characters/CharacterPage.tsx", "utf8");
  const list = readFileSync("src/components/characters/Characters.tsx", "utf8");
  const css = readFileSync("src/components/characters/characters.css", "utf8");
  check("VT2 a character's page: shape · | · − · + · | · the sound in the floating control (the phone: the sound alone)", [
    /useViewTools\(\s*<ViewToolsView phone=\{phone\}>\s*\{ready && !phone && \(\s*<>\s*<ShapeZoomTools /.test(page), /<SoundTool phone=\{phone\} \/>/.test(page), /useStripTools|fd-tool"/.test(page),
  ], [true, true, false]);
  check("VT2 the list: no strip tool, no floating control; the New character tile stays; the foot 68 / 72", [/useStripTools|useViewTools|ch-ptool/.test(list), /className="ch-newtile"/.test(list), css.includes("padding:48px 0 68px;"), css.includes("padding:0 0 72px;font-size:15px}"), css.includes(".ch-ptool")], [false, true, true, true, false]);
}

// (i) MP1: "Made with" read in pages of 200 (madeWithPages.mergePage)
{
  const row = (id: string, created_at: string, status = "completed"): GenRow => ({ id, provider_job_id: null, status, prompt: null, params: null, image_urls: null, error: null, created_at });
  const T = (us: string) => `2026-10-20T10:00:00.${us}+00:00`;
  const prev = [row("r5", T("500000")), row("r4", T("400000"), "processing")];
  const page = [row("r4", T("400000")), row("r3", T("300001")), row("r2", T("300001")), row("r1", T("100002"))];
  const m = mergePage(prev, page, 4);
  check("(i) mergePage: one per id (the page's copy wins — r4 completed), newest first by created_at then id (r3 before r2 at the same microsecond)", [m.rows.map((r) => r.id), m.rows.find((r) => r.id === "r4")?.status], [["r5", "r4", "r3", "r2", "r1"], "completed"]);
  check("(i) mergePage: a full page → hasMore; oldest = the last row's RAW created_at (microseconds kept) + its id", [m.hasMore, m.oldest, m.oldestId], [true, "2026-10-20T10:00:00.100002+00:00", "r1"]);
  const twins = mergePage([], [row("s9", T("300001")), row("s2", T("300001")), row("s5", T("300001"))], 3);
  check("(i) mergePage: twins (a carousel's slides share one created_at) → the cursor is the lowest id at that time", [twins.rows.map((r) => r.id), twins.oldest, twins.oldestId], [["s9", "s5", "s2"], T("300001"), "s2"]);
  const short = mergePage(m.rows, [row("r0", T("000003"))], 4);
  check("(i) mergePage: a short page → no more; the older row appended, oldest moves down", [short.hasMore, short.rows.map((r) => r.id), short.oldest], [false, ["r5", "r4", "r3", "r2", "r1", "r0"], T("000003")]);
  check("(i) mergePage: an empty page → no more, the rows kept, oldest unchanged; nothing at all → [] / null", [mergePage(prev, [], 200).hasMore, mergePage(prev, [], 200).rows.length, mergePage(prev, [], 200).oldest, mergePage([], [], 200)], [false, 2, T("400000"), { rows: [], hasMore: false, oldest: null, oldestId: null }]);
  check("(i) mergePage: a page out of order comes out newest first; the first read counts as a page (200 of 200 → more)", [
    mergePage([], [row("a", T("100000")), row("c", T("300000")), row("b", T("200000"))], 3).rows.map((r) => r.id),
    mergePage([], Array.from({ length: 200 }, (_, i) => row(`x${i}`, `2026-10-${String(1 + (i % 28)).padStart(2, "0")}T00:00:00+00:00`)), 200).hasMore,
  ], [["c", "b", "a"], true]);
  check("(i) newestFirst: created_at descending, then id descending", [newestFirst(row("a", T("1")), row("b", T("2"))) > 0, newestFirst(row("b", T("1")), row("a", T("1"))) < 0, newestFirst(row("a", T("1")), row("a", T("1")))], [true, true, 0]);
  const ID = "bb767d08-7ecf-48e6-995b-06ff2ac7f056";
  check("(i) the one match (src/lib/characterRows.ts): X as any subject; a non-UUID → the column alone", [characterRowsFilter(ID), characterRowsFilter("legacy")], [
    `character_id.eq.${ID},params->characterIds.cs.["${ID}"],params->run->>characterId.eq.${ID}`, "character_id.eq.legacy",
  ]);
  const data = readFileSync("src/components/characters/useCharacterData.ts", "utf8");
  check("(i) useCharacterData: re-exports the lib's match (no copy of the words); loadMore reads below the cursor (created_at, then id) with the same match, newest first by both, 200 a page; the first page ordered the same", [
    /import \{ characterRowsFilter \} from "@\/lib\/characterRows";/.test(data), /export \{ characterRowsFilter \};/.test(data), /UUID_RE/.test(data),
    /newest\(madeWithSelect\(id\)\.or\(olderThanFilter\(\{ at: s\.oldest, id: s\.oldestId \}\)\)\)\.limit\(MADE_WITH_LIMIT\)/.test(data)
      && /q\.order\("created_at", \{ ascending: false \}\)\.order\("id", \{ ascending: false \}\)/.test(data) && /await newest\(madeWithSelect\(id\)\)\.limit\(MADE_WITH_LIMIT\)/.test(data) && !/\.lt\("created_at"/.test(data),
    /\.or\(characterRowsFilter\(id\)\)\s*\.or\(NOT_AUDIO\)\s*\.is\("archived_at", null\)\s*\.is\("dismissed_at", null\)/.test(data),
  ], [true, true, false, true, true]);
  const c0 = { id: ID, name: "Anna", agency_names: [], assets: emptyAssets() } as unknown as CharacterWithAssets;
  const mw = (more?: { hasMore: boolean; loadingMore: boolean; loadMore: () => Promise<boolean> }) =>
    renderToStaticMarkup(h(MadeWith as never, { c: c0, characters: [c0], jobs: [], count: 1032, shape: "rows", size: 2, ...(more ? { more } : {}) } as never));
  const idle = mw({ hasMore: true, loadingMore: false, loadMore: async () => true });
  const busy = mw({ hasMore: true, loadingMore: true, loadMore: async () => true });
  check("(i) the sentinel after the grid: empty while idle (0 px — nothing said), \"Reading…\" while a page is read; the heading's count untouched", [
    idle.includes('<div class="ch-more" data-testid="made-with-more"></div>'), busy.includes('<div class="ch-more" data-testid="made-with-more">Reading…</div>'), idle.indexOf("ch-madegrid") < idle.indexOf("ch-more"), idle.includes('<span class="s tnum">1032</span>'), CH_COPY.reading,
  ], [true, true, true, true, "Reading…"]);
  const css = readFileSync("src/components/characters/characters.css", "utf8");
  const mwSrc = readFileSync("src/components/characters/MadeWith.tsx", "utf8");
  check("(i) the sentinel: one observer rooted at .ch-scroll, 800 px ahead; asks only with more and nothing in flight; .ch-more:empty is 0 px", [
    /useMoreSentinel\("\.ch-scroll", !!more && more\.hasMore && !more\.loadingMore, /.test(mwSrc), /\.ch-more:empty\{height:0;padding:0;margin-top:-10px\}/.test(css),
    /rootMargin: MORE_ROOT_MARGIN/.test(readFileSync("src/lib/ui/useMoreSentinel.ts", "utf8")), /MORE_AHEAD_PX = 800;/.test(readFileSync("src/lib/ui/useMoreSentinel.ts", "utf8")) && /MORE_ROOT_MARGIN = `0px 0px \$\{MORE_AHEAD_PX\}px 0px`/.test(readFileSync("src/lib/ui/useMoreSentinel.ts", "utf8")),
  ], [true, true, true, true]);
}

// (j) LG1: the live tick reads only the in-flight rows (madeWithPages inflightIds / mergeById)
{
  const row = (id: string, created_at: string, status = "completed", over: Partial<GenRow> = {}): GenRow => ({ id, provider_job_id: null, status, prompt: null, params: { seed: 1 }, image_urls: null, error: null, created_at, ...over });
  const T = (us: string) => `2026-10-28T10:00:00.${us}+00:00`;
  check("(j) isInflightRow: pending / processing; completed, failed, error, cancelled are final", ["pending", "processing", "completed", "failed", "error", "cancelled"].map((st) => isInflightRow({ status: st })), [true, true, false, false, false, false]);
  const rows = [row("r6", T("600000"), "processing"), row("r5", T("500000")), row("r4", T("400000"), "pending"), row("r3", T("300000"), "error"), row("r2", T("200000"), "cancelled"), row("r1", T("100000"), "processing")];
  check("(j) inflightIds: the in-flight rows, newest first (the rows' order), ≤ 40", [inflightIds(rows), INFLIGHT_READ_MAX, inflightIds(Array.from({ length: 50 }, (_, i) => row(`p${i}`, T(String(999999 - i)), "processing"))).length], [["r6", "r4", "r1"], 40, 40]);
  const copy = <V,>(v: V): V => JSON.parse(JSON.stringify(v)) as V;
  check("(j) mergeById: the same rows read again (fresh copies) → the very same array", mergeById(rows, copy([rows[0], rows[2]])) === rows, true);
  const done = { ...copy(rows[0]), status: "completed", image_urls: ["https://storage.realstagram.ai/g/r6.mp4"], completed_at: T("700000") };
  const m = mergeById(rows, [done, copy(rows[2])]);
  check("(j) mergeById: a settled row replaces its own in place; the order kept; every other row the same object", [m !== rows, m.map((r) => r.id), m[0].status, m[0].image_urls, m.slice(1).every((r, i) => r === rows[i + 1])], [true, ["r6", "r5", "r4", "r3", "r2", "r1"], "completed", ["https://storage.realstagram.ai/g/r6.mp4"], true]);
  check("(j) mergeById: an answered row not held is not added; a held row not answered is kept; nothing answered → the same array", [mergeById(rows, [row("x9", T("900000"))]) === rows, mergeById(rows, [done]).length, mergeById(rows, []) === rows], [true, 6, true]);
  check("(j) mergeById: the jsonb compared by its text (a progress that moved → a new array)", [mergeById(rows, [{ ...copy(rows[0]), params: { seed: 1 } }]) === rows, mergeById(rows, [{ ...copy(rows[0]), params: { seed: 1, progress: { pct: 40 } } }]) !== rows], [true, true]);
  const data = readFileSync("src/components/characters/useCharacterData.ts", "utf8");
  const tick = data.slice(data.indexOf("// LG1: the live tick"), data.indexOf("// the next older page (see the header)"));
  check("(j) useMadeWith: `live` = an in-flight row; the 15 s tick reads only those by id with the same match and lays them over (committed only on a change); the interval never reads the first page", [
    /const live = \(rows \?\? \[\]\)\.some\(isInflightRow\);/.test(data), /setInterval\(\(\) => void tick\(\), MADE_WITH_LIVE_MS\)/.test(data), /MADE_WITH_LIVE_MS = 15_000;/.test(data),
    /const ids = inflightIds\(s\.rows\);[\s\S]*await madeWithSelect\(id\)\.in\("id", ids\);/.test(tick), /const rows = mergeById\(cur\.rows, data as GenRow\[\]\);\s*if \(rows !== cur\.rows\) commit\(\{ \.\.\.cur, rows \}\);/.test(tick),
    /limit\(|mergePage|load\(/.test(tick), /setInterval\(\(\) => void load\(\)/.test(data),
  ], [true, true, true, true, true, false, false]);
  check("(j) the first page: on the mount and on the window's focus, ≤ once per 15 s since the last first-page read", [
    /lastFirst\.current = Date\.now\(\);\s*const \{ data, error: e \} = await newest\(madeWithSelect\(id\)\)\.limit\(MADE_WITH_LIMIT\);/.test(data),
    /const onFocus = \(\) => \{\s*if \(Date\.now\(\) - lastFirst\.current >= MADE_WITH_LIVE_MS\) void load\(\);\s*\};\s*window\.addEventListener\("focus", onFocus\);/.test(data),
  ], [true, true]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
