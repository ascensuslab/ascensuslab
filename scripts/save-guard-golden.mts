// SG1 (2026-12-13, docs/changes/2026-12-13-sg1-save-guard.md): the save guard — content made for one character saved
// into ANOTHER character's folder asks first.
//   P  the pure rule (lib/saved/saveGuard.ts): match · mismatch · unknown / gone origin · free folder · multi-pick ·
//      several origins · "instead" (her own folder; only when every item is hers) · a move inside her
//      own folder · the dialog's words
//   E  SG2 (2026-12-14, docs/changes/2026-12-14-sg2-each-model-folder.md): "Each model's folder" (lib/saved/saveSplit.ts):
//      the groups, what stays out, the words
//   S  the sources: every output save / move goes through the Saved picker, and the picker asks through the guard; no
//      native dialog; SD1 (2026-12-14): a drop of outputs on a folder of the Saved pane asks too
// `npm run save-guard:golden`.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import {
  SAVE_GUARD_COPY as W, folderCharacterOf, herSaveFolderOf, moveGuardItems, namesLine, originOfGuardRow, saveGuardOf, saveGuardText,
  type GuardFolder, type GuardItem,
} from "@/lib/saved/saveGuard";
import { SAVE_SPLIT_COPY as E, saveSplitOf, splitDetailOf, splitNamed } from "@/lib/saved/saveSplit";

let n = 0;
const ok = (name: string, f: () => void) => {
  f();
  n++;
  console.log(`  ✓ ${name}`);
};

const KATZU = "11111111-1111-4111-8111-111111111111";
const ELENA = "22222222-2222-4222-8222-222222222222";
const ISA = "33333333-3333-4333-8333-333333333333";
const GONE = "44444444-4444-4444-8444-444444444444";
const names = new Map([
  [KATZU, "Katzu"],
  [ELENA, "Elena"],
  [ISA, "Isa"],
]);
const node = (id: string, name: string, character_id: string | null, children: GuardFolder[] = []): GuardFolder => ({ id, name, character_id, children });
const tree: GuardFolder[] = [
  node("f-elena", "Elena", ELENA, [node("f-elena-sub", "Walking reels", null), node("f-elena-best", "best", null, [node("f-elena-best-2", "deep", null)])]),
  node("f-katzu", "Katzu", KATZU, [node("f-katzu-sub", "Walking reels", null)]),
  node("f-isa", "Isa", ISA),
  node("f-free", "Mood board", null, [node("f-free-sub", "sub", null)]),
];
const out = (id: string, origin: string | null, from?: string): GuardItem => ({ id, origin, ...(from ? { from } : {}) });

