// RD5a — the Library's right-click menu, « Remove from » and Delete (2026-12-07, Adam: « In All outfits, right-clicking an
// outfit does nothing … I cannot remove outfits from some models' wardrobe … delete an outfit for one model, or delete it
// altogether … keep a trash »; docs/changes/2026-12-07-rd5a-context-menu.md). The pure rules of
// src/components/library/pictureMenuModel.ts, the menu's placement (ui/ContextMenu.tsx placeMenu) and the Trash label:
//   A  menuTargets — Finder's rule (a picture of the selection → the selection; another → that one, and it becomes the
//      selection when one exists; never kept silently)
//   B  menuRows — the rows per status (Clean / Raw / Done), per selection (one / several), per place (All outfits / her folder)
//   C  removeCandidates — the models holding at least one picture, by name, with their count
//   D  removePlan / removeTally — one link write per model with only her pictures; partial failures counted
//   E  deleteStep — more than 10 pictures → a second click; the labels
//   F  the toasts' words (namesShort), the partial failures
//   G  the Trash label of a removed link (« <picture> · removed from <model> »)
//   H  placeMenu — the menu stays inside the window
//   I  the wiring: tiles only, no native dialog / select, every button tipped, ≤ 6 calls at once, Undo + Open Trash
//                                                                     npm run context-menu:golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as P from "@/components/library/pictureMenuModel";
import { linksTrashLabel } from "@/lib/trash/model";
import { placeMenu } from "@/components/ui/ContextMenu";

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
const keys = (rows: readonly P.MenuRow[]) => rows.map((r) => r.key);

const ISA = { id: "isa", name: "Isa" };
const ELENA = { id: "elena", name: "Elena" };
const ANNA = { id: "anna", name: "Anna Lush" };
const roster = [ISA, ELENA, ANNA, { id: "zoe", name: "Zoé" }];
const pic = (id: string, status: P.PictureStatus | null, holders: string[]): P.MenuPic => ({ id, status, holders });
const ALL: P.MenuPlace = { kind: "all" };
const HER: P.MenuPlace = { kind: "folder", her: ISA, rawTodo: true };

section("A menuTargets — Finder's rule");
{
  check("A 1 no selection: the picture alone, the selection unchanged", P.menuTargets("a", new Set()), { ids: ["a"], nextSel: null });
  check("A 2 a picture of the selection: the whole selection", P.menuTargets("b", new Set(["a", "b", "c"])), { ids: ["a", "b", "c"], nextSel: null });
  check("A 3 a picture outside the selection: that one, and it becomes the selection", P.menuTargets("z", new Set(["a", "b"])), { ids: ["z"], nextSel: ["z"] });
}

