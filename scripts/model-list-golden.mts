// RD4 — readable model lists (2026-12-07, Adam: « an outfit at several models gets cut ('Valentine, Isa, …'); on hover
// show the whole list; go around the whole thing so it stays readable as the number of models scales up »;
// docs/changes/2026-12-07-rd4-model-lists.md). The pure rules of src/components/library/modelListModel.ts:
//   A  sortModels (by name, case / accents aside, « Isa 2 » before « Isa 10 », the input kept) and selectedFirst
//   B  filterModels (« Search models »: case and accents aside, every word, "" → all, the order kept), showModelSearch (> 8)
//   C  namesThatFit (the names that fit then « +N », never an ellipsis cut mid-list; one name always) and namesShort (toasts)
//   D  stackOf (3 photos then « +N ») and locationRows (4 paths then « Show all N »)
//   E  chipsOverflow (one line of filter chips; the rest in « +N ▾ »; the selected chips always visible; no gaps)
//   F  0 / 1 / 30 models through every helper
//   G  the wiring: no model list joined into one string left in the Library; the menus use the search / scroll pieces
//                                                                     npm run model-list:golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as M from "@/components/library/modelListModel";

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
const strip = (s: string) => s.replace(/\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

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

const mk = (names: readonly string[]) => names.map((name, i) => ({ id: `ID-${i}`, name }));
const names = <T extends { name: string }>(xs: readonly T[]) => xs.map((x) => x.name);
/** 1 px a letter: the arithmetic of namesThatFit stays readable */
const len = (s: string) => s.length;
const thirty = mk(Array.from({ length: 30 }, (_, i) => `Model ${i + 1}`));

// ── A ──
section("A sortModels, selectedFirst");
{
  const input = mk(["Valentine", "isa", "Éva", "Anna", "Isa 10", "Isa 2"]);
  const before = names(input);
  check("A 1 by name: case and accents aside, numbers as numbers", names(M.sortModels(input)), ["Anna", "Éva", "isa", "Isa 2", "Isa 10", "Valentine"]);
  check("A 2 the input is kept (a copy)", names(input), before);
  const sf = M.selectedFirst(input, ["id-0", "ID-3"]);
  check("A 3 selected first (ids case aside), each part by name", names(sf), ["Anna", "Valentine", "Éva", "isa", "Isa 2", "Isa 10"]);
  check("A 4 a Set works the same", names(M.selectedFirst(input, new Set(["ID-0", "ID-3"]))), names(sf));
  check("A 5 nothing selected → by name", names(M.selectedFirst(input, [])), names(M.sortModels(input)));
  check("A 6 an unknown selected id changes nothing", names(M.selectedFirst(input, ["nope"])), names(M.sortModels(input)));
}

// ── B ──
section("B filterModels, showModelSearch");
{
  const xs = mk(["Anna Lush", "Éva", "isa", "Isa 2", "Valentine", "Elena"]);
  check("B 1 accents aside: « eva » finds Éva", names(M.filterModels(xs, "eva")), ["Éva"]);
  check("B 2 case aside: « ISA » finds isa and Isa 2 (order kept)", names(M.filterModels(xs, "ISA")), ["isa", "Isa 2"]);
  check("B 3 accents in the query: « Él » finds Elena", names(M.filterModels(xs, "Él")), ["Elena"]);
  check("B 4 every word must be in her name", names(M.filterModels(xs, "lush an")), ["Anna Lush"]);
  check("B 5 inside a name too: « lent »", names(M.filterModels(xs, "lent")), ["Valentine"]);
  check("B 6 empty / spaces → every model", [M.filterModels(xs, "").length, M.filterModels(xs, "   ").length], [6, 6]);
  check("B 7 no match → []", M.filterModels(xs, "zz"), []);
  check("B 8 the search shows past 8 models only", [0, 1, 8, 9, 30].map(M.showModelSearch), [false, false, false, true, true]);
  check("B 9 the threshold constant", M.MODEL_SEARCH_AT, 8);
}

// ── C ──
section("C namesThatFit, namesShort");
{
  const three = ["Anna", "Elena", "Isa"]; // "Anna, Elena, Isa" = 16
  check("C 1 all fit → every name, no « +N »", M.namesThatFit(three, 16, len), { shown: three, more: 0 });
  check("C 2 one short → two names then +1", M.namesThatFit(three, 15, len), { shown: ["Anna", "Elena"], more: 1 });
  check("C 3 tighter → one name then +2", M.namesThatFit(three, 10, len), { shown: ["Anna"], more: 2 });
  check("C 4 no room at all → still one name then +2", M.namesThatFit(three, 3, len), { shown: ["Anna"], more: 2 });
  check("C 5 one model → her full name, whatever the room", M.namesThatFit(["Valentine"], 1, len), { shown: ["Valentine"], more: 0 });
  check("C 6 no model → nothing", M.namesThatFit([], 100, len), { shown: [], more: 0 });
  check("C 7 the shown text never ends in an ellipsis", M.namesThatFit(three, 12, len).shown.join(", ").includes("…"), false);
  check("C 8 roughWidth is a positive guess", M.roughWidth(12)("Anna") > 0, true);
  check("C 9 namesShort: none / one / two", [M.namesShort([]), M.namesShort(["Anna"]), M.namesShort(["Isa", "Elena"])], ["", "Anna", "Isa and Elena"]);
  check("C 10 namesShort: three → two names +1 model", M.namesShort(["Isa", "Elena", "Anna"]), "Isa, Elena +1 model");
  check("C 11 namesShort: five → two names +3 models", M.namesShort(["Katzu", "Valentine", "Isa", "Elena", "Anna"]), "Katzu, Valentine +3 models");
}

// ── D ──
section("D stackOf, locationRows");
{
  check("D 1 stack: 2 models → 2 photos", M.stackOf([1, 2]), { photos: [1, 2], more: 0 });
  check("D 2 stack: 3 models → 3 photos, no bubble", M.stackOf([1, 2, 3]), { photos: [1, 2, 3], more: 0 });
  check("D 3 stack: 4 models → 3 photos +1", M.stackOf([1, 2, 3, 4]), { photos: [1, 2, 3], more: 1 });
  check("D 4 the stack's constant", M.STACK_PHOTOS, 3);
  check("D 5 location: 4 paths → all", M.locationRows([1, 2, 3, 4], false), { rows: [1, 2, 3, 4], hidden: 0 });
  check("D 6 location: 5 paths → 4 + 1 hidden", M.locationRows([1, 2, 3, 4, 5], false), { rows: [1, 2, 3, 4], hidden: 1 });
  check("D 7 location: « Show all » → every path", M.locationRows([1, 2, 3, 4, 5], true), { rows: [1, 2, 3, 4, 5], hidden: 0 });
  check("D 8 the words", [M.MODEL_LIST_WORDS.more(27), M.MODEL_LIST_WORDS.models(1), M.MODEL_LIST_WORDS.models(30), M.MODEL_LIST_WORDS.showAll(30)], ["+27", "1 model", "30 models", "Show all 30"]);
}

// ── E ──
section("E chipsOverflow");
{
  const ids = ["a", "b", "c", "d", "e"];
  const base = { ids, widths: [50, 50, 50, 50, 50], gap: 6, moreW: 40 };
  check("E 1 everything fits → every chip, no menu", M.chipsOverflow({ ...base, selected: new Set(), budget: 300 }), { visible: ids, hidden: [] });
  check("E 2 room for two (beside « +N ▾ »)", M.chipsOverflow({ ...base, selected: new Set(), budget: 200 }), { visible: ["a", "b"], hidden: ["c", "d", "e"] });
  check("E 3 a selected chip far right stays visible, the others make room", M.chipsOverflow({ ...base, selected: new Set(["e"]), budget: 200 }), { visible: ["a", "e"], hidden: ["b", "c", "d"] });
  check("E 4 every chip selected, no room → all visible (the row scrolls)", M.chipsOverflow({ ...base, selected: new Set(ids), budget: 100 }), { visible: ids, hidden: [] });
  check("E 5 no room, none selected → all in the menu", M.chipsOverflow({ ...base, selected: new Set(), budget: 0 }), { visible: [], hidden: ids });
  check("E 6 no gap: a short chip after a hidden wide one goes in the menu too", M.chipsOverflow({ ids: ["a", "b", "c"], widths: [50, 200, 20], gap: 6, moreW: 40, selected: new Set(), budget: 150 }), { visible: ["a"], hidden: ["b", "c"] });
}

// ── F ──
section("F 0 / 1 / 30 models");
{
  check("F 1 zero: stack, names, toast, location, search", [M.stackOf([]), M.namesThatFit([], 50, len), M.namesShort([]), M.locationRows([], false), M.showModelSearch(0)], [{ photos: [], more: 0 }, { shown: [], more: 0 }, "", { rows: [], hidden: 0 }, false]);
  const one = mk(["Valentine"]);
  check("F 2 one: stack, names, toast, sort", [M.stackOf(one).more, M.namesThatFit(names(one), 10, len), M.namesShort(names(one)), names(M.sortModels(one))], [0, { shown: ["Valentine"], more: 0 }, "Valentine", ["Valentine"]]);
  const s30 = M.sortModels(thirty);
  check("F 3 thirty sorted numerically (Model 2 before Model 10)", names(s30).slice(0, 3).concat(names(s30).slice(-1)), ["Model 1", "Model 2", "Model 3", "Model 30"]);
  check("F 4 thirty: stack = 3 photos +27", (() => { const s = M.stackOf(s30); return [s.photos.length, s.more]; })(), [3, 27]);
  check("F 5 thirty: location = 4 rows, 26 hidden", M.locationRows(s30, false).hidden, 26);
  check("F 6 thirty: the search shows; « Model 1 » finds Model 1, 10–19 and 21 (a word inside a name)", M.showModelSearch(30) && names(M.filterModels(s30, "Model 1")).length, 12);
  check("F 7 thirty: a toast names two then +28 models", M.namesShort(names(s30)), "Model 1, Model 2 +28 models");
  const fit = M.namesThatFit(names(s30), 120, len);
  check("F 8 thirty in 120 px: the names that fit, then the rest counted", [fit.shown.length + fit.more, fit.more > 0, (fit.shown.join(", ") + ` +${fit.more}`).length <= 120], [30, true, true]);
  const chips = M.chipsOverflow({ ids: s30.map((m) => m.id), widths: s30.map(() => 60), gap: 6, moreW: 40, selected: new Set([s30[29].id]), budget: 600 });
  check("F 9 thirty chips: 7 fit + the selected last one, 22 in the menu", [chips.visible.length, chips.hidden.length, chips.visible.includes(s30[29].id)], [8, 22, true]);
  const sf = M.selectedFirst(thirty, [thirty[20].id, thirty[5].id]);
  check("F 10 thirty: the two selected first (by name), then the 28 others", [names(sf).slice(0, 3), sf.length], [["Model 6", "Model 21", "Model 1"], 30]);
}

// ── G ──
section("G the wiring");
{
  const ao = strip(src("src/components/library/AllOutfits.tsx"));
  const det = strip(src("src/components/library/LibraryDetail.tsx"));
  const body = strip(src("src/components/library/LibraryBody.tsx"));
  const clean = strip(src("src/components/library/CleanPanel.tsx"));
  const save = strip(src("src/components/studio/play/session/SaveToLibrary.tsx"));
  const lm = strip(src("src/components/library/libraryModel.ts"));
  check("G 1 a card's footer is a ModelStack (no names joined into one string)", [ao.includes("<ModelStack models={who}"), /who\.map\(\(c\) => c\.name\)\.join/.test(ao)], [true, false]);
  check("G 2 Assign to and the « +N ▾ » filter menu: useMenuModels + search + scrolling rows", [(ao.match(/useMenuModels\(/g) ?? []).length, (ao.match(/className="ml-rows"/g) ?? []).length >= 2, ao.includes("chipsOverflow(")], [2, true, true]);
  check("G 3 the detail: Location through locationRows, her photo first; the pick searchable", [det.includes("locationRows("), det.includes("<ModelPhoto c={who}"), det.includes("showModelSearch(holders.length)")], [true, true, true]);
  check("G 4 Move to / the tree (ChoiceMenu, treeNav): search past 8, rows scroll", [body.includes("showModelSearch(models.length)"), body.includes("showModelSearch(herRows.length)"), body.includes('className="ml-rows"')], [true, true, true]);
  check("G 5 Clean's Save to and the Studio's Save to Library: search past 8", [clean.includes("useMenuModels(menu, models"), save.includes("showModelSearch(roster.length)")], [true, true]);
  check("G 6 the toasts' names go through namesShort", lm.includes("namesShort(names)"), true);
  check("G 7 the npm script", JSON.parse(src("package.json")).scripts["model-list:golden"], "tsx scripts/model-list-golden.mts");
}

console.log(`\n${pass}/${pass + fail} ${fail ? "FAILED" : "OK"}`);
process.exit(fail ? 1 : 0);
