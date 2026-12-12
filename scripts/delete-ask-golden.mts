// DN3 (2026-12-12, Adam) — a confirm window on EVERY Library delete, with « Also delete its clean outfit » (ticked) and
// « Also delete its raw photo » (not ticked). Offline, free, pure + the wiring read from the source. Pins:
//   A  deletePlanOf: the picked (once, either case), the clean outfits made from picked raws and the raws of picked outfits —
//      only those not picked and still in the Library; the models that hold any picked picture (roster order)
//   B  deleteChecksOf / deleteIdsOf: the boxes (clean ticked, raw not), none without partners; the ids = picked + ticked
//   C  the words: title, body (models named, "Media › Trash"), the boxes, the confirm's count
//   D  the wiring: PictureMenu's trash and LibraryBody's removeIds both ask first; Delete in her folder's bars (desktop + phone);
//      the dialog's boxes (confirmChecks) in the shared ConfirmHost; no native dialog
//   E  the window opens AT ONCE: askDelete never awaits the pairs before asking (the boxes come later, the Delete held
//      until then); a nameless picture ("_") is « this picture »
//                                                                     npm run delete-ask:golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DELETE_WORDS, deleteChecksOf, deleteIdsOf, deletePlanOf, shownName } from "@/components/library/deleteAsk";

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

const ISA = "c1";
const VAL = "c2";
const roster = [{ id: VAL, name: "Valentine" }, { id: ISA, name: "Isa" }, { id: "c3", name: "Aria" }];
const items = new Map([
  ["r1", { id: "r1", characters: [ISA] }],
  ["r2", { id: "r2", characters: [VAL] }],
  ["k1", { id: "k1", characters: [ISA, VAL] }],
  ["k2", { id: "k2", characters: [ISA] }],
  ["k3", { id: "k3", characters: [] }],
  ["p1", { id: "p1", characters: [] }],
]);
const itemOf = (id: string) => items.get(id.toLowerCase());
// r1 → k1, k2 · r2 → k3 · rGone (not in the Library any more) → k3
const pairs = [{ raw: "r1", clean: "k1" }, { raw: "r1", clean: "k2" }, { raw: "r2", clean: "k3" }, { raw: "rGone", clean: "k3" }];

section("A  deletePlanOf");
check("A1 a raw → its clean outfits; its models", deletePlanOf(["r1"], pairs, itemOf, roster), { ids: ["r1"], cleans: ["k1", "k2"], raws: [], models: ["Isa"] });
check("A2 a clean → its raws still in the Library (rGone left out; the pairs' order); its models in roster order", deletePlanOf(["k3", "k1"], pairs, itemOf, roster), { ids: ["k3", "k1"], cleans: [], raws: ["r1", "r2"], models: ["Valentine", "Isa"] });
check("A3 a partner picked too is not offered again; ids once, either case", deletePlanOf(["R1", "k1", "r1"], pairs, itemOf, roster), { ids: ["R1", "k1"], cleans: ["k2"], raws: [], models: ["Valentine", "Isa"] });
check("A4 a picture with no pair, no model", deletePlanOf(["p1"], pairs, itemOf, roster), { ids: ["p1"], cleans: [], raws: [], models: [] });

section("B  the boxes and the ids");
{
  const plan = deletePlanOf(["r1", "k3"], pairs, itemOf, roster);
  const checks = deleteChecksOf(plan, (id) => `https://x/${id}.jpg`);
  check("B1 clean ticked, raw not; thumbnails", checks, [
    { key: "clean", label: "Also delete their 2 clean outfits", on: true, thumbs: ["https://x/k1.jpg", "https://x/k2.jpg"] },
    { key: "raw", label: "Also delete their raw photo", on: false, thumbs: ["https://x/r2.jpg"] },
  ]);
  check("B2 ids = picked + ticked", [deleteIdsOf(plan, { clean: true, raw: false }), deleteIdsOf(plan, { clean: false, raw: true }), deleteIdsOf(plan, {})], [["r1", "k3", "k1", "k2"], ["r1", "k3", "r2"], ["r1", "k3"]]);
  check("B3 no partner → no box", deleteChecksOf(deletePlanOf(["p1"], pairs, itemOf, roster), () => null), []);
}