section("B menuRows — per status, selection and place");
{
  const clean = pic("c1", "clean", ["isa"]);
  const raw = pic("r1", "raw", ["isa", "elena"]);
  const done = pic("d1", "done", ["elena"]);
  const free = pic("u1", "clean", []);
  const cf: P.CleanFacts = { show: true, n: 1, off: false, tip: "Runs your template" };
  // RD5b repin (B 1–4, B 9): « View larger » first for one picture
  // RD5d repin (B 1–4, B 9; Adam): no « Open details », no « Open original »
  check("B 1 All outfits · one Clean", keys(P.menuRows([clean], ALL)), ["view", "studio-use", "assign", "remove-from", "rename", "sep", "delete"]);
  check("B 2 All outfits · one Raw (Clean outfit, then Extract in Studio)", keys(P.menuRows([raw], ALL, cf)), ["view", "clean", "studio-extract", "assign", "remove-from", "rename", "sep", "delete"]);
  check("B 3 All outfits · one Done → See extracted outfit", keys(P.menuRows([done], ALL)), ["view", "see-extracted", "assign", "remove-from", "rename", "sep", "delete"]);
  check("B 4 an unassigned picture: no Remove from", keys(P.menuRows([free], ALL)), ["view", "studio-use", "assign", "rename", "sep", "delete"]);
  const many = P.menuRows([raw, pic("r2", "raw", [])], ALL, { show: true, n: 2, off: false, tip: "t" });
  check("B 5 two Raw pictures: no single-picture rows; « Clean outfits (2) »", [keys(many), many.find((r) => r.key === "clean")?.label], [["clean", "assign", "remove-from", "sep", "delete"], "Clean outfits (2)"]);
  check("B 6 the Clean row's label for one: « Clean outfit »", P.menuRows([raw], ALL, cf).find((r) => r.key === "clean")?.label, "Clean outfit");
  const off = P.menuRows([raw], ALL, { show: true, n: 0, off: true, tip: "These photos are already being cleaned." }).find((r) => r.key === "clean");
  check("B 7 a Clean row off carries its reason", [off?.off, off?.label], ["These photos are already being cleaned.", "Clean outfits (0)"]);
  check("B 8 no Clean facts (not the Raw tab / not her Raw) → no Clean row", keys(P.menuRows([raw], ALL, null)).includes("clean"), false);
  check("B 9 her folder · one of hers: Remove from <her> and Move to…, no Assign / Remove from…", keys(P.menuRows([clean], HER)), ["view", "studio-use", "remove-her", "move-to", "rename", "sep", "delete"]);
  check("B 10 her folder: the Remove row names her", P.menuRows([clean], HER).find((r) => r.key === "remove-her")?.label, "Remove from Isa");
  check("B 11 mixed statuses: no status rows", keys(P.menuRows([clean, raw], ALL, cf)), ["assign", "remove-from", "sep", "delete"]);
  check("B 12 every row but the separator has a hover tip; Delete is the danger row and the last", [
    P.menuRows([raw], ALL, cf).filter((r) => r.key !== "sep").every((r) => r.tip.length > 10),
    P.menuRows([raw], ALL, cf).at(-1),
  ], [true, { key: "delete", label: "Delete", tip: P.PICTURE_MENU_WORDS.delTip, danger: true }]);
  check("B 13 the Remove from tip says the pictures stay (unassigned) and can come back", /stay in the Library \(unassigned if no model is left\)/.test(P.PICTURE_MENU_WORDS.removeFromTip) && /Trash/.test(P.PICTURE_MENU_WORDS.removeFromTip), true);
  check("B 14 nothing → no rows", P.menuRows([], ALL), []);
  // RD5d: the two rows are gone everywhere, and a menu never opens on a separator
  const her2 = P.menuRows([pic("x1", "clean", []), pic("x2", "raw", [])], HER);
  check("B 17 RD5d no Open details / Open original anywhere; several pictures in her folder, none hers → Delete alone (no separator)", [
    [P.menuRows([clean], ALL), P.menuRows([raw], ALL, cf), P.menuRows([done], HER), P.menuRows([clean, raw], ALL, cf), P.menuRows([clean], HER)]
      .flat()
      .some((r) => (r.key as string) === "open" || (r.key as string) === "original" || /Open details|Open original/.test(r.label)),
    keys(her2),
    "open" in P.PICTURE_MENU_WORDS || "original" in P.PICTURE_MENU_WORDS,
  ], [false, ["delete"], false]);
  // RD5b: « View larger » — the first row for ONE picture (every place, every status), never for several; it explains itself
  check("B 16 RD5b View larger: first for one picture (All outfits, her folder, each status), absent for two; its words and tip", [
    [P.menuRows([clean], ALL)[0], P.menuRows([raw], ALL, cf)[0].key, P.menuRows([done], HER)[0].key],
    keys(P.menuRows([clean, raw], ALL, cf)).includes("view"),
  ], [[{ key: "view", label: "View larger", tip: P.PICTURE_MENU_WORDS.viewTip }, "view", "view"], false]);
  check("B 15 the header: one → its name, several → « N pictures »", [P.PICTURE_MENU_WORDS.header(1, "grey-hoodie"), P.PICTURE_MENU_WORDS.header(14, "")], ["grey-hoodie", "14 pictures"]);
}

