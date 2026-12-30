// Saved note golden (SN1, 2026-12-30 — docs/changes/2026-12-30-saved-note-sn1.md) — offline, pure: the note a save carries
// (src/lib/saved/note.ts), the store's rules over the memory database, the route's body.
//   (a) the column: the words, the outfit as its last line; an address elsewhere stays in the words; the limits
//   (b) saving: the note lands on each new save; one already there without a note takes it, one with a note keeps its own
//   (c) Edit: set, cleared, another user's save → 404
//   (d) a move onto the same item joins the notes; a plain move carries it
//   (e) search reads the words, never the outfit's address
//                                                                  npm run saved-note:golden   (exit 0 = N/N OK)
process.env.NEXT_PUBLIC_R2_PUBLIC_BASE ??= "https://files.example.test";
globalThis.fetch = (async () => {
  throw new Error("the golden tried the network");
}) as typeof fetch;

const N = await import("@/lib/saved/note");
const M = await import("@/lib/saved/model");
const S = await import("@/lib/saved/store");
const { storageBase } = await import("@/lib/brand");
const { MemSaved, memItem } = await import("./saved-memdb");

let pass = 0;
let fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  if (!ok) console.log(`FAIL ${name}\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const U = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const OUT = `${storageBase()}/uploads/u/library/red-dress.jpg`;
const OUT2 = `${storageBase()}/uploads/u/library/jeans.jpg`;

// (a)
for (const n of [
  { words: "Same walk, by the pool", outfit: OUT },
  { words: "two\nlines", outfit: null },
  { words: "", outfit: OUT },
]) check(`(a) written then read back: ${JSON.stringify(n.words)}`, N.readNote(N.writeNote(n)), n);
check("(a) nothing → null", [N.writeNote(N.NO_NOTE), N.writeNote({ words: "  \n", outfit: null })], [null, null]);
check("(a) an address elsewhere is no outfit", [N.writeNote({ words: "x", outfit: "https://evil.example/a.jpg" }), N.readNote("x\nOutfit: https://evil.example/a.jpg")], ["x", { words: "x\nOutfit: https://evil.example/a.jpg", outfit: null }]);
check("(a) an old note (words only) reads as it was", N.readNote("slow walk"), { words: "slow walk", outfit: null });
check("(a) the longest words and an outfit fit the column", (N.writeNote({ words: "a".repeat(5000), outfit: OUT }) ?? "").length <= N.NOTE_MAX, true);
check("(a) the first save with a note speaks for the tile", [N.noteOfSaves([{ note: null }, { note: "b" }, { note: "c" }])?.words, N.noteOfSaves([{ note: null }]), N.noteOfSaves(undefined)], ["b", null, null]);

// (b) (c) (d)
{
  const db = new MemSaved();
  const R1 = "profile:instagram:AAA1";
  const R2 = "profile:instagram:BBB2";
  for (const id of [R1, R2]) db.store.set(id, memItem(id));
  const a = await S.createFolder(db, U, "Anna", null);
  const b = await S.createFolder(db, U, "Isa", null);
  const noteIn = (folder: string, id: string) => db.saveRows.find((r) => r.folder_id === folder && r.item_id === id)?.note ?? null;
  await S.saveItems(db, U, a.id, [R1]);
  const note = N.writeNote({ words: "by the pool", outfit: OUT });
  const s = await S.saveItems(db, U, a.id, [R1, R2], null, note);
  check("(b) one new, one already there without a note: both carry it", [s.saved, s.already, noteIn(a.id, R1), noteIn(a.id, R2)], [1, 1, note, note]);
  await S.saveItems(db, U, a.id, [R1], null, "another");
  check("(b) a second save's note is added to it: what it held stays", N.readNote(noteIn(a.id, R1)), { words: "by the pool\nanother", outfit: OUT });
  await S.setSaveNote(db, U, db.saveRows.find((r) => r.folder_id === a.id && r.item_id === R1)!.id, note);
  await S.saveItems(db, U, a.id, [R1]);
  check("(b) a save with no note leaves it", noteIn(a.id, R1), note);

  const row = db.saveRows.find((r) => r.folder_id === a.id && r.item_id === R2)!;
  await S.setSaveNote(db, U, row.id, "in jeans");
  check("(c) Edit", noteIn(a.id, R2), "in jeans");
  const no = await S.setSaveNote(db, OTHER, row.id, "x").then(() => "written", (e: Error) => e.message);
  check("(c) another user's save → refused, nothing written", [no, noteIn(a.id, R2)], [M.SAVED_ERR.noSave, "in jeans"]);
  await S.setSaveNote(db, U, row.id, null);
  check("(c) cleared", noteIn(a.id, R2), null);

  // (f) Select mode's note: added to each
  const one = db.saveRows.find((r) => r.folder_id === a.id && r.item_id === R1)!;
  const sum = await S.addSaveNotes(db, U, [one.id, row.id], N.writeNote({ words: "no text", outfit: OUT2 })!);
  check("(f) several: each takes it, the words under the kept ones, the new outfit", [sum, N.readNote(noteIn(a.id, R1)), N.readNote(noteIn(a.id, R2))], [{ added: 2, full: 0 }, { words: "by the pool\nno text", outfit: OUT2 }, { words: "no text", outfit: OUT2 }]);
  check("(f) the same note twice adds nothing twice", [await S.addSaveNotes(db, U, [one.id], "no text"), N.readNote(noteIn(a.id, R1)).words], [{ added: 1, full: 0 }, "by the pool\nno text"]);
  check("(f) no room left there → counted, not written", [await S.addSaveNotes(db, U, [one.id, row.id], "z".repeat(1195)), N.readNote(noteIn(a.id, R1)).words], [{ added: 0, full: 2 }, "by the pool\nno text"]);
  check("(f) another user's saves → refused", await S.addSaveNotes(db, OTHER, [one.id], "x").then(() => "written", (e: Error) => e.message), M.SAVED_ERR.noSave);
  await S.setSaveNote(db, U, one.id, note);
  await S.setSaveNote(db, U, row.id, null);

  await S.saveItems(db, U, b.id, [R1], null, N.writeNote({ words: "at night", outfit: OUT2 }));
  await S.moveItems(db, U, b.id, a.id, [R1]);
  check("(d) moved onto the same item: both words, the kept outfit", [N.readNote(noteIn(a.id, R1)), noteIn(b.id, R1)], [{ words: "by the pool\nat night", outfit: OUT }, null]);
  await S.moveItems(db, U, a.id, b.id, [R1]);
  check("(d) a plain move carries it", N.readNote(noteIn(b.id, R1)).words, "by the pool\nat night");
  check("(d) joined past the limit → the kept one as it is", N.joinNotes("a".repeat(1100), "b".repeat(1100)), "a".repeat(1100));

  // (e)
  const found = async (q: string) => (await S.listSaved(db, U, null, { filters: { type: null, character: null, q } })).entries.length;
  check("(e) search: the words found, the outfit's address not", [await found("night"), await found("red-dress")], [1, 0]);
}
check("(c) the body: trimmed, empty → null, too long / no id → refused", [M.readNoteBody({ id: U, note: " x " }), M.readNoteBody({ id: U, note: "" }), "error" in M.readNoteBody({ id: U, note: "a".repeat(2001) }), "error" in M.readNoteBody({ note: "x" })], [{ ok: { id: U, note: "x" } }, { ok: { id: U, note: null } }, true, true]);

check("(f) the body with several: once each; nothing to add, too many → refused", [M.readNoteBody({ ids: [U, U], note: " x " }), "error" in M.readNoteBody({ ids: [U], note: " " }), "error" in M.readNoteBody({ ids: [], note: "x" }), "error" in M.readNoteBody({ ids: Array(201).fill(U), note: "x" })], [{ ok: { ids: [U], note: "x" } }, true, true, true]);
check("(f) whose note: the save that shows one, else the newest", [N.noteSaveOf([{ id: 1, note: null }, { id: 2, note: "x" }])?.id, N.noteSaveOf([{ id: 1, note: null }, { id: 2, note: null }])?.id, N.noteSaveOf([])], [2, 1, null]);

console.log(`saved-note golden: ${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