console.log("P · the rule");
ok("folderCharacterOf: her folder, her subfolders at any depth, a free folder, an unknown id", () => {
  assert.equal(folderCharacterOf(tree, "f-elena"), ELENA);
  assert.equal(folderCharacterOf(tree, "f-elena-best-2"), ELENA);
  assert.equal(folderCharacterOf(tree, "f-free-sub"), null);
  assert.equal(folderCharacterOf(tree, "nope"), null);
  assert.equal(folderCharacterOf(tree, null), null);
});
ok("match: made for Elena, saved in Elena's folder → no question", () => {
  assert.equal(saveGuardOf({ op: "save", folderId: "f-elena-sub", tree, items: [out("a", ELENA)], names }), null);
});
ok("mismatch: made for Katzu, saved in Elena's folder → the question, Katzu instead offered (her own folder)", () => {
  const g = saveGuardOf({ op: "save", folderId: "f-elena-best", tree, items: [out("a", KATZU)], names })!;
  assert.ok(g);
  assert.deepEqual(g.target, { id: ELENA, name: "Elena" });
  assert.deepEqual(g.origins, [{ id: KATZU, name: "Katzu" }]);
  assert.equal(g.off, 1);
  assert.equal(g.total, 1);
  assert.deepEqual(g.instead, { folderId: "f-katzu", character: { id: KATZU, name: "Katzu" } });
  assert.equal(saveGuardText(g), "This was made for Katzu. Save it to Elena’s folder anyway?");
  assert.equal(W.anyway(g), "Save to Elena anyway");
  assert.equal(W.instead(g), "Save to Katzu instead");
  assert.equal(W.cancel, "Cancel");
});
ok("unknown origin (an upload, a Trending copy, a Draw file) → no question", () => {
  assert.equal(saveGuardOf({ op: "save", folderId: "f-elena", tree, items: [out("a", null), out("b", null)], others: 3, names }), null);
});
ok("a gone character's output → no question", () => {
  assert.equal(saveGuardOf({ op: "save", folderId: "f-elena", tree, items: [out("a", GONE)], names }), null);
});
ok("a free folder (no character's) or its subfolder → no question", () => {
  assert.equal(saveGuardOf({ op: "save", folderId: "f-free", tree, items: [out("a", KATZU)], names }), null);
  assert.equal(saveGuardOf({ op: "save", folderId: "f-free-sub", tree, items: [out("a", KATZU)], names }), null);
});
ok("multi-pick: 3 of 5 made for Katzu → ONE question, no instead (the others aren't hers)", () => {
  const g = saveGuardOf({ op: "save", folderId: "f-elena", tree, items: [out("a", KATZU), out("b", KATZU), out("c", KATZU), out("d", ELENA), out("e", null)], names })!;
  assert.equal(g.off, 3);
  assert.equal(g.total, 5);
  assert.equal(g.instead, null);
  assert.equal(saveGuardText(g), "3 of 5 were made for Katzu. Save them to Elena’s folder anyway?");
});
ok("multi-pick: reels with no origin count in the total", () => {
  const g = saveGuardOf({ op: "save", folderId: "f-elena", tree, items: [out("a", KATZU)], others: 2, names })!;
  assert.equal(W.title(g), "1 of 3 was made for Katzu.");
  assert.equal(g.instead, null);
});
ok("multi-pick: all made for Katzu → 'These 4', instead offered; duplicates counted once", () => {
  const g = saveGuardOf({ op: "save", folderId: "f-isa", tree, items: [out("a", KATZU), out("b", KATZU), out("c", KATZU), out("d", KATZU), out("d", KATZU)], names })!;
  assert.equal(g.total, 4);
  assert.equal(saveGuardText(g), "These 4 were made for Katzu. Save them to Isa’s folder anyway?");
  assert.equal(g.instead?.folderId, "f-katzu");
});
ok("several origins: the most items first, named together; no instead", () => {
  const g = saveGuardOf({ op: "save", folderId: "f-elena", tree, items: [out("a", ISA), out("b", KATZU), out("c", KATZU)], names })!;
  assert.deepEqual(g.origins.map((o) => o.name), ["Katzu", "Isa"]);
  assert.equal(W.title(g), "These 3 were made for Katzu and Isa.");
  assert.equal(g.instead, null);
  assert.equal(namesLine(["A", "B", "C"]), "A, B and C");
});
ok("instead: her own folder (SL7 2026-12-21: no Generations folder to prefer); none when she has no folder", () => {
  assert.equal(herSaveFolderOf(tree, ISA), "f-isa");
  assert.equal(herSaveFolderOf(tree, KATZU), "f-katzu"); // SL7: her own folder even when it holds subfolders
  const noFolder = new Map([...names, ["55555555-5555-4555-8555-555555555555", "Mia"]]);
  const g = saveGuardOf({ op: "save", folderId: "f-elena", tree, items: [out("a", "55555555-5555-4555-8555-555555555555")], names: noFolder })!;
  assert.equal(g.instead, null);
  assert.equal(saveGuardText(g), "This was made for Mia. Save it to Elena’s folder anyway?");
});
ok("move: out of Katzu's folder into Elena's → 'Move' words; inside Elena's own folder → no question", () => {
  const g = saveGuardOf({ op: "move", folderId: "f-elena-best", tree, items: [out("a", KATZU, "f-katzu-sub")], names })!;
  assert.equal(saveGuardText(g), "This was made for Katzu. Move it to Elena’s folder anyway?");
  assert.equal(W.anyway(g), "Move to Elena anyway");
  assert.equal(W.instead(g), "Move to Katzu instead");
  assert.equal(saveGuardOf({ op: "move", folderId: "f-elena-best", tree, items: [out("a", KATZU, "f-elena-sub")], names }), null);
});
ok("the target's name falls back to her folder's name", () => {
  const g = saveGuardOf({ op: "save", folderId: "f-elena", tree, items: [out("a", KATZU)], names: new Map([[KATZU, "Katzu"]]) })!;
  assert.equal(g.target.name, "Elena");
});
ok("every button has a tip", () => {
  const g = saveGuardOf({ op: "save", folderId: "f-elena", tree, items: [out("a", KATZU)], names })!;
  for (const t of [W.tipCancel, W.tipAnyway(g), W.tipInstead(g)]) assert.ok(t.length > 10, t);
});
ok("originOfGuardRow = rowCharacterOf's three places, in order", () => {
  assert.equal(originOfGuardRow({ character_id: KATZU, cids: [ELENA], rc: ISA }), KATZU);
  assert.equal(originOfGuardRow({ character_id: null, cids: [ELENA], rc: ISA }), ELENA);
  assert.equal(originOfGuardRow({ character_id: null, cids: null, rc: ISA }), ISA);
  assert.equal(originOfGuardRow({ character_id: null, cids: [], rc: null }), null);
});