section("C removeCandidates — who holds them");
{
  const pics = [pic("a", "clean", ["isa", "ELENA"]), pic("b", "clean", ["isa"]), pic("c", "clean", ["ghost"])];
  check("C 1 by name, only the holders, with their count (case aside; a holder not in the roster left out)", P.removeCandidates(pics, roster).map((x) => [x.c.name, x.held]), [["Elena", 1], ["Isa", 2]]);
  check("C 2 nobody holds them → none", P.removeCandidates([pic("a", "clean", [])], roster), []);
  check("C 3 the picker's « has k of n » (one picture → nothing)", [P.PICTURE_MENU_WORDS.has(1, 3), P.PICTURE_MENU_WORDS.has(1, 1)], ["has 1 of 3", ""]);
  check("C 4 the go button", [P.PICTURE_MENU_WORDS.go(0), P.PICTURE_MENU_WORDS.go(1), P.PICTURE_MENU_WORDS.go(3)], ["Pick models", "Remove from 1 model", "Remove from 3 models"]);
}

section("D removePlan / removeTally");
{
  const pics = [pic("a", "clean", ["isa", "elena"]), pic("b", "clean", ["isa"]), pic("c", "raw", ["anna"])];
  check("D 1 one write per model with only her pictures; a model with none left out; a model twice once", P.removePlan(pics, ["isa", "elena", "zoe", "ISA"]), [
    { model: "isa", ids: ["a", "b"] },
    { model: "elena", ids: ["a"] },
  ]);
  check("D 2 every write ok → every picture removed", P.removeTally([{ ids: ["a", "b"], ok: true }, { ids: ["a"], ok: true }]), { removed: 2, failed: 0 });
  check("D 3 a failed write: its pictures counted as failed (even when another model's write for them went through)", P.removeTally([{ ids: ["a", "b"], ok: true }, { ids: ["a", "c"], ok: false }]), { removed: 1, failed: 2 });
  check("D 4 the concurrency cap is ≤ 6", P.OPS_CONCURRENCY <= 6 && P.OPS_CONCURRENCY >= 1, true);
}

section("E deleteStep — more than 10 asks twice");
{
  check("E 1 one picture: « Delete », runs", P.deleteStep(1, false), { label: "Delete", tip: P.PICTURE_MENU_WORDS.delTip, run: true });
  check("E 2 ten: « Delete 10 pictures », runs at once", [P.deleteStep(10, false).label, P.deleteStep(10, false).run], ["Delete 10 pictures", true]);
  // DN3 REPIN (2026-12-12, Adam: a confirm window on every delete): the « click again » step is gone — a click always runs, the window asks
  check("E 3 eleven: the click runs (the confirm window asks)", [P.deleteStep(11, false).label, P.deleteStep(11, false).run], ["Delete 11 pictures", true]);
  check("E 4 no « click again » any more: Delete 14 pictures, the click runs", [P.deleteStep(14, true).label, P.deleteStep(14, true).run], ["Delete 14 pictures", true]);
  check("E 5 the threshold is 10", P.DELETE_CONFIRM_OVER, 10);
  check("E 6 the menu's Delete row: no armed state any more (DN3)", [P.menuRows([pic("a", null, []), ...Array.from({ length: 13 }, (_, i) => pic(`x${i}`, null, []))], ALL, null, true).at(-1)?.label], ["Delete 14 pictures"]);
}

