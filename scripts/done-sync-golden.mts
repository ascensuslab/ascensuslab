// DN1 (2026-12-12, Adam) — "Done" in her Raw means an outfit was extracted from the picture. Offline, free, pure + the
// wiring read from the source. Pins:
//   A  doneRevertsOf: an outfit deleted → each raw it was made from with NO outfit left leaves Done (raw/done and a folder
//      under it) for every model, to her Raw; a raw still paired, a link in Raw / Clean, an unknown raw → untouched
//   B  doneRedoesOf: an outfit put back → its raws in Raw (or a folder under it) go to Done for every model; Done / Clean
//      untouched; madeFromOf reads a row's made_from (lowercased, deduped; anything else → [])
//   C  uploadViewOf / uploadTargetOf / uploadCaptionOf: an upload with her Done (or a folder under it) open lands in her Raw;
//      her Raw, her Clean, a folder of hers, Pictures as before
//   D  the wiring: deleteWardrobeItem (both paths) → revertDoneOfDeleted; restoreTrash reads the Trash rows before and
//      calls redoneOfRestored; the page's drop overlay uses uploadViewOf; every move a compare-and-set (casRevertLinks)
//                                                                     npm run done-sync:golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { doneRedoesOf, doneRevertsOf, madeFromOf } from "@/lib/wardrobeDoneSync";
import { uploadCaptionOf, uploadTargetOf, uploadViewOf } from "@/components/library/libraryModel";

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
const strip = (s: string) => s.replace(/\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}\n   got:  ${g}\n   want: ${w}`);
  }
}
const section = (s: string) => console.log(`\n── ${s}`);

const R1 = "aaaaaaaa-0000-0000-0000-000000000001";
const R2 = "aaaaaaaa-0000-0000-0000-000000000002";
const R3 = "aaaaaaaa-0000-0000-0000-000000000003";
const VAL = "c1000000-0000-0000-0000-000000000001";
const ISA = "c2000000-0000-0000-0000-000000000002";

section("A  doneRevertsOf");
{
  const links = new Map([
    [R1, [{ character: VAL, path: "raw/done" }, { character: ISA, path: "raw/done/winter" }]],
    [R2, [{ character: VAL, path: "raw/done" }]],
    [R3, [{ character: VAL, path: "raw" }, { character: ISA, path: "clean" }]],
  ]);
  check("A1 no outfit left → every model's Done link to Raw, grouped per (model, path)", doneRevertsOf([R1], links, new Set()), [
    { character: VAL, to: "raw/done", from: "raw", ids: [R1] },
    { character: ISA, to: "raw/done/winter", from: "raw", ids: [R1] },
  ]);
  check("A2 a raw still paired stays in Done", doneRevertsOf([R1, R2], links, new Set([R1])), [{ character: VAL, to: "raw/done", from: "raw", ids: [R2] }]);
  check("A3 Raw / Clean links untouched", doneRevertsOf([R3], links, new Set()), []);
  check("A4 an unknown raw, none asked → nothing", [doneRevertsOf(["ffffffff-0000-0000-0000-000000000009"], links, new Set()), doneRevertsOf([], links, new Set())], [[], []]);
  check("A5 ids either case, one group per (model, path)", doneRevertsOf([R1.toUpperCase(), R2], links, new Set()), [
    { character: VAL, to: "raw/done", from: "raw", ids: [R1, R2] },
    { character: ISA, to: "raw/done/winter", from: "raw", ids: [R1] },
  ]);
}

section("B  doneRedoesOf · madeFromOf");
{
  const links = new Map([
    [R1, [{ character: VAL, path: "raw" }, { character: ISA, path: "raw/beach" }]],
    [R2, [{ character: VAL, path: "raw/done" }, { character: ISA, path: "clean" }]],
  ]);
  check("B1 Raw and a folder under it → Done, every model", doneRedoesOf([R1], links), [
    { character: VAL, to: "raw", from: "raw/done", ids: [R1] },
    { character: ISA, to: "raw/beach", from: "raw/done", ids: [R1] },
  ]);
  check("B2 Done / Clean untouched", doneRedoesOf([R2], links), []);
  check("B3 madeFromOf", [madeFromOf({ made_from: [R1.toUpperCase(), R1, "", 3] }), madeFromOf({ made_from: null }), madeFromOf(null), madeFromOf("x")], [[R1], [], [], []]);
}

section("C  uploads never land in Done");
{
  const done = { folder: `character:${VAL}/raw/done`, kind: null };
  check("C1 her Done → her Raw (view, target)", [uploadViewOf(done).folder, uploadTargetOf(done)], [`character:${VAL}/raw`, { folder: "outfits", characterId: VAL, path: "raw" }]);
  check("C2 a folder under Done → her Raw", uploadTargetOf({ folder: `character:${VAL}/raw/done/winter`, kind: null }).path, "raw");
  check("C3 her Raw, her Clean, a folder of hers, her row as before", [
    uploadTargetOf({ folder: `character:${VAL}/raw`, kind: null }).path,
    uploadTargetOf({ folder: `character:${VAL}/clean/gym girl`, kind: null }).path,
    uploadTargetOf({ folder: `character:${VAL}/raw/beach`, kind: null }).path,
    uploadTargetOf({ folder: `character:${VAL}`, kind: null }).path,
  ], ["raw", "clean/gym girl", "raw/beach", "clean"]);
  check("C4 Pictures as before", uploadTargetOf({ folder: null, kind: null }), { folder: "outfits", characterId: null, path: null });
  const roster = [{ id: VAL, name: "Valentine" }] as never[];
  check("C5 the caption says Raw", uploadCaptionOf(done, roster), uploadCaptionOf({ folder: `character:${VAL}/raw`, kind: null }, roster));
}

section("D  the wiring");
{
  const server = strip(src("src/lib/wardrobeServer.ts"));
  const del = server.slice(server.indexOf("export async function deleteWardrobeItem"), server.indexOf("const likeUnder"));
  check("D1 deleteWardrobeItem: both paths call revertDoneOfDeleted with made_from", (del.match(/revertDoneOfDeleted\(admin, userId, .*?\.flatMap\(madeFromOf\)\)/g) ?? []).length, 2);
  const store = strip(src("src/lib/trash/store.ts"));
  const rest = store.slice(store.indexOf("export async function restoreTrash"));
  check("D2 restoreTrash reads the pictures before restoring, then redoneOfRestored", [
    rest.indexOf("libraryPicturesIn(admin, userId, own)") >= 0 && rest.indexOf("libraryPicturesIn(admin, userId, own)") < rest.indexOf('admin.rpc("trash_restore"'),
    /redoneOfRestored\(admin, userId, back\)/.test(rest),
  ], [true, true]);
  const body = strip(src("src/components/library/LibraryBody.tsx"));
  check("D3 the drop overlay's words use uploadViewOf", /uploadWords: viewWords\(uploadViewOf\(view\), roster\)/.test(body), true);
  const sync = strip(src("src/lib/wardrobeDoneSync.ts"));
  check("D4 every move a compare-and-set, no plain link write", [(sync.match(/casRevertLinks\(admin, accountId, groups\)/g) ?? []).length, /writeCharacterLinks|\.update\(|\.upsert\(/.test(sync)], [2, false]);
}

console.log(`\n${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
process.exit(0);