console.log("E · each model's folder");
const split = (items: GuardItem[], t = tree, nm = names) => saveSplitOf({ tree: t, items, names: nm });
ok("2 models → 2 groups, each to her own folder (SL7: no Generations folder to prefer)", () => {
  assert.deepEqual(split([out("a", ISA), out("b", KATZU), out("c", KATZU)]), {
    groups: [
      { character: { id: KATZU, name: "Katzu" }, folderId: "f-katzu", ids: ["b", "c"] },
      { character: { id: ISA, name: "Isa" }, folderId: "f-isa", ids: ["a"] },
    ],
    left: [],
  });
});
ok("1 model, or none → no option", () => {
  assert.equal(split([out("a", KATZU), out("b", KATZU)]), null);
  assert.equal(split([out("a", null), out("b", GONE)]), null);
  assert.equal(split([]), null);
});
ok("1 model + outputs of nobody → no option (2 groups at least)", () => {
  assert.equal(split([out("a", KATZU), out("b", null), out("c", GONE)]), null);
});
ok("an unknown or a gone character stays out", () => {
  const s = split([out("a", KATZU), out("b", null), out("c", ELENA), out("d", GONE)])!;
  assert.deepEqual(s.left, ["b", "d"]);
  assert.deepEqual(s.groups.map((g) => g.character.name), ["Elena", "Katzu"]);
});
ok("a character with no folder stays out; with her only one other model is left → no option", () => {
  const MIA = "55555555-5555-4555-8555-555555555555";
  const nm = new Map([...names, [MIA, "Mia"]]);
  assert.deepEqual(split([out("a", KATZU), out("b", MIA), out("c", ELENA)], tree, nm)!.left, ["b"]);
  assert.equal(split([out("a", KATZU), out("b", MIA)], tree, nm), null);
});
ok("an id named twice is saved once", () => {
  const s = split([out("a", KATZU), out("a", KATZU), out("b", ELENA), out("c", null), out("c", null)])!;
  assert.deepEqual(s.groups.map((g) => g.ids), [["b"], ["a"]]);
  assert.deepEqual(s.left, ["c"]);
});
ok("the order: most outputs first, a tie by name; the ids as picked", () => {
  const s = split([out("k1", KATZU), out("i1", ISA), out("e1", ELENA), out("i2", ISA), out("k2", KATZU), out("i3", ISA), out("e2", ELENA)])!;
  assert.deepEqual(s.groups.map((g) => [g.character.name, g.ids]), [["Isa", ["i1", "i2", "i3"]], ["Elena", ["e1", "e2"]], ["Katzu", ["k1", "k2"]]]);
});
ok("the words: the split, what stays out, the toast", () => {
  const s = split([out("a", ISA), out("b", KATZU), out("c", KATZU), out("d", null)])!;
  assert.equal(E.line(splitNamed(s)), "Katzu 2 · Isa 1");
  assert.equal(E.left(0), "");
  assert.equal(E.left(1), "1 without a model folder stays out");
  assert.equal(E.left(3), "3 without a model folder stay out");
  assert.equal(E.path(3), "3 models’ folders");
  const done = splitNamed(s).map((g) => ({ ...g, folder: { id: "f", path: "p" } }));
  assert.equal(splitDetailOf({ split: done, leftOut: 1 }), "Katzu 2 · Isa 1 · 1 without a model folder stays out");
  assert.equal(splitDetailOf({}), "");
});