section("F the toasts");
{
  check("F 1 « Removed 3 outfits from Isa and Elena »", P.removedToast({ removed: 3, failed: 0, noun: "outfit", names: ["Isa", "Elena"] }), { title: "Removed 3 outfits from Isa and Elena", ok: true });
  check("F 2 one picture, one model", P.removedToast({ removed: 1, failed: 0, noun: "picture", names: ["Isa"] }).title, "Removed 1 picture from Isa");
  check("F 3 many models → namesShort (« +N models »)", P.removedToast({ removed: 2, failed: 0, noun: "outfit", names: ["Anna Lush", "Elena", "Isa", "Zoé"] }).title, "Removed 2 outfits from Anna Lush, Elena +2 models");
  check("F 4 a partial failure in the detail", P.removedToast({ removed: 3, failed: 2, noun: "outfit", names: ["Isa"] }), { title: "Removed 3 outfits from Isa", detail: "2 could not be removed", ok: true });
  check("F 5 all failed → an error", P.removedToast({ removed: 0, failed: 2, noun: "outfit", names: ["Isa"] }), { title: "Could not remove", detail: "2 could not be removed", ok: false });
  check("F 6 « Moved 3 pictures to Trash », one, a partial failure, all failed", [
    P.trashedToast({ trashed: 3, failed: 0 }),
    P.trashedToast({ trashed: 1, failed: 0 }).title,
    P.trashedToast({ trashed: 12, failed: 2 }),
    P.trashedToast({ trashed: 0, failed: 1 }),
  ], [
    { title: "Moved 3 pictures to Trash", ok: true },
    "Moved 1 picture to Trash",
    { title: "Moved 12 pictures to Trash", detail: "2 could not be moved to Trash", ok: true },
    { title: "Could not move to Trash", detail: "1 could not be moved to Trash", ok: false },
  ]);
  check("F 7 the toast's actions", [P.PICTURE_MENU_WORDS.undo, P.PICTURE_MENU_WORDS.openTrash], ["Undo", "Open Trash"]);
}

section("G the Trash label of a removed link");
{
  check("G 1 one picture: « <its name> · removed from <model> » (the extension off)", linksTrashLabel(1, "grey-hoodie.jpg", "Isa"), "grey-hoodie · removed from Isa");
  check("G 2 no name → « 1 picture removed from … »; several → « 3 pictures removed from … »; no model name", [linksTrashLabel(1, null, "Isa"), linksTrashLabel(3, "x.jpg", "Elena"), linksTrashLabel(1, "a.png", "")], [
    "1 picture removed from Isa",
    "3 pictures removed from Elena",
    "a · removed from a character",
  ]);
}

section("H placeMenu — inside the window");
{
  check("H 1 room enough: at the pointer", placeMenu(100, 100, 260, 300, 1440, 900), { left: 100, top: 100 });
  check("H 2 near the right edge: moved left (8 px margin)", placeMenu(1400, 100, 260, 300, 1440, 900), { left: 1172, top: 100 });
  check("H 3 near the bottom: above the pointer", placeMenu(100, 800, 260, 300, 1440, 900), { left: 100, top: 500 });
  check("H 4 taller than the room above and below: pinned to the bottom margin, never above the top", [placeMenu(100, 300, 260, 700, 1440, 900), placeMenu(100, 300, 260, 1000, 1440, 900)], [{ left: 100, top: 192 }, { left: 100, top: 8 }]);
}