section("C  the words");
check("C1", [
  DELETE_WORDS.title(1, "03-pink-knit"), DELETE_WORDS.title(3, ""),
  DELETE_WORDS.body(1, ["Isa"]), DELETE_WORDS.body(2, ["Isa", "Valentine"]), DELETE_WORDS.body(1, []), DELETE_WORDS.body(5, ["A", "B", "C", "D", "E"]),
  DELETE_WORDS.alsoClean(1, 1), DELETE_WORDS.alsoRaw(1, 2), DELETE_WORDS.confirm(1), DELETE_WORDS.confirm(4),
], [
  "Delete “03-pink-knit”?", "Delete 3 pictures?",
  "It leaves the Library for every model that has it (Isa). You can restore it from Media › Trash.",
  "They leave the Library for every model that has them (Isa and Valentine). You can restore them from Media › Trash.",
  "It leaves the Library. You can restore it from Media › Trash.",
  "They leave the Library for every model that has them (A, B, C +2). You can restore them from Media › Trash.",
  "Also delete its clean outfit", "Also delete its 2 raw photos", "Delete", "Delete 4 pictures",
]);

section("D  the wiring");
{
  const menu = strip(src("src/components/library/PictureMenu.tsx"));
  const trash = menu.slice(menu.indexOf("async function trash("));
  check("D1 PictureMenu's trash asks first (deleteAsk), then deletes the answer", /const asked = await askDelete\(/.test(trash) && trash.indexOf("askDelete(") < trash.indexOf("trashWardrobeItem("), true);
  const body = strip(src("src/components/library/LibraryBody.tsx"));
  const rm = body.slice(body.indexOf("async function removeIds("), body.indexOf("async function makeFolder("));
  check("D2 LibraryBody's removeIds asks first (deleteAsk), no plain confirm", [/await askDelete\(pick, \{ items, roster \}\)/.test(rm), /\bconfirm\(/.test(rm)], [true, false]);
  const page = strip(src("src/components/library/LibraryPage.tsx"));
  check("D3 Delete in her folder's bars, desktop and phone", [/const herDel = \(look: "bar" \| "phone"\) =>\s*body\.charFolder \?/.test(page), /\{herDel\("bar"\)\}/.test(page), /\{herDel\("phone"\)\}/.test(page), /pictureOps\.trash\(\[\.\.\.body\.sel\], body\.menuHost\.dropSel\)/.test(page)], [true, true, true, true]);
  const dlg = strip(src("src/components/ui/Dialog.tsx"));
  check("D4 the boxes live in the shared ConfirmHost; no native dialog anywhere on the path", [
    /export function confirmChecks\(/.test(dlg), /type="checkbox"/.test(dlg), /req\?\.resolve\(a, ticks\)/.test(dlg),
    /\b(?:window\.)(?:alert|confirm|prompt)\(/.test(dlg + strip(src("src/components/library/deleteAsk.ts")) + trash + rm),
  ], [true, true, true, false]);
}

section("E  at once, and a name worth showing");
{
  const ask = strip(src("src/components/library/deleteAsk.ts"));
  const fn = ask.slice(ask.indexOf("export async function askDelete("));
  check("E1 askDelete asks before the pairs come (no await before confirmChecks; checks = a promise; a waiting note)", [
    fn.indexOf("await ") === fn.indexOf("await confirmChecks("), /const checks = Promise\.race\(\[fetchOutfitPairs\(\), late\]\)/.test(fn), /waitingNote: DELETE_WORDS\.waiting\(/.test(fn),
  ], [true, true, true]);
  const dlg = strip(src("src/components/ui/Dialog.tsx"));
  check("E2 the host: the confirm held while waiting, the late boxes only on the question still up", [
    /disabled=\{busy \|\| waiting\}/.test(dlg), /if \(open\.current !== ev\) return;/.test(dlg), /setWaiting\(!!ev\.checksLater\)/.test(dlg),
  ], [true, true, true]);
  check("E3 names", [shownName("_"), shownName("-__-"), shownName(""), shownName("03-pink-knit"), shownName("été"), DELETE_WORDS.title(1, null), DELETE_WORDS.waiting(1), DELETE_WORDS.waiting(3)],
    [null, null, null, "03-pink-knit", "été", "Delete this picture?", "Looking for its clean outfit or raw photo…", "Looking for their clean outfit or raw photo…"]);
}

console.log(`\n${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
process.exit(0);