console.log("S · the sources");
const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
ok("the picker asks through the guard before Save / Move here, and Esc belongs to the guard while it asks", () => {
  const s = src("components/saved/SavePicker.tsx");
  assert.match(s, /saveGuardOf\(/);
  assert.match(s, /useGuardFacts\(outs\)/);
  assert.match(s, /<SaveGuardDialog guard=\{guard\} onAnswer=\{onGuard\} \/>/);
  assert.equal((s.match(/<SaveGuardDialog /g) ?? []).length, 2, "desktop popover and phone sheet");
  assert.match(s, /e\.defaultPrevented \|\| guard\) return/);
  assert.match(s, /const g = await guardOf\(to\)/);
});
ok("SG2: the picker's row saves one group after the other; picked first only until the user picks; the question keeps the folder it was asked about", () => {
  const s = src("components/saved/SavePicker.tsx");
  assert.match(s, /mode\.kind === "save" && !ids\.length && outs\.length > 1/);
  assert.match(s, /picked === undefined \? \(split \? EACH : \(homeAt\?\.id \?\? null\)\) : picked/);
  assert.match(s, /for \(const g of s\.groups\) \{\s*const r = await saveOutputsToFolder\(g\.folderId, g\.ids\);/);
  assert.match(s, /g\.instead\.folderId : guardTo\)/);
  const f = src("components/feed/FeedNext.tsx");
  assert.match(f, /d\.split\.forEach\(\(g\) => savedNow\(g\.ids, g\.folder\)\)/);
  // the Content Tracker's send goes on as if every file was saved: the row only when none stays out
  assert.match(src("components/ctExport/useCtSend.tsx"), /outputs: picking\.rows, needAll: true/);
  assert.match(s, /needAll && s\.left\.length \? null : s/);
});
ok("every place that saves or moves outputs into a chosen folder opens the Saved picker", () => {
  for (const f of ["components/studio/play/session/SaveTries.tsx", "components/feed/FeedNext.tsx", "components/saved/SaveRows.tsx", "components/saved/SavedPage.tsx", "components/ctExport/useCtSend.tsx"]) {
    assert.match(src(f), /<SavePicker\b/, f);
  }
});
ok("no other output write into a chosen folder: the direct calls are the picker, CT's save to her own folder, an edit's copy beside its source", () => {
  const callers: Record<string, RegExp> = {
    "components/ctExport/useCtSend.tsx": /saveOutputsToFolder\(at\.id, rows\)/,
    "lib/editedMedia.ts": /saveOutputsToFolder\(from\.folder\.id, \[row\]\)/,
  };
  for (const [f, re] of Object.entries(callers)) assert.match(src(f), re, f);
});
ok("SD1: a drop on a folder of the Saved pane (outputs too) asks the same question before it writes, on the same facts; its answers: instead / anyway go on, Cancel sends nothing", () => {
  const page = src("components/saved/SavedPage.tsx");
  const drop = page.slice(page.indexOf("const dropOn = async"), page.indexOf("// ── the tiles and the lightbox ──"));
  const at = (w: string) => { const i = drop.indexOf(w); assert.ok(i >= 0, w); return i; };
  assert.ok(at("await readGuardFacts(outs)") < at("saveGuardOf({ op: plan.kind"));
  assert.ok(at("if (guard) return setDropAsk({ guard, items, to });") < at("await moveSavedGroups(plan.groups, to)"));
  assert.ok(at("return setDropAsk(") < at("await saveOutputsToFolder(to, plan.outputs)"));
  assert.match(page, /cancelTip=\{SAVE_GUARD_COPY\.tipCancelDrop\}/);
  assert.match(page, /if \(a\) void dropOn\(a === "instead" && guard\.instead \? guard\.instead\.folderId : to, items, true\);/);
});
ok("SD1: moveGuardItems — each group's outputs with the origin read and the folder they leave; an output the facts do not name = unknown (never asks)", () => {
  assert.deepEqual(
    moveGuardItems([{ from: "f1", outputs: ["a", "b"] }, { from: "f2", outputs: ["a"] }, { from: "f3" }], [{ id: "a", origin: "V" }] as unknown as GuardItem[]),
    [{ id: "a", origin: "V", from: "f1" }, { id: "b", origin: null, from: "f1" }, { id: "a", origin: "V", from: "f2" }],
  );
});
ok("the dialog: the app's own, Cancel the main button with focus, Esc / Enter cancel, a tip on every button, no native dialog", () => {
  const d = src("components/saved/SaveGuardDialog.tsx");
  assert.match(d, /className="rs-modal-ov"/);
  assert.match(d, /role="alertdialog"/);
  assert.match(d, /variant="solid" size="sm" data-guard="cancel"/);
  assert.match(d, /\[data-guard="cancel"\]'\)\?\.focus\(\)/);
  assert.match(d, /e\.key !== "Escape" && e\.key !== "Enter"/);
  assert.equal((d.match(/\{\.\.\.tip\(/g) ?? []).length, 3);
  for (const f of ["components/saved/SaveGuardDialog.tsx", "components/saved/SavePicker.tsx", "components/saved/useSaveGuard.ts", "lib/saved/saveGuard.ts"]) {
    assert.doesNotMatch(src(f), /window\.(confirm|alert|prompt)\(|[^.\w]alert\(/, f);
  }
});

console.log(`\nsave-guard golden: ${n}/${n} ✓`);