section("I the wiring");
{
  const menu = strip(src("src/components/library/PictureMenu.tsx"));
  const cm = strip(src("src/components/ui/ContextMenu.tsx"));
  const ao = strip(src("src/components/library/AllOutfits.tsx"));
  const body = strip(src("src/components/library/LibraryBody.tsx"));
  const pg = strip(src("src/components/library/LibraryPage.tsx"));
  const det = strip(src("src/components/library/LibraryDetail.tsx"));
  const native = /<select\b|\b(?:window\.)?(?:alert|confirm|prompt)\(/;
  check("I 1 no native select / dialog in the menu, its component and the ops", [native.test(menu), native.test(cm)], [false, false]);
  const btns = menu.split(/<button\b/).slice(1).map((b) => b.slice(0, b.search(/<\/button>|\/>/)));
  const tipped = btns.filter((b) => !b.includes("lib-menu-scrim"));
  check("I 2 every button of the picker / bar carries a hover tip (tipAttrs); the menu's rows too", [tipped.length > 0 && tipped.every((b) => b.includes("...tipAttrs(")), /\{\.\.\.tipAttrs\(off \?/.test(cm)], [true, true]);
  check("I 3 the menu closes on Esc, an outside press, a scroll, blur, resize; ↑ ↓ → ← move", ["\"pointerdown\"", "\"scroll\"", "\"keydown\"", "\"blur\"", "\"resize\"", "ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].every((k) => cm.includes(k)), true);
  check("I 4 the browser's menu suppressed on tiles only: AO cards and her tiles (a touch hold stays the hold's)", [
    /onContextMenu=\{cardMenu \? \(e\) => cardMenu\(e, it\.id\) : undefined\}/.test(ao),
    // RD5b repin: the point goes through menuPointOf (the keyboard's menu key → the tile's rect)
    /if \(!onMenu \|\| lastPointer\.current === "touch"\) return;[\s\S]{0,160}const at = menuPointOf\(e, e\.currentTarget\.getBoundingClientRect\(\)\);\s*if \(onMenu\(\{ clientX: at\.x, clientY: at\.y \}\)\) e\.preventDefault\(\);/.test(body),
    /hold\.onContextMenu\(e\);/.test(body),
  ], [true, true, true]);
  // RD5b: View larger runs the page's viewer; the AO card's right-click goes through menuPointOf too
  check("I 4b RD5b: the « view » row runs o.view(one); the AO card's point = menuPointOf(e, its rect)", [
    /case "view":\s*list\.push\(\{ \.\.\.base, onRun: \(\) => one && o\.view\(one\) \}\);/.test(menu),
    /const at = menuPointOf\(e, e\.currentTarget\.getBoundingClientRect\(\)\);\s*if \(!onMenu\(\{ x: at\.x, y: at\.y, ids: t\.ids, host \}\)\) return;/.test(ao),
  ], [true, true]);
  check("I 5 the operations: ≤ 6 at once, quiet helpers (one toast, its own Undo), Undo restores exactly those rows, Open Trash", [
    /parallel\(jobs, OPS_CONCURRENCY,/.test(menu) && /parallel\(list, OPS_CONCURRENCY,/.test(menu),
    /unlinkWardrobeItems\(j\.ids, j\.model\)/.test(menu) && /trashWardrobeItem\(id\)/.test(menu),
    // SD2 repin: the restore call moved to lib/trash/undo.ts (the Library's drag shares it)
    /await restoreTrashRows\(trash\)/.test(menu) && /"\/api\/trash\/restore"/.test(src("src/lib/trash/undo.ts")) && /body: JSON\.stringify\(\{ ids \}\)/.test(src("src/lib/trash/undo.ts")),
    /link: \{ label: W\.openTrash, href: TRASH_HREF \}/.test(menu) && /const TRASH_HREF = "\/trash";/.test(menu),
    /invalidate\(OUTFIT_PAIRS_KEY\);\s*void lib\.refresh\(true\);/.test(menu),
  ], [true, true, true, true, true]);
  check("I 6 the page: one menu for All outfits and her folders; the bar's Remove from ▾ and Delete; the detail's × and Trash without a confirm", [
    /usePictureMenu\(\{/.test(pg) && /onPictureMenu: \(r\) => pictureMenu\.open\(r\)/.test(pg) && /onMenu: \(r\) => pictureMenu\.open\(r\)/.test(pg),
    /<RemoveFromButton/.test(ao) && /<DeleteButton/.test(ao) && /opsButtons\("bar"\)/.test(ao) && /opsButtons\("phone"\)/.test(ao),
    /data-loc-remove=\{who\.id\}/.test(det) && /ops \? ops\.trashOne\(it\) : void removeOne\(it\)/.test(det),
  ], [true, true, true]);
  check("I 7 the model lists use the RD4 pieces (photo before the name, search past 8)", [/useMenuModels\(true,/.test(menu), /<ModelPhoto c=\{c\} size=\{20\} \/>\s*<span className="n">\{c\.name\}<\/span>/.test(menu), /<ModelSearchField/.test(menu)], [true, true, true]);
  check("I 8 the npm script", JSON.parse(src("package.json")).scripts["context-menu:golden"], "tsx scripts/context-menu-golden.mts");
}

console.log(`\n${pass}/${pass + fail} ${fail ? "FAILED" : "OK"}`);
process.exit(fail ? 1 : 0);
