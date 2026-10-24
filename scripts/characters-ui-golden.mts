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
//   (h) AR1 (2026-10-24): the Solo sheet · Full sheet sections, the roles, the soft failure before phase-bi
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
import { emptyAssets, type CharacterAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { familyOfId, forUseName, prettyModelName, sharedWords, workerUseName } from "@/lib/charactersUses";
import { readAgencyNames } from "@/lib/charactersServer";

const comp = <T,>(m: T): T => (typeof m === "function" ? m : (m as unknown as { default: T }).default);
const AgencyNames = comp(AgencyNamesMod);
const References = comp(ReferencesMod);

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
check("(f) the groups", [count(rd, ">Face<"), count(rd, ">Body<"), count(rd, ">Expression sheet<"), count(rd, ">Solo sheet<"), count(rd, ">Full sheet<")], [1, 1, 1, 1, 1]);
check("(f) the tags in order", [...rd.matchAll(/<span class="tag">([^<]*)<\/span>/g)].map((m) => m[1]), ["Main · every model", "For Nano Banana 2", "Main · Wan 3.0", "For Qwen 2.1"]);
check("(f) the add tiles (the empty sheet group is the big one)", [count(rd, "Add a face<"), count(rd, "Add a full-length body shot<"), count(rd, 'class="ch-addref big" title="Add an expression sheet"')], [1, 1, 1]);
check("(f) desktop tiles are buttons (the menu); the phone's are not", [count(rd, '<button type="button" class="pic"'), count(refs(true), '<button type="button" class="pic"')], [4, 0]);

// (h) AR1 (2026-10-24): the two sheet roles — Solo sheet · Full sheet sections (the same component), the roles everywhere
check("(h) AR1 the five sections in order: Face · Body · Expression sheet · Solo sheet · Full sheet (data-role); each empty sheet group has the big add tile with its words", [
  [...rd.matchAll(/class="ch-group" data-role="(\w+)"><span class="gl">([^<]+)</g)].map((m) => `${m[1]}:${m[2]}`),
  count(rd, 'class="ch-addref big" title="Add a solo sheet: one front picture"'), count(rd, 'class="ch-addref big" title="Add a full sheet: face, expressions and body in one picture"'),
  count(rd, 'id="ch-file-solo"'), count(rd, 'id="ch-file-full"'),
], [["face:Face", "body:Body", "expressions:Expression sheet", "solo:Solo sheet", "full:Full sheet"], 1, 1, 1, 1]);
{
  const withSheets: CharacterWithAssets = { ...elena, assets: { ...elena.assets, solo: [asset("solo", { is_default: true }), asset("solo")], full: [asset("full", { is_default: true })] } };
  const rs = renderToStaticMarkup(h(References, { c: withSheets, names, uses: [], pending: [], working: new Set<string>(), onAddFiles: noop, onMakeMain: noop, onSetUse: noop, onSetLabel: noop, onRemove: noop }));
  const group = (role: string) => rs.slice(rs.indexOf(`data-role="${role}"`), rs.indexOf("</div></div>", rs.indexOf(`data-role="${role}"`)));
  check("(h) AR1 versions + ★ in a sheet group: the main tile first (its tag), the second version after it, the small add tile", [
    count(group("solo"), 'class="ch-ref main"'), count(group("solo"), 'class="ch-ref"'), count(group("solo"), 'class="ch-addref" title="Add a solo sheet: one front picture"'), count(group("full"), 'class="ch-ref main"'),
    [...group("solo").matchAll(/<span class="tag">([^<]*)<\/span>/g)].map((m) => m[1]),
  ], [1, 1, 1, 1, ["Main · every model", "Not used yet"]]);
}
{
  const C = await import("@/lib/characters");
  check("(h) AR1 the roles: CHARACTER_ROLES = the five (the routes, the MCP's character tools); JOB_ROLES = the three a video job takes; the sheet roles; the words before phase-bi; emptyAssets has every role", [
    C.CHARACTER_ROLES, C.JOB_ROLES, C.SHEET_ROLES, C.SHEET_ROLES_MIGRATION, Object.keys(emptyAssets()),
  ], [["face", "body", "expressions", "solo", "full"], ["face", "body", "expressions"], ["solo", "full"], "the sheet-roles migration is not applied yet", ["face", "body", "expressions", "solo", "full"]]);
  const page = readFileSync("src/components/characters/CharacterPage.tsx", "utf8");
  check("(h) AR1 the soft failure: the page reads GET /api/characters/roles and, for a sheet role while it answers false, says the words in a toast BEFORE anything is uploaded (no uploadFile, no record)", [
    /apiCall<[^>]*>\("GET", "\/api\/characters\/roles"/.test(page),
    /if \(SHEET_ROLES\.includes\(role\) && sheetRoles\.ready === false\) \{\s*toast\(\{ title: CH_COPY\.sheetsNotYet, detail: sheetRoles\.words \}\);\s*return;/.test(page),
    page.indexOf("sheetRoles.ready === false") < page.indexOf("await uploadFile(file"),
  ], [true, true, true]);
  const server = readFileSync("src/lib/charactersServer.ts", "utf8");
  check("(h) AR1 the server: the role check's 23514 on a sheet role → the words (409), never a thrown 500; the probe writes nothing (CHECK before the foreign key)", [
    /error\?\.code === "23514" && SHEET_ROLES\.includes\(role\)\) return \{ ok: false, status: 409, error: SHEET_ROLES_MIGRATION \}/.test(server),
    /character_id: NO_CHARACTER_ID/.test(server) && /error\.code === "23503"/.test(server),
  ], [true, true]);
  const sql = readFileSync("supabase/phase-bi-sheet-roles.sql", "utf8");
  check("(h) AR1 the migration: FOR DANIEL TO REVIEW AND RUN, one transaction, drop-if-exists + add — the five roles", [
    /FOR DANIEL TO REVIEW AND RUN/.test(sql), /^begin;$/m.test(sql) && /^commit;$/m.test(sql), /drop constraint if exists character_assets_role_check/.test(sql),
    /check \(role in \('face', 'body', 'expressions', 'solo', 'full'\)\)/.test(sql),
  ], [true, true, true, true]);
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

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
