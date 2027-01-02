// Saved golden (slice SV1, 2026-10-19 — opus5-changes/2026-10-19-saved/BRIEF.md §6; docs/SAVED.md) — offline, pure: the
// model (src/lib/saved/model.ts), the store's rules over a memory database (scripts/saved-memdb.ts; src/lib/saved/store.ts)
// and the views' pure parts (src/components/saved/savedView.ts).
//   (a) the tree: nesting, the order, own / total counts (a reel in a folder and its subfolder counted once), orphans
//   (b) the depth cap (4 levels): create, a path, a folder moved under another (its subtree's height counts)
//   (c) names: trimmed, no "/", ≤ 80; unique among siblings, case aside (create, rename, move); the same name elsewhere is fine
//   (d) paths: "Anna/walking reels" → the folder (case aside); missing levels created only on request; a uuid ref
//   (e) the list: one entry per reel (its saves newest first), Type / Character / search, the three sorts, subfolders
//   (f) no duplicates: a second save of the same reel in the same folder is a no-op ("already"); another folder takes it
//   (g) move / unsave / delete: a reel already in the target loses only its old pointer; force deletes pointers only (the
//       store untouched); a folder holding saves is refused without force
//   (h) the routes' bodies: every reader's accepted shape and its refusals' words
//   (i) the URL (/saved?folder&type&character&sort&q) and the views (the picker's rows, "Already here", the pane, the For)
//   (k) AR5 (2026-10-24) the Trash: the body reader; Move to Trash over the memory (the ONE system folder made on first
//       use, one pointer per row, trashed_at set; already / missing; another owner's row never touched); the system folder
//       kept out of every SV1 rule (the tree, a path, rename / move / delete → "No such folder"; a folder of one's own
//       named "Trash" beside it); the reels' pointers only in `saves`; Restore (trashed_at cleared, the pointers gone);
//       the list newest trashed first, the count; phase-bk missing → TrashMissingError, nothing written, the routes'
//       503 { setup } and the tree's { count 0, ready false }; the query shapes the database is asked (a recording
//       client: the Trash reads, the folder upsert, the pointers, list_feed's filters + its fallback without the column,
//       dbSaved's `system is null` + its fallback); the Feed's rule (feedShowsRow, the filter value, isMissingColumn);
//       the URL ?folder=trash; the pane's Trash row (rendered)
//   SP1 (2026-10-25) drag to keep selecting; the empty set leaves the mode (the machine: feed:ui-golden (u), Trending's
//       tiles: trending:ui-golden (p)): Saved's mode = a non-empty set (Clear = Done, the phone's too; Remove / Move to… /
//       the Copy sheet's last × empty it → off); a paint sets reels with setPickOf (a carousel never); the way in starts
//       the Copy sheet shut; the grid gets the paint; Saved › Trash paints (restorableItem) and keeps an empty set
//   (l) SO1 (2026-10-28 — opus5-changes/2026-10-28-save-outputs/BRIEF.md) the user's own outputs in any folder: the words,
//       the targets (two key spaces) in the tree / the meta, rowCharacterOf, the bodies (generation_ids), the URL's
//       type=output; over the memory: saveOutputs (own rows only — missing; already; the row's own character; archived
//       = missing), listSaved's outputs (the filters, the sorts, total), holding / unsave / moveItems with both kinds
//       (unsave(null) never touches the Trash's pointer), an output in Trash hidden from the list and the counts and back
//       after Restore (Restore drops the Trash's pointer only), deleteFolder's words + force (pointers only, the rows
//       untouched); the query shapes (saves per kind, the outputs' upsert, ownRows, Restore's folder-scoped delete); the
//       views (the pane's outputs count, the picker's n); the wiring (the lightboxes, the Feed's set bar, Made with, the
//       Saved page's Outputs block, its one Select mode, its second lightbox)
//   (n) LT1 (2026-11-04 — opus5-changes/2026-11-04-load-time/BRIEF.md §A) the pages: leanMedia (the seven fields the tab
//       reads, every entry kept, an image entry, a null poster, the store's item untouched); the query's offset / the
//       default limit 120; over a recording memory: the default open reads ONLY its page's items (≤ 120), a search / a
//       sort / a type reads every one; offset / limit / has_more / total on the answer; 3 pages of 50 over 130 (none
//       twice, none missing, the full read's order); the outputs paged the same way (only the page's rows read in full,
//       one in Trash out of the order and the count); a reel the store lost drops out of its page; appendSavedPage; the
//       wiring (the route's offset, the page's sentinel / its re-read window / the rest for a filter or Select all)
//                                                                       npm run saved:golden   (exit 0 = N/N OK)
globalThis.fetch = (async (input: unknown) => {
  throw new Error(`the golden tried the network: ${String(input).slice(0, 80)}`);
}) as typeof fetch;

const M = await import("@/lib/saved/model");
const S = await import("@/lib/saved/store");
const V = await import("@/components/saved/savedView");
const { MemSaved, memItem } = await import("./saved-memdb");

let pass = 0;
let fail = 0;
/** SC1: the Studio's component-level consts that filesOf reads but that are declared after pickedFiles (read at draw time) */
function lateForFiles(page: string): { late: string[]; readsSwap: boolean } {
  const from = page.indexOf("\n  const filesOf = ");
  const body = page.slice(from, page.indexOf("\n  };\n", from));
  const pickedAt = page.indexOf("\n  const pickedFiles = ");
  const late = [...page.matchAll(/\n  const (\w+) = /g)]
    .filter((m) => m.index! > pickedAt && new RegExp(`(?<![\\w.$])${m[1]}(?![\\w$])`).test(body))
    .map((m) => m[1]);
  return { late: from < 0 || pickedAt < 0 ? ["(filesOf / pickedFiles not found)"] : late, readsSwap: body.includes("swapTiles[") };
}
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
async function refused(p: Promise<unknown>): Promise<[number, string] | null> {
  try {
    await p;
    return null;
  } catch (e) {
    return [e instanceof S.SavedRefusal ? e.status : -1, e instanceof Error ? e.message : String(e)];
  }
}

const U = "11111111-1111-4111-8111-111111111111";
const OTHER = "99999999-9999-4999-8999-999999999999";
const ELENA = "22222222-2222-4222-8222-222222222222";
const ISA = "33333333-3333-4333-8333-333333333333";

// ── (a) the tree ─────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const rows: import("@/lib/saved/model").SavedFolderRow[] = [
    { id: "a", parent_id: null, name: "Anna", sort: 0, created_at: "1" },
    { id: "b", parent_id: "a", name: "walking reels", sort: 0, created_at: "2" },
    { id: "c", parent_id: "a", name: "Gym", sort: 0, created_at: "3" },
    { id: "d", parent_id: null, name: "elena", sort: 0, created_at: "4" },
    { id: "e", parent_id: "gone", name: "Orphan", sort: 0, created_at: "5" },
    { id: "f", parent_id: "b", name: "rain", sort: 0, created_at: "6" },
  ];
  const saves = [
    { folder_id: "b", item_id: "r1" },
    { folder_id: "b", item_id: "r2" },
    { folder_id: "f", item_id: "r1" },
    { folder_id: "a", item_id: "r3" },
    { folder_id: "zz", item_id: "r9" },
  ];
  const t = M.buildTree(rows, saves);
  check("(a) top level by name, case aside; an orphan sits at the top", t.map((n) => n.name), ["Anna", "elena", "Orphan"]);
  check("(a) children by name: Gym before walking reels", t[0].children.map((n) => n.name), ["Gym", "walking reels"]);
  const flat = M.flatTree(t);
  check("(a) levels and paths", flat.map((n) => `${n.level}:${n.path}`), ["1:Anna", "2:Anna / Gym", "2:Anna / walking reels", "3:Anna / walking reels / rain", "1:elena", "1:Orphan"]);
  check("(a) own / total: a reel in a folder AND its subfolder counts once; a save in an unknown folder is ignored", flat.map((n) => `${n.name}=${n.own}/${n.total}`), ["Anna=1/3", "Gym=0/0", "walking reels=2/2", "rain=1/1", "elena=0/0", "Orphan=0/0"]);
  // SO1 repin: treeMeta also answers the distinct outputs (none here)
  check("(a) the meta: distinct reels, the folder count (SO1: + the outputs)", M.treeMeta(saves, rows), { reels: 4, folders: 6, outputs: 0 });
  check("(a) a closed folder hides its children (the pane)", M.flatTree(t, new Set(["a"])).map((n) => n.name), ["Anna", "Gym", "walking reels", "elena", "Orphan"]);
  check("(a) levelOf / subtreeIds / heightOf / pathOf", [M.levelOf(rows, "f"), M.subtreeIds(rows, "a").sort(), M.heightOf(rows, "a"), M.heightOf(rows, "f"), M.pathOf(rows, "f", "/")], [3, ["a", "b", "c", "f"], 3, 1, "Anna/walking reels/rain"]);
  check("(a) the search keeps a match's ancestors", M.flatTree(M.searchTree(t, "RAIN")).map((n) => n.name), ["Anna", "walking reels", "rain"]);
  check("(a) a loop never hangs (a ↔ b)", M.levelOf([{ id: "x", parent_id: "y", name: "x", sort: 0, created_at: "" }, { id: "y", parent_id: "x", name: "y", sort: 0, created_at: "" }], "x"), 2);
}

// ── (b)–(d) the folders through the store ────────────────────────────────────────────────────────────────────────────
{
  const db = new MemSaved();
  const a = await S.createFolder(db, U, "Anna", null);
  const b = await S.createFolder(db, U, "walking reels", a.id);
  const c = await S.createFolder(db, U, "rain", b.id);
  const d = await S.createFolder(db, U, "night", c.id);
  check("(b) four levels: created, the path", d.path, "Anna / walking reels / rain / night");
  check("(b) a fifth level is refused (400, the words)", await refused(S.createFolder(db, U, "deeper", d.id)), [400, "Folders go 4 levels deep at most."]);
  check("(c) a sibling with the same name, case aside → 409", await refused(S.createFolder(db, U, "ANNA", null)), [409, "There is already a folder “ANNA” there."]);
  const b2 = await S.createFolder(db, U, "walking reels", null);
  check("(c) the same name under another parent is fine", b2.path, "walking reels");
  check("(c) a rename onto a sibling's name → 409; a rename to itself in another case is fine", [await refused(S.renameFolder(db, U, b2.id, "anna")), (await S.renameFolder(db, U, b2.id, "Walking Reels")).path], [[409, "There is already a folder “anna” there."], "Walking Reels"]);
  check("(b) moving a folder under its own subfolder → refused", await refused(S.moveFolder(db, U, a.id, c.id)), [400, "A folder can't move into itself or one of its subfolders."]);
  const top2 = await S.createFolder(db, U, "Top two", null);
  check("(b) moving a 4-deep subtree (Anna) under a top folder would make 5 levels → refused", await refused(S.moveFolder(db, U, a.id, top2.id)), [400, "Folders go 4 levels deep at most."]);
  check("(b) moving rain (2 levels) under Top two fits; back to the top fits", [(await S.moveFolder(db, U, c.id, top2.id)).path, (await S.moveFolder(db, U, c.id, null)).path], ["Top two / rain", "rain"]);
  check("(c) a move onto a sibling's name → 409", await refused(S.moveFolder(db, U, b2.id, null).then(() => S.moveFolder(db, U, (db.folderRows.find((f) => f.name === "walking reels")!).id, null))), [409, "There is already a folder “walking reels” there."]);
  check("(c) another user's folder is never seen", [await refused(S.renameFolder(db, OTHER, a.id, "x")), (await db.folders(OTHER)).length], [[404, M.SAVED_ERR.noFolder], 0]);

  // paths
  check("(d) splitPath: '/' and ' / ' both separate, blanks dropped", [M.splitPath("Anna/walking reels"), M.splitPath(" Anna /  walking   reels / "), M.splitPath(""), M.splitPath("a/b/c/d/e")], [{ names: ["Anna", "walking reels"] }, { names: ["Anna", "walking reels"] }, { error: "A folder needs a name." }, { error: "Folders go 4 levels deep at most." }]);
  const found = await S.resolveFolderRef(db, U, "anna/WALKING REELS");
  check("(d) a path resolves case aside; nothing is created", [found.id === b.id, found.created], [true, 0]);
  check("(d) a missing path is refused unless asked to create", await refused(S.resolveFolderRef(db, U, "Elena/gym")), [404, M.SAVED_ERR.noFolder]);
  const made = await S.resolveFolderRef(db, U, "Elena/gym", true);
  check("(d) create: every missing level, in order; a second call reuses them", [made.path, made.created, (await S.resolveFolderRef(db, U, "elena/gym", true)).created], ["Elena / gym", 2, 0]);
  check("(d) a uuid ref: the folder; an unknown uuid → 404", [(await S.resolveFolderRef(db, U, a.id)).path, await refused(S.resolveFolderRef(db, U, "abcdefab-0000-4000-8000-000000000000"))], ["Anna", [404, M.SAVED_ERR.noFolder]]);
  check("(d) a path with a 5th level, created → refused at the cap", await refused(S.resolveFolderRef(db, U, "Anna/walking reels/x/y/z", true)), [400, "Folders go 4 levels deep at most."]);
}

// ── (e)–(g) the pointers ─────────────────────────────────────────────────────────────────────────────────────────────
{
  const db = new MemSaved();
  db.characters.set(ELENA, U);
  db.characters.set(ISA, U);
  const R1 = "profile:instagram:AAA1";
  const R2 = "profile:instagram:BBB2";
  const R3 = "-1004285810078:3095";
  const C1 = "profile:instagram:CCC3";
  db.store.set(R1, memItem(R1, { author_handle: "@lena.moves", caption: "walking in the rain", created_at: "2026-10-01T10:00:00.000Z", media: [{ ...memItem(R1).media[0], duration_seconds: 9 }] }));
  db.store.set(R2, memItem(R2, { author_handle: "@maya.daily", caption: "coffee run", created_at: "2026-10-05T10:00:00.000Z", media: [{ ...memItem(R2).media[0], duration_seconds: 21 }] }));
  db.store.set(R3, memItem(R3, { author_handle: "@jules", caption: null, source: "telegram", created_at: "2026-10-03T10:00:00.000Z" }));
  db.store.set(C1, memItem(C1, { type: "carousel", author_handle: "@lena.moves", caption: "fit check", created_at: "2026-10-04T10:00:00.000Z" }));
  const anna = await S.createFolder(db, U, "Anna", null);
  const walk = await S.createFolder(db, U, "walking reels", anna.id);

  const s1 = await S.saveItems(db, U, walk.id, [R1, R2, "profile:instagram:NOPE"], ELENA, "slow walk");
  check("(f) a save: the new ones, the missing (not in the store), the folder's path; the copies asked for", [s1.saved, s1.already, s1.missing, s1.folder.path, db.asked], [2, 0, ["profile:instagram:NOPE"], "Anna / walking reels", [R1, R2]]);
  const s2 = await S.saveItems(db, U, walk.id, [R1, R1, R2], ELENA);
  check("(f) the same reels again in the same folder: a no-op (already), no second pointer", [s2.saved, s2.already, db.saveRows.filter((x) => x.folder_id === walk.id).length], [0, 2, 2]);
  const s3 = await S.saveItems(db, U, anna.id, [R1, R3, C1], ISA);
  check("(f) the same reel in another folder: a second pointer (a reel may sit in several)", [s3.saved, db.saveRows.filter((x) => x.item_id === R1).length], [3, 2]);
  check("(f) a character not the user's → refused, nothing written", [await refused(S.saveItems(db, U, anna.id, [R2], "44444444-4444-4444-8444-444444444444")), db.saveRows.length], [[400, M.SAVED_ERR.badCharacter], 5]);
  check("(f) another user's folder → 404", await refused(S.saveItems(db, OTHER, anna.id, [R2])), [404, M.SAVED_ERR.noFolder]);

  // the list
  const all = await S.listSaved(db, U, null);
  check("(e) All saved: one entry per reel (R1 twice saved → once), saved newest first", all.entries.map((e) => e.item.id), [C1, R3, R1, R2]);
  check("(e) an entry's saves, newest first, each with its folder's path, character and note", all.entries.find((e) => e.item.id === R1)!.saves.map((x) => [x.folder, x.character_id === ISA ? "isa" : "elena", x.note]), [["Anna", "isa", null], ["Anna / walking reels", "elena", "slow walk"]]);
  const annaOnly = await S.listSaved(db, U, anna.id);
  const annaSub = await S.listSaved(db, U, anna.id, { recursive: true });
  check("(e) a folder alone vs with its subfolders", [annaOnly.entries.length, annaSub.entries.length, annaSub.folder?.path, annaSub.recursive], [3, 4, "Anna", true]);
  const types = await S.listSaved(db, U, null, { filters: { type: "carousel" } });
  const forIsa = await S.listSaved(db, U, null, { filters: { character: ISA } });
  const q = await S.listSaved(db, U, null, { filters: { q: "slow" } });
  const qh = await S.listSaved(db, U, null, { filters: { q: "@maya" } });
  check("(e) Type · Character (the save's) · search (a note — both saves carry it —, a handle)", [types.entries.map((e) => e.item.id), forIsa.entries.map((e) => e.item.id).sort(), q.entries.map((e) => e.item.id), qh.entries.map((e) => e.item.id)], [[C1], [C1, R1, R3].sort(), [R1, R2], [R2]]);
  const posted = await S.listSaved(db, U, null, { filters: { sort: "posted" } });
  const len = await S.listSaved(db, U, null, { filters: { sort: "length" } });
  check("(e) sort: posted newest · length (longest first; a tie by the id)", [posted.entries.map((e) => e.item.id), len.entries.map((e) => e.item.id)], [[R2, C1, R3, R1], [R2, R3, C1, R1]]);
  check("(e) limit: the first n, total = all", [(await S.listSaved(db, U, null, { limit: 2 })).entries.length, (await S.listSaved(db, U, null, { limit: 2 })).total], [2, 4]);
  db.store.delete(R3);
  check("(e) a reel the store no longer answers is left out (its pointer stays)", [(await S.listSaved(db, U, null)).entries.map((e) => e.item.id).includes(R3), db.saveRows.some((x) => x.item_id === R3)], [false, true]);
  db.store.set(R3, memItem(R3));

  // counts for Trending's bookmark; the picker's "already here"
  const counts = await S.savedCounts(db, U, [R1, R2, "x:1"]);
  check("(f) savedCounts: R1 in 2 folders, R2 in 1, an unsaved id absent", [counts.get(R1), counts.get(R2), counts.has("x:1")], [2, 1, false]);
  check("(f) holding: folder → how many of the given reels it holds", Object.entries(await S.holding(db, U, [R1, R2])).map(([k, v]) => `${k === walk.id ? "walk" : "anna"}=${v}`).sort(), ["anna=1", "walk=2"]);

  // move
  const night = await S.createFolder(db, U, "night", walk.id);
  const mv = await S.moveItems(db, U, walk.id, anna.id, [R1, R2]);
  check("(g) move: R1 already in Anna → its old pointer goes (already); R2 moves", [mv.moved, mv.already, db.saveRows.filter((x) => x.item_id === R1).map((x) => x.folder_id === anna.id), db.saveRows.find((x) => x.item_id === R2)!.folder_id === anna.id], [1, 1, [true], true]);
  check("(g) move to the same folder → refused", await refused(S.moveItems(db, U, anna.id, anna.id, [R1])), [400, M.SAVED_ERR.sameFolder]);
  // unsave
  const un = await S.unsave(db, U, anna.id, [R3]);
  check("(g) unsave from one folder: the pointer only; the store untouched", [un.removed, db.store.has(R3)], [1, true]);
  await S.saveItems(db, U, night.id, [R3]);
  const un2 = await S.unsave(db, U, null, [R1]);
  check("(g) unsave from every folder (null)", [un2.removed, db.saveRows.some((x) => x.item_id === R1)], [1, false]);
  // delete
  check("(g) a folder whose subtree holds saves is refused without force (the reel count)", await refused(S.deleteFolder(db, U, walk.id)), [409, M.SAVED_ERR.notEmpty(1)]);
  const storeBefore = db.store.size;
  const del = await S.deleteFolder(db, U, walk.id, true);
  check("(g) force: the folder + its subfolders + their pointers go; the store's reels stay", [del, db.folderRows.map((f) => f.name), db.store.size === storeBefore], [{ folders: 2, unsaved: 1 }, ["Anna"], true]);
  const empty = await S.createFolder(db, U, "empty", null);
  check("(g) an empty folder deletes without force", await S.deleteFolder(db, U, empty.id), { folders: 1, unsaved: 0 });
  const t = await S.tree(db, U);
  check("(a) the tree after it all: Anna with R2 + C1", [t.folders.map((f) => `${f.name}=${f.total}`), t.reels, t.folder_count], [["Anna=2"], 2, 1]);
}

// ── (h) the routes' bodies ───────────────────────────────────────────────────────────────────────────────────────────
{
  const F = "abcdefab-1111-4111-8111-111111111111";
  const G = "abcdefab-2222-4222-8222-222222222222";
  check("(h) folder create: name trimmed; parent optional; refusals", [
    M.readFolderCreate({ name: "  Anna  " }), M.readFolderCreate({ name: "x", parent_id: F.toUpperCase() }), M.readFolderCreate({ name: "a/b" }), M.readFolderCreate({ name: "" }), M.readFolderCreate({ name: "x".repeat(81) }), M.readFolderCreate({ name: "x", parent_id: "nope" }), M.readFolderCreate(null),
  ], [
    { ok: { name: "Anna", parent_id: null } }, { ok: { name: "x", parent_id: F } }, { error: M.SAVED_ERR.slash }, { error: M.SAVED_ERR.noName }, { error: M.SAVED_ERR.long(80) }, { error: M.SAVED_ERR.noFolder }, { error: "Send { name, parent_id? }." },
  ]);
  const shape = "Send { id, name } to rename, or { id, parent_id } to move (parent_id null = the top level).";
  check("(h) folder patch: rename | move (null = top) | both → refused | neither → refused", [
    M.readFolderPatch({ id: F, name: "B" }), M.readFolderPatch({ id: F, parent_id: null }), M.readFolderPatch({ id: F, parent_id: G }), M.readFolderPatch({ id: F, name: "B", parent_id: null }), M.readFolderPatch({ id: F }), M.readFolderPatch({ id: "x", name: "B" }),
  ], [{ ok: { id: F, name: "B" } }, { ok: { id: F, parent_id: null } }, { ok: { id: F, parent_id: G } }, { error: shape }, { error: shape }, { error: shape }]);
  check("(h) folder delete: ?id (&force=1 · EF1 &empty=1)", [M.readFolderDelete(new URLSearchParams(`id=${F}&force=1`)), M.readFolderDelete(new URLSearchParams(`id=${F}`)), M.readFolderDelete(new URLSearchParams(`id=${F}&empty=1`)), M.readFolderDelete(new URLSearchParams("id=x"))], [{ ok: { id: F, force: true, empty: false } }, { ok: { id: F, force: false, empty: false } }, { ok: { id: F, force: false, empty: true } }, { error: "Send ?id=<folder id>[&force=1 | &empty=1]." }]);
  // SO1 repin: the body answers generation_ids too (absent = []); the shape's words name both lists
  check("(h) save: ids deduped, the agency's id shapes; the note trimmed (empty → null); refusals", [
    M.readSaveBody({ folder_id: F, ids: ["-1004285810078:3095", "profile:instagram:DAbc", "-1004285810078:3095"], character_id: ELENA, note: "  rain  " }),
    M.readSaveBody({ folder_id: F, ids: ["a"], note: "   " }),
    M.readSaveBody({ folder_id: F, ids: [] }), M.readSaveBody({ folder_id: F, ids: ["bad id!"] }), M.readSaveBody({ folder_id: F, ids: Array.from({ length: 201 }, (_, i) => `x:${i}`) }),
    M.readSaveBody({ folder_id: F, ids: ["a"], character_id: "elena" }), M.readSaveBody({ folder_id: F, ids: ["a"], note: "x".repeat(2001) }), M.readSaveBody({ ids: ["a"] }),
  ], [
    { ok: { folder_id: F, ids: ["-1004285810078:3095", "profile:instagram:DAbc"], generation_ids: [], character_id: ELENA, note: "rain" } },
    { ok: { folder_id: F, ids: ["a"], generation_ids: [], character_id: null, note: null } },
    { error: M.SAVED_ERR.badIds(200) }, { error: M.SAVED_ERR.badIds(200) }, { error: M.SAVED_ERR.badIds(200) },
    { error: M.SAVED_ERR.badCharacter }, { error: M.SAVED_ERR.noteLong(2000) }, { error: "Send { folder_id, ids[] and / or generation_ids[], character_id?, note? }." },
  ]);
  // SO1 repin: generation_ids beside ids; the shapes' words name both lists
  check("(h) move: from ≠ to; unsave: folder_id null = every folder", [
    M.readMoveBody({ from: F, to: G, ids: ["a"] }), M.readMoveBody({ from: F, to: F, ids: ["a"] }), M.readMoveBody({ from: F, ids: ["a"] }),
    M.readUnsaveBody({ folder_id: null, ids: ["a"] }), M.readUnsaveBody({ folder_id: F, ids: ["a", "a"] }), M.readUnsaveBody({ folder_id: "x", ids: ["a"] }),
  ], [
    { ok: { from: F, to: G, ids: ["a"], generation_ids: [] } }, { error: M.SAVED_ERR.sameFolder }, { error: "Send { from, to, ids[] and / or generation_ids[] } (folder ids)." },
    { ok: { folder_id: null, ids: ["a"], generation_ids: [] } }, { ok: { folder_id: F, ids: ["a"], generation_ids: [] } }, { error: "Send { folder_id (null = every folder), ids[] and / or generation_ids[] }." },
  ]);
  // LT1 repin (2026-11-04): the query answers `offset` too (0 here — section (n) pins it and the default limit 120)
  check("(h) the list query: folder, recursive, the filters, the limit (≤ 1000)", [
    M.readListQuery(new URLSearchParams(`folder=${F}&recursive=1&type=carousel&character=${ELENA}&sort=length&q=rain&limit=50`)),
    M.readListQuery(new URLSearchParams("folder=x&type=video&sort=nope&limit=5000")),
  ], [
    { folder: F, recursive: true, filters: { type: "carousel", character: ELENA, sort: "length", q: "rain" }, offset: 0, limit: 50 },
    { folder: null, recursive: false, filters: { type: null, character: null, sort: "saved", q: "" }, offset: 0, limit: 1000 },
  ]);
}

// ── (i) the URL and the views ────────────────────────────────────────────────────────────────────────────────────────
{
  const F = "abcdefab-1111-4111-8111-111111111111";
  const u = M.readSavedUrl(new URLSearchParams(`folder=${F}&type=reel&character=${ELENA}&sort=posted&q=rain`));
  check("(i) the URL: read, written, defaults left out", [u, M.savedSearch(u), M.savedSearch(M.readSavedUrl(new URLSearchParams("")))], [
    { folder: F, type: "reel", character: ELENA, sort: "posted", q: "rain" }, `folder=${F}&type=reel&character=${ELENA}&sort=posted&q=rain`, "",
  ]);
  const rows: import("@/lib/saved/model").SavedFolderRow[] = [
    { id: "a", parent_id: null, name: "Anna", sort: 0, created_at: "" },
    { id: "b", parent_id: "a", name: "walking reels", sort: 0, created_at: "" },
    { id: "c", parent_id: null, name: "Elena", sort: 0, created_at: "" },
  ];
  const tree = M.buildTree(rows, [{ folder_id: "b", item_id: "r1" }, { folder_id: "b", item_id: "r2" }, { folder_id: "c", item_id: "r1" }]);
  const closed = V.pickerRowsOf(tree, { open: new Set(), holding: { b: 1, c: 1 }, n: 1 });
  check("(i) the picker: closed → the top folders; counts; a folder holding the reel → Already here", closed.map((r) => `${r.name}:${r.count}:${r.kids ? "kids" : "-"}:${r.already ? "already" : "-"}`), ["Anna:2:kids:-", "Elena:1:-:already"]);
  check("(i) the picker: opened → the child row at level 2", V.pickerRowsOf(tree, { open: new Set(["a"]), holding: { b: 1 }, n: 1 }).map((r) => `${r.level}:${r.name}:${r.already}`), ["1:Anna:false", "2:walking reels:true", "1:Elena:false"]);
  check("(i) the picker: a set of 2 is 'Already here' only where both sit", V.pickerRowsOf(tree, { open: new Set(["a"]), holding: { b: 2, c: 1 }, n: 2 }).filter((r) => r.already).map((r) => r.name), ["walking reels"]);
  check("(i) the picker: a search opens the branch to a match", V.pickerRowsOf(tree, { q: "walk", open: new Set() }).map((r) => r.name), ["Anna", "walking reels"]);
  check("(i) the picker: a folder being moved disables itself and its subtree", V.pickerRowsOf(tree, { open: new Set(["a"]), exclude: "a" }).map((r) => `${r.name}:${r.disabled}`), ["Anna:true", "walking reels:true", "Elena:false"]);
  check("(i) the pane rows; the ancestors of a folder (its branch opens)", [V.paneRowsOf(tree, new Set()).map((r) => r.name), V.ancestorsOf(tree, "b"), V.ancestorsOf(tree, null)], [["Anna", "Elena"], ["a"], []]);
  check("(i) canNest: under level 4 only", [V.canNest({ level: 3 }), V.canNest({ level: 4 }), V.canNest(null)], [true, false, true]);
  check("(i) a set's For: the one they share, else the page's Character", [V.saveCharacterOf([ELENA, ELENA], ISA), V.saveCharacterOf([ELENA, ISA], ISA), V.saveCharacterOf([null, null], null), V.saveCharacterOf([], ELENA)], [ELENA, ISA, null, ELENA]);
  check("(i) the clip pickers' folder set includes the ancestors", V.folderSetOf(tree, ["b"]).sort(), ["a", "b"]);
  // LT1 repin (2026-11-04, Daniel: "rename the trending to 'Trending Hub'"): the page's name in the empty words and Delete's
  check("(i) the words", [M.SAVED_COPY.meta(1, 1), M.SAVED_COPY.meta(12, 3), M.SAVED_COPY.savedTo("Anna / walking reels"), M.SAVED_COPY.emptyAll, M.SAVED_COPY.deleteConfirm("rain", 6)], [
    "1 reel in 1 folder", "12 reels in 3 folders", "Saved to Anna / walking reels", "Save reels from Trending Hub into folders of your own. Nothing is copied twice.", "Delete “rain”? Its 6 saved reels leave Saved — the reels stay on Trending Hub.",
  ]);
}

// ── (j) the tables missing (phase-bg not applied): "Saved is being set up" ─────────────────────────────────────────────
{
  const { savedFail } = await import("@/lib/saved/route");
  // a fake admin whose every read answers PostgREST's "relation does not exist"
  const q: Record<string, unknown> = {};
  for (const k of ["select", "eq", "in", "order", "range", "is", "gt", "limit"]) q[k] = () => q;
  (q as { then: unknown }).then = (res: (v: unknown) => void) => res({ data: null, error: { code: "PGRST205", message: "Could not find the table 'public.saved_folders'" } });
  // OP7: the tree's one call (saved_shown_targets) meets the same missing table
  const admin = { from: () => q, rpc: () => q } as unknown as import("@supabase/supabase-js").SupabaseClient;
  let missing: unknown = null;
  try {
    await S.tree(S.dbSaved(admin), U);
  } catch (e) {
    missing = e;
  }
  check("(j) a missing table → SavedMissingError (its words)", [missing instanceof S.SavedMissingError, (missing as Error)?.message], [true, M.SAVED_ERR.missing]);
  const res = savedFail(missing);
  check("(j) the routes answer 503 { error, setup: true } — the tab reads 'Saved is being set up'", [res.status, await res.json(), M.SAVED_COPY.setup], [503, { error: M.SAVED_ERR.missing, setup: true }, "Saved is being set up"]);
  const items = [memItem("profile:instagram:AAA1")];
  check("(j) Trending's answers without the table: the items untouched (no bookmark, no failure)", (await S.withSaved(U, items, admin))[0] === items[0], true);
  const r404 = savedFail(new S.SavedRefusal(M.SAVED_ERR.noFolder, 404));
  check("(j) a refusal keeps its status and words", [r404.status, await r404.json()], [404, { error: M.SAVED_ERR.noFolder }]);
}

// ── (k) AR5: the Trash ───────────────────────────────────────────────────────────────────────────────────────────────
{
  const TM = await import("@/lib/saved/trashModel");
  const TS = await import("@/lib/saved/trash");
  const { MemTrash } = await import("./saved-memdb");
  const { trashFail } = await import("@/lib/saved/route");
  const G = (n: number) => `9e000000-0000-4000-8000-00000000000${n}`;

  // the body reader
  check("(k) readTrashIds: lower case, deduped, in order", TM.readTrashIds({ ids: [G(1).toUpperCase(), G(2), G(1)] }), { ok: [G(1), G(2)] });
  check("(k) readTrashIds: the refusals in words", [TM.readTrashIds(null), TM.readTrashIds({ ids: [] }), TM.readTrashIds({ ids: ["5e35"] }), TM.readTrashIds({ ids: Array.from({ length: 201 }, () => G(1)) })], [
    { error: "Send { ids: [job ids] }." }, { error: "ids: 1–200 job ids (as list_feed / list_jobs give them)." }, { error: "ids: 1–200 job ids (as list_feed / list_jobs give them)." }, { error: "ids: 1–200 job ids (as list_feed / list_jobs give them)." },
  ]);

  // Move to Trash over the memory
  const mem = new MemSaved();
  const tr = new MemTrash(mem);
  tr.add(U, G(1), { created_at: "2026-10-24T08:01:00.000Z" });
  tr.add(U, G(2), { created_at: "2026-10-24T08:02:00.000Z", mode: "swap", image_urls: ["a/output_0.png", "a/output_1.png"] });
  tr.add(U, G(3), { created_at: "2026-10-24T08:03:00.000Z" });
  tr.add(OTHER, G(4));
  await S.createFolder(mem, U, "Anna", null);
  const t1 = await TS.trashRows(tr, U, [G(1), G(2), G(4), G(9)], "2026-10-24T09:00:00.000Z");
  check("(k) Move to Trash: 2 trashed; another owner's row and an unknown id = missing", t1, { trashed: 2, already: 0, missing: [G(4), G(9)] });
  check("(k) … trashed_at set on the two, the other owner's row untouched", [tr.gens.get(G(1))!.trashed_at, tr.gens.get(G(2))!.trashed_at, tr.gens.get(G(4))!.trashed_at, tr.gens.get(G(3))!.trashed_at], ["2026-10-24T09:00:00.000Z", "2026-10-24T09:00:00.000Z", null, null]);
  const tf = tr.trashFolderOf(U);
  check("(k) … the ONE system folder made on first use: 'Trash', top level", [!!tf, tf?.name, tf?.parent_id, tf?.system, mem.folderRows.filter((f) => f.system === "trash").length], [true, "Trash", null, "trash", 1]);
  check("(k) … one pointer per row (generation_id set, item_id null), in the Trash folder", tr.pointersOf(U).map((r) => [r.folder_id === tf?.id, r.generation_id, r.item_id]), [[true, G(1), null], [true, G(2), null]]);
  const t2 = await TS.trashRows(tr, U, [G(1), G(3)], "2026-10-24T09:05:00.000Z");
  check("(k) a second Move: the one already there = already (its time kept), no second folder, no second pointer", [t2, tr.gens.get(G(1))!.trashed_at, mem.folderRows.filter((f) => f.system === "trash").length, tr.pointersOf(U).length], [
    { trashed: 1, already: 1, missing: [] }, "2026-10-24T09:00:00.000Z", 1, 3,
  ]);

  // the system folder stays out of every SV1 rule
  const t = await S.tree(mem, U);
  check("(k) the Saved tree: the owner's folders only (no Trash), its reels count untouched by Trash pointers", [M.flatTree(t.folders).map((f) => f.name), t.folder_count, t.reels], [["Anna"], 1, 0]);
  // SO1 repin: saves() answers BOTH kinds now (the Trash's 3 generation pointers too) — the tree above still counts none
  // of them (its folders are the owner's own: `inOwn`)
  check("(k) saves(): both kinds (SO1) — the Trash's pointers are there, the tree leaves them out", [(await mem.saves(U)).length, (await mem.saves(U)).every((x) => x.item_id === null && !!x.generation_id)], [3, true]);
  check("(k) Trash by path / rename / move / delete → No such folder", [
    await refused(S.resolveFolderRef(mem, U, "Trash")), await refused(S.renameFolder(mem, U, tf!.id, "Bin")), await refused(S.moveFolder(mem, U, tf!.id, null)), await refused(S.deleteFolder(mem, U, tf!.id, true)),
  ], [[404, M.SAVED_ERR.noFolder], [404, M.SAVED_ERR.noFolder], [404, M.SAVED_ERR.noFolder], [404, M.SAVED_ERR.noFolder]]);
  check("(k) no save into Trash, no nesting under it", [await refused(S.saveItems(mem, U, tf!.id, ["profile:instagram:AAA1"])), await refused(S.createFolder(mem, U, "x", tf!.id))], [[404, M.SAVED_ERR.noFolder], [404, M.SAVED_ERR.noFolder]]);
  const own = await S.createFolder(mem, U, "Trash", null);
  check("(k) a folder of one's own named 'Trash' sits beside the system one (the sibling rule covers own folders only)", [own.path, (await S.resolveFolderRef(mem, U, "trash")).id === own.id], ["Trash", true]);

  // the list, the count, Restore
  const l1 = await TS.listTrash(tr, U);
  check("(k) the Trash: newest trashed first, the total; the count; History's ids", [l1.rows.map((r) => r.id), l1.total, await tr.count(U), (await TS.trashedIds(tr, U)).ids.sort()], [[G(3), G(1), G(2)], 3, 3, [G(1), G(2), G(3)]]);
  check("(k) the tree's Trash row: { count, ready }", await TS.trashInfo(tr, U), { count: 3, ready: true });
  const r1 = await TS.restoreRows(tr, U, [G(1), G(4), G(9)]);
  check("(k) Restore: back in the Feed; another owner's / unknown = missing", r1, { restored: 1, already: 0, missing: [G(4), G(9)] });
  check("(k) … trashed_at cleared, its pointer gone, the others kept", [tr.gens.get(G(1))!.trashed_at, tr.pointersOf(U).map((r) => r.generation_id).sort()], [null, [G(2), G(3)]]);
  const r2 = await TS.restoreRows(tr, U, [G(1)]);
  check("(k) Restore of a row not in Trash = already", r2, { restored: 0, already: 1, missing: [] });
  check("(k) nothing is ever deleted: every generations row still there", [...tr.gens.keys()].sort(), [G(1), G(2), G(3), G(4)]);

  // list_feed's rows over the memory
  tr.add(U, G(5), { created_at: "2026-10-24T08:05:00.000Z", status: "failed" });
  tr.add(U, G(6), { created_at: "2026-10-24T08:06:00.000Z", status: "cancelled" });
  tr.add(U, G(7), { created_at: "2026-10-24T08:07:00.000Z", status: "processing" });
  const f1 = await TS.feedRows(tr, U, { trash: false, limit: 20 });
  const f2 = await TS.feedRows(tr, U, { trash: true, limit: 20 });
  check("(k) the Feed's rows: no failed / cancelled, none in Trash; a running one stays", f1.rows.map((r) => r.id), [G(7), G(1)]);
  check("(k) … include the Trash: the trashed ones too, each with trashed_at", f2.rows.map((r) => `${r.id.slice(-1)}:${r.trashed_at ? "T" : "-"}`), ["7:-", "3:T", "2:T", "1:-"]);

  // phase-bk missing
  const mem2 = new MemSaved();
  const tr2 = new MemTrash(mem2);
  tr2.add(U, G(1));
  tr2.missing = true;
  let e1: unknown = null;
  try {
    await TS.trashRows(tr2, U, [G(1)]);
  } catch (e) {
    e1 = e;
  }
  check("(k) phase-bk missing: Move → TrashMissingError in words, nothing written", [e1 instanceof TS.TrashMissingError, (e1 as Error)?.message, tr2.gens.get(G(1))!.trashed_at, mem2.folderRows.length, mem2.saveRows.length], [true, "The Trash migration is not applied yet — nothing was moved.", null, 0, 0]);
  const res = trashFail(e1);
  check("(k) … the routes answer 503 { error, setup: true }", [res.status, await res.json()], [503, { error: "The Trash migration is not applied yet — nothing was moved.", setup: true }]);
  check("(k) … the tree's Trash row still shows (count 0, ready false); History's ids: none", [await TS.trashInfo(tr2, U), await TS.trashedIds(tr2, U)], [{ count: 0, ready: false }, { ids: [], ready: false }]);
  const f3 = await TS.feedRows(tr2, U, { trash: false, limit: 5 });
  check("(k) … list_feed's rows: the Feed as before (trashReady false)", [f3.rows.map((r) => r.id), f3.trashReady], [[G(1)], false]);

  // the query shapes (a recording client — the calls the database is asked, in order)
  type Call = [string, ...unknown[]];
  const recorder = (answer: (table: string, calls: Call[]) => { data?: unknown; error?: unknown; count?: number }) => {
    const log: { table: string; calls: Call[] }[] = [];
    const admin = {
      from(table: string) {
        const calls: Call[] = [];
        log.push({ table, calls });
        const q: Record<string, unknown> = {};
        for (const k of ["select", "eq", "in", "is", "not", "order", "range", "limit", "lt", "gt", "update", "upsert", "delete", "insert", "single", "maybeSingle"])
          q[k] = (...a: unknown[]) => (calls.push([k, ...a]), q);
        (q as { then: unknown }).then = (res: (v: unknown) => void) => res({ data: null, error: null, count: null, ...answer(table, calls) });
        return q;
      },
    } as unknown as import("@supabase/supabase-js").SupabaseClient;
    return { admin, log };
  };
  const shape = (log: { table: string; calls: Call[] }[]) => log.map((x) => `${x.table}: ${x.calls.map(([k, ...a]) => `${k}(${a.map((v) => JSON.stringify(v)).join(", ")})`).join(".")}`);
  {
    const { admin, log } = recorder((table, calls) => (table === "saved_folders" && calls.some((c) => c[0] === "upsert") ? {} : table === "saved_folders" ? { data: log.filter((x) => x.table === "saved_folders").length > 1 ? [{ id: "f-trash" }] : [] } : { data: [{ id: G(1), trashed_at: null }] }));
    await TS.trashRows(TS.dbTrash(admin), U, [G(1)], "2026-10-24T09:00:00.000Z");
    check("(k) the queries of Move to Trash (the rows, the folder made once, the pointers, the mark)", shape(log), [
      `generations: select("id, trashed_at").eq("user_id", "${U}").is("archived_at", null).in("id", ["${G(1)}"])`,
      `saved_folders: select("id").eq("user_id", "${U}").eq("system", "trash").limit(1)`,
      `saved_folders: upsert({"user_id":"${U}","parent_id":null,"name":"Trash","system":"trash"}, {"onConflict":"user_id,system","ignoreDuplicates":true})`,
      `saved_folders: select("id").eq("user_id", "${U}").eq("system", "trash").limit(1)`,
      `saved_items: upsert([{"user_id":"${U}","folder_id":"f-trash","generation_id":"${G(1)}","item_id":null}], {"onConflict":"user_id,folder_id,generation_id","ignoreDuplicates":true})`,
      `generations: update({"trashed_at":"2026-10-24T09:00:00.000Z"}).eq("user_id", "${U}").in("id", ["${G(1)}"])`,
    ]);
  }
  {
    const { admin, log } = recorder((table) => (table === "generations" ? { data: [{ id: G(1), trashed_at: "2026-10-24T09:00:00.000Z" }] } : table === "saved_folders" ? { data: [{ id: "f-trash" }] } : {}));
    await TS.restoreRows(TS.dbTrash(admin), U, [G(1)]);
    // SO1 repin: Restore reads the Trash folder and deletes ITS pointers only (a save in the owner's own folder stays)
    check("(k) the queries of Restore (the rows, the mark cleared, the Trash folder's pointers removed — SO1)", shape(log), [
      `generations: select("id, trashed_at").eq("user_id", "${U}").is("archived_at", null).in("id", ["${G(1)}"])`,
      `generations: update({"trashed_at":null}).eq("user_id", "${U}").in("id", ["${G(1)}"])`,
      `saved_folders: select("id").eq("user_id", "${U}").eq("system", "trash").limit(1)`,
      `saved_items: delete().eq("user_id", "${U}").eq("folder_id", "f-trash").in("generation_id", ["${G(1)}"])`,
    ]);
  }
  {
    const { admin, log } = recorder(() => ({ data: [], count: 0 }));
    const db = TS.dbTrash(admin);
    await db.list(U, 500);
    await db.count(U);
    await db.feed(U, { trash: false, limit: 20, mode: "video", characterId: ELENA, cursor: "2026-10-24T08:00:00Z" });
    await db.feed(U, { trash: true, limit: 5 });
    const COLS = "id, provider_job_id, status, prompt, mode, model, params, image_urls, error, created_at, completed_at, character_id";
    check("(k) the queries of the Trash view, the count and list_feed (the Feed's filters)", shape(log), [
      `generations: select("${COLS}, trashed_at", {"count":"exact"}).eq("user_id", "${U}").is("archived_at", null).not("trashed_at", "is", null).order("trashed_at", {"ascending":false}).limit(500)`,
      `generations: select("id", {"count":"exact"}).eq("user_id", "${U}").is("archived_at", null).not("trashed_at", "is", null).limit(1)`,
      `generations: select("${COLS}, trashed_at").eq("user_id", "${U}").is("archived_at", null).is("dismissed_at", null).not("status", "in", "(failed,error,cancelled)").is("trashed_at", null).eq("mode", "video").eq("character_id", "${ELENA}").lt("created_at", "2026-10-24T08:00:00Z").order("created_at", {"ascending":false}).limit(20)`,
      `generations: select("${COLS}, trashed_at").eq("user_id", "${U}").is("archived_at", null).is("dismissed_at", null).not("status", "in", "(failed,error,cancelled)").order("created_at", {"ascending":false}).limit(5)`,
    ]);
  }
  {
    const NOCOL = { code: "42703", message: "column generations.trashed_at does not exist" };
    const { admin, log } = recorder((_t, calls) => (calls.some((c) => c[0] === "select" && String(c[1]).includes("trashed_at")) ? { error: NOCOL } : { data: [] }));
    const got = await TS.dbTrash(admin).feed(U, { trash: false, limit: 20 });
    check("(k) list_feed before phase-bk: asked again without the column (trashReady false)", [got.trashReady, log.length, shape(log)[1].includes("trashed_at")], [false, 2, false]);
    let e: unknown = null;
    try {
      await TS.dbTrash(admin).feed(U, { trash: true, limit: 20 });
    } catch (x) {
      e = x;
    }
    check("(k) … include the Trash before phase-bk → TrashMissingError ('nothing is in Trash')", [e instanceof TS.TrashMissingError, (e as Error)?.message], [true, "The Trash migration is not applied yet — nothing is in Trash."]);
    let e2: unknown = null;
    try {
      await TS.dbTrash(admin).rows(U, [G(1)]);
    } catch (x) {
      e2 = x;
    }
    check("(k) … the Move's first read → TrashMissingError (nothing written)", [e2 instanceof TS.TrashMissingError, log.filter((x) => x.calls.some((c) => c[0] === "update" || c[0] === "upsert")).length], [true, 0]);
  }
  {
    // dbSaved's folders: the owner's own (system is null); before phase-bk asked again without it
    const NOCOL = { code: "42703", message: "column saved_folders.system does not exist" };
    const { admin, log } = recorder((_t, calls) => (calls.some((c) => c[0] === "is" && c[1] === "system") ? { error: NOCOL } : { data: [] }));
    await S.dbSaved(admin).folders(U);
    check("(k) dbSaved.folders: `system is null`, then (column missing) the plain read", shape(log), [
      `saved_folders: select("id, parent_id, name, sort, created_at, updated_at, character_id").eq("user_id", "${U}").is("system", null).order("created_at", {"ascending":true}).order("id", {"ascending":true}).range(0, 999)`,
      `saved_folders: select("id, parent_id, name, sort, created_at, updated_at, character_id").eq("user_id", "${U}").order("created_at", {"ascending":true}).order("id", {"ascending":true}).range(0, 999)`,
    ]);
  }

  // the Feed's rule, the schema check, the URL
  check("(k) feedShowsRow: failed / error / cancelled / in Trash out; running and done in", [
    { status: "failed" }, { status: "error" }, { status: "cancelled" }, { status: "completed", trashed_at: "x" }, { status: "processing" }, { status: "pending" }, { status: "completed", trashed_at: null },
  ].map((r) => TM.feedShowsRow(r)), [false, false, false, false, true, true, true]);
  check("(k) the Feed's status filter value", TM.FEED_HIDDEN_IN, "(failed,error,cancelled)");
  check("(k) isMissingColumn: 42703 / PGRST204 yes; a missing table, other errors, none: no", [
    TM.isMissingColumn({ code: "42703", message: "" }), TM.isMissingColumn({ code: "PGRST204", message: "" }), TM.isMissingColumn({ code: "PGRST205", message: "Could not find the table" }), TM.isMissingColumn({ code: "23505", message: "dup" }), TM.isMissingColumn(null),
  ], [true, true, false, false, false]);
  const tu = M.readSavedUrl(new URLSearchParams("folder=trash"));
  check("(k) the URL ?folder=trash: the Trash (no folder id), written back", [tu.trash, tu.folder, M.savedSearch(tu), M.savedSearch({ ...tu, trash: false })], [true, null, "folder=trash", ""]);
  check("(k) the words", [TM.TRASH_COPY.move(2), TM.TRASH_COPY.move(0), TM.TRASH_COPY.restore(3), TM.TRASH_COPY.meta(1), TM.TRASH_COPY.moved(2), TM.TRASH_ERR.missing], [
    "Move 2 to Trash", "Move to Trash", "Restore 3", "1 in Trash", "Moved 2 to Trash", "The Trash migration is not applied yet — nothing was moved.",
  ]);

  // the pane's Trash row (rendered)
  const { createElement: h } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const TreeMod = await import("@/components/saved/SavedTree");
  const SavedTree = (typeof TreeMod.default === "function" ? TreeMod.default : (TreeMod.default as unknown as { default: typeof TreeMod.default }).default);
  const nodes = M.buildTree([{ id: "a", parent_id: null, name: "Anna", sort: 0, created_at: "" }], []);
  const noop = async () => null;
  const pane = (trashOn: boolean, count: number) =>
    renderToStaticMarkup(h(SavedTree, { tree: nodes, reels: 0, selected: trashOn ? "trash" : null, open: new Set<string>(), onToggle: () => {}, onSelect: () => {}, edit: { onCreate: noop, onRename: noop, onMoveFolder: () => {}, onDelete: noop, onEmpty: noop }, trash: { count }, trashOn, onTrash: () => {} }));
  const p1 = pane(false, 3);
  const rows = [...p1.matchAll(/data-folder="([^"]*)"/g)].map((m) => m[1]);
  check("(k) the pane: All saved, the folders, then Trash LAST", rows, ["", "a", "trash"]);
  // SVS1: without `edit` (the Studio's Saved source) the same rows, nothing to change: no ⋯ menu, no New folder
  const browse = renderToStaticMarkup(h(SavedTree, { tree: nodes, reels: 0, selected: "a", open: new Set<string>(), onToggle: () => {}, onSelect: () => {}, className: "src-srail" }));
  check("(k) SVS1 browse only: the same rows, no ⋯ menu, no New folder, the caller's class", [
    [...browse.matchAll(/data-folder="([^"]*)"/g)].map((m) => m[1]),
    browse.includes("data-folder-menu"),
    browse.includes("data-new-folder"),
    browse.includes('class="svd-tree src-srail"'),
    /* the editing pane keeps them */ p1.includes("data-folder-menu") && p1.includes("data-new-folder"),
  ], [["", "a"], false, false, true, true]);
  const trow = p1.slice(p1.indexOf('data-folder="trash"') - 200);
  check("(k) the Trash row: the name, the count, no ⋯ menu, no chevron button", [trow.includes(">Trash<"), trow.includes(`<span class="k" title="${TM.TRASH_COPY.countTip(3)}">3</span>`) /* SV4: its hover says the unit */, trow.includes("data-folder-menu"), trow.includes('<button type="button" class="svd-cv"')], [true, true, false, false]);
  const p2 = pane(true, 0);
  check("(k) Trash open: its row lit, All saved not; no count at 0", [/class="lib-frow svd-trow on" aria-current="true"/.test(p2), /class="lib-frow on"/.test(p2), p2.slice(p2.indexOf('data-folder="trash"')).includes('class="k"')], [true, false, false]);
}

// VT2 (2026-10-25 — designer round 11 + Daniel's changes A and B): Saved's Sound and Select left its rows (the app's one
// volume in the floating control; the hover box / the hold enter Select mode, Done leaves it)
{
  const { readFileSync } = await import("node:fs");
  const page = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  check("VT2 Saved: no Sound / Select buttons, no rs.trending.sound pref; Done on the set bar and the phone's summary", [
    // SO1 repin: the phone's summary also takes `more` (the outputs' part of the set)
    /SoundButton|SelectButton|SOUND_KEY|rs\.trending\.sound|useStripTools/.test(page), /onDone=\{endSelect\}\s*\/>/.test(page), /<PhoneSelSummary bar=\{bar\} onSelectAll=\{selectAll\} onDone=\{endSelect\} more=\{more\} \/>/.test(page),
  ], [false, true, true]);
  check("VT2 Saved's floating control: the phone's Filter · | · Rows/Squares · | · the sound; the desktop's shape · | · − · + · | · the sound", [
    /<FilterTool count=\{badge\} open=\{sheet\}/.test(page), /<ShapeZoomTools\s+phone=\{phone\}/.test(page), /<SoundTool phone=\{phone\} \/>/.test(page),
  ], [true, true, true]);
}

// SP1 (2026-10-25 — opus5-changes/2026-10-25-select-paint/BRIEF.md; Daniel: "there is still no hold down mouse button to
// keep selecting, and also when I deselect the last selected item it should automatically go back to hover-to-select")
{
  const { readFileSync } = await import("node:fs");
  const HM = await import("@/lib/ui/useHold");
  const TM = await import("@/components/trending/trendingModel");
  const page = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  const trash = readFileSync("src/components/saved/TrashView.tsx", "utf8");
  check("SP1 Saved: the mode = a non-empty set (selectModeOn); Clear = Done on both screens (the old 'the phone's clears only' gone)", [
    // SO1 repin: the mode = either set non-empty (the reels' picks or the outputs' rows)
    /const selOn = selectModeOn\(picks\) \|\| selectModeOn\(outSel\);/.test(page), /const clearSel = endSelect;/.test(page), /setPicks\(\(p\) => \(p \? new Map\(\) : p\)\);\s*clearInputs\("set"\);/.test(page),
  ], [true, true, false]);
  // PI1 repin: Saved's Select takes every entry with its file — a reel, a whole post, a picture saved by itself (savedPick;
  // the Copy sheet keeps Trending's `selectable` — the reels); Trending's own rule is unchanged (trending:ui-golden (p))
  // SR3 repin (Studio round 11, 2026-10-31): the set's Copy sheet is retired (BRIEF decision 8) — the way in starts the Studio
  // panel shut instead (setPanel(null))
  check("SP1 Saved: a paint sets entries (setPickOf; PI1: savedPick — a reel, a post, a picture); the grid gets it; the way in (hold, box, a paint's first reel) starts the Studio panel shut", [
    /const paintPick = \(id: string, value: boolean\) => \{\s*const r = rowById\.get\(id\);\s*if \(!r \|\| !savedPick\(r\)\) return;\s*setPicks\(\(p\) => \(p \? setPickOf\(p, id, r, value\) : p\)\);/.test(page), /onHold=\{holdSelect\}[\s\S]{0,300}?onPaint=\{embed && !selOn \? undefined : paintPick\}/.test(page) /* SL4 REPIN: in the Studio only once Select mode is on */,
    /const holdSelect = \(id: string\) => \{[\s\S]{0,260}setPanel\(null\);\s*setPicks\(new Map\(\[\[id, r\]\]\)\);/.test(page),
  ], [true, true, true]);
  // the rule on Saved's state (a Map of picks): Remove / Move to… leave `new Map()` behind → out of the mode
  const one: ReadonlyMap<string, string> = new Map([["r1", "R1"]]);
  check("SP1 Saved's state: one reel → on; unpicked by a paint (setPickOf … false) → off; Remove / Move to… (an empty Map) → off; Select all keeps it on", [
    HM.selectModeOn(one), HM.selectModeOn(TM.setPickOf(one, "r1", "R1", false)), HM.selectModeOn(new Map()), HM.selectModeOn(TM.setPickOf(one, "r2", "R2", true)),
  ], [true, false, false, true]);
  check("SP1 Saved › Trash: paints its rows (setRow with restorableItem), no mode to leave (no selectModeOn — `0 selected` → the hint)", [
    /setSel\(\(s\) => setRow\(s, it, value, restorableItem\)\)/.test(trash), /canPick=\{restorableItem\} onPaint=\{onPaint\} \/>/.test(trash), /selectModeOn/.test(trash),
  ], [true, true, false]);
}

// ── (l) SO1 (2026-10-28): the user's own outputs in any folder ───────────────────────────────────────────────────────
{
  const TS = await import("@/lib/saved/trash");
  const { MemTrash } = await import("./saved-memdb");
  const { readFileSync } = await import("node:fs");
  const O = (n: number) => `0a000000-0000-4000-8000-00000000000${n}`;
  const GONE_CHAR = "55555555-5555-4555-8555-555555555555";

  // the words
  check("(l) the words: the meta (an output in it → 'saved' — SV3b B7: the tree counts saves; reels alone → reels), the count line, the Outputs heading, the set bar's toast, the row's tip", [
    M.SAVED_COPY.meta(12, 3), M.SAVED_COPY.meta(3, 2, 2), M.SAVED_COPY.meta(0, 1, 2), M.SAVED_COPY.meta(0, 1, 1),
    M.SAVED_COPY.countLine(2, 1), M.SAVED_COPY.countLine(0, 3), M.SAVED_COPY.countLine(1, 0), M.SAVED_COPY.countLine(0, 0),
    M.SAVED_COPY.outputsHead, M.SAVED_COPY.typeOutputs, M.SAVED_COPY.savedN(2, "Anna / best"), M.SAVED_COPY.saveToTipOutput,
  ], [
    "12 reels in 3 folders", "5 saved in 2 folders", "2 saved in 1 folder", "1 saved in 1 folder",
    "2 reels · 1 output", "3 outputs", "1 reel", "0 reels",
    "Outputs", "Outputs", "Saved 2 to Anna / best", "Save this output into one of your folders — a pointer, nothing is copied",
  ]);
  check("(l) Delete's words and the refusal name the outputs (reels-only words unchanged)", [
    M.SAVED_COPY.deleteConfirm("best", 3, 1), M.SAVED_COPY.deleteConfirm("rain", 6), M.SAVED_ERR.notEmpty(3, 1), M.SAVED_ERR.notEmpty(2, 2), M.SAVED_ERR.notEmpty(2),
  ], [
    // LT1 repin: "Trending Hub" in Delete's words (SAVED_ERR — the routes' and the MCP's refusals — unchanged)
    "Delete “best”? Its 3 saves leave Saved — nothing is deleted (reels stay on Trending Hub, outputs in the Feed).",
    "Delete “rain”? Its 6 saved reels leave Saved — the reels stay on Trending Hub.",
    "That folder holds 2 saved reels and 1 saved output — remove them first, or delete with force (only the saves go; nothing is deleted).",
    "That folder holds 2 saved outputs — remove them first, or delete with force (only the saves go; nothing is deleted).",
    "That folder holds 2 saved reels — remove them first, or delete with force (the reels stay on Trending).",
  ]);

  // the targets: a reel id and a generation id never share a key; the meta counts each kind
  const rows: import("@/lib/saved/model").SavedFolderRow[] = [
    { id: "a", parent_id: null, name: "Anna", sort: 0, created_at: "" },
    { id: "b", parent_id: "a", name: "best", sort: 0, created_at: "" },
  ];
  const saves = [
    { folder_id: "b", item_id: "x", generation_id: null },
    { folder_id: "b", item_id: null, generation_id: "x" },
    { folder_id: "a", item_id: null, generation_id: "x" },
    { folder_id: "a", item_id: "r2", generation_id: null },
  ];
  const t = M.flatTree(M.buildTree(rows, saves));
  check("(l) the tree: targets in two key spaces (reel 'x' ≠ output 'x'); total / outputs / own per folder", t.map((n) => `${n.name}=${n.own}/${n.total}/${n.outputs}`), ["Anna=2/3/1", "best=2/2/1"]);
  check("(l) the meta: distinct reels, distinct outputs", M.treeMeta(saves, rows), { reels: 2, folders: 2, outputs: 1 });
  check("(l) targetOf: r: / g: (null when neither)", [M.targetOf({ item_id: "x" }), M.targetOf({ generation_id: "x" }), M.targetOf({})], ["r:x", "g:x", null]);
  check("(l) the pane carries the outputs count (Delete's words)", V.paneRowsOf(M.buildTree(rows, saves), new Set(["a"])).map((r) => `${r.name}:${r.count}:${r.outputs}`), ["Anna:3:1", "best:2:1"]);
  check("(l) the picker: 'Already here' when a folder holds all n (reels + outputs)", V.pickerRowsOf(M.buildTree(rows, saves), { open: new Set(["a"]), holding: { b: 2, a: 1 }, n: 2 }).map((r) => `${r.name}:${r.already}`), ["Anna:false", "best:true"]);

  // a row's own character: character_id, else params.characterIds[0], else params.run.characterId
  check("(l) rowCharacterOf: the three places, in that order; none → null", [
    M.rowCharacterOf({ character_id: ELENA, params: { characterIds: [ISA] } }), M.rowCharacterOf({ character_id: null, params: { characterIds: [ISA, ELENA] } }),
    M.rowCharacterOf({ character_id: null, params: { run: { characterId: ELENA } } }), M.rowCharacterOf({ character_id: null, params: null }),
  ], [ELENA, ISA, ELENA, null]);

  // the bodies
  const F = "abcdefab-1111-4111-8111-111111111111";
  check("(l) save: generation_ids alone (lower case, deduped) · both lists · neither → the words · a bad id → the words", [
    M.readSaveBody({ folder_id: F, generation_ids: [O(1).toUpperCase(), O(1), O(2)] }), M.readSaveBody({ folder_id: F, ids: ["a"], generation_ids: [O(1)] }),
    M.readSaveBody({ folder_id: F }), M.readSaveBody({ folder_id: F, generation_ids: ["5e35"] }), M.readSaveBody({ folder_id: F, generation_ids: [] }),
  ], [
    { ok: { folder_id: F, ids: [], generation_ids: [O(1), O(2)], character_id: null, note: null } }, { ok: { folder_id: F, ids: ["a"], generation_ids: [O(1)], character_id: null, note: null } },
    { error: M.SAVED_ERR.noTargets }, { error: M.SAVED_ERR.badGenIds(200) }, { error: M.SAVED_ERR.badGenIds(200) },
  ]);
  check("(l) move / unsave: generation_ids alone", [M.readMoveBody({ from: F, to: O(9), generation_ids: [O(1)] }), M.readUnsaveBody({ folder_id: null, generation_ids: [O(2)] }), M.readUnsaveBody({ folder_id: null })], [
    { ok: { from: F, to: O(9), ids: [], generation_ids: [O(1)] } }, { ok: { folder_id: null, ids: [], generation_ids: [O(2)] } }, { error: M.SAVED_ERR.noTargets },
  ]);
  const ou = M.readSavedUrl(new URLSearchParams("type=output"));
  check("(l) the URL: type=output read and written back", [ou.type, M.savedSearch(ou)], ["output", "type=output"]);

  // over the memory
  const mem = new MemSaved();
  const tr = new MemTrash(mem);
  mem.characters.set(ELENA, U);
  mem.characters.set(ISA, U);
  mem.charNames.set(ELENA, "Elena");
  mem.charNames.set(ISA, "Isa");
  tr.add(U, O(1), { character_id: ELENA, prompt: "walking in the rain", params: { settings: { duration: 10 } }, created_at: "2026-10-20T08:00:00.000Z" });
  tr.add(U, O(2), { mode: "swap", params: { characterIds: [ISA] }, image_urls: [`https://storage.realstagram.ai/generations/${U}/${O(2)}/output_0.png`], created_at: "2026-10-22T08:00:00.000Z" });
  tr.add(U, O(3), { params: { run: { characterId: GONE_CHAR } }, created_at: "2026-10-21T08:00:00.000Z" });
  tr.add(U, O(4), { archived_at: "2026-10-23T00:00:00.000Z" });
  tr.add(OTHER, O(5));
  const R1 = "profile:instagram:AAA1";
  mem.store.set(R1, memItem(R1));
  const anna = await S.createFolder(mem, U, "Anna", null);
  const best = await S.createFolder(mem, U, "best", anna.id);
  const s1 = await S.saveOutputs(mem, U, best.id, [O(1), O(2), O(5), O(4), O(1).toUpperCase(), O(8)], "keep");
  check("(l) saveOutputs: own rows saved; another owner's, an archived row and an unknown id = missing; the folder's path", [s1.saved, s1.already, s1.missing, s1.folder.path], [2, 0, [O(5), O(4), O(8)], "Anna / best"]);
  const ptr = mem.saveRows.filter((x) => x.folder_id === best.id);
  check("(l) … a pointer each: generation_id set, item_id null, the ROW's own character (character_id / characterIds), the note", ptr.map((x) => [x.generation_id, x.item_id, x.character_id, x.note]), [[O(1), null, ELENA, "keep"], [O(2), null, ISA, "keep"]]);
  const s2 = await S.saveOutputs(mem, U, best.id, [O(1), O(3)]);
  check("(l) a second save into the same folder = already; a character that is gone → no character (never written)", [s2.saved, s2.already, mem.saveRows.find((x) => x.generation_id === O(3))?.character_id], [1, 1, null]);
  await S.saveItems(mem, U, best.id, [R1]);
  const other = await S.createFolder(mem, U, "other", null);
  await S.saveOutputs(mem, U, other.id, [O(1)]);
  check("(l) saveOutputs into a folder that is not the user's → 404", await refused(S.saveOutputs(mem, OTHER, best.id, [O(5)])), [404, M.SAVED_ERR.noFolder]);

  // the list
  const l1 = await S.listSaved(mem, U, best.id);
  check("(l) listSaved: the reels as before + the folder's outputs (saved newest first), total = both", [l1.entries.map((e) => e.item.id), l1.outputs.map((o) => o.row.id), l1.total], [[R1], [O(3), O(2), O(1)], 4]);
  check("(l) … an output: its row (the Feed's columns, no trashed_at) + its saves in scope", [Object.keys(l1.outputs[2].row).includes("trashed_at"), l1.outputs[2].row.prompt, l1.outputs[2].saves.map((x) => x.folder), l1.outputs[2].saved_at === l1.outputs[2].saves[0].saved_at], [false, "walking in the rain", ["Anna / best"], true]);
  const all = await S.listSaved(mem, U, null);
  check("(l) All saved: O1 once, both its folders (newest first)", [all.outputs.map((o) => o.row.id).sort(), all.outputs.find((o) => o.row.id === O(1))!.saves.map((x) => x.folder)], [[O(1), O(2), O(3)], ["other", "Anna / best"]]);
  const f = (filters: Partial<import("@/lib/saved/model").SavedFilters>) => S.listSaved(mem, U, best.id, { filters }).then((x) => [x.entries.length, x.outputs.map((o) => o.row.id)]);
  // (R1 was saved for nobody; its caption is "walking in the rain" — the search finds it beside O1's prompt)
  check("(l) the filters: Outputs (no reels) · Reels / Carousels (no outputs) · Character (the row's) · search (the prompt, the character's name, the note)", [
    await f({ type: "output" }), await f({ type: "reel" }), await f({ type: "carousel" }), await f({ character: ISA }), await f({ q: "RAIN" }), await f({ q: "isa" }), await f({ q: "keep" }),
  ], [[0, [O(3), O(2), O(1)]], [1, []], [0, []], [0, [O(2)]], [1, [O(1)]], [0, [O(2)]], [0, [O(2), O(1)]]]);
  check("(l) the sorts: posted (the row's created_at) · length (a video's seconds; a picture 0)", [
    (await S.listSaved(mem, U, best.id, { filters: { sort: "posted" } })).outputs.map((o) => o.row.id), (await S.listSaved(mem, U, best.id, { filters: { sort: "length" } })).outputs.map((o) => o.row.id),
  ], [[O(2), O(3), O(1)], [O(1), O(2), O(3)]]);
  check("(l) limit cuts each list; total = both before it", [(await S.listSaved(mem, U, best.id, { limit: 1 })).outputs.length, (await S.listSaved(mem, U, best.id, { limit: 1 })).entries.length, (await S.listSaved(mem, U, best.id, { limit: 1 })).total], [1, 1, 4]);

  // the counts, holding
  const t1 = await S.tree(mem, U);
  check("(l) the tree: best = R1 + 3 outputs; other = O1; the meta (reels 1, outputs 3)", [M.flatTree(t1.folders).map((n) => `${n.name}=${n.total}/${n.outputs}`), t1.reels, t1.outputs], [["Anna=4/3", "best=4/3", "other=1/1"], 1, 3]);
  check("(l) holding: both kinds (best holds O1 and R1, other O1)", Object.entries(await S.holding(mem, U, [R1], [O(1)])).map(([k, v]) => `${k === best.id ? "best" : k === other.id ? "other" : k}=${v}`).sort(), ["best=2", "other=1"]);
  check("(l) savedCounts stays reels (an output id answers nothing)", [(await S.savedCounts(mem, U, [O(1)])).size, (await S.savedCounts(mem, U, [R1])).get(R1)], [0, 1]);

  // an output in Trash: hidden from every folder and every count, its pointer kept; Restore brings it back
  await TS.trashRows(tr, U, [O(1)], "2026-10-28T09:00:00.000Z");
  const l2 = await S.listSaved(mem, U, best.id);
  const t2 = await S.tree(mem, U);
  check("(l) O1 in Trash: out of best's list, All saved, the tree and the meta — its pointers kept (best, other, the Trash's)", [
    l2.outputs.map((o) => o.row.id), (await S.listSaved(mem, U, null)).outputs.some((o) => o.row.id === O(1)), M.flatTree(t2.folders).map((n) => `${n.name}=${n.total}/${n.outputs}`), t2.outputs,
    mem.saveRows.filter((x) => x.generation_id === O(1)).length,
  ], [[O(3), O(2)], false, ["Anna=3/2", "best=3/2", "other=0/0"], 2, 3]);
  await TS.restoreRows(tr, U, [O(1)]);
  check("(l) Restore: O1 back in best and other; ONLY the Trash's pointer gone", [
    (await S.listSaved(mem, U, best.id)).outputs.map((o) => o.row.id), mem.saveRows.filter((x) => x.generation_id === O(1)).map((x) => (x.folder_id === best.id ? "best" : x.folder_id === other.id ? "other" : "trash")).sort(), tr.gens.get(O(1))!.trashed_at,
  ], [[O(3), O(2), O(1)], ["best", "other"], null]);

  // move / unsave with both kinds
  const mv = await S.moveItems(mem, U, best.id, other.id, [R1], [O(1), O(2)]);
  check("(l) moveItems: R1 and O2 move; O1 already in `other` keeps that pointer and leaves best (already)", [mv.moved, mv.already, mem.saveRows.filter((x) => x.folder_id === best.id).map((x) => x.generation_id ?? x.item_id)], [2, 1, [O(3)]]);
  await TS.trashRows(tr, U, [O(2)], "2026-10-28T09:10:00.000Z");
  const un = await S.unsave(mem, U, null, [], [O(2)]);
  check("(l) unsave(null): every one of the user's folders — never the Trash's pointer (O2 stays in Trash)", [un.removed, mem.saveRows.filter((x) => x.generation_id === O(2)).length, tr.trashFolderOf(U)?.id === mem.saveRows.find((x) => x.generation_id === O(2))?.folder_id], [1, 1, true]);
  await TS.restoreRows(tr, U, [O(2)]);

  // delete: the words, force = pointers only
  check("(l) deleteFolder refuses a folder holding outputs (both kinds counted)", await refused(S.deleteFolder(mem, U, other.id)), [409, M.SAVED_ERR.notEmpty(2, 1)]);
  const before = JSON.stringify([...tr.gens.values()].map((g) => [g.id, g.trashed_at, g.archived_at ?? null]));
  const del = await S.deleteFolder(mem, U, other.id, true);
  check("(l) force: the folder and its pointers go — every generations row untouched (none deleted, trashed_at as it was)", [del, JSON.stringify([...tr.gens.values()].map((g) => [g.id, g.trashed_at, g.archived_at ?? null])) === before, tr.gens.size], [{ folders: 1, unsaved: 2 }, true, 5]);

  // the query shapes (a recording client)
  type Call = [string, ...unknown[]];
  const log: { table: string; calls: Call[] }[] = [];
  const admin = {
    from(table: string) {
      const calls: Call[] = [];
      log.push({ table, calls });
      const q: Record<string, unknown> = {};
      for (const k of ["select", "eq", "in", "is", "not", "order", "range", "limit", "upsert", "delete", "update"]) q[k] = (...a: unknown[]) => (calls.push([k, ...a]), q);
      (q as { then: unknown }).then = (res: (v: unknown) => void) => res({ data: [], error: null });
      return q;
    },
  } as unknown as import("@supabase/supabase-js").SupabaseClient;
  // PI1: the probe is per instance — forget what (j)'s missing table left (each recording client answers its own); this
  // client answers the probe → phase-bq there (the pins below: the read asks media_index, the reels' upsert the 4-column key)
  S.resetSavedPicturesProbe();
  const db = S.dbSaved(admin);
  await db.saves(U, { folderIds: ["f1"], itemIds: [R1], generationIds: [O(1)] });
  await db.insertSaves(U, [{ folder_id: "f1", generation_id: O(1), character_id: ELENA, note: null }, { folder_id: "f1", item_id: R1, character_id: null, note: null }]);
  await db.ownRows(U, [O(1)]);
  await db.ownRows(U, [O(1)], true);
  const shape = log.map((x) => `${x.table}: ${x.calls.map(([k, ...a]) => `${k}(${a.map((v) => JSON.stringify(v)).join(", ")})`).join(".")}`);
  const COLS = "id, provider_job_id, status, prompt, mode, model, params, image_urls, error, created_at, completed_at, character_id";
  // PI1 repin: the probe first (once per instance), the read asks media_index, the reels' upsert names phase-bq's 4-column key
  // with media_index -1 (the whole post); the outputs' upsert as before
  // SV2a repin: the file column's probe after the pictures' (once per instance), the reads ask `file` too
  check("(l) the queries: saves per kind (one read each), the upserts per kind (each its own unique key; an output's item_id null), ownRows (the Feed's columns + trashed_at, not archived; lean)", shape, [
    `saved_items: select("media_index").limit(0)`,
    `saved_items: select("file").limit(0)`,
    `saved_items: select("id, folder_id, item_id, generation_id, character_id, note, sort, created_at, media_index, file").eq("user_id", "${U}").in("folder_id", ["f1"]).in("item_id", ["${R1}"]).order("created_at", {"ascending":false}).order("id", {"ascending":true}).range(0, 999)`,
    `saved_items: select("id, folder_id, item_id, generation_id, character_id, note, sort, created_at, media_index, file").eq("user_id", "${U}").in("folder_id", ["f1"]).in("generation_id", ["${O(1)}"]).order("created_at", {"ascending":false}).order("id", {"ascending":true}).range(0, 999)`,
    `saved_items: upsert([{"user_id":"${U}","folder_id":"f1","item_id":"${R1}","media_index":-1,"character_id":null,"note":null}], {"onConflict":"user_id,folder_id,item_id,media_index","ignoreDuplicates":true}).select("id")`,
    `saved_items: upsert([{"user_id":"${U}","folder_id":"f1","item_id":null,"generation_id":"${O(1)}","character_id":"${ELENA}","note":null}], {"onConflict":"user_id,folder_id,generation_id","ignoreDuplicates":true}).select("id")`,
    `generations: select("${COLS}, trashed_at").eq("user_id", "${U}").is("archived_at", null).in("id", ["${O(1)}"])`,
    `generations: select("id, trashed_at").eq("user_id", "${U}").is("archived_at", null).in("id", ["${O(1)}"])`,
  ]);

  // the wiring (the sources)
  const src = (file: string) => readFileSync(file, "utf8");
  const lb = src("src/components/lightbox/Lightbox.tsx");
  const plb = src("src/components/lightbox/PhoneLightbox.tsx");
  const at = (s: string, needle: string) => s.indexOf(needle);
  // LD1 REPIN (2026-12-17, Adam): Open in the Studio moved to the top (the first action), so Save to… now follows Download
  // original with Open in the Studio above both
  check("(l) the desktop rail: the feed variant with `saved` → Open in the Studio first, then Download original, then Save to…; the row id from the key; Trending's rows as they were", [
    /const outSave = variant === "feed" && saved \? saved : null;/.test(lb), /isUuid\(item\.key\.split\("#"\)\[0\]\)/.test(lb),
    at(lb, "data-open-studio") < at(lb, "{LB_COPY.download}") && at(lb, "{LB_COPY.download}") < at(lb, '<SaveToRow key={`so:${outRow}`}'), lb.includes('target="output"'),
    // PI1 repin: Trending's row remounts per SLIDE (`sv:${item.key}` — the line belongs to the picture) and hands the post + the picture
    lb.includes("{trend && saved && <SaveToRow key={`sv:${item.key}`} itemId={item.post?.id ?? item.id} picture={item.post ?? null}"), /saved=\{saved\}\s*saveCharacter=/.test(lb),
  ], [true, true, true, true, true, true]);
  check("(l) the phone's details sheet (feed): Open in the Studio first, then Download original, then Save to… (LD1 REPIN); Trending's two as they were", [
    /const fsaved = variant === "feed" && saved && item\.url && isUuid\(rowKey\) \? saved : null;/.test(plb),
    at(plb, "{item.studio && (") > at(plb, "{info && !trend && (") && at(plb, "{item.studio && (") < at(plb, "{fsave && fsaved && <SaveToRow"), (plb.match(/\{saved && <SaveToRow/g) ?? []).length,
  ], [true, true, 2]);
  const { createElement: h } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const SR = await import("@/components/saved/SaveRows");
  const row = renderToStaticMarkup(h(SR.SaveToRow, { itemId: O(1), characterId: null, target: "output" }));
  check("(l) the output's row: the same outline button + bookmark + \"Save to…\"; the output's tip", [
    /^<button type="button" class="dl ol svd-save" title="Save this output into one of your folders — a pointer, nothing is copied" data-save-to="true">/.test(row), />Save to…<\/button>$/.test(row),
  ], [true, true]);
  const next = src("src/components/feed/FeedNext.tsx");
  // CT5 repin (2026-12-05): Save to… leads the Feed's verbs; Move to Trash stays last (desktop + phone)
  check("(l) the Feed: Save to… first of the verbs, Move to Trash last (desktop + phone); the picker with the set's finished rows; Select mode stays on; the lightbox gets saved (target output)", [
    /<SetSaveButton n=\{saveRows\.rows\.length\} onClick=\{\(r\) => setSaveAt\(r\)\} \/>\s*\{ctTool\(false\)\}[\s\S]{0,200}<SetDownloadButton n=\{set\.n\} busy=\{dl\.busy\} onClick=\{downloadSet\} \/>\s*<button type="button" className="tr-copyset"[^\n]*data-move-trash[^\n]*>/.test(next),
    /<PhoneSetSaveButton n=\{saveRows\.rows\.length\} onClick=\{\(\) => setSaveAt\(null\)\} \/>\s*\{ctTool\(true\)\}[\s\S]{0,260}<PhoneSetDownloadButton [^\n]*\/>\s*<button type="button" className="pri"[^\n]*data-move-trash>/.test(next),
    /mode=\{\{ kind: "save", ids: \[\], characterId: null, outputs: saveRows\.rows \}\}/.test(next), /const onSetSaved = [\s\S]{0,120}setSaveAt\(undefined\);[\s\S]{0,400}SAVED_COPY\.savedN\(set\.n, d\.folder\.path\)/.test(next),
    /onSetSaved[\s\S]{0,700}setSel\(/.test(next.slice(next.indexOf("const onSetSaved"), next.indexOf("const move = async"))), /<Lightbox items=\{walk\} openKey=\{selOn \? null : openKey\} onOpen=\{setOpenKey\} saved=\{lbSaved\}( actions=\{ct\.connected \? ctLbAction : undefined\})?( content=\{lbContent\})? back="feed" \/>/.test(next) /* BK1 REPIN: Back opens it again; CX1 REPIN: + the content menu's registration */, /target: "output"/.test(next),
  ], [true, true, true, true, false, true, true]);
  // REPIN (SH1 1ed2f4b8, 2026-12-13): the lightbox also carries SH1's Hide from her page / Show on her page (sheetAction)
  check("(l) Made with: the lightbox gets saved (target output)", /<Lightbox items=\{walk\} openKey=\{openKey\} onOpen=\{setOpenKey\} saved=\{SAVED\}( actions=\{sheetAction\})? back="made-with" \/>/.test(src("src/components/characters/MadeWith.tsx")), true);
  // the picker / the rows' look (saved.css) loads on every page that now shows Save to… (the walk caught it unstyled)
  check("(l) saved.css loads on the Feed and on a character's page (the picker, the row, the phone's bookmark)", [
    /import "@\/components\/saved\/saved\.css";/.test(src("src/app/(app)/feed/page.tsx")), /import "@\/components\/saved\/saved\.css";/.test(src("src/app/(app)/characters/[id]/page.tsx")),
  ], [true, true]);
  const page = src("src/components/saved/SavedPage.tsx");
  check("(l) the Saved page: the Outputs block (the heading, FeedGrid with a finished output pickable and the paint), its own lightbox (the feed variant, target output), one Select mode, Download in two runs (reels first)", [
    // SL6 REPIN: the outputs' block is the Generated shelf (the uploads have their own, under To copy)
    /<div className="svd-outs" data-saved-outputs data-shelf="generated">\s*<div className="fd-head svd-outh">/.test(page), /canPick=\{selectableItem\}\s*onPaint=\{embed && !selOn \? undefined : onOutPaint\}/.test(page) /* SL4 REPIN */,
    /<Lightbox items=\{outLb\} openKey=\{selOn \? null : openKey\} onOpen=\{setOpenKey\} saved=\{lbOutSaved\}(?: actions=\{[^}]*\})? content=\{lbOutContent\} back=\{embedded \? null : "saved"\} \/>/.test(page) /* BK1 REPIN: Back opens it again; SN1 REPIN: its notes for the right-click */, /target: "output",/.test(page),
    /if \(bar\.rows\.length\) await dl\.download\(bar\.rows\.map\(\(r\) => r\.item\.id\)\);\s*if \(outSet\.rows\.length\) await dlOut\.download\(outSet\.rows\);/.test(page), /useDownloadSet\("rows", "Saved"\)/.test(page),
    // REPIN (SL1 2026-12-16): the retired Type's Outputs choice = From's "Our generations" (SAVED_COPY.fromOpts);
    // SL6 REPIN: the Generated shelf is drawn ABOVE the reels (the owner 12-17: generated content on top, To copy under)
    // RV1 REPIN: the reels' grid is one function (reelGrid — Recently saved draws one a day)
    page.indexOf("&& reelGrid(tiles)}") > page.indexOf('<div className="svd-outs" data-saved-outputs'), /const FROM_OPTS = SAVED_COPY\.fromOpts\.map/.test(page) && M.SAVED_COPY.fromOpts.some(([k]) => k === "ours"),
  ], [true, true, true, true, true, true, true, true]);
}

// ── (m) PI1 (2026-10-28): a picture of a post saved by itself ────────────────────────────────────────────────────────
{
  const { readFileSync } = await import("node:fs");
  const P = "profile:instagram:POST7";
  const R = "profile:instagram:REEL1";
  const ONE = "profile:instagram:ONEPIC";
  const img = (n: number, o: Partial<import("@/lib/trending/types").TrendingMedia> = {}) => ({ kind: "image" as const, url: `https://storage.realstagram.ai/trending/instagram/${P}/${n}.jpg`, poster_url: null, width: 1080, height: 1350, duration_seconds: null, bytes: null, content_type: "image/jpeg", ...o });

  // the ONE mapping (the column 0-based ↔ the address 1-based)
  check("(m) pictureRef: index 0-based → the address 1-based (`<id>#<n>`)", [M.pictureRef(P, 0), M.pictureRef(P, 6), M.pictureRef("-1004285810078:3649", 1)], [`${P}#1`, `${P}#7`, "-1004285810078:3649#2"]);
  check("(m) readPictureRef: `<id>#<n>` → { id, index n − 1 }; a bare id → index -1; #0 / a leading zero / past #999 / no id / a bad id → null", [
    M.readPictureRef(`${P}#2`), M.readPictureRef(P), M.readPictureRef("-1004285810078:3649#7"), M.readPictureRef(` ${P}#1 `),
    M.readPictureRef(`${P}#0`), M.readPictureRef(`${P}#02`), M.readPictureRef(`${P}#1000`), M.readPictureRef("#2"), M.readPictureRef("bad id!#2"), M.readPictureRef(`${P}#2#3`), M.readPictureRef(7),
  ], [{ id: P, index: 1 }, { id: P, index: -1 }, { id: "-1004285810078:3649", index: 6 }, { id: P, index: 0 }, null, null, null, null, null, null, null]);
  check("(m) refOf / pictureRef ∘ readPictureRef round trip; entryIdOf (a picture's id = its address)", [
    M.refOf(P, -1), M.refOf(P, 3), [`${P}#1`, `${P}#999`, P].map((x) => { const r = M.readPictureRef(x)!; return M.refOf(r.id, r.index); }),
    M.entryIdOf({ item: memItem(P), slide: null }), M.entryIdOf({ item: memItem(P), slide: 2 }),
  ], [P, `${P}#4`, [`${P}#1`, `${P}#999`, P], P, `${P}#3`]);
  check("(m) the targets: a post `r:`, its picture `p:<id>:<index>` (0-based), an output `g:` — the post and its picture two", [
    M.targetOf({ item_id: P, media_index: -1 }), M.targetOf({ item_id: P, media_index: 1 }), M.targetOf({ item_id: P }), M.targetOf({ item_id: null, generation_id: "g1", media_index: -1 }),
  ], [`r:${P}`, `p:${P}:1`, `r:${P}`, "g:g1"]);
  const frows: import("@/lib/saved/model").SavedFolderRow[] = [{ id: "a", parent_id: null, name: "Anna", sort: 0, created_at: "1" }, { id: "b", parent_id: "a", name: "pics", sort: 0, created_at: "2" }];
  const tsaves = [{ folder_id: "a", item_id: P, media_index: -1 }, { folder_id: "a", item_id: P, media_index: 1 }, { folder_id: "b", item_id: P, media_index: 1 }, { folder_id: "b", item_id: P, media_index: 2 }];
  const tr = M.buildTree(frows, tsaves);
  check("(m) the tree: a post and its picture are two targets; the same picture in a folder and its subfolder counted once", [tr.map((f) => `${f.name}=${f.own}/${f.total}`), tr[0].children.map((f) => `${f.name}=${f.own}/${f.total}`), M.treeMeta(tsaves, frows)], [
    ["Anna=2/3"], ["pics=2/2"], { reels: 3, folders: 2, outputs: 0 },
  ]);
  // the bodies: `<id>#<n>` in the same `ids` list
  const F = "abcdefab-1111-4111-8111-111111111111";
  const G = "abcdefab-2222-4222-8222-222222222222";
  check("(m) the bodies take `<id>#<n>` beside the bare ids (deduped as given); #0 / a bad picture → the ids' words (which name `<id>#<n>`)", [
    M.readSaveBody({ folder_id: F, ids: [`${P}#2`, P, `${P}#2`, `-1004285810078:3649#7`] }), M.readMoveBody({ from: F, to: G, ids: [`${P}#3`] }), M.readUnsaveBody({ folder_id: null, ids: [`${P}#1`, P] }),
    M.readSaveBody({ folder_id: F, ids: [`${P}#0`] }), M.readUnsaveBody({ folder_id: F, ids: [`${P}#x`] }), M.SAVED_ERR.badIds(200),
  ], [
    { ok: { folder_id: F, ids: [`${P}#2`, P, "-1004285810078:3649#7"], generation_ids: [], character_id: null, note: null } }, { ok: { from: F, to: G, ids: [`${P}#3`], generation_ids: [] } }, { ok: { folder_id: null, ids: [`${P}#1`, P], generation_ids: [] } },
    { error: M.SAVED_ERR.badIds(200) }, { error: M.SAVED_ERR.badIds(200) }, 'ids: 1–200 trending item ids (as list_trending / get_trending_item give them), or "<id>#<n>" for picture n of a post.',
  ]);
  check("(m) the words", [M.SAVED_COPY.thisPicture, M.SAVED_COPY.wholePost, M.SAVED_COPY.pictureRow, M.SAVED_COPY.pictureOf(3, 7), M.SAVED_ERR.picturesMissing], [
    "This picture", "Whole post", "Picture", "3 of 7 in the post", "Saved pictures are being set up — the migration is not applied yet",
  ]);

  // over the memory (phase-bq applied; SV2a: the file column NOT — this block is the pointers by position, as before; the
  // file's own cases are (s))
  const db = new MemSaved();
  db.fileCol = false;
  db.characters.set(ELENA, U);
  db.store.set(P, memItem(P, { type: "carousel", author_handle: "@lena.moves", created_at: "2026-10-04T10:00:00.000Z", media: [img(0), img(1, { kind: "video", url: `https://storage.realstagram.ai/trending/instagram/${P}/1.mp4`, duration_seconds: 7, content_type: "video/mp4" }), img(2), img(3)] }));
  db.store.set(R, memItem(R, { author_handle: "@maya.daily", media: [{ ...memItem(R).media[0], duration_seconds: 12 }] }));
  db.store.set(ONE, memItem(ONE, { type: "carousel", author_handle: "@jules", media: [img(0)] }));
  const A = await S.createFolder(db, U, "pi1", null);
  const B = await S.createFolder(db, U, "b", A.id);
  const s1 = await S.saveItems(db, U, A.id, [`${P}#2`], ELENA, "the pose");
  check("(m) save `<id>#2`: one pointer, media_index 1 (0-based), the For + the note kept; the post's copy asked for", [s1.saved, s1.already, s1.missing, db.saveRows.map((x) => [x.item_id, x.media_index, x.character_id === ELENA, x.note]), db.asked], [1, 0, [], [[P, 1, true, "the pose"]], [P]]);
  const s2 = await S.saveItems(db, U, A.id, [`${P}#2`]);
  check("(m) the same picture again in the same folder: already (no second pointer)", [s2.saved, s2.already, db.saveRows.length], [0, 1, 1]);
  const s3 = await S.saveItems(db, U, A.id, [P, `${ONE}#1`]);
  check("(m) the whole post beside its picture: two pointers in one folder; a single photo's `#1` saves too", [s3.saved, db.saveRows.filter((x) => x.item_id === P).map((x) => x.media_index).sort(), db.saveRows.find((x) => x.item_id === ONE)?.media_index], [2, [-1, 1], 0]);
  const s4 = await S.saveItems(db, U, A.id, [`${P}#5`, `${R}#1`, `${ONE}#2`, "profile:instagram:NOPE#1", "profile:instagram:NOPE"]);
  check("(m) missing (as given): a picture past the post's end, a reel's `#1` (not a post), a single photo's #2, a post the store lacks — nothing written", [s4.saved, s4.already, s4.missing, db.saveRows.length], [
    0, 0, [`${P}#5`, `${R}#1`, `${ONE}#2`, "profile:instagram:NOPE#1", "profile:instagram:NOPE"], 3,
  ]);
  check("(m) a second folder takes the same picture (once per folder)", [(await S.saveItems(db, U, B.id, [`${P}#2`, `${P}#3`])).saved, db.saveRows.filter((x) => x.item_id === P && x.media_index === 1).length], [2, 2]);

  const la = await S.listSaved(db, U, A.id);
  check("(m) the list: one entry per target — the post (slide null) and its picture (slide 1) apart; saved newest first", la.entries.map((e) => [e.item.id === P ? "P" : "ONE", e.slide]), [["ONE", 0], ["P", null], ["P", 1]]);
  check("(m) a picture entry's saves (its own pointer's folder / For / note)", la.entries.find((e) => e.slide === 1)!.saves.map((x) => [x.folder, x.character_id === ELENA, x.note]), [["pi1", true, "the pose"]]);
  const lr = await S.listSaved(db, U, A.id, { recursive: true });
  check("(m) with the subfolder: the same picture in both folders = ONE entry with two saves; #3 its own", [lr.entries.map((e) => `${e.item.id === P ? "P" : "ONE"}:${e.slide}:${e.saves.length}`)], [["P:2:1", "P:1:2", "ONE:0:1", "P:null:1"]]);
  check("(m) Type: a picture is its post's (Carousels); Reels leaves it out", [(await S.listSaved(db, U, A.id, { filters: { type: "carousel" } })).entries.length, (await S.listSaved(db, U, A.id, { filters: { type: "reel" } })).entries.length], [3, 0]);
  check("(m) Length: a picture is its own file's (the video slide's 7 s; a photo 0; the post its first file's)", (await S.listSaved(db, U, A.id, { recursive: true, filters: { sort: "length" } })).entries.map((e) => `${e.item.id === P ? "P" : "ONE"}:${e.slide}`), ["P:1", "ONE:0", "P:null", "P:2"]);
  const t1 = await S.tree(db, U);
  check("(m) the tree / the meta: a picture counts as one target (pi1 = the post, its #2, ONE#1 + b's #3 → 4; b 2)", [t1.folders.map((f) => `${f.name}=${f.own}/${f.total}`), t1.folders[0].children.map((f) => `${f.name}=${f.own}/${f.total}`), t1.reels], [["pi1=3/4"], ["b=2/2"], 4]);
  check("(m) holding: the EXACT pointer — `#2` in both folders, the bare post in pi1 only, `#4` nowhere; a set of two counts both", [
    await S.holding(db, U, [`${P}#2`]), await S.holding(db, U, [P]), await S.holding(db, U, [`${P}#4`]), await S.holding(db, U, [P, `${P}#2`]),
  ].map((h) => Object.entries(h).map(([k, v]) => `${k === A.id ? "pi1" : "b"}=${v}`).sort()), [["b=1", "pi1=1"], ["pi1=1"], [], ["b=1", "pi1=2"]]);
  check("(m) savedCounts (Trending's bookmark): per post, distinct folders — the post + its picture in pi1, #2 + #3 in b → 2", [(await S.savedCounts(db, U, [P])).get(P), (await S.savedCounts(db, U, [ONE])).get(ONE)], [2, 1]);

  const C = await S.createFolder(db, U, "c", null);
  const mv = await S.moveItems(db, U, A.id, C.id, [`${P}#2`]);
  check("(m) move `<id>#2`: that pointer only — the whole post stays in pi1", [mv.moved, mv.already, db.saveRows.filter((x) => x.item_id === P && x.folder_id === A.id).map((x) => x.media_index), db.saveRows.filter((x) => x.folder_id === C.id).map((x) => x.media_index)], [1, 0, [-1], [1]]);
  await S.saveItems(db, U, C.id, [P]);
  const mv2 = await S.moveItems(db, U, A.id, C.id, [P, `${ONE}#1`]);
  check("(m) move the bare post into a folder that holds it: its old pointer goes (already); the picture there untouched", [mv2.moved, mv2.already, db.saveRows.filter((x) => x.folder_id === C.id && x.item_id === P).map((x) => x.media_index).sort(), db.saveRows.some((x) => x.folder_id === A.id)], [1, 1, [-1, 1], false]);
  const un = await S.unsave(db, U, C.id, [P]);
  check("(m) unsave the bare post: the whole post's pointer only (its picture stays)", [un.removed, db.saveRows.filter((x) => x.folder_id === C.id).map((x) => `${x.item_id === P ? "P" : "ONE"}:${x.media_index}`).sort()], [1, ["ONE:0", "P:1"]]);
  const un2 = await S.unsave(db, U, null, [`${P}#2`]);
  check("(m) unsave `<id>#2` from every folder: each of its pointers (c's, b's) — #3 and the store untouched", [un2.removed, db.saveRows.filter((x) => x.item_id === P).map((x) => x.media_index), db.store.has(P)], [2, [2], true]);
  // a re-scrape with fewer files: the picture left out, its pointer kept
  db.store.set(P, { ...db.store.get(P)!, media: db.store.get(P)!.media.slice(0, 2) });
  check("(m) a picture the post no longer has: left out of the list, its pointer kept (originals are sacred)", [(await S.listSaved(db, U, B.id)).entries.length, db.saveRows.some((x) => x.item_id === P && x.media_index === 2)], [0, true]);
  check("(m) delete with force: pointers only (the picture's too), the store untouched", [await S.deleteFolder(db, U, A.id, true), db.store.size], [{ folders: 2, unsaved: 1 }, 3]);

  // before phase-bq (the memory's switch): every pointer reads whole; a picture is refused in its words, a whole post saves
  const m2 = new MemSaved();
  m2.store.set(P, memItem(P, { type: "carousel", media: [img(0), img(1), img(2)] }));
  m2.pictures = false;
  const F2 = await S.createFolder(m2, U, "old", null);
  const miss = async (p: Promise<unknown>) => {
    try {
      await p;
      return null;
    } catch (e) {
      return [e instanceof S.SavedMissingError, (e as Error).message];
    }
  };
  check("(m) before phase-bq: a save / a move / an unsave naming a picture → SavedMissingError in the pictures' words, nothing written", [
    await miss(S.saveItems(m2, U, F2.id, [`${P}#2`])), await miss(S.moveItems(m2, U, F2.id, (await S.createFolder(m2, U, "x", null)).id, [`${P}#2`])), await miss(S.unsave(m2, U, F2.id, [P, `${P}#1`])), m2.saveRows.length,
  ], [[true, M.SAVED_ERR.picturesMissing], [true, M.SAVED_ERR.picturesMissing], [true, M.SAVED_ERR.picturesMissing], 0]);
  const w = await S.saveItems(m2, U, F2.id, [P]);
  check("(m) … a whole post saves as before (once per folder); the reads answer media_index -1", [w.saved, (await S.saveItems(m2, U, F2.id, [P])).already, (await m2.saves(U)).map((x) => x.media_index), (await S.listSaved(m2, U, F2.id)).entries.map((e) => e.slide)], [1, 1, [-1], [null]]);
  const { savedFail } = await import("@/lib/saved/route");
  const r503 = savedFail(new S.SavedMissingError(M.SAVED_ERR.picturesMissing));
  check("(m) … the routes answer 503 { error: the pictures' words, setup: true } (never a 500; the tables' own words unchanged)", [r503.status, await r503.json(), await savedFail(new S.SavedMissingError()).json()], [
    503, { error: M.SAVED_ERR.picturesMissing, setup: true }, { error: M.SAVED_ERR.missing, setup: true },
  ]);

  // the queries: the probe, the four-column upsert, the fallback without the column, the 42P10 retry
  type Call = [string, ...unknown[]];
  const recorder = (answer: (table: string, calls: Call[], n: number) => { data?: unknown; error?: unknown }) => {
    const log: { table: string; calls: Call[] }[] = [];
    const admin = {
      from(table: string) {
        const calls: Call[] = [];
        log.push({ table, calls });
        const q: Record<string, unknown> = {};
        for (const k of ["select", "eq", "in", "is", "not", "order", "range", "limit", "upsert", "delete", "update"]) q[k] = (...a: unknown[]) => (calls.push([k, ...a]), q);
        (q as { then: unknown }).then = (res: (v: unknown) => void) => res({ data: [], error: null, ...answer(table, calls, log.length) });
        return q;
      },
    } as unknown as import("@supabase/supabase-js").SupabaseClient;
    return { admin, log };
  };
  const shape = (log: { table: string; calls: Call[] }[]) => log.map((x) => `${x.table}: ${x.calls.map(([k, ...a]) => `${k}(${a.map((v) => JSON.stringify(v)).join(", ")})`).join(".")}`);
  const NOCOL = { code: "42703", message: "column saved_items.media_index does not exist" };
  const isProbe = (calls: Call[]) => calls.length === 2 && calls[0][0] === "select" && calls[0][1] === "media_index";
  {
    S.resetSavedPicturesProbe();
    const { admin, log } = recorder((_t, calls) => (calls.some((c) => c[0] === "range") ? { data: [{ id: "s1", folder_id: "f1", item_id: P, generation_id: null, media_index: 2, character_id: null, note: null, sort: 0, created_at: "2026-10-28T09:00:00Z" }] } : {}));
    const db2 = S.dbSaved(admin);
    const got = await db2.saves(U, { folderIds: ["f1"], itemIds: [P] });
    await db2.insertSaves(U, [{ folder_id: "f1", item_id: P, media_index: 1, character_id: null, note: null }, { folder_id: "f1", item_id: R, character_id: null, note: null }]);
    // SV2a repin: + the file column's probe, the read asks `file` (this client answers both probes → both there)
    check("(m) the column there: ONE probe, the read asks media_index (the row's answered as is), the reels' upsert on (user, folder, item, media_index) with each row's index (-1 = the whole post)", [shape(log), got.map((x) => x.media_index), await db2.picturesReady()], [[
      `saved_items: select("media_index").limit(0)`,
      `saved_items: select("file").limit(0)`,
      `saved_items: select("id, folder_id, item_id, generation_id, character_id, note, sort, created_at, media_index, file").eq("user_id", "${U}").in("folder_id", ["f1"]).in("item_id", ["${P}"]).order("created_at", {"ascending":false}).order("id", {"ascending":true}).range(0, 999)`,
      `saved_items: upsert([{"user_id":"${U}","folder_id":"f1","item_id":"${P}","media_index":1,"character_id":null,"note":null},{"user_id":"${U}","folder_id":"f1","item_id":"${R}","media_index":-1,"character_id":null,"note":null}], {"onConflict":"user_id,folder_id,item_id,media_index","ignoreDuplicates":true}).select("id")`,
    ], [2], true]);
  }
  {
    S.resetSavedPicturesProbe();
    const { admin, log } = recorder((_t, calls) => (isProbe(calls) ? { error: NOCOL } : calls.some((c) => c[0] === "range") ? { data: [{ id: "s1", folder_id: "f1", item_id: P, generation_id: null, character_id: null, note: null, sort: 0, created_at: "2026-10-28T09:00:00Z" }] } : {}));
    const db2 = S.dbSaved(admin);
    const got = await db2.saves(U, { folderIds: ["f1"] });
    await db2.insertSaves(U, [{ folder_id: "f1", item_id: P, character_id: null, note: null }]);
    let refused: unknown = null;
    try {
      await db2.insertSaves(U, [{ folder_id: "f1", item_id: P, media_index: 1, character_id: null, note: null }]);
    } catch (e) {
      refused = e;
    }
    await db2.saves(U, { folderIds: ["f1"] });
    check("(m) no column (phase-bq not applied): one probe — kept for the minute (the second read asks no probe), the read leaves media_index out (every pointer -1), a whole post upserts on the old (user, folder, item) without the column, a picture → SavedMissingError before any write", [
      shape(log), got.map((x) => x.media_index), refused instanceof S.SavedMissingError && (refused as Error).message, log.filter((x) => x.calls.some((c) => c[0] === "upsert")).length,
    ], [[
      `saved_items: select("media_index").limit(0)`,
      `saved_items: select("id, folder_id, item_id, generation_id, character_id, note, sort, created_at").eq("user_id", "${U}").in("folder_id", ["f1"]).order("created_at", {"ascending":false}).order("id", {"ascending":true}).range(0, 999)`,
      `saved_items: upsert([{"user_id":"${U}","folder_id":"f1","item_id":"${P}","character_id":null,"note":null}], {"onConflict":"user_id,folder_id,item_id","ignoreDuplicates":true}).select("id")`,
      `saved_items: select("id, folder_id, item_id, generation_id, character_id, note, sort, created_at").eq("user_id", "${U}").in("folder_id", ["f1"]).order("created_at", {"ascending":false}).order("id", {"ascending":true}).range(0, 999)`,
    ], [-1], M.SAVED_ERR.picturesMissing, 1]);
    // a minute on: asked again (and phase-bq is there now)
    const realNow = Date.now;
    Date.now = () => realNow() + 61_000;
    try {
      const { admin: a2, log: l2 } = recorder(() => ({}));
      await S.dbSaved(a2).saves(U, { folderIds: ["f1"] });
      // SV2a repin: the file column's probe comes next (never asked while the pictures were not there), then the read
      check("(m) … a minute on, the probe is asked again (phase-bq applied since → the read asks media_index)", [shape(l2)[0], shape(l2)[1], shape(l2)[2]?.includes(`created_at, media_index, file")`)], [`saved_items: select("media_index").limit(0)`, `saved_items: select("file").limit(0)`, true]);
    } finally {
      Date.now = realNow;
    }
  }
  {
    // phase-bq applied inside the probe's minute: the old key is gone (42P10) → asked again, written on the new key
    S.resetSavedPicturesProbe();
    let probes = 0;
    const { admin, log } = recorder((_t, calls) => {
      if (isProbe(calls)) return ++probes === 1 ? { error: NOCOL } : {};
      const up = calls.find((c) => c[0] === "upsert");
      if (up && (up[2] as { onConflict: string }).onConflict === "user_id,folder_id,item_id") return { error: { code: "42P10", message: "there is no unique or exclusion constraint matching the ON CONFLICT specification" } };
      return up ? { data: [{ id: "n1" }] } : {};
    });
    const n = await S.dbSaved(admin).insertSaves(U, [{ folder_id: "f1", item_id: P, character_id: null, note: null }]);
    const steps = log.map((x) => {
      const up = x.calls.find((c) => c[0] === "upsert");
      return up ? `upsert ${(up[2] as { onConflict: string }).onConflict} media_index=${JSON.stringify((up[1] as { media_index?: number }[]).map((r) => r.media_index ?? null))}` : isProbe(x.calls) ? "probe" : "read";
    });
    check("(m) phase-bq applied within the minute: the old key's 42P10 → the probe asked again → the write on (user, folder, item, media_index) with -1; one save", [n, steps], [1, [
      "probe", "upsert user_id,folder_id,item_id media_index=[null]", "probe", "upsert user_id,folder_id,item_id,media_index media_index=[-1]",
    ]]);
    S.resetSavedPicturesProbe();
  }

  // the wiring (the sources)
  const src = (file: string) => readFileSync(file, "utf8");
  const page = src("src/components/saved/SavedPage.tsx");
  const lb = src("src/components/lightbox/Lightbox.tsx");
  const plb = src("src/components/lightbox/PhoneLightbox.tsx");
  // SR3 repin (Studio round 11, 2026-10-31): the set's Copy sheet (the reels only) is retired — the Studio panel takes the
  // set's shape (setShapeOf: a reel → Wan 3.0, a whole post → Carousel, a picture → Image; Saved's outputs counted, left out)
  check("(m) the Saved page: one row per ENTRY (item.id = the entry's id), savedPick for the set / the hold / the paint / Select all, the set's shape (SR3) → Open in Character swap (BK1; it was Blueprints, BP9), a picture's tile = media[slide] + its corner, the lightbox items per entry, the keys through entryOfLbKey / lbKeyOfEntry", [
    /type EntryRow = ReelRow & \{ post: string; slide: number \| null; file: SavedEntryFile \| null \};/.test(page) /* SV2b repin: + the picture's own file */, /item: id === r\.item\.id \? r\.item : \{ \.\.\.r\.item, id \}, post: r\.item\.id, slide: e\.slide/.test(page),
    /setBarOf\(selected, [^\n]*, shown, savedPick\)/.test(page), /const shape = setShapeOf\(bar\.rows as EntryRow\[\], outSet\.n\);/.test(page), /onDo=\{openSwap\}/.test(page) && !/<StudioPanel\b/.test(page) /* BK1 repin: Open in Character swap (BP9: not the Studio panel) */,
    /tileOf\(r, flt\.remade \? withChar : char, chars, \{ phone, slide: r\.slide \}\)/.test(page), /const m = entryMedia\(r\);/.test(page) /* SV2b repin: the pinned file first */, /pick: savedPick\(r\),/.test(page),
    /lbItemsOfEntry\(real, r\.slide, undefined, r\.file\)/.test(page) /* SV2b repin */, /onOpen=\{\(id\) => setOpenKey\(lbKeyOfEntry\(id\)\)\}/.test(page), /openKey=\{openKey \? entryOfLbKey\(openKey\) : null\}/.test(page),
    /if \(bar\.rows\.length\) await dl\.download\(bar\.rows\.map\(\(r\) => r\.item\.id\)\);/.test(page), /download\(it\.post\?\.id \?\? entryOfLbKey\(it\.key\), it\.post\?\.index \?\? 0, pinnedUrlOfLb\(it\)\)/.test(page) /* SV2b repin */,
  ], Array(13).fill(true));
  check("(m) the lightboxes: Trending's Save to… hands the post + the picture (the switch), remounts per slide; the Saved rows take the item's id (a picture's address)", [
    lb.includes("<SaveToRow key={`sv:${item.key}`} itemId={item.post?.id ?? item.id} picture={item.post ?? null}"), lb.includes("<SavedInRows key={`in:${item.id}`} itemId={item.id} ctx={saved} />"),
    (plb.match(/\{saved && <SaveToRow key=\{`sv:\$\{item\.key\}`\} phone itemId=\{item\.post\?\.id \?\? item\.id\} picture=\{item\.post \?\? null\}/g) ?? []).length,
  ], [true, true, 2]);
  const { createElement: h } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const SP = await import("@/components/saved/SavePicker");
  const noop = () => {};
  const ph = renderToStaticMarkup(h(SP.default, { mode: { kind: "save", ids: [P], characterId: null, slide: { post: P, index: 1 } }, anchor: null, phone: true, onClose: noop, onDone: noop }));
  const plain = renderToStaticMarkup(h(SP.default, { mode: { kind: "save", ids: [P], characterId: null }, anchor: null, phone: true, onClose: noop, onDone: noop }));
  check("(m) the picker on a post's slide: the switch This picture (on) · Whole post at its head (the seg look); without a slide — a reel — no switch", [
    /data-picture-switch="picture"/.test(ph), /<div class="sw"><div class="tr-sg ph" role="group" aria-label="What to save" data-seg="What to save"[^>]*><button type="button" class="on" aria-pressed="true"[^>]*data-key="picture">This picture<\/button><button type="button" aria-pressed="false"[^>]*data-key="post">Whole post<\/button><\/div><\/div>/.test(ph),
    /data-picture-switch|What to save/.test(plain),
  ], [true, true, false]);
  const picker = src("src/components/saved/SavePicker.tsx");
  check("(m) the picker's ids follow the switch (`<id>#<n>` by pictureRef, or the post); the desktop's switch sits in the head", [
    /slide \? \[whole \? slide\.post : pictureRef\(slide\.post, slide\.index\)\] : mode\.ids/.test(picker), /\{n > 1 && <span className="n">[^\n]*\n\s*\{sw\}\n\s*<\/div>/.test(picker),
  ], [true, true]);
  check("(m) the clip pickers skip a picture saved by itself (a Studio source from Saved: not in this slice)", /if \(typeof e\.slide === "number"\) continue;/.test(src("src/components/run/clipSources.ts")), true);
}

// ── (n) LT1 (2026-11-04): the pages ──────────────────────────────────────────────────────────────────────────────────
{
  const { MemTrash } = await import("./saved-memdb");
  const { readFileSync } = await import("node:fs");
  type Media = import("@/lib/trending/types").TrendingMedia;
  const V0 = "https://storage.ascensuslab.com/trending/instagram/LEAN1/0.mp4";
  const I1 = "https://storage.ascensuslab.com/trending/instagram/LEAN1/1.jpg";
  const vid = { kind: "video", url: V0, poster_url: `${V0}.jpg`, width: 1080, height: 1920, duration_seconds: 12, bytes: 13_400_000, content_type: "video/mp4", extra: "agency" } as Media;
  const pic: Media = { kind: "image", url: I1, poster_url: null, width: 1080, height: 1350, duration_seconds: null, bytes: null, content_type: "image/jpeg" };
  const item = memItem("profile:instagram:LEAN1", { type: "carousel", media: [vid, pic] });
  const lean = M.leanMedia(item);
  const KEPT = ["kind", "url", "poster_url", "width", "height", "duration_seconds", "bytes"];
  check("(n) leanMedia: every field dropped but the seven the tab reads (the tile, the lightbox's shape and size row, Length) — content_type and anything else out", lean.media.map((m) => Object.keys(m)), [KEPT, KEPT]);
  check("(n) leanMedia: every entry kept (the slide count), an image entry, a null poster; the rest of the item as it was; the item given stays whole", [
    lean.media.length, lean.media[1], JSON.stringify({ ...lean, media: [] }) === JSON.stringify({ ...item, media: [] }), item.media[0].content_type, (item.media[0] as Media & { extra?: string }).extra,
  ], [2, { kind: "image", url: I1, poster_url: null, width: 1080, height: 1350, duration_seconds: null, bytes: null }, true, "video/mp4", "agency"]);

  check("(n) the list query: offset (a whole number ≥ 0, else 0); the default limit LIST_PAGE 60, the cap LIST_MAX 1000", [
    M.readListQuery(new URLSearchParams("offset=240&limit=120")), M.readListQuery(new URLSearchParams("")), M.readListQuery(new URLSearchParams("offset=-5")).offset, M.readListQuery(new URLSearchParams("offset=1.5")).offset,
    M.readListQuery(new URLSearchParams("offset=x&limit=0")), M.LIST_PAGE, M.LIST_MAX,
  ].map((x) => (typeof x === "object" ? [x.offset, x.limit] : x)), [[240, 120], [0, 60], 0, 0, [0, 60], 60, 1000]);
  check("(n) windowedList: sort saved with no Type / Character / search only", [
    M.windowedList({ type: null, character: null, q: "" }, "saved"), M.windowedList({ type: null, character: null, q: "   " }, "saved"), M.windowedList({ type: null, character: null, q: "" }, "posted"),
    M.windowedList({ type: "reel", character: null, q: "" }, "saved"), M.windowedList({ type: null, character: ELENA, q: "" }, "saved"), M.windowedList({ type: null, character: null, q: "rain" }, "saved"),
  ], [true, true, false, false, false, false]);

  // a memory that records what is read: the items' ids, the rows read in full
  class Rec extends MemSaved {
    read: string[][] = [];
    fullRows: string[][] = [];
    async items(userId: string, ids: readonly string[]) {
      this.read.push([...ids]);
      return super.items(userId, ids);
    }
    async ownRows(userId: string, ids: readonly string[], lean = false) {
      if (!lean) this.fullRows.push([...ids]);
      return super.ownRows(userId, ids, lean);
    }
  }
  const db = new Rec();
  const F = await S.createFolder(db, U, "lt1", null);
  const ids = Array.from({ length: 130 }, (_, i) => `profile:instagram:LT${String(i).padStart(3, "0")}`);
  ids.forEach((id, i) => db.store.set(id, memItem(id, { created_at: `2026-09-${String(1 + (i % 28)).padStart(2, "0")}T10:00:00.000Z` })));
  for (const id of ids) await S.saveItems(db, U, F.id, [id]); // one a second (the memory's clock): the last saved is the newest
  db.read = [];
  db.asked = [];
  const p0 = await S.listSaved(db, U, null, { limit: 120 });
  check("(n) the default open (sort saved, no filter) reads ONLY its page's items — one read of 120 ids; the page asks the copies of its reels only", [
    db.read.map((r) => r.length), p0.entries.length, p0.entries[0].item.id, db.asked.length,
  ], [[120], 120, ids[129], 120]);
  check("(n) the answer: offset · limit · has_more · total · entry_total · output_total; the entries' media lean, the store's items whole", [
    p0.offset, p0.limit, p0.has_more, p0.total, p0.entry_total, p0.output_total, Object.keys(p0.entries[0].item.media[0]), db.store.get(ids[129])!.media[0].content_type,
  ], [0, 120, true, 130, 130, 0, KEPT, "video/mp4"]);
  db.read = [];
  const q = await S.listSaved(db, U, null, { limit: 120, filters: { q: "rain" } });
  const posted = await S.listSaved(db, U, null, { offset: 120, limit: 120, filters: { sort: "posted" } });
  check("(n) a search / a sort reads every item, then cuts (the same total, the page past 120 holds the last 10)", [db.read.map((r) => r.length), q.entries.length, q.total, q.has_more, posted.entries.length, posted.has_more, posted.offset], [[130, 130], 120, 130, true, 10, false, 120]);

  const pages = [await S.listSaved(db, U, null, { offset: 0, limit: 50 }), await S.listSaved(db, U, null, { offset: 50, limit: 50 }), await S.listSaved(db, U, null, { offset: 100, limit: 50 })];
  check("(n) 3 pages of 50 over 130: 50 · 50 · 30; has_more true · true · false; offset / limit as asked; total 130 on each", pages.map((p) => [p.entries.length, p.has_more, p.offset, p.limit, p.total]), [[50, true, 0, 50, 130], [50, true, 50, 50, 130], [30, false, 100, 50, 130]]);
  const joined = pages.flatMap((p) => p.entries.map(M.entryIdOf));
  db.read = [];
  const whole = (await S.listSaved(db, U, null, { filters: { type: "reel" } })).entries.map(M.entryIdOf);
  check("(n) … none twice, none missing, in the full read's order (saved newest first — the full read loads all 130)", [new Set(joined).size, joined.length, JSON.stringify(joined) === JSON.stringify(whole), joined[0] === ids[129] && joined[129] === ids[0], db.read.map((r) => r.length)], [130, 130, true, true, [130]]);
  const a01 = M.appendSavedPage(pages[0], pages[1]);
  const all3 = a01 && M.appendSavedPage(a01, pages[2]);
  check("(n) appendSavedPage: the pages joined (130, the window 150, has_more false); a page that does not start where they end → null; an entry already there not twice", [
    all3?.entries.length, all3?.limit, all3?.has_more, M.appendSavedPage(pages[0], pages[2]), M.appendSavedPage(pages[0], { ...pages[1], entries: [...pages[0].entries.slice(0, 2), ...pages[1].entries] })?.entries.length,
  ], [130, 150, false, null, 100]);

  // a reel the store no longer answers (a row with no file): out of its page, its pointer kept; the cheap total counts its target
  db.store.delete(ids[129]);
  const lost = await S.listSaved(db, U, null, { limit: 50 });
  const lostFull = await S.listSaved(db, U, null, { limit: 50, filters: { type: "reel" } });
  check("(n) a reel the store lost drops out of its page (49), its pointer stays; total: the pointers' targets (130) — the full read's 129", [lost.entries.length, lost.total, lostFull.entries.length, lostFull.total, db.saveRows.some((x) => x.item_id === ids[129])], [49, 130, 50, 129, true]);
  db.store.set(ids[129], memItem(ids[129]));

  // the outputs page the same way: only the page's rows are read in full; one in Trash is out of the order and the count
  const m2 = new Rec();
  const tr = new MemTrash(m2);
  const G2 = await S.createFolder(m2, U, "outs", null);
  const R2s = ["profile:instagram:OUT1", "profile:instagram:OUT2", "profile:instagram:OUT3"];
  for (const id of R2s) m2.store.set(id, memItem(id));
  await S.saveItems(m2, U, G2.id, R2s);
  const O2 = (n: number) => `0b000000-0000-4000-8000-00000000000${n}`;
  for (const n of [1, 2, 3, 4, 5, 6]) tr.add(U, O2(n), { created_at: `2026-10-2${n}T08:00:00.000Z` });
  for (const n of [1, 2, 3, 4, 5, 6]) await S.saveOutputs(m2, U, G2.id, [O2(n)]);
  m2.gens.get(O2(6))!.trashed_at = "2026-11-01T00:00:00.000Z";
  m2.fullRows = [];
  const o = [await S.listSaved(m2, U, G2.id, { limit: 2 }), await S.listSaved(m2, U, G2.id, { offset: 2, limit: 2 }), await S.listSaved(m2, U, G2.id, { offset: 4, limit: 2 })];
  check("(n) outputs: each list cut [offset, offset + limit) — reels 2 · 1 · 0, outputs 2 · 2 · 1 (newest save first); the one in Trash left out (output_total 5); has_more till both end", o.map((p) => [p.entries.length, p.outputs.map((x) => x.row.id.slice(-1)), p.entry_total, p.output_total, p.total, p.has_more]), [
    [2, ["5", "4"], 3, 5, 8, true], [1, ["3", "2"], 3, 5, 8, true], [0, ["1"], 3, 5, 8, false],
  ]);
  check("(n) … only each page's rows are read in full (2 · 2 · 1 — the Trash check is the lean read)", m2.fullRows.map((r) => r.length), [2, 2, 1]);

  // the wiring (the sources)
  const route = readFileSync("src/app/api/saved/items/route.ts", "utf8");
  const page = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  const hook = readFileSync("src/components/saved/useSaved.ts", "utf8");
  const early = readFileSync("src/lib/early/savedEarly.ts", "utf8");
  check("(n) the wiring: the route passes offset; the hook asks offset / limit; the page re-reads its window, joins pages, watches a sentinel in the scroller, loads the rest for a filter / a sort / Select all", [
    route.includes("{ recursive: q.recursive, filters: q.filters, offset: q.offset, limit: q.limit, order: q.order, now: q.now }"),
    // SP-W5 16 REPIN: the URL is built by lib/early/savedEarly.ts savedListUrl (the page's and the boot's one builder); the
    // page's own window read is readSavedFirst (the document's early first page when it is that read)
    /\.\.\.\(page\.offset \? \{ offset: String\(page\.offset\) \} : \{\}\)/.test(early) && /\.\.\.\(page\.limit \? \{ limit: String\(page\.limit\) \} : \{\}\)/.test(early) && /call<ListAnswer>\(savedListUrl\(folder, recursive, page\)\)/.test(hook),
    page.includes("readSavedFirst(url.folder, sub, { limit: Math.min(LIST_MAX, Math.max(LIST_PAGE, keep)) })"),
    page.includes("readSavedList(url.folder, sub, { offset: data.offset + data.limit, limit })") && page.includes("appendSavedPage(l.data, page)"),
    // SL2 REPIN: the scroller is the view's own box on /saved, the Studio's pane when embedded (scrollerEl); RG1 REPIN: 1600 px ahead (was 800)
    /new IntersectionObserver\([\s\S]*?fetchPage\(LIST_PAGE\)[\s\S]*?\{ root: scrollerEl\(\), rootMargin: "0px 0px 1600px 0px" \}/.test(page) && /const scrollerEl = useCallback\(\(\): Element \| null => \(embedded \? \(scroller\.current\?\.closest\("\.src-pane"\) \?\? null\) : scroller\.current\), \[embedded\]\);/.test(page),
    /if \(filtering \|\| allPending\) fetchPage\(LIST_MAX\);/.test(page),
    // SL6 REPIN: one sentinel, under everything (the reels are the last shelf now)
    (page.match(/\{hasMore && sentinelEl\}/g) ?? []).length,
    /data-saved-more/.test(page),
  ], [true, true, true, true, true, true, 1, true]);
}

// ── (o) SS3 (2026-12-03): the Studio's Save — the folder picker on the files' rows, starting on her folder (SL7: no Generations folder) ──
{
  check("(o) SL7 REPIN: no Generations folder in the model any more (no helper, no first-place sort)", [typeof (M as Record<string, unknown>).generationsPathOf, typeof (M as Record<string, unknown>).isGenerationsName, typeof (M as Record<string, unknown>).GENERATIONS_FOLDER], ["undefined", "undefined", "undefined"]);
  const words = M.SAVED_ERR.badBody(`{ urls: [1–${M.GENERATIONS_SAVE_MAX} file URLs] }`);
  check("(o) the body: 1–200 https URLs, deduped; none, http or no list → the words", [
    M.readGenerationsSaveBody({ urls: ["https://x.test/a.png", "https://x.test/a.png", "https://x.test/b.mp4"] }), M.readGenerationsSaveBody({ urls: [] }),
    M.readGenerationsSaveBody({ urls: ["http://x.test/a.png"] }), M.readGenerationsSaveBody({}),
  ], [{ ok: { urls: ["https://x.test/a.png", "https://x.test/b.mp4"] } }, { error: words }, { error: words }, { error: words }]);

  const { MemTrash } = await import("./saved-memdb");
  const m3 = new MemSaved();
  const t3 = new MemTrash(m3);
  const ARIA = "aaaaaaaa-0000-4000-8000-000000000001";
  const ANNA = "aaaaaaaa-0000-4000-8000-000000000002";
  m3.characters.set(ARIA, U);
  m3.characters.set(ANNA, U);
  m3.charNames.set(ARIA, "Aria");
  m3.charNames.set(ANNA, "Anna Lush");
  const annaFolder = await S.createFolder(m3, U, "Anna", null);
  // CF1: the Anna folder linked to Anna Lush (production: supabase/saved-folders-2026-12/01-link-character-folders.sql)
  await m3.updateFolder(U, annaFolder.id, { character_id: ANNA });
  const Q = (n: number) => `0c000000-0000-4000-8000-00000000000${n}`;
  const url = (n: number) => `https://storage.ascensuslab.com/generations/${U}/${Q(n)}/output_${n}.png`;
  t3.add(U, Q(1), { character_id: ARIA, image_urls: [url(1)] });
  t3.add(U, Q(2), { params: { characterIds: [ANNA] }, image_urls: [url(2), url(9)] });
  t3.add(U, Q(3), { image_urls: [url(3)] });
  t3.add(U, Q(4), { character_id: ARIA, image_urls: [url(4)], archived_at: "2026-12-01T00:00:00.000Z" });
  t3.add(OTHER, Q(5), { image_urls: [url(5)] });
  t3.add(U, Q(6), { character_id: ANNA, image_urls: [url(6)] });
  const g1 = await S.findOutputs(m3, U, [url(1), url(2), url(9), url(3), url(4), url(5), "https://storage.ascensuslab.com/frames/x.jpg"]);
  check("(o) findOutputs: the rows in the files' order (a swap's two files = one row); archived, another owner's and a browser-only file = missing; the start folder = the character most are of, a tie → the first file's (Aria's — her folder made and linked)", [g1.rows, g1.missing, g1.home], [[Q(1), Q(2), Q(3)], 3, "Aria"]); // REPIN (SL7 2026-12-21): her own folder, no Generations
  check("(o) … Anna Lush's → her linked Anna folder; nobody's → no start (\"\"); two of Anna's beat one of Aria's; none found → no rows", [
    (await S.findOutputs(m3, U, [url(9)])).home, (await S.findOutputs(m3, U, [url(3)])).home, (await S.findOutputs(m3, U, [url(1), url(2), url(6)])).home, await S.findOutputs(m3, U, [url(5)]),
  ], ["Anna", "", "Anna", { rows: [], missing: 1, home: "" }]);
  // REPIN (SL7 2026-12-21): her folder is made alone — no Generations folder with it (SL1's store.ensureGenerations is gone)
  check("(o) … only her folder made (Aria's, linked), nothing saved", [(await m3.folders(U)).map((f) => [f.name, f.character_id ?? null]), m3.saveRows.length], [[["Anna", ANNA], ["Aria", ARIA]], 0]);

  // ── CF1 (2026-12-03): every character owns one top-level folder, linked by her id ──
  const cf = (id: string, parent: string | null, name: string, character_id: string | null = null): import("@/lib/saved/model").SavedFolderRow => ({ id, parent_id: parent, name, sort: 0, created_at: "", character_id });
  const rowsCF = [cf("a", null, "Anna", "c-anna"), cf("m", null, "mia"), cf("aria", null, "Aria", "c-aria"), cf("aria2", null, "Aria 2", "c-x"), cf("s", "m", "Zoe")];
  check("(o) CF1 characterFolderPlan: a free top folder named as she is (case aside) → linked; another's folder holds her name → the next free 'Name k'; none → made by her name ('/' → space); no name → 'Character'; a subfolder never counts", [
    M.characterFolderPlan(rowsCF, "Mia"), M.characterFolderPlan(rowsCF, "Aria"), M.characterFolderPlan(rowsCF, "Zoe"), M.characterFolderPlan(rowsCF, "A/B"), M.characterFolderPlan(rowsCF, "  "),
  ], [{ link: "m" }, { make: "Aria 3" }, { make: "Zoe" }, { make: "A B" }, { make: "Character" }]);
  check("(o) CF1 renamedFolderOf: her new name; same name or taken by another top folder → null (kept)", [
    M.renamedFolderOf(rowsCF, "a", "Anna Lush"), M.renamedFolderOf(rowsCF, "a", "Anna"), M.renamedFolderOf(rowsCF, "a", "MIA"), M.renamedFolderOf(rowsCF, "a", "Zoe"),
  ], ["Anna Lush", null, null, "Zoe"]);
  check("(o) CF1 moveFolderRule: her folder stays at the top (a free one moves as before)", [M.moveFolderRule(rowsCF, "a", "m"), M.moveFolderRule(rowsCF, "a", null), M.moveFolderRule(rowsCF, "m", "a")], [M.SAVED_ERR.herFolderTop("Anna"), null, null]);
  check("(o) CF1 buildTree: a top folder carries its character; a subfolder never does", M.buildTree(rowsCF, []).map((n) => [n.name, n.character_id, n.children.map((c) => c.character_id)]), [
    ["Anna", "c-anna", []], ["Aria", "c-aria", []], ["Aria 2", "c-x", []], ["mia", null, [null]],
  ]);

  const rowsMF = [cf("duo", null, "Duo scenario"), cf("fails", null, "Fails"), cf("v", null, "Valentine", "c-val"), cf("an", null, "Anna", "c-anna"), cf("gone", null, "Elena", "c-gone"),
    cf("t", null, "test-folder"), cf("k", null, "Katzu", "c-katzu"), cf("sub", "an", "Best"), cf("sub2", "an", "Archive")];
  check("(o) models first: the top folders linked to a character (a model added later among them) before the others, each group by name; a character gone → with the others; subfolders as before", [
    M.buildTree(rowsMF, []).map((n) => n.name), M.buildTree(rowsMF, [], new Set(["c-val", "c-anna", "c-katzu"])).map((n) => n.name),
    M.buildTree(rowsMF, []).find((n) => n.id === "an")!.children.map((c) => c.name),
    M.buildTree([...rowsMF, cf("z", null, "Zara", "c-zara")], []).map((n) => n.name),
  ], [
    ["Anna", "Elena", "Katzu", "Valentine", "Duo scenario", "Fails", "test-folder"], ["Anna", "Katzu", "Valentine", "Duo scenario", "Elena", "Fails", "test-folder"],
    ["Archive", "Best"],
    ["Anna", "Elena", "Katzu", "Valentine", "Zara", "Duo scenario", "Fails", "test-folder"],
  ]);
  check("(o) CF1 leadFirst: the start folder's top folder first (case aside); none / no path → as it is", [
    V.leadFirst(M.buildTree([cf("a", null, "Anna"), cf("z", null, "Zoe")], []), "zoe/Generations").map((n) => n.name), V.leadFirst(M.buildTree([cf("a", null, "Anna"), cf("z", null, "Zoe")], []), "Isa/Generations").map((n) => n.name), V.leadFirst(M.buildTree([cf("a", null, "Anna"), cf("z", null, "Zoe")], []), null).map((n) => n.name),
  ], [["Zoe", "Anna"], ["Anna", "Zoe"], ["Anna", "Zoe"]]);
  check("(o) CF1 her flag: a character's folder is marked her in the pane and the picker (the person glyph); a free folder and a subfolder are not", [
    V.paneRowsOf(M.buildTree(rowsCF, []), new Set(["m"])).map((r) => [r.name, !!r.her]), V.pickerRowsOf(M.buildTree(rowsCF, []), { open: new Set() }).map((r) => !!r.her),
  ], [[["Anna", true], ["Aria", true], ["Aria 2", true], ["mia", false], ["Zoe", false]], [true, true, true, false]]);
  const ISA = "aaaaaaaa-0000-4000-8000-000000000003";
  m3.characters.set(ISA, U);
  m3.charNames.set(ISA, "Isa");
  const isaFree = await S.createFolder(m3, U, "isa", null);
  const isa1 = await S.characterFolder(m3, U, { id: ISA, name: "Isa" });
  const isa2 = await S.characterFolder(m3, U, { id: ISA, name: "Isa" });
  check("(o) CF1 characterFolder: a new character takes the free folder named as she is; a second call finds the same one", [isa1.id === isaFree.id, isa2.id === isa1.id, (await m3.folders(U)).filter((f) => f.character_id === ISA).length], [true, true, 1]);
  const sub = await S.createFolder(m3, U, "Reels", isa1.id);
  await S.renameCharacterFolder(m3, U, { id: ISA, name: "Isabel" });
  const isaRow = () => m3.folders(U).then((r) => r.find((f) => f.id === isa1.id)!);
  check("(o) CF1 a renamed character: her folder follows the name, still linked, subfolders inside", [(await isaRow()).name, (await isaRow()).character_id, (await m3.folders(U)).find((f) => f.id === sub.id)?.parent_id], ["Isabel", ISA, isa1.id]);
  let refused = "";
  await S.deleteFolder(m3, U, isa1.id, true).catch((e: Error) => (refused = e.message));
  let moved = "";
  await S.moveFolder(m3, U, isa1.id, annaFolder.id).catch((e: Error) => (moved = e.message));
  m3.charNames.delete(ISA);
  m3.characters.delete(ISA);
  const gone = await S.deleteFolder(m3, U, isa1.id, true);
  check("(o) CF1 her folder can't be deleted or moved under another while she is there; once she is gone it deletes as any folder", [refused, moved, gone.folders], [M.SAVED_ERR.herFolderDelete("Isabel"), M.SAVED_ERR.herFolderTop("Isabel"), 2]); // REPIN (SL7 2026-12-21): SL1's Generations folder is no longer made with hers

  // the picker's start folder (savedView: homeAtOf / homeOpenOf)
  const fr = (id: string, parent: string | null, name: string, sort = 0): import("@/lib/saved/model").SavedFolderRow => ({ id, parent_id: parent, name, sort, created_at: "" });
  const tree = M.buildTree([fr("a", null, "Anna"), fr("ab", "a", "best"), fr("z", null, "Zoe", 1), fr("d1", "z", "x"), fr("d2", "d1", "y"), fr("d3", "d2", "w")], []);
  const at = (p: string | null) => V.homeAtOf(tree, p);
  check("(o) homeAtOf: there (case aside) → its id; not there → the deepest folder that is + the names to make; none → null", [at("anna/BEST"), at("Anna/Generations"), at("Isa/Generations"), at(null), at("")], [
    { id: "ab", parent: "ab", rest: [] }, { id: null, parent: "a", rest: ["Generations"] }, { id: null, parent: null, rest: ["Isa", "Generations"] }, null, null,
  ]);
  check("(o) homeOpenOf: the branch to open — a folder that is there: its ancestors; not there: the deepest that is and its ancestors", [V.homeOpenOf(tree, at("Anna/best")), V.homeOpenOf(tree, at("Anna/Generations")), V.homeOpenOf(tree, at("Zoe/x/y/Generations")), V.homeOpenOf(tree, at("Isa/Generations"))], [["a"], ["a"], ["z", "d1", "d2"], []]);
  const { readFileSync } = await import("node:fs");
  const src = (f: string) => readFileSync(f, "utf8");
  const tries = src("src/components/studio/play/session/SaveTries.tsx");
  const pick = src("src/components/saved/SavePicker.tsx");
  const page = src("src/components/studio/play/StudioPlay.tsx");
  check("(o) the Studio: Save looks the files up, then the Feed's picker on their rows from her Generations folder (on <body>); the set bar's Save the same, from its button", [
    /const found = await findSavedOutputs\(urls\);/.test(tries), /<SavePicker mode=\{\{ kind: "save", ids: \[\], characterId: null, outputs: open\.found\.rows, home: open\.found\.home \}\}/.test(tries), /createPortal\(/.test(tries),
    // REPIN SV7 (2026-12-12): the set bar's Save also hands over how many picked tries made nothing yet
    /saving\.save\(pickedFiles\.map\(\(f\) => f\.url\), e\.currentTarget\.getBoundingClientRect\(\), pickedNotDone\)/.test(page), /\{saving\.picker\}/.test(page),
  ], [true, true, true, true, true]);
  // SV7 (2026-12-12, Bartolic: "yes fix"): a picked try still generating (or failed) was counted in "Save N" and left out
  // without a word — now "Save N" counts the tries that made something, and the toast names the rest (the Feed's words)
  check("(o) SV7 the set bar's Save: N = the picked tries that made something; the rest left out, said in the toast", [
    /const pickedDone = pickedTiles\.filter\(\(t\) => filesOf\(t\)\.length > 0\)\.length;/.test(page), /const pickedNotDone = pickedTiles\.length - pickedDone;/.test(page),
    /\{`Save \$\{pickedDone\}`\}/.test(page), /\{`Save \$\{picked\.size\}`\}\s*<\/button>\s*\)\}/.test(page),
    /const left = leftOutDetail\(open\?\.notDone \?\? 0, open\?\.found\.missing \?\? 0\);/.test(tries), /notDone \? leftOutWords\(notDone\) : ""/.test(tries),
  ], [true, true, true, false, true, true]);
  // REPIN SG2 (2026-12-14): several models' outputs → "Each model's folder" is picked first; else the start folder as before
  check("(o) SP3 the picker: the start folder picked only when it is there; nothing is made from the picker (no New row, no New folder)", [
    /const sel = picked === undefined \? \(split \? EACH : \(homeAt\?\.id \?\? null\)\) : picked;/.test(pick), /createSavedFolder|withHomeRow|HOME_ROW|data-new-folder|makeHome/.test(pick),
  ], [true, false]);
  // SC1 (2026-12-03, the owner: Select on a try in Sessions "crashes the website"): the picked tries' files are read while
  // the page draws (pickedFiles → filesOf), and a Character swap / Describe & generate try reads swapTiles — declared
  // further down, so picking one threw "Cannot access … before initialization". Everything filesOf reads comes first.
  check("(o) SC1: everything filesOf reads is declared before the picked tries' files are read as the page draws", lateForFiles(page), { late: [], readsSwap: true });
}

// (p) the stylesheet travels with the picker (2026-12-03: the Studio's Save drew the picker bare — saved.css was imported
// by some pages only, and a cold load of the Image / Video Studio, the Templates page or History had none): every page
// whose static imports reach SavePicker (the tries' Save, the Lightbox's Save to…) loads saved.css somewhere in them
{
  const { readFileSync, existsSync, readdirSync, statSync } = await import("node:fs");
  const { dirname, join, normalize } = await import("node:path");
  const pages: string[] = [];
  const walk = (d: string) => { for (const n of readdirSync(d)) { const f = join(d, n); if (statSync(f).isDirectory()) walk(f); else if (n === "page.tsx") pages.push(f); } };
  walk("src/app");
  const resolve = (from: string, spec: string): string | null => {
    const base = spec.startsWith("@/") ? join("src", spec.slice(2)) : spec.startsWith(".") ? normalize(join(dirname(from), spec)) : null;
    if (!base) return null;
    for (const f of [base, `${base}.tsx`, `${base}.ts`, join(base, "index.tsx"), join(base, "index.ts")]) if (existsSync(f) && statSync(f).isFile()) return f;
    return null;
  };
  const IMPORT_RE = /^\s*(?:import|export)\s+(?!type\s)(?:[^'";]*?\s+from\s+)?["']([^"']+)["']/gm;
  const reach = (page: string) => {
    const seen = new Set<string>(); const css = new Set<string>(); const todo = [page];
    while (todo.length) {
      const f = todo.pop()!; if (seen.has(f)) continue; seen.add(f);
      for (const m of readFileSync(f, "utf8").matchAll(IMPORT_RE)) {
        const spec = m[1];
        if (spec.endsWith(".css")) { css.add(spec.replace(/^.*\/components\//, "")); continue; }
        const to = resolve(f, spec); if (to && /\.(tsx?|mts)$/.test(to)) todo.push(to);
      }
    }
    return { seen, css };
  };
  const opens = pages.map((p) => ({ p, ...reach(p) })).filter((r) => r.seen.has(join("src/components/saved/SavePicker.tsx")));
  check("(p) every page that can open the picker loads saved.css (a cold load draws it styled)", opens.filter((r) => ![...r.css].some((c) => c.endsWith("saved/saved.css"))).map((r) => r.p), []);
  check("(p) …and they are the pages expected (the Studio's three, History's three, Feed, Trending, Saved, a character, the old Studio modes)", opens.length >= 11, true);
}

// ── LE5 (2026-12-05): an edit saved from the lightbox (mode "edit", a new completed row) is a tile of Saved › Outputs —
//    the grid's tiles = the Feed's model over the saved rows (SavedPage tilesOf: feedItemsOf(mergeRows([], rows))); a
//    photo edit was left out (no swap, no run, no mp4); a video edit's length is params.edit.duration ──
{
  const { feedItemsOf } = await import("@/components/feed/feedItems");
  const { mergeRows } = await import("@/lib/jobs");
  const { editRowOf } = await import("@/lib/editedMediaModel");
  const at = "2026-12-05T10:00:00.000Z";
  const up = (n: string) => `https://storage.ascensuslab.com/uploads/u1/${n}`;
  const mk = (id: string, kind: "image" | "video", url: string, extra: Record<string, unknown> = {}) => ({
    ...editRowOf(
      { url, kind, name: kind === "image" ? "p.jpg" : "v.mp4", width: 1080, height: 1920, duration: kind === "video" ? 12.24 : null, from: { row: "2f1c0f43-7246-87d8-bca1-99105af13d2a", url: null, item: null }, ...extra },
      { id, userId: "u1", startedBy: null, characterId: "c1", now: at },
    ),
    created_at: at,
    error: null,
    provider_job_id: null,
  });
  const photo = mk("b7533e10-03b7-4ca3-b28e-0850c0805982", "image", up("1-a.jpg"));
  const video = mk("f611f540-b949-410d-8dee-6a5d862420a5", "video", up("2-b.mp4"));
  const tiles = feedItemsOf(mergeRows([], [photo, video] as never), new Map());
  check("LE5 Saved › Outputs: both edits are tiles (the photo edit too), finished, picture / video", tiles.map((t) => [t.job.dbId, t.status, t.video]).sort(), [
    ["b7533e10-03b7-4ca3-b28e-0850c0805982", "done", false],
    ["f611f540-b949-410d-8dee-6a5d862420a5", "done", true],
  ]);
  check("LE5 the video edit's length (params.edit.duration) — sort by length, the Details' Length", [M.outputSecondsOf(video as never), M.outputSecondsOf(photo as never)], [12.24, 0]);

  // SV9 (2026-12-14): a saved row always has its tile (Saved and its Trash: savedItemsOf) — a LatentSync video whose
  // params.run carries no endpoint and no estimate, and a finished row of a shape nobody reads; the Feed keeps its own set
  const { savedItemsOf } = await import("@/components/feed/feedItems");
  const row = (n: number, over: Record<string, unknown>) => ({ ...photo, id: `00000000-0000-4000-8000-00000000000${n}`, mode: "model", model: "x/y", prompt: "", params: {}, ...over });
  const lip = row(1, {
    model: "wavespeed-ai/latentsync", image_urls: [up("3-lip.mp4")],
    params: { run: { model: "wavespeed-ai/latentsync", name: "LatentSync · WaveSpeed", kind: "video", task: "lipsync", inputs: { video: up("r.mp4"), audio: up("a.mp3") }, characterId: "c1" }, workflow: { key: "lipsync", final: true, runId: "r1", stepId: "s1", attempt: 1 }, creditCost: 0 },
  });
  const odd = row(2, { params: { run: { model: "x/y" } }, image_urls: [up("4-odd.mp4")] });
  const old = row(3, { mode: null, model: null, image_urls: [up("5-old.png")] });
  const bare = row(4, { image_urls: null });
  const ids = { photo: "b7533e10-03b7-4ca3-b28e-0850c0805982", video: "f611f540-b949-410d-8dee-6a5d862420a5" };
  const of = (list: { job: { dbId?: string }; status: string; video: boolean }[]) => list.map((t) => [t.job.dbId, t.status, t.video]).sort();
  const jobs = mergeRows([], [photo, video, lip, odd, old, bare] as never);
  check("SV9 Saved: every finished row with a file has its tile, whatever its shape; one with no file has none", of(savedItemsOf(jobs)), of([
    { job: { dbId: ids.photo }, status: "done", video: false }, { job: { dbId: ids.video }, status: "done", video: true },
    { job: { dbId: lip.id }, status: "done", video: true }, { job: { dbId: odd.id }, status: "done", video: true }, { job: { dbId: old.id }, status: "done", video: false },
  ]));
  check("SV9 the Feed's set: the lip-sync too, not the unread shapes", of(feedItemsOf(jobs, new Map())).map((t) => t[0]), [lip.id, ids.photo, ids.video].sort());
  const { readFileSync } = await import("node:fs");
  const srcOf = (f: string) => readFileSync(f, "utf8");
  // SVS1: Saved's outputs through savedOutputs.ts (the Saved page and the Studio's Saved source share it)
  check("SV9 Saved and its Trash draw their tiles with savedItemsOf", ["src/components/saved/savedOutputs.ts", "src/components/saved/TrashView.tsx"].map((f) => [/\bsavedItemsOf\(/.test(srcOf(f)), /\bfeedItemsOf\(/.test(srcOf(f))]), [[true, false], [true, false]]);
  // SL2 REPIN (2026-12-16): the Studio's Saved source IS the Saved page (SavedView embedded) — one place draws the tiles
  check("SVS1 the Saved page takes its outputs' tiles from savedOutputTiles; SL2 the Studio's Saved source is the page itself (no tiles of its own)", [
    [/\bsavedOutputTiles\(/.test(srcOf("src/components/saved/SavedPage.tsx")), /\b(savedItemsOf|feedItemsOf)\(/.test(srcOf("src/components/saved/SavedPage.tsx"))],
    [/<SavedView nav=\{nav\} embed=\{embed\} \/>/.test(srcOf("src/components/studio/play/source/saved/SavedSource.tsx")), /\b(savedOutputTiles|savedItemsOf|feedItemsOf|readSavedList)\(/.test(srcOf("src/components/studio/play/source/saved/SavedSource.tsx"))],
    /const SavedSource = dynamic\(\(\) => import\("\.\/saved\/SavedSource"\), \{ ssr: false \}\);/.test(srcOf("src/components/studio/play/source/SourcePane.tsx")) && !/function SavedFeed/.test(srcOf("src/components/studio/play/source/SourcePane.tsx")),
  ], [[true, false], [true, false], true]);
}

// ── (p) SV1 audit (2026-12-05 — docs/changes/2026-12-05-sv1-saved-audit-fixes.md): bulk writes in batches of 200 (the
//    answers added up, a failing batch stops the rest and says what was done, the tree re-read either way); a write during
//    a running tree read queues exactly one more read; a fresh look de-duplicated; a home under an unknown top folder;
//    Move to… takes every save in scope; Select all {n} counts what is not read yet; a pointer's duplicate key is not a
//    folder-name clash; only a completed generation is saved ──
{
  const W = await import("@/components/saved/useSaved");
  const realFetch = globalThis.fetch;
  type Req = { method: string; url: string; body: Record<string, unknown> | null };
  let reqs: Req[] = [];
  // the route stub: `answer(req, n)` → [status, body] (n = the request's index among the writes)
  let answer: (r: Req, n: number) => [number, unknown] = () => [200, {}];
  let treeGate: Promise<void> | null = null;
  let treeAnswer = { folders: [] as unknown[], reels: 0, outputs: 0, folder_count: 0 };
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const r: Req = { method: init?.method ?? "GET", url: String(input), body: init?.body ? JSON.parse(String(init.body)) : null };
    reqs.push(r);
    if (r.method === "GET" && r.url === "/api/saved/folders") {
      const snap = treeAnswer;
      if (treeGate) await treeGate;
      return new Response(JSON.stringify(snap), { status: 200 });
    }
    const [status, body] = answer(r, reqs.filter((x) => x.method !== "GET").length - 1);
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  const writes = () => reqs.filter((x) => x.method !== "GET");
  const treeReads = () => reqs.filter((x) => x.method === "GET" && x.url === "/api/saved/folders").length;
  const settle = () => new Promise((r) => setTimeout(r, 5));
  const ids = (n: number, p = "r") => Array.from({ length: n }, (_, i) => `${p}${i}`);
  const gens = (n: number) => Array.from({ length: n }, (_, i) => `0b000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
  try {
    // 1. the batches
    check("(p) batchesOf: ≤ 200 of each kind per batch, in order, duplicates once; an empty pair = one batch", [
      W.batchesOf(ids(450)).map((b) => [b.ids.length, b.generationIds.length]), W.batchesOf(ids(250), gens(10)).map((b) => [b.ids.length, b.generationIds.length]),
      W.batchesOf([...ids(3), ...ids(3)]).map((b) => b.ids), W.batchesOf([]).length, W.BATCH_MAX,
    ], [[[200, 0], [200, 0], [50, 0]], [[200, 10], [50, 0]], [["r0", "r1", "r2"]], 1, 200]);

    reqs = [];
    answer = (r) => [200, { removed: (r.body?.ids as string[]).length, trash: [`t${writes().length}`] }];
    const un = await W.unsaveItems("f1", ids(450));
    await settle();
    check("(p) unsaveItems 450 → 3 DELETEs (200 / 200 / 50, one after the other), the answers added up (removed, every Trash row), the tree re-read", [
      writes().map((x) => [x.method, (x.body?.ids as string[]).length, x.body?.folder_id]), un, treeReads() >= 1,
    ], [[["DELETE", 200, "f1"], ["DELETE", 200, "f1"], ["DELETE", 50, "f1"]], { removed: 450, trash: ["t1", "t2", "t3"] }, true]);

    reqs = [];
    answer = (_r, n) => (n === 1 ? [400, { error: "Send { from, to, ids[] }." }] : [200, { moved: 200, already: 0, folder: { id: "f2", path: "B" } }]);
    let err: unknown = null;
    try {
      await W.moveSavedItems("f1", "f2", ids(450));
    } catch (e) {
      err = e;
    }
    await settle();
    const be = err as InstanceType<typeof W.SavedBatchError>;
    check("(p) a batch that fails stops the rest: SavedBatchError (done 200 of 450), the words say what was done and what was not, the third batch never sent, the tree still re-read", [
      err instanceof W.SavedBatchError, be?.done, be?.total, be?.message, writes().length, treeReads() >= 1,
    ], [true, 200, 450, "Stopped after 200 of 450: the other 250 were left as they were. Send { from, to, ids[] }.", 2, true]);

    reqs = [];
    answer = () => [400, { error: "Send { ids }." }];
    err = null;
    try {
      await W.moveToTrash(ids(201));
    } catch (e) {
      err = e;
    }
    check("(p) … the first of several fails: nothing was changed, said so; one batch alone keeps the route's own words", [(err as Error).message, writes().length], ["None of the 201 were changed. Send { ids }.", 1]);
    reqs = [];
    err = null;
    try {
      await W.moveToTrash(ids(3));
    } catch (e) {
      err = e;
    }
    check("(p) … a single batch failing: the route's words as before (no batch wording)", [(err as Error).message, err instanceof W.SavedBatchError], ["Send { ids }.", false]);

    reqs = [];
    answer = (r) => [200, { moved: ((r.body?.ids as string[] | undefined) ?? []).length + ((r.body?.generation_ids as string[] | undefined) ?? []).length, already: 0, folder: { id: "f2", path: "B" } }];
    const touched: string[][] = [];
    const off = W.onOutputsChanged((rows) => touched.push([...rows]));
    const mv = await W.moveSavedItems("f1", "f2", ids(250), gens(10));
    off();
    check("(p) both kinds: batch 1 = 200 reels + 10 outputs, batch 2 = 50 reels (no empty generation_ids); moved summed; the outputs' marks told", [
      writes().map((x) => [((x.body?.ids as string[]) ?? []).length, x.body && "generation_ids" in x.body ? (x.body.generation_ids as string[]).length : null]), mv.moved, touched.map((t) => t.length),
    ], [[[200, 10], [50, null]], 260, [10]]);

    reqs = [];
    answer = (r) => [200, { folder: { id: "f3", path: "C" }, saved: (r.body?.ids as string[]).length - 1, already: 1, missing: [`m${writes().length}`] }];
    const sv = await W.saveToFolder("f3", ids(401), null);
    check("(p) saveToFolder 401 → 3 POSTs; saved / already summed, missing joined, the folder kept", [writes().length, sv], [3, { folder: { id: "f3", path: "C" }, saved: 398, already: 3, missing: ["m1", "m2", "m3"] }]);

    // 3. a write while a tree read runs: exactly one more read after it
    await settle();
    reqs = [];
    let open!: () => void;
    treeGate = new Promise<void>((r) => (open = r));
    treeAnswer = { folders: [{ id: "old" }], reels: 1, outputs: 0, folder_count: 1 };
    const first = W.refreshSavedTree();
    await settle();
    answer = () => [200, { id: "n", path: "N" }];
    treeAnswer = { folders: [{ id: "old" }, { id: "new" }], reels: 1, outputs: 0, folder_count: 2 };
    await W.createSavedFolder("N", null);
    await W.renameSavedFolder("n", "M");
    const readsWhileOpen = treeReads();
    treeGate = null;
    open();
    await first;
    await W.refreshSavedTree();
    await settle();
    let seen: unknown = null;
    {
      // a reader's view of the module state (the hook's own snapshot through a subscriber-free read)
      const { renderToStaticMarkup } = await import("react-dom/server");
      const { createElement: h } = await import("react");
      const Probe = () => {
        const t = W.useSavedTree();
        seen = t.folderCount;
        return null;
      };
      renderToStaticMarkup(h(Probe));
    }
    check("(p) two writes while a tree read runs → that read, then exactly ONE more (started after it), whose answer is the state", [readsWhileOpen, treeReads(), seen], [1, 2, 2]);

    // 2. a fresh look: de-duplicated (a read just ended → none), a home under an unknown top folder
    reqs = [];
    await W.freshSavedTree();
    check("(p) freshSavedTree right after a read: no second read (de-duplicated)", treeReads(), 0);
    const tree = [{ name: "Anna", id: "a" }] as unknown as import("@/lib/saved/model").SavedFolderNode[];
    check("(p) homeUnknown: her top folder missing → true; there (case / spaces aside) → false; tree not read → false", [
      W.homeUnknown("Elena/Generations", tree), W.homeUnknown(" anna /Generations", tree), W.homeUnknown("Elena/Generations", null), W.homeUnknown("", tree),
    ], [true, false, false, false]);
    reqs = [];
    answer = () => [200, { rows: ["x"], missing: 0, home: "Zed/Generations" }];
    treeAnswer = { folders: [{ id: "z", name: "Zed" }], reels: 0, outputs: 0, folder_count: 1 };
    const fo = await W.findSavedOutputs(["https://x/1.mp4"]);
    check("(p) findSavedOutputs: a home under a folder the tree doesn't know → the tree read before the answer", [fo.home, treeReads()], ["Zed/Generations", 1]);
  } finally {
    globalThis.fetch = realFetch;
  }

  // 6. Move to… takes every save in scope
  const saves = new Map<string, { folder_id: string }[]>([["e1", [{ folder_id: "A" }, { folder_id: "B" }]], ["e2", [{ folder_id: "A" }]]]);
  const outs = new Map<string, { folder_id: string }[]>([["o1", [{ folder_id: "B" }, { folder_id: "B" }]]]);
  check("(p) moveGroupsOf: an item saved in A and B leaves both (not only the newest); one group per folder; an item with no save here = skipped", V.moveGroupsOf(["e1", "e2", "gone"], ["o1", "o9"], (id) => saves.get(id), (r) => outs.get(r)), {
    groups: [{ from: "A", ids: ["e1", "e2"], outputs: [] }, { from: "B", ids: ["e1"], outputs: ["o1"] }],
    skipped: { ids: ["gone"], outputs: ["o9"] },
  });
  // 8. Select all {n}
  check("(p) selectAllMissingOf: pages missing, no filter → the unread entries + outputs; a filter (the rest is read first) or all in → 0", [
    V.selectAllMissingOf({ filtering: false, entryTotal: 300, entriesLoaded: 60, outputTotal: 40, outputsLoaded: 40 }), V.selectAllMissingOf({ filtering: true, entryTotal: 300, entriesLoaded: 60, outputTotal: 40, outputsLoaded: 10 }), V.selectAllMissingOf(null),
  ], [240, 0, 0]);
  {
    const { readFileSync } = await import("node:fs");
    const page = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
    const rows = readFileSync("src/components/saved/SaveRows.tsx", "utf8");
    const tree = readFileSync("src/components/saved/SavedTree.tsx", "utf8");
    const trending = readFileSync("src/components/trending/TrendingPage.tsx", "utf8");
    const drop = page.slice(page.indexOf("const dropOn = async"), page.indexOf("// ── the tiles and the lightbox ──"));
    check("(p) the wiring: the page and the picker read the tree fresh; the page re-reads on outputs changed; the drop clears the set and moves every save; Remove has a busy guard and re-reads in finally; the lightbox's Move to… takes every save; Delete has a busy guard; Select all counts the unread; Trending adds a folder on a new save", [
      page.includes("useSavedTree({ fresh: true })"), readFileSync("src/components/saved/SavePicker.tsx", "utf8").includes("useSavedTree({ fresh: true })"),
      page.includes("onOutputsChanged(() => reload())"), /setOutSel\(\(s\) => new Set\(\[\.\.\.s\]\.filter\(\(r\) => !rowsOut\.has\(r\)\)\)\);/.test(drop) && drop.includes("dropPlanOf(items, to, allView,") && !drop.includes("saves[0]?.folder_id"), // SD1 REPIN (2026-12-14): what was dropped leaves the set; every save moves (dropPlanOf → moveGroupsOf, the (sd1) checks)
      /if \(removing\.current\) return;[\s\S]*finally \{\s*removing\.current = false;\s*reload\(\);/.test(page), rows.includes("ctx.groupsOf?.(itemId) ??"), page.includes("groupsOf: (id) => groupsOf([id])"),
      /if \(busy\) return;\s*setBusy\(true\);/.test(tree), page.includes("const more: SetMore = { ...outMore, allN: outMore.allN + notLoaded };") && page.includes("allN={bar.allN + more.allN}"), trending.includes("n[id] = added ? was + 1 : Math.max(1, was);"),
    ], [true, true, true, true, true, true, true, true, true, true]);
  }

  // 10. a pointer's duplicate key is a pointer's words
  {
    const dup = { code: "23505", message: "duplicate key value violates unique constraint" };
    const admin = {
      from() {
        const q: Record<string, unknown> = {};
        for (const k of ["select", "eq", "in", "is", "not", "order", "range", "limit", "upsert", "delete", "update", "insert", "single"]) q[k] = () => q;
        (q as { then: unknown }).then = (res: (v: unknown) => void) => res({ data: null, error: dup });
        return q;
      },
    } as unknown as import("@supabase/supabase-js").SupabaseClient;
    S.resetSavedPicturesProbe();
    const db = S.dbSaved(admin);
    const words = async (p: Promise<unknown>) => {
      try {
        await p;
        return null;
      } catch (e) {
        return [e instanceof S.SavedRefusal ? e.status : -1, (e as Error).message];
      }
    };
    check("(p) 23505 on a pointer's move / delete → the pointer's words (409), never 'There is already a folder…'; a folder write keeps its name clash", [
      await words(db.moveSaves(U, ["s1"], "f2", "f1")), await words(db.deleteSaves(U, ["s1"])), await words(db.updateFolder(U, "f1", { name: "Anna" })),
    ], [[409, S.POINTER_CLASH], [409, S.POINTER_CLASH], [409, M.SAVED_ERR.clash("Anna")]]);
    S.resetSavedPicturesProbe();
  }

  // 11. only a completed generation is saved
  {
    const { MemTrash } = await import("./saved-memdb");
    const mem = new MemSaved();
    const tr = new MemTrash(mem);
    const Q = (n: number) => `0c000000-0000-4000-8000-00000000000${n}`;
    tr.add(U, Q(1));
    tr.add(U, Q(2), { status: "processing" });
    tr.add(U, Q(3), { status: "failed" });
    tr.add(U, Q(4), { status: "pending" });
    const f = await S.createFolder(mem, U, "Done only", null);
    const a = await S.saveOutputs(mem, U, f.id, [Q(1), Q(2), Q(3), Q(4)]);
    check("(p) saveOutputs: a running / failed / pending generation is `missing` (the answer's shape kept), the completed one saved", [a.saved, a.already, a.missing, mem.saveRows.filter((x) => x.folder_id === f.id).map((x) => x.generation_id)], [1, 0, [Q(2), Q(3), Q(4)], [Q(1)]]);
  }
}

// ── (s) SV2a (2026-12-05 — Daniel: "store the file itself"; docs/changes/2026-12-05-sv2-saved-picture-file.md): a saved
//    picture keeps its own stored file (saved_items.file) — the pure helpers, the pin over the memory (reordered /
//    shortened post, re-save, move, own storage only, no column), the queries (the probe, the read, the write), the copier
//    over an own-storage picture (passes through — no download) ──
{
  const { readFileSync } = await import("node:fs");
  const { storageBase } = await import("@/lib/brand");
  const OWN = storageBase();
  const P = "profile:instagram:POSTS2";
  const pic = (n: number, o: Partial<import("@/lib/trending/types").TrendingMedia> = {}) => ({ kind: "image" as const, url: `https://cdn.agency.example/p/${n}.jpg?sig=SECRET${n}`, poster_url: null, width: 1080, height: 1350, duration_seconds: null, bytes: null, content_type: "image/jpeg", ...o });
  const mine = (path: string) => `${OWN}/${path}`;

  // the pure helpers
  check("(s) savedFileOf: own storage only — a foreign url → null; a foreign poster dropped; key / content_type / src kept; junk → null", [
    M.savedFileOf({ url: mine("uploads/u/trending/P/1-ab.jpg"), poster_url: "https://evil.example/x.jpg", key: "uploads/u/trending/P/1-ab.jpg", content_type: "image/jpeg", src: "https://cdn.agency.example/p/1.jpg" }),
    M.savedFileOf({ url: "https://evil.example/x.jpg" }), M.savedFileOf({ url: `${OWN}/../x.jpg` }), M.savedFileOf(null), M.savedFileOf("x"), M.savedFileOf([mine("a.jpg")]),
    M.savedFileOf({ url: mine("v.mp4"), poster_url: mine("v.mp4.poster.jpg") }),
  ], [
    { url: mine("uploads/u/trending/P/1-ab.jpg"), key: "uploads/u/trending/P/1-ab.jpg", content_type: "image/jpeg", src: "https://cdn.agency.example/p/1.jpg" },
    null, null, null, null, null, { url: mine("v.mp4"), poster_url: mine("v.mp4.poster.jpg") },
  ]);
  check("(s) the kind: the stored type's family, else the extension's, else a picture; entryFileOf (null poster when none)", [
    M.savedFileKind({ url: mine("a.bin"), content_type: "video/mp4" }), M.savedFileKind({ url: mine("a.mp4") }), M.savedFileKind({ url: mine("a.jpg") }), M.savedFileKind({ url: mine("a") }),
    M.entryFileOf({ url: mine("a.mp4"), poster_url: mine("a.mp4.poster.jpg") }), M.entryFileOf({ url: mine("a.webp") }), M.entryFileOf({ url: "https://evil.example/a.jpg" }),
  ], ["video", "video", "image", "image", { url: mine("a.mp4"), poster_url: mine("a.mp4.poster.jpg"), kind: "video" }, { url: mine("a.webp"), poster_url: null, kind: "image" }, null]);
  const post = memItem(P, { type: "carousel", media: [pic(0), pic(1), pic(2, { kind: "video", url: mine("trending/instagram/P/2.mp4"), poster_url: mine("trending/instagram/P/2.mp4.poster.jpg"), content_type: "video/mp4" })] });
  check("(s) entryMedia: the pinned file first (the list's shape or the column's); else media[slide] (a whole post media[0]); a lost picture with no file → null; a foreign file ignored", [
    M.entryMedia({ item: post, slide: 1, file: { url: mine("pin.jpg"), poster_url: null, kind: "image" } }),
    M.entryMedia({ item: post, slide: 1, file: { url: mine("pin.mp4"), content_type: "video/mp4" } }),
    M.entryMedia({ item: post, slide: 2 }), M.entryMedia({ item: post, slide: null }), M.entryMedia({ item: post, slide: 7 }),
    M.entryMedia({ item: post, slide: 0, file: { url: "https://evil.example/x.jpg", poster_url: null, kind: "image" } }),
  ], [
    { url: mine("pin.jpg"), poster_url: null, kind: "image" }, { url: mine("pin.mp4"), poster_url: null, kind: "video" },
    { url: mine("trending/instagram/P/2.mp4"), poster_url: mine("trending/instagram/P/2.mp4.poster.jpg"), kind: "video" }, { url: pic(0).url, poster_url: null, kind: "image" }, null,
    { url: pic(0).url, poster_url: null, kind: "image" },
  ]);
  const seg = (x: string) => x.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80) || "x";
  const k1 = S.savedPictureKey(seg, U, P, 1, "https://cdn.agency.example/p/1.jpg?sig=A", "jpg");
  check("(s) the pin's key: uploads/{user}/trending/{post}/{n}-{hash}.{ext} — the hash of the source's address without its query (a new signature = the same key; another picture = another key)", [
    /^uploads\/11111111-1111-4111-8111-111111111111\/trending\/profile_instagram_POSTS2\/1-[0-9a-f]{10}\.jpg$/.test(k1), k1 === S.savedPictureKey(seg, U, P, 1, "https://cdn.agency.example/p/1.jpg?sig=B", "jpg"), k1 === S.savedPictureKey(seg, U, P, 1, "https://cdn.agency.example/p/9.jpg", "jpg"),
  ], [true, true, false]);

  // over the memory (both columns there)
  const warns: string[] = [];
  const realWarn = console.warn;
  console.warn = (...a: unknown[]) => void warns.push(a.map(String).join(" "));
  try {
    const db = new MemSaved();
    db.store.set(P, memItem(P, { type: "carousel", media: [pic(0), pic(1), pic(2), pic(3)] }));
    const copies: string[] = [];
    db.copier = async (_u, item, n) => {
      copies.push(`${item.id}#${n + 1}`);
      if (n === 3) throw new Error(`fetch https://cdn.agency.example/p/3.jpg?sig=SECRET3 failed (HTTP 403)`);
      return { url: mine(`uploads/u/trending/P/${n}-pin.jpg`), key: `uploads/u/trending/P/${n}-pin.jpg`, content_type: "image/jpeg", src: item.media[n].url.split("?")[0] };
    };
    const A = await S.createFolder(db, U, "sv2", null);
    const B = await S.createFolder(db, U, "other", null);
    const a1 = await S.saveItems(db, U, A.id, [`${P}#2`, `${P}#4`, P]);
    const pinned = await db.settle();
    const row = (folder: string, mi: number) => db.saveRows.find((x) => x.folder_id === folder && x.item_id === P && x.media_index === mi);
    check("(s) a save: each NEW picture pointer is pinned after the answer (the whole post never) — its file on our storage; a failed copy leaves file null and ONE warn line without the query string", [
      a1.saved, pinned, copies, row(A.id, 1)?.file, row(A.id, 3)?.file ?? null, row(A.id, -1)?.file ?? null, warns.length, warns[0]?.includes("SECRET"), warns[0]?.startsWith(`saved pin ${P}#4: `),
    ], [3, 1, [`${P}#2`, `${P}#4`], { url: mine("uploads/u/trending/P/1-pin.jpg"), key: "uploads/u/trending/P/1-pin.jpg", content_type: "image/jpeg", src: "https://cdn.agency.example/p/1.jpg" }, null, null, 1, false, true]);
    const again = await S.saveItems(db, U, A.id, [`${P}#2`]);
    check("(s) the same picture saved again: already — no second copy, the file kept; a setFile on a pointer that has one changes nothing", [again.already, await db.settle(), copies.length, await db.setFile(U, { id: row(A.id, 1)!.id }, { url: mine("other.jpg") }), row(A.id, 1)?.file?.url], [1, 0, 2, 0, mine("uploads/u/trending/P/1-pin.jpg")]);
    // the post re-read with its pictures reordered: by position #2 is another picture now — the pinned file stays
    db.store.set(P, { ...db.store.get(P)!, media: [pic(3), pic(2), pic(9), pic(0)] });
    const lr = await S.listSaved(db, U, A.id);
    const e2 = lr.entries.find((e) => e.slide === 1)!;
    check("(s) the post reordered: the picture entry carries its own file (the list's shape) and entryMedia shows it, not media[1]; the post's media untouched; the whole post as before", [
      e2.file, M.entryMedia(e2), e2.item.media[1].url === pic(2).url, lr.entries.find((e) => e.slide === null)?.file ?? null,
    ], [{ url: mine("uploads/u/trending/P/1-pin.jpg"), poster_url: null, kind: "image" }, { url: mine("uploads/u/trending/P/1-pin.jpg"), poster_url: null, kind: "image" }, true, null]);
    // shortened to one picture: the pinned #2 stays (with its file); #4 had no file → left out as before (pointer kept)
    db.store.set(P, { ...db.store.get(P)!, media: [pic(0)] });
    const ls = await S.listSaved(db, U, A.id);
    check("(s) the post shortened: the pinned picture stays in the list (its file), the unpinned one is left out as before (its pointer kept), the whole post stays", [
      ls.entries.map((e) => [e.slide, !!e.file]), M.entryMedia(ls.entries.find((e) => e.slide === 1)!)?.url, !!row(A.id, 3), (await S.tree(db, U)).folders.find((f) => f.id === A.id)?.own,
    ], [[[null, false], [1, true]], mine("uploads/u/trending/P/1-pin.jpg"), true, 3]);
    db.store.set(P, { ...db.store.get(P)!, media: [pic(0), pic(1), pic(2), pic(3)] });
    // move: the pointer keeps its file; into a folder that holds the same picture without a file → that one takes it
    const C = await S.createFolder(db, U, "c", null);
    const mv = await S.moveItems(db, U, A.id, C.id, [`${P}#2`]);
    check("(s) move: the picture's pointer goes with its file", [mv.moved, row(C.id, 1)?.file?.url, !!row(A.id, 1)], [1, mine("uploads/u/trending/P/1-pin.jpg"), false]);
    db.copier = async () => {
      throw new Error("copy failed");
    };
    await S.saveItems(db, U, B.id, [`${P}#2`]);
    await db.settle();
    const bBefore = row(B.id, 1)?.file ?? null;
    const mv2 = await S.moveItems(db, U, C.id, B.id, [`${P}#2`]);
    check("(s) move into a folder holding the same picture with no file: the old pointer goes (already), the one kept takes its file", [bBefore, mv2.already, row(B.id, 1)?.file?.url, !!row(C.id, 1)], [null, 1, mine("uploads/u/trending/P/1-pin.jpg"), false]);
    // own storage only
    db.copier = async () => ({ url: "https://cdn.agency.example/p/2.jpg" });
    await S.saveItems(db, U, A.id, [`${P}#3`]);
    const nForeign = await db.settle();
    check("(s) only our storage: a copy answered elsewhere is not pinned (one warn line); setFile with a foreign url writes nothing", [nForeign, row(A.id, 2)?.file ?? null, warns.at(-1)?.endsWith("the copy is not on our storage — not pinned"), await db.setFile(U, { id: row(A.id, 2)!.id }, { url: "https://evil.example/x.jpg" })], [0, null, true, 0]);
    // unsave as before (the pointer goes, the file's object stays on R2 — originals are sacred)
    check("(s) unsave: the pointer only", [(await S.unsave(db, U, B.id, [`${P}#2`])).removed, !!row(B.id, 1)], [1, false]);
  } finally {
    console.warn = realWarn;
  }

  // the column missing: nothing read, written, copied
  {
    const db = new MemSaved();
    db.fileCol = false;
    db.store.set(P, memItem(P, { type: "carousel", media: [pic(0), pic(1)] }));
    let copied = 0;
    db.copier = async () => (copied++, { url: mine("x.jpg") });
    const F = await S.createFolder(db, U, "nocol", null);
    await S.saveItems(db, U, F.id, [`${P}#2`]);
    check("(s) no file column: the save as today — nothing copied, nothing written, the reads carry no `file`", [await db.settle(), copied, "file" in (await db.saves(U))[0], (await S.listSaved(db, U, F.id)).entries.map((e) => "file" in e)], [0, 0, false, [false]]);
  }

  // the queries (a recording client)
  type Call = [string, ...unknown[]];
  const recorder = (answer: (calls: Call[]) => { data?: unknown; error?: unknown }) => {
    const log: { table: string; calls: Call[] }[] = [];
    const admin = {
      from(table: string) {
        const calls: Call[] = [];
        log.push({ table, calls });
        const q: Record<string, unknown> = {};
        for (const k of ["select", "eq", "in", "is", "not", "order", "range", "limit", "upsert", "delete", "update"]) q[k] = (...a: unknown[]) => (calls.push([k, ...a]), q);
        (q as { then: unknown }).then = (res: (v: unknown) => void) => res({ data: [], error: null, ...answer(calls) });
        return q;
      },
    } as unknown as import("@supabase/supabase-js").SupabaseClient;
    return { admin, log };
  };
  const shape = (log: { table: string; calls: Call[] }[]) => log.map((x) => `${x.table}: ${x.calls.map(([k, ...a]) => `${k}(${a.map((v) => JSON.stringify(v)).join(", ")})`).join(".")}`);
  const NOFILE = { code: "42703", message: "column saved_items.file does not exist" };
  const fileProbe = (calls: Call[]) => calls.length === 2 && calls[0][0] === "select" && calls[0][1] === "file";
  const ROWF = { id: "s1", folder_id: "f1", item_id: P, generation_id: null, media_index: 1, character_id: null, note: null, sort: 0, created_at: "2026-12-05T09:00:00Z" };
  {
    S.resetSavedPicturesProbe();
    const { admin, log } = recorder((calls) => (fileProbe(calls) ? { error: NOFILE } : calls.some((c) => c[0] === "range") ? { data: [{ ...ROWF }] } : {}));
    const db2 = S.dbSaved(admin);
    const got = await db2.saves(U, { folderIds: ["f1"] });
    let copied = 0;
    const n = await S.pinPictures(db2, U, [{ folder_id: "f1", item: memItem(P, { type: "carousel", media: [pic(0), pic(1)] }), index: 1 }], async () => (copied++, { url: mine("x.jpg") }));
    check("(s) the file column missing: its probe, then the read EXACTLY as before (media_index, no file); the pin copies nothing and writes nothing", [shape(log), "file" in got[0], n, copied], [[
      `saved_items: select("media_index").limit(0)`,
      `saved_items: select("file").limit(0)`,
      `saved_items: select("id, folder_id, item_id, generation_id, character_id, note, sort, created_at, media_index").eq("user_id", "${U}").in("folder_id", ["f1"]).order("created_at", {"ascending":false}).order("id", {"ascending":true}).range(0, 999)`,
    ], false, 0, 0]);
  }
  {
    S.resetSavedPicturesProbe();
    const pinnedFile = { url: mine("uploads/u/trending/P/1-ab.jpg"), key: "uploads/u/trending/P/1-ab.jpg", content_type: "image/jpeg" };
    const { admin, log } = recorder((calls) => (calls.some((c) => c[0] === "range") ? { data: [{ ...ROWF, file: { ...pinnedFile, junk: 1 } }, { ...ROWF, id: "s2", file: { url: "https://evil.example/x.jpg" } }] } : calls.some((c) => c[0] === "update") ? { data: [{ id: "s1" }] } : {}));
    const db2 = S.dbSaved(admin);
    const got = await db2.saves(U, { folderIds: ["f1"] });
    const n = await S.pinPictures(db2, U, [{ folder_id: "f1", item: memItem(P, { type: "carousel", media: [pic(0), pic(1)] }), index: 1 }], async () => ({ ...pinnedFile, src: "https://cdn.agency.example/p/1.jpg" }));
    const set = await db2.setFile(U, { id: "s9" }, { url: mine("y.jpg") });
    const foreign = await db2.setFile(U, { id: "s9" }, { url: "https://evil.example/y.jpg" });
    check("(s) the column there: ONE file probe, the read asks `file` (read through savedFileOf — a foreign one → null), the pin's write = update where the pointer (folder, post, picture) has no file; by id the same; a foreign url never written", [shape(log), got.map((x) => x.file), n, set, foreign], [[
      `saved_items: select("media_index").limit(0)`,
      `saved_items: select("file").limit(0)`,
      `saved_items: select("id, folder_id, item_id, generation_id, character_id, note, sort, created_at, media_index, file").eq("user_id", "${U}").in("folder_id", ["f1"]).order("created_at", {"ascending":false}).order("id", {"ascending":true}).range(0, 999)`,
      `saved_items: update({"file":{"url":"${pinnedFile.url}","key":"${pinnedFile.key}","content_type":"image/jpeg","src":"https://cdn.agency.example/p/1.jpg"}}).eq("user_id", "${U}").eq("folder_id", "f1").eq("item_id", "${P}").eq("media_index", 1).is("file", null).select("id")`,
      `saved_items: update({"file":{"url":"${mine("y.jpg")}"}}).eq("user_id", "${U}").eq("id", "s9").is("file", null).select("id")`,
    ], [pinnedFile, null], 1, 1, 0]);
    S.resetSavedPicturesProbe();
  }

  // the default copier over a picture the store already copied (trending/…): SV2c — no longer passed through; the save's
  // own copy (a server-side copy in a memory bucket — no fetch: the golden's fetch throws), its poster object copied too
  {
    const ownPost = memItem(P, { type: "carousel", media: [pic(0), pic(1, { kind: "video", url: mine("trending/instagram/P/1.mp4"), poster_url: mine("trending/instagram/P/1.mp4.poster.jpg"), content_type: "video/mp4" })] });
    const objs = new Map<string, { etag: string; type: string }>([["trending/instagram/P/1.mp4", { etag: "e-v1", type: "video/mp4" }], ["trending/instagram/P/1.mp4.poster.jpg", { etag: "e-p1", type: "image/jpeg" }]]);
    const bucket: import("@/lib/saved/store").SavedBucket = {
      head: async (k) => (objs.has(k) ? { etag: objs.get(k)!.etag, size: 1, lastModified: 1, contentType: objs.get(k)!.type } : null),
      copy: async (from, to, o) => (objs.set(to, { etag: objs.get(from)!.etag, type: o.contentType }), { url: mine(to) }),
    };
    const f = await S.copySavedPicture(U, ownPost, 1, bucket);
    check("(s) copySavedPicture (repinned by SV2c): a picture the store already copied (trending/…) gets the save's OWN copy — its key under uploads/{user}/trending/, its type, its poster copied beside it, src = the address copied from", [
      /^uploads\/11111111-1111-4111-8111-111111111111\/trending\/profile_instagram_POSTS2\/1-[0-9a-f]{10}\.mp4$/.test(f.key ?? ""), f.url === mine(f.key ?? ""), f.poster_url === mine(`${f.key}.poster.jpg`), f.content_type, f.src,
    ], [true, true, true, "video/mp4", mine("trending/instagram/P/1.mp4")]);
  }

  // the wiring: the pin after the answer, the migration file
  const store = readFileSync("src/lib/saved/store.ts", "utf8");
  const sql = readFileSync("supabase/2026-12-05-saved-picture-file.sql", "utf8");
  check("(s) the wiring: dbSaved.pin runs after the answer (soon → next/server after()); saveItems pins the new picture pointers only; the migration is idempotent, APPLIED, the one nullable jsonb column", [
    /soon\(\(\) => pinPictures\(/.test(store), /const pins = fresh\.filter\(\(t\) => t\.index >= 0/.test(store),
    sql.startsWith("-- FOR DANIEL TO REVIEW AND RUN"), /^-- APPLIED 2026-12-05 /m.test(sql), /alter table public\.saved_items add column if not exists file jsonb;/.test(sql), !/not null/i.test(sql.split("\n").filter((l) => !l.startsWith("--")).join("\n")),
  ], [true, true, true, true, true, true]);
}

// ── (t) SV2b (2026-12-05; docs/changes/2026-12-05-sv2-saved-picture-file.md): the screens read a picture's own file —
//    pinnedOf / pinnedByPicture, the lightbox item, the Studio's drop and its bring-over, the set's zip, the wiring of
//    SavedPage / SourcePane / the zip route, the backfill script ──
{
  const { readFileSync } = await import("node:fs");
  const { storageBase } = await import("@/lib/brand");
  const PN = await import("@/lib/saved/pinned");
  const TM = await import("@/components/trending/trendingModel");
  const SM = await import("@/components/studio/play/source/trending/model");
  const BO = await import("@/lib/trending/bringOver");
  const EE = await import("@/lib/exportEntries");
  const OWN = storageBase();
  const mine = (path: string) => `${OWN}/${path}`;
  const P = "profile:instagram:POSTS3";
  const pic = (n: number) => ({ kind: "image" as const, url: `https://cdn.agency.example/q/${n}.jpg?sig=S${n}`, poster_url: null, width: 1080, height: 1350, duration_seconds: null, bytes: 100 + n, content_type: "image/jpeg" });
  const post = memItem(P, { type: "carousel", media: [pic(0), pic(1), pic(2)] });
  const pinJpg = { url: mine("uploads/u/trending/P/2-aa.jpg"), poster_url: null, kind: "image" as const };
  const pinMp4 = { url: mine("uploads/u/trending/P/2-bb.mp4"), poster_url: mine("uploads/u/trending/P/2-bb.mp4.poster.jpg"), kind: "video" as const };

  check("(t) pinnedOf: a picture entry's own file (own storage); a whole post, no file, a foreign file → null", [
    PN.pinnedOf({ slide: 1, file: pinJpg }), PN.pinnedOf({ slide: null, file: pinJpg }), PN.pinnedOf({ slide: 1 }), PN.pinnedOf({ slide: 1, file: null }),
    PN.pinnedOf({ slide: 1, file: { url: "https://evil.example/x.jpg", poster_url: null, kind: "image" } }), PN.pinnedOf({ slide: 1, file: { url: mine("raw.mp4"), content_type: "video/mp4" } }),
  ], [pinJpg, null, null, null, null, { url: mine("raw.mp4"), poster_url: null, kind: "video" }]);
  check("(t) pinnedByPicture: by address (1-based), the newest pointer's file; whole posts, rows without a file, foreign files left out", [
    ...PN.pinnedByPicture([
      { item_id: P, media_index: 1, file: { url: mine("old.jpg") }, created_at: "2026-11-01T00:00:00Z" },
      { item_id: P, media_index: 1, file: { url: mine("new.jpg") }, created_at: "2026-12-01T00:00:00Z" },
      { item_id: P, media_index: 2, file: null, created_at: "2026-12-01T00:00:00Z" },
      { item_id: P, media_index: -1, file: { url: mine("whole.jpg") }, created_at: "2026-12-01T00:00:00Z" },
      { item_id: P, media_index: 0, file: { url: "https://evil.example/x.jpg" }, created_at: "2026-12-01T00:00:00Z" },
      { item_id: "R", media_index: 0, file: { url: mine("r.mp4"), content_type: "video/mp4" }, created_at: null },
    ]).entries(),
  ], [[`${P}#2`, { url: mine("new.jpg"), poster_url: null, kind: "image" }], ["R#1", { url: mine("r.mp4"), poster_url: null, kind: "video" }]]);

  // the lightbox item
  const [row] = TM.reelRowsOf([post], [], [], []);
  const plain = TM.lbItemsOfEntry(row, 1);
  check("(t) the lightbox without a file: exactly as before (a null file = the 3-argument call)", [TM.lbItemsOfEntry(row, 1, undefined, null), TM.lbItemsOfEntry(row, null, undefined, pinJpg)], [plain, TM.lbItemsOfEntry(row, null)]);
  const [withPin] = TM.lbItemsOfEntry(row, 1, undefined, pinJpg);
  check("(t) the lightbox with a pinned picture: its file on the stage / thumb / Download, the same key, id, Info and `post` (its picture)", [
    withPin.url, withPin.thumb, withPin.video, withPin.key, withPin.id, withPin.post, withPin.info, withPin.file, "poster" in withPin,
  ], [pinJpg.url, pinJpg.url, false, plain[0].key, plain[0].id, { id: P, index: 1, of: 3 }, plain[0].info, { type: "JPG", bytes: 101 }, false]);
  const short = memItem(P, { type: "carousel", media: [pic(0)] });
  const [shortRow] = TM.reelRowsOf([short], [], [], []);
  const [lost] = TM.lbItemsOfEntry(shortRow, 2, undefined, pinMp4);
  check("(t) … the post shortened (media[2] gone): still the file — a video with its own still, `post.index` the picture saved (not 0), no size borrowed from another picture", [
    lost.url, lost.video, lost.poster, lost.post, lost.key, lost.file, lost.seconds,
  ], [pinMp4.url, true, pinMp4.poster_url, { id: P, index: 2, of: 1 }, `pic:${P}#3`, { type: "MP4", bytes: null }, 0]);

  // the Studio's Saved source: the drop
  const old = (e: { item: typeof post; slide: number | null }) => {
    const t = SM.dropOfItem(e.item, e.slide ?? 0);
    return t && e.slide !== null ? { ...t, slides: e.item.media.length } : t;
  };
  check("(t) dropOfEntry without a file = the Saved source's old drop (a picture: the post's slide count; a whole post; a lost picture → null)", [
    SM.dropOfEntry({ item: post, slide: 1 }), SM.dropOfEntry({ item: post, slide: null }), SM.dropOfEntry({ item: short, slide: 2 }), SM.dropOfEntry({ item: post, slide: null, file: pinJpg }),
  ], [old({ item: post, slide: 1 }), old({ item: post, slide: null }), null, old({ item: post, slide: null })]);
  check("(t) dropOfEntry with a pinned file: the file (kept when the post lost the picture), its kind, the slide saved, the post's count", [
    SM.dropOfEntry({ item: short, slide: 2, file: pinMp4 }), SM.dropOfEntry({ item: post, slide: 1, file: pinJpg })?.file,
  ], [
    { id: P, slide: 2, kind: "video", handle: "lena.moves", poster: pinMp4.poster_url, seconds: null, slides: 1, file: { url: pinMp4.url, kind: "video", poster: pinMp4.poster_url } },
    { url: pinJpg.url, kind: "image", poster: null },
  ]);
  // the bring-over: a pinned file is brought as it is (no call — the golden's fetch throws); the positional copy is its own entry
  const dropPin = SM.dropOfEntry({ item: post, slide: 1, file: pinJpg })!;
  const got = await BO.bringTrending(dropPin);
  const positional = await BO.bringTrending(SM.dropOfEntry({ item: post, slide: 1 })!).then(() => "no call", (e: unknown) => (e instanceof Error && /the golden tried the network: \/api\/trending\/copy/.test(e.message) ? "the copy call" : String(e)));
  const foreign = await BO.bringTrending({ ...dropPin, id: "X", file: { url: "https://evil.example/x.jpg", kind: "image", poster: null } }).then(() => "no call", (e: unknown) => (e instanceof Error && /the golden tried the network/.test(e.message) ? "the copy call" : String(e)));
  check("(t) bringTrending: a pinned picture → its file, no call (origin = the picture saved); the same slide without a file → the positional copy (another cache entry); a foreign `file` never trusted", [got.url, got.kind, got.origin, positional, foreign], [pinJpg.url, "image", { id: P, n: 1 }, "the copy call", "the copy call"]);

  // the set's zip
  const ownPost = memItem(P, { type: "carousel", media: [{ ...pic(0), url: mine("trending/instagram/P/0.jpg") }, { ...pic(1), url: mine("trending/instagram/P/1.jpg") }] });
  const items = new Map([[P, ownPost]]);
  const wants = [{ id: P, output: 2 }, { id: P, output: 3 }, { id: P, output: null }];
  const before = EE.savedEntries(wants, items);
  const after = EE.savedEntries(wants, items, new Map([[`${P}#2`, { url: mine("pin2.jpg"), kind: "image" as const }], [`${P}#3`, { url: mine("pin3.mp4"), kind: "video" as const }]]));
  check("(t) the set's zip (savedEntries): a picture asked alone with its own file → THAT file (even past the post's end); the whole post by position; no map = as before", [
    after.entries.map((e) => [e.url, e.output, e.kind]), after.skipped, EE.savedEntries(wants, items, new Map()), EE.savedEntries([{ id: P, output: 2 }], items, new Map([[`${P}#2`, { url: "https://evil.example/x.jpg", kind: "image" as const }]])).entries.map((e) => e.url),
  ], [[[mine("pin2.jpg"), 2, "image"], [mine("pin3.mp4"), 3, "video"], [mine("trending/instagram/P/0.jpg"), 1, "image"], [mine("trending/instagram/P/1.jpg"), 2, "image"]], [], before, [mine("trending/instagram/P/1.jpg")]]);

  // the wiring
  const page = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  // SL2 REPIN: the Studio's Saved source lives in source/saved/SavedSource.tsx (the Saved page embedded)
  const pane = readFileSync("src/components/studio/play/source/saved/SavedSource.tsx", "utf8");
  // CX1 REPIN (2026-12-17): the bar item of a Saved entry moved next to dropOfEntry (trending/model.ts barOfEntry — the
  // content menu shares it), the pane imports it
  const paneBar = readFileSync("src/components/studio/play/source/trending/model.ts", "utf8");
  const zip = readFileSync("src/app/api/export/zip/route.ts", "utf8");
  check("(t) SavedPage: the row carries the file; Select, the tiles, the lightbox and Compare read entryMedia; Download takes the pinned file as is (before any copy call) from the tile and both lightboxes", [
    /slide: e\.slide, file: e\.file \?\? null \}/.test(page), /if \(slide !== null\) return !!entryMedia\(\{ item: r\.item, slide, file \}\)\?\.url;/.test(page),
    /const lbItems = shown\.filter\(\(r\) => entryMedia\(r\)\?\.url\)/.test(page), /selected\.has\(r\.item\.id\) && entryMedia\(r\)\?\.url/.test(page),
    /if \(pinned\) return void \(await downloadUrl\(pinned\)\);\s*const res = await fetch\("\/api\/trending\/copy"/.test(page),
    /void download\(r\?\.post \?\? id, r\?\.slide \?\? 0, r \? \(pinnedOf\(r\)\?\.url \?\? null\) : null\);/.test(page), (page.match(/pinnedUrlOfLb\(it\)/g) ?? []).length,
    /r\.item\.media\[r\.slide \?\? 0\]/.test(page),
  ], [true, true, true, true, true, true, 2, false]);
  check("(t) the Studio's Saved source: the drop and the still through dropOfEntry / entryMedia (no positional read left); the zip route reads the pinned files behind both probes", [
    /const t = dropOfEntry\(e\);/.test(paneBar) && /import \{ barOfEntry, barOfOutput \} from "\.\.\/trending\/model";/.test(pane) && /const m = entryMedia\(e\);/.test(pane), /e\.item\.media\[e\.slide \?\? 0\]/.test(pane + paneBar),
    /if \(!\(await savedPicturesReady\(admin\)\) \|\| !\(await savedFileReady\(admin\)\)\) return new Map\(\);/.test(zip), /return savedEntries\(body\.wants, items, await pinnedFiles\(admin, userId, body\.wants\)\);/.test(zip),
  ], [true, false, true, true]);
  const bf = readFileSync("scripts/saved-pin-backfill.mts", "utf8");
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { scripts: Record<string, string> };
  check("(t) the backfill: an npm script; dry-run unless --apply; the column missing → one line, exit 0; pinPictures + copySavedPicture (no second copier); only pointers whose file is null; the honest limit said", [
    pkg.scripts["saved:pin-backfill"], /const apply = args\.includes\("--apply"\);/.test(bf), /if \(!apply\) \{[\s\S]*?continue;\s*\}/.test(bf),
    /saved_items\.file is not there yet[^\n]*\);\s*return;/.test(bf), /S\.pinPictures\(counted, userId, pins, copy\)/.test(bf), /S\.copySavedPicture\(u, item, index\)/.test(bf), /copyMany|putObject|PutObjectCommand|\/api\/trending\/copy/.test(bf.split("\n").filter((l) => !l.startsWith("//")).join("\n")),
    /\.gte\("media_index", 0\)\.is\("file", null\)/.test(bf), /pins the picture that sits at that position TODAY/.test(bf),
  ], ["tsx scripts/saved-pin-backfill.mts", true, true, true, true, true, false, true, true]);
}

// ── (u) SV2c (2026-12-05; docs/changes/2026-12-05-sv2-saved-picture-file.md "SV2c"): a pinned picture is the save's OWN
//    copy — a source under a shared namespace (trends/…, trending/…) is copied (server-side) to the user's pin key named
//    by its address + ETag, never passed through; the user's own pin passes through; nothing is written under trends/;
//    the backfill's --repin-shared replaces only shared-namespace files ──
{
  const { readFileSync } = await import("node:fs");
  const { storageBase } = await import("@/lib/brand");
  const mine = (path: string) => `${storageBase()}/${path}`;
  const seg = (x: string) => x.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80) || "x";
  const P = "profile:instagram:SC3";
  const AG = "trends/profiles/instagram_handle/posts/SC_3.jpg";
  const pic = (url: string, o: Partial<import("@/lib/trending/types").TrendingMedia> = {}) => ({ kind: "image" as const, url, poster_url: null, width: 1080, height: 1350, duration_seconds: null, bytes: null, content_type: "image/jpeg", ...o });
  // a memory bucket: every HEAD and every write recorded
  const memBucket = (seed: [string, string][]) => {
    const objs = new Map<string, { etag: string | null; type: string }>(seed.map(([k, etag]) => [k, { etag, type: k.endsWith(".mp4") ? "video/mp4" : "image/jpeg" }]));
    const writes: { from: string; to: string; ifMatch: string | null }[] = [];
    const heads: string[] = [];
    const bucket: import("@/lib/saved/store").SavedBucket = {
      head: async (k) => (heads.push(k), objs.has(k) ? { etag: objs.get(k)!.etag, size: 10, lastModified: 1700000000000, contentType: objs.get(k)!.type } : null),
      copy: async (from, to, o) => {
        if (!objs.has(from)) throw new Error("NoSuchKey");
        writes.push({ from, to, ifMatch: o.ifMatch ?? null });
        objs.set(to, { etag: objs.get(from)!.etag, type: o.contentType });
        return { url: mine(to) };
      },
    };
    return { objs, writes, heads, bucket };
  };

  // the pure key: the version is part of the hash
  const kA = S.savedPictureKey(seg, U, P, 2, mine(AG), "jpg", "etag-A");
  check("(u) the pin key of a stored source: the address + its version (ETag) — the same version = the same key; another ETag = another key; no version = today's remote key; storedVersionOf: the ETag, else size-lastModified, else null", [
    kA === S.savedPictureKey(seg, U, P, 2, mine(AG), "jpg", "etag-A"), kA === S.savedPictureKey(seg, U, P, 2, mine(AG), "jpg", "etag-B"), kA === S.savedPictureKey(seg, U, P, 2, mine(AG), "jpg"),
    /^uploads\/11111111-1111-4111-8111-111111111111\/trending\/profile_instagram_SC3\/2-[0-9a-f]{10}\.jpg$/.test(kA),
    S.storedVersionOf({ etag: "abc", size: 1, lastModified: 2 }), S.storedVersionOf({ etag: null, size: 10, lastModified: 5 }), S.storedVersionOf({ etag: null, size: null, lastModified: 5 }),
  ], [true, false, false, true, "abc", "10-5", null]);
  check("(u) the namespaces: trends/ and trending/ are shared (a file pinned there = shared); the user's own pin key is recognised, another user's or a positional key is not", [
    S.isSharedStorageKey(AG), S.isSharedStorageKey("trending/instagram/P/1.jpg"), S.isSharedStorageKey("uploads/u/trending/P/1-ab.jpg"),
    S.isSharedSavedFile({ url: mine(AG) }), S.isSharedSavedFile({ url: mine("uploads/x/y.jpg"), key: "trending/a/b/1.jpg" }), S.isSharedSavedFile({ url: mine(kA), key: kA }),
    S.isOwnPinKey(seg, U, kA), S.isOwnPinKey(seg, "22222222-2222-4222-8222-222222222222", kA), S.isOwnPinKey(seg, U, `uploads/${U}/trending/${seg(P)}/2.jpg`),
    S.ownStorageKeyOf(`${mine(AG)}?x=1`), S.ownStorageKeyOf("https://evil.example/trends/a.jpg"),
  ], [true, true, false, true, true, false, true, false, false, AG, null]);

  // the agency's positional file → the save's own copy (server-side, pinned to the ETag); again → reused; ETag changed → another key
  {
    const b = memBucket([[AG, "etag-A"]]);
    const post = memItem(P, { type: "carousel", media: [pic("https://cdn.agency.example/0.jpg"), pic("https://cdn.agency.example/1.jpg"), pic(mine(AG))] });
    const f1 = await S.copySavedPicture(U, post, 2, b.bucket);
    const f2 = await S.copySavedPicture(U, post, 2, b.bucket);
    b.objs.set(AG, { etag: "etag-B", type: "image/jpeg" }); // the agency re-wrote its positional key with another picture
    const f3 = await S.copySavedPicture(U, post, 2, b.bucket);
    check("(u) a picture on the agency's trends/ key: NOT passed through — copied to the user's pin key (address + ETag), the copy pinned to that ETag; file = { own url, key, type, src = the address copied from }", [
      f1, b.writes[0],
    ], [
      { url: mine(kA), key: kA, content_type: "image/jpeg", src: mine(AG) },
      { from: AG, to: kA, ifMatch: "etag-A" },
    ]);
    check("(u) the same picture again: HEAD-and-reuse (no second copy); the agency's key re-written (another ETag) → another key, a new copy; nothing EVER written under trends/ or trending/", [
      f2.key === kA, b.writes.length, f3.key !== kA, f3.key === S.savedPictureKey(seg, U, P, 2, mine(AG), "jpg", "etag-B"), b.writes.every((w) => w.to.startsWith(`uploads/${U}/trending/`) && !S.isSharedStorageKey(w.to)),
    ], [true, 2, true, true, true]);
  }
  // a video: its poster object copied beside the copy; no poster object → no poster_url (no ffmpeg in the pin)
  {
    const V = "trends/profiles/instagram_handle/posts/SC_1.mp4";
    const W = "trends/media/clip.mp4";
    const b = memBucket([[V, "ev"], [`${V}.poster.jpg`, "ep"], [W, "ew"]]);
    const post = memItem(P, { type: "carousel", media: [pic(mine(V), { kind: "video", content_type: "video/mp4" }), pic(mine(W), { kind: "video", content_type: "video/mp4", poster_url: null })] });
    const v = await S.copySavedPicture(U, post, 0, b.bucket);
    const w = await S.copySavedPicture(U, post, 1, b.bucket);
    check("(u) a video on trends/: the copy + its poster object copied to <key>.poster.jpg (poster_url there); a video whose poster object is missing → no poster_url; never a poster under trends/", [
      v.poster_url === mine(`${v.key}.poster.jpg`), b.writes.map((x) => x.to).includes(`${v.key}.poster.jpg`), "poster_url" in w, w.content_type, b.writes.length, b.writes.every((x) => !S.isSharedStorageKey(x.to)),
    ], [true, true, false, "video/mp4", 3, true]);
  }
  // the user's own pin passes through (no HEAD, no copy); a shared file gone → the pin fails (pinPictures leaves file null)
  {
    const b = memBucket([]);
    const pinned = mine(kA);
    const post = memItem(P, { type: "carousel", media: [pic(pinned), pic(mine("trending/instagram/X/1.jpg"))] });
    const own = await S.copySavedPicture(U, post, 0, b.bucket);
    const ownHeads = b.heads.length;
    const gone = await S.copySavedPicture(U, post, 1, b.bucket).then(() => "copied", (e: Error) => e.message);
    const otherUsers = await S.copySavedPicture("22222222-2222-4222-8222-222222222222", post, 0, b.bucket).then(() => "copied", (e: Error) => e.message);
    check("(u) the user's OWN pin passes through as it is (no HEAD, no write); a shared file no longer there → an error (no write); another user's pin key is not theirs → copied (here: gone)", [
      own, ownHeads === 0 ? "no head" : "headed own", gone, b.writes.length, otherUsers,
    ], [{ url: pinned, key: kA, content_type: "image/jpeg" }, "no head", "picture 2: its file is no longer on our storage", 0, "picture 1: its file is no longer on our storage"]);
  }
  // --repin-shared: replaces only a shared-namespace file, only where the row still holds it; setFile still never replaces
  {
    const db = new MemSaved();
    db.store.set(P, memItem(P, { type: "carousel", media: [pic(mine(AG))] }));
    const A = await S.createFolder(db, U, "sv2c", null);
    db.saveRows.push(
      { id: "r1", user_id: U, folder_id: A.id, item_id: P, generation_id: null, media_index: 2, character_id: null, note: null, sort: 0, created_at: "2026-12-05T09:00:00Z", file: { url: mine(AG), key: AG, content_type: "image/jpeg" } },
      { id: "r2", user_id: U, folder_id: A.id, item_id: P, generation_id: null, media_index: 0, character_id: null, note: null, sort: 0, created_at: "2026-12-05T09:00:00Z", file: { url: mine(kA), key: kA, content_type: "image/jpeg" } },
    );
    const b = memBucket([[AG, "etag-A"]]);
    const r1 = db.saveRows.find((x) => x.id === "r1")!;
    const r2 = db.saveRows.find((x) => x.id === "r2")!;
    const n1 = await S.repinSharedFile(db, U, { id: "r1", item_id: P, media_index: 2, file: r1.file! }, b.bucket);
    const n2 = await S.repinSharedFile(db, U, { id: "r2", item_id: P, media_index: 0, file: r2.file! }, b.bucket);
    const stale = await db.replaceSharedFile(U, "r1", { url: mine(AG) }, { url: mine("uploads/u/trending/P/9-x.jpg") });
    const toShared = await db.replaceSharedFile(U, "r2", { url: mine(kA) }, { url: mine("trends/x/y/z.jpg") });
    const setOver = await db.setFile(U, { id: "r1" }, { url: mine("uploads/u/trending/P/8-y.jpg") });
    check("(u) --repin-shared (repinSharedFile → replaceSharedFile): a shared-namespace file → the own copy, file REPLACED; an own file untouched; a row no longer holding that file, a shared target, and setFile over a file → nothing", [
      n1, r1.file, n2, r2.file?.key, stale, toShared, setOver, b.writes.map((w) => w.to),
    ], [1, { url: mine(kA), key: kA, content_type: "image/jpeg", src: mine(AG) }, 0, kA, 0, 0, 0, [kA]]);
  }
  // the wiring
  const bf = readFileSync("scripts/saved-pin-backfill.mts", "utf8");
  const store = readFileSync("src/lib/saved/store.ts", "utf8");
  const r2 = readFileSync("src/lib/r2.ts", "utf8");
  check("(u) the wiring: the backfill's --repin-shared (dry-run unless --apply; repinSharedFile; only isSharedSavedFile rows); copySavedPicture sends an own-storage source to copyStoredPicture; r2.ts copies server-side with CopySourceIfMatch; nothing in the store deletes", [
    /const repinShared = args\.includes\("--repin-shared"\);/.test(bf), /if \(repinShared\) return repin\(admin, S\);/.test(bf), /S\.repinSharedFile\(db, userId, r\)/.test(bf), /S\.isSharedSavedFile\(file\)/.test(bf), /if \(!apply\) \{\s*console\.log\(`\$\{short\(userId\)\}  on a shared object/.test(bf),
    /if \(isOwnStorageUrl\(m\.url\)\) return copyStoredPicture\(userId, item\.id, index, m, bucket\);/.test(store), /new CopyObjectCommand\(\{[\s\S]*?CopySourceIfMatch/.test(r2), /DeleteObject|deleteKeys/.test(store),
  ], [true, true, true, true, true, true, true, false]);
}

// ── (v) SV3a (2026-12-05 — docs/changes/2026-12-05-sv3-saved-minor-fixes.md): A4 a loop of folders, A6 a move onto a
//    duplicate, A8 a deleted character's folder ──────────────────────────────────────────────────────────────────────
{
  // A4: two moves at the same time — the second one read the folders before the first one landed
  const staleOnce = (db: InstanceType<typeof MemSaved>, snap: import("@/lib/saved/model").SavedFolderRow[]) => {
    let first = true;
    return new Proxy(db, {
      get(t, k) {
        if (k === "folders") return async (u: string) => (first ? ((first = false), snap) : t.folders(u));
        const v = Reflect.get(t, k);
        return typeof v === "function" ? v.bind(t) : v;
      },
    });
  };
  const db = new MemSaved();
  const A = await S.createFolder(db, U, "A", null);
  const B = await S.createFolder(db, U, "B", null);
  const snap = await db.folders(U);
  const first = await S.moveFolder(db, U, A.id, B.id);
  const second = await refused(S.moveFolder(staleOnce(db, snap), U, B.id, A.id));
  const t = await S.tree(db, U);
  check("(v) A4 two moves at the same time (A into B, B into A read before): the first lands, the second closes a loop → undone and refused (409); the tree keeps both", [
    first.path, second, M.flatTree(t.folders).map((n) => `${n.level}:${n.path}`), M.loopsAbove(await db.folders(U), A.id),
  ], ["B / A", [409, M.SAVED_ERR.moveLoop], ["1:B", "2:B / A"], false]);
  // a loop already in the rows (written before this fix): every folder still drawn, nothing loops forever; a move to the top repairs it
  const fr = (id: string, parent: string | null, name: string): import("@/lib/saved/model").SavedFolderRow => ({ id, parent_id: parent, name, sort: 0, created_at: "" });
  const loopRows = [fr("t", null, "Top"), fr("x", "y", "X"), fr("y", "x", "Y"), fr("z", "x", "Z")];
  const drawn = M.flatTree(M.buildTree(loopRows, [{ folder_id: "z", item_id: "r1" }]));
  check("(v) A4 a loop already there: every folder drawn once (the loop from its first folder, at the top; its parent_id null), counts and paths end", [
    drawn.map((n) => `${n.level}:${n.path}:${n.total}`), drawn.find((n) => n.id === "x")?.parent_id, M.pathOf(loopRows, "z"), M.loopsAbove(loopRows, "z"), M.loopsAbove(loopRows, "t"),
  ], [["1:Top:0", "1:X:1", "2:X / Y:0", "2:X / Z:1"], null, "Y / X / Z", true, false]);
  // SL3 (Bartolic 12-16) put a folder named "Generations" first among its siblings; SL7 (12-21: no Generations folder) took
  // that away — a folder of that name is any folder: siblings by sort → name, the top level keeps the models first
  const gr = (id: string, parent: string | null, name: string, sort = 0, character_id: string | null = null) => ({ ...fr(id, parent, name), sort, character_id });
  const genRows = [gr("p", null, "Picks"), gr("g0", null, "Generations"), gr("a", null, "Aria", 0, "c1"), gr("a1", "a", "bikini"), gr("a2", "a", "real uni girl", 1), gr("a3", "a", "Generations", 9), gr("a4", "a", "Archive", 0),
    gr("p1", "p", "best"), gr("p2", "p", "generations"), gr("a21", "a2", "Generations"), gr("a22", "a2", "cut")];
  check("(v) SL7 REPIN: no folder leads its siblings — a 'Generations' folder is ordered by sort → name like any other; the top keeps models first", [
    M.flatTree(M.buildTree(genRows, [])).map((n) => n.path),
  ], [["Aria", "Aria / Archive", "Aria / bikini", "Aria / real uni girl", "Aria / real uni girl / cut", "Aria / real uni girl / Generations", "Aria / Generations", "Generations", "Picks", "Picks / best", "Picks / generations"]]);
  const m2 = new MemSaved();
  const X = await S.createFolder(m2, U, "X", null);
  const Y = await S.createFolder(m2, U, "Y", X.id);
  m2.folderRows.find((f) => f.id === X.id)!.parent_id = Y.id;
  const hidden = (await S.tree(m2, U)).folders.map((n) => n.name);
  await S.moveFolder(m2, U, X.id, null);
  check("(v) A4 the store's tree shows a looped pair; moving one to the top repairs it", [hidden, M.flatTree((await S.tree(m2, U)).folders).map((n) => n.path)], [["X"], ["X", "X / Y"]]);
}
{
  // A6: a move into a folder that already holds the same save — kept once there, the answer says how many; a file never lost
  const P = "p-sv3";
  const db = new MemSaved();
  db.store.set(P, memItem(P, { type: "carousel", media: [memItem(P).media[0], memItem(P).media[0]] }));
  const A = await S.createFolder(db, U, "from", null);
  const B = await S.createFolder(db, U, "to", null);
  const { storageBase } = await import("@/lib/brand");
  const f = (k: string) => ({ url: `${storageBase()}/uploads/u/trending/${P}/${k}.jpg`, content_type: "image/jpeg" });
  const fileA = f("a");
  const fileB = f("b");
  const at = "2026-12-05T09:00:00Z";
  db.saveRows.push(
    // picture 1: the leaving pointer has the file, the one in `to` none; picture 2: the one in `to` has it, the leaving one none
    { id: "s1", user_id: U, folder_id: A.id, item_id: P, generation_id: null, media_index: 0, character_id: null, note: null, sort: 0, created_at: at, file: fileA },
    { id: "s2", user_id: U, folder_id: B.id, item_id: P, generation_id: null, media_index: 0, character_id: null, note: null, sort: 0, created_at: at, file: null },
    { id: "s3", user_id: U, folder_id: A.id, item_id: P, generation_id: null, media_index: 1, character_id: null, note: null, sort: 0, created_at: at, file: null },
    { id: "s4", user_id: U, folder_id: B.id, item_id: P, generation_id: null, media_index: 1, character_id: null, note: null, sort: 0, created_at: at, file: fileB },
    { id: "s5", user_id: U, folder_id: A.id, item_id: P, generation_id: null, media_index: -1, character_id: null, note: null, sort: 0, created_at: at, file: null },
  );
  const mv = await S.moveItems(db, U, A.id, B.id, [`${P}#1`, `${P}#2`, P]);
  const inB = db.saveRows.filter((x) => x.folder_id === B.id).map((x) => [x.media_index, x.file?.url ?? null]).sort((a, b) => Number(a[0]) - Number(b[0]));
  check("(v) A6 moveItems onto duplicates: one pointer per (folder, item) kept; `already` counts them; each picture kept WITH its file (whichever pointer had it); nothing left in `from`", [
    mv.moved, mv.already, inB, db.saveRows.filter((x) => x.folder_id === A.id).length,
  ], [1, 2, [[-1, null], [0, fileA.url], [1, fileB.url]], 0]);
  check("(v) A6 the toast says it: moveDetailOf → the already-there words (then the ones not in view); none → no detail", [V.moveDetailOf(2, 1), V.moveDetailOf(1), V.moveDetailOf(0), V.moveDetailOf(0, 3)], [
    "2 were already there — kept once. 1 no longer here — left as they were.", "1 was already there — kept once.", undefined, "3 no longer here — left as they were.",
  ]);
  const { readFileSync } = await import("node:fs");
  const picker = readFileSync("src/components/saved/SavePicker.tsx", "utf8");
  const page = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  check("(v) A6 the wiring: the picker's move answers `already`; the page's two move toasts carry moveDetailOf", [
    /const r = await moveSavedGroups\(mode\.groups, to\);/.test(picker), /onDone\(\{ folder: r\.folder \?\? \{ id: to, path: pathOf\(to\) \}, n: r\.moved \+ r\.already, already: r\.already, back: r\.back \}\)/.test(picker),
    // SD1 REPIN (2026-12-14): one moveToast for both, over the one write (useSaved moveSavedGroups)
    (page.match(/moveDetailOf\(/g) ?? []).length, (page.match(/ moveToast\(/g) ?? []).length,
  ], [true, true, 1, 2]);
}
{
  // A8: a deleted character's folder — her saves stay; it is drawn and moved as a plain folder; a save for her is refused
  const MIA = "aaaaaaaa-0000-4000-8000-0000000000a8";
  const R = "r-sv3-mia";
  const db = new MemSaved();
  db.store.set(R, memItem(R));
  db.characters.set(MIA, U);
  db.charNames.set(MIA, "Mia");
  const her = await S.characterFolder(db, U, { id: MIA, name: "Mia" });
  const sub = await S.createFolder(db, U, "walks", her.id);
  await S.saveItems(db, U, sub.id, [R], MIA);
  const other = await S.createFolder(db, U, "Archive", null);
  const shown = (await S.tree(db, U)).folders.find((n) => n.id === her.id)?.character_id;
  const whileThere = await refused(S.moveFolder(db, U, her.id, other.id));
  db.characters.delete(MIA);
  db.charNames.delete(MIA);
  const t1 = await S.tree(db, U);
  const gone = t1.folders.find((n) => n.id === her.id);
  check("(v) A8 she is deleted: her folder and its saves stay (nothing touched); the tree draws it as a plain folder (no character)", [
    shown, gone?.character_id, gone?.total, db.saveRows.filter((x) => x.item_id === R).length, (await db.folders(U)).find((x) => x.id === her.id)?.character_id,
  ], [MIA, null, 1, 1, MIA]);
  const back = M.buildTree(await db.folders(U), [], new Set([MIA])).find((n) => n.id === her.id)?.character_id;
  const mv = await S.moveFolder(db, U, her.id, other.id);
  const row = (await db.folders(U)).find((x) => x.id === her.id)!;
  check("(v) A8 restored (still at the top) she gets it back; once she is gone it moves under another as any folder (refused while she was there), its link cleared with the move", [
    back, whileThere, mv.path, row.parent_id === other.id, row.character_id ?? null, (await db.folders(U)).find((x) => x.id === sub.id)?.parent_id === her.id,
  ], [MIA, [400, M.SAVED_ERR.herFolderTop("Mia")], "Archive / Mia", true, null, true]);
  check("(v) A8 a later save for her (a dead id) is refused; her saves are still listed", [await refused(S.saveItems(db, U, other.id, [R], MIA)), (await S.listSaved(db, U, sub.id)).entries.map((e) => e.item.id)], [
    [400, M.SAVED_ERR.badCharacter], [R],
  ]);
}

// ── (w) SV3b (2026-12-05 — docs/changes/2026-12-05-sv3-saved-minor-fixes.md): B7 the counts say what they count, B8 an
//    edit made from the Feed is filed in its original's folder, the Feed reads the folder list fresh ──────────────────
{
  const { readFileSync } = await import("node:fs");
  // B7: a folder of 61 reels (one page = 60) and 2 saved outputs — a swap ×4 and a single picture: 5 tiles shown
  // SV4 repin: outputs count SAVES (rows) everywhere; the files they show are said beside when they differ
  check("(w) B7 → SV4 the count line: outputs in saves, their files beside once every output is read (even while reels page); outputs not all read → saves alone; nothing paging → the rows shown and their tiles", [
    V.countTextOf({ paged: true, entriesShown: 60, rowsShown: 2, tilesShown: 5, entryTotal: 61, outputTotal: 2, outputsLoaded: 2 }),
    V.countTextOf({ paged: true, entriesShown: 60, rowsShown: 60, tilesShown: 240, entryTotal: 61, outputTotal: 75, outputsLoaded: 60 }),
    V.countTextOf({ paged: true, entriesShown: 0, rowsShown: 60, tilesShown: 240, entryTotal: 0, outputTotal: 75, outputsLoaded: 60 }),
    V.countTextOf({ paged: false, entriesShown: 3, rowsShown: 2, tilesShown: 5, entryTotal: 3, outputTotal: 2, outputsLoaded: 2 }),
    V.countTextOf({ paged: true, entriesShown: 60, rowsShown: 1, tilesShown: 1, entryTotal: 61, outputTotal: 1, outputsLoaded: 1 }),
  ], ["61 reels · 2 outputs (5 files)", "61 reels · 75 outputs", "75 outputs", "3 reels · 2 outputs (5 files)", "61 reels · 1 output"]);
  check("(w) B7 the words: the meta never says outputs (saves); a count's tooltip says what it counts", [M.SAVED_COPY.meta(0, 2, 3), M.SAVED_COPY.meta(4, 1, 1), M.SAVED_COPY.meta(4, 1), M.SAVED_COPY.countTip(1), M.SAVED_COPY.countTip(1200), M.SAVED_COPY.countLine(0, 2, 5)], [
    "3 saved in 2 folders", "5 saved in 1 folder", "4 reels in 1 folder", "1 saved — an output with several pictures is one save", "1,200 saved — an output with several pictures is one save", "2 outputs (5 files)",
  ]);
  {
    // the tree's numbers: a swap ×4 saved once is ONE save in its folder and in All saved, the tooltip naming the unit
    const { createElement: h } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const TreeMod = await import("@/components/saved/SavedTree");
    const SavedTree = (typeof TreeMod.default === "function" ? TreeMod.default : (TreeMod.default as unknown as { default: typeof TreeMod.default }).default);
    const nodes = M.buildTree([{ id: "a", parent_id: null, name: "Anna", sort: 0, created_at: "" }], [{ folder_id: "a", item_id: null, generation_id: "g-swap4", media_index: -1 }]);
    const noop = async () => null;
    const html = renderToStaticMarkup(h(SavedTree, { tree: nodes, reels: 1, selected: null, open: new Set<string>(), onToggle: () => {}, onSelect: () => {}, edit: { onCreate: noop, onRename: noop, onMoveFolder: () => {}, onDelete: noop, onEmpty: noop } }));
    const tip = M.SAVED_COPY.countTip(1);
    check("(w) B7 the tree: a swap ×4 saved once counts 1 (a save) in its folder and in All saved, each badge's tooltip says so", [
      nodes[0].total, (html.match(new RegExp(`<span class="k" title="${tip}">1</span>`, "g")) ?? []).length,
    ], [1, 2]);
  }
  const page = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  check("(w) B7 the wiring: the page's count line is countTextOf over the tiles shown (outItems) and the loaded outputs", [
    page.includes("countTextOf({ paged: hasMore && !filtering && !!data, entriesShown: shown.length, rowsShown: outRowsShown, tilesShown: outItems.length,"), page.includes("SAVED_COPY.countLine(data.entry_total, data.output_total)"),
  ], [true, false]);

  // B8: the folder an edit of a Feed output is filed in — the first of the original's folders by path (its tag's first)
  const SMx = (await import("@/components/feed/useSavedMarks")) as unknown as Record<string, unknown> & { default?: Record<string, unknown> };
  const SM = (SMx.savedFolderOf ? SMx : SMx.default) as unknown as typeof import("@/components/feed/useSavedMarks");
  type Node = import("@/lib/saved/model").SavedFolderNode;
  const node = (id: string, name: string, path: string, children: Node[] = []): Node => ({ id, parent_id: null, name, sort: 0, character_id: null, level: 1, path, own: 0, total: 0, outputs: 0, children });
  const ftree = [node("f1", "Aria", "Aria", [node("f2", "Generations", "Aria / Generations")]), node("f3", "Picks", "Picks")];
  const marks = new Map([["r1", ["f3", "f2"]], ["r2", ["gone"]], ["r3", ["new"]], ["r4", []]]);
  check("(w) B8 savedFolderOf: the original's first folder by path (its saved tag's first); a folder the tree lacks left out; one just made named by `fresh`; in none → null (nothing filed)", [
    SM.savedFolderOf("r1", marks, ftree), SM.savedFolderOf("r2", marks, ftree), SM.savedFolderOf("r3", marks, ftree, new Map([["new", "Bella / Generations"]])), SM.savedFolderOf("r4", marks, ftree), SM.savedFolderOf("r5", marks, null),
  ], [{ folderId: "f2", path: "Aria / Generations" }, null, { folderId: "new", path: "Bella / Generations" }, null, null]);
  const feed = readFileSync("src/components/feed/FeedNext.tsx", "utf8");
  const lb = readFileSync("src/components/lightbox/Lightbox.tsx", "utf8");
  const lbSaved = feed.slice(feed.indexOf("const lbSaved: LbSaved = {"), feed.indexOf("// SV1: the quick Save"));
  check("(w) B8 the wiring: the Feed's lightbox names the original's folder for the edit only (editFolderOf, no inOf — no In: / Move to… / Remove rows); the lightbox's Edit target takes it after the Saved tab's inOf", [
    lbSaved.includes("editFolderOf: (row) => savedFolderOf(row, marks, tree.folders, fresh)"), lbSaved.includes("inOf"),
    lb.includes("saved?.inOf?.(rowKey.toLowerCase()) ?? saved?.editFolderOf?.(rowKey.toLowerCase()) ?? null"),
  ], [true, false, true]);

  // the Feed's folder list: read fresh on mount, as the Saved page's (freshSavedTree's de-duplication: section (p))
  const marksSrc = readFileSync("src/components/feed/useSavedMarks.ts", "utf8");
  check("(w) the Feed's folder list: the Feed and the Studio's saved tags read the tree fresh (no plain useSavedTree() left in either)", [
    feed.includes("useSavedTree({ fresh: true })"), /useSavedTree\(\)/.test(feed), marksSrc.includes("useSavedTree({ fresh: true })"), /useSavedTree\(\)/.test(marksSrc),
  ], [true, false, true, false]);
}

// ── (x) SV4 (2026-12-05 — docs/changes/2026-12-05-sv4-saved-counts.md): every count says its unit — an output is ONE
//    save (a swap ×4 = 1 output), its pictures are its FILES (4); Download counts files, the rest saves ────────────────
{
  const { readFileSync } = await import("node:fs");
  const { createElement: h } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const TrM = await import("@/lib/saved/trashModel");
  check("(x) SV4 the words: outputs in saves, files beside when they differ; the heading's number; the set bar's hover; the Trash badge's hover", [
    M.SAVED_COPY.outputsN(2), M.SAVED_COPY.outputsN(2, 5), M.SAVED_COPY.outputsN(1, 1), M.SAVED_COPY.outputsN(1, 4),
    M.SAVED_COPY.outputsHeadN(2, 5), M.SAVED_COPY.outputsHeadN(3, 3), M.SAVED_COPY.countLine(1, 1, 4), M.SAVED_COPY.countLine(3, 0, 0),
    M.SAVED_COPY.setTitle("1 reel and 1 output", 2, 5), M.SAVED_COPY.setTitle("2 reels", 2, 2), TrM.TRASH_COPY.countTip(2), M.SAVED_COPY.removed(2),
  ], [
    "2 outputs", "2 outputs (5 files)", "1 output", "1 output (4 files)",
    "2 (5 files)", "3", "1 reel · 1 output (4 files)", "3 reels",
    "1 reel and 1 output · 5 files", "2 reels", "2 in Trash — an output with several pictures is one", "2 removed",
  ]);
  // a swap ×4 (row s, tiles s0–s3) + a single picture (row p) + a failed tile (row f, not pickable); the filter shows p only
  const T = (key: string, row: string, can = true) => ({ key, row, can });
  const all = [T("s0", "s"), T("s1", "s"), T("s2", "s"), T("s3", "s"), T("p0", "p"), T("f0", "f", false)];
  const shownP = all.filter((t) => t.row === "p" || t.row === "f");
  check("(x) SV4 outSavesOf: the picked outputs in rows (n), their tiles (files), rows with no tile shown (hidden), the pickable rows shown (allN)", [
    V.outSavesOf(new Set(["s", "p"]), all, all), V.outSavesOf(new Set(["s", "p"]), all, shownP), V.outSavesOf(new Set(["f"]), all, all), V.outSavesOf(new Set(), all, all).allN,
  ], [
    { rows: ["s", "p"], n: 2, hidden: 0, allN: 2, files: 5 }, { rows: ["s", "p"], n: 2, hidden: 1, allN: 1, files: 5 }, { rows: [], n: 0, hidden: 0, allN: 2, files: 0 }, 2,
  ]);
  // Saved's tools for 1 reel + a swap ×4: 2 saves, 5 files — Download says files (its hover says why), Remove saves
  const TS = await import("@/components/trending/TrendingSelect");
  const TH = await import("@/lib/toolHints");
  const noop = () => {};
  const tools = renderToStaticMarkup(h(TS.ActionSetBar, {
    n: 2, hidden: 0, allN: 2, title: M.SAVED_COPY.setTitle("1 reel and 1 output", 2, 5), onSelectAll: noop, onClear: noop, canDo: true, onDo: noop, onDone: noop,
    tools: h(TS.ToolsSaved, { n: 2, files: 5, downloadSay: M.SAVED_COPY.downloadTip, ids: "r1", idsN: 1, onMove: noop, onDownload: noop, busy: false, onRemove: noop, removeLabel: M.SAVED_COPY.removeFromFolder, removeSay: TH.removeSayOf(false, 1, 1) }),
  }));
  const buttons = tools.match(/<button\b[^>]*>/g) ?? [];
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
  check("(x) SV4 Saved's set bar: Download 5 originals (files, its hover saying so) · Remove from folder (RS1) · the selection's hover names both · every button has a hover (title or data-tip)", [
    tools.includes('data-tip="Download 5 originals"'), tools.includes(`data-tip-say="${esc(M.SAVED_COPY.downloadTip)}"`), tools.includes('data-tip="Remove from folder"'),
    tools.includes('title="1 reel and 1 output · 5 files"'), buttons.length >= 6, buttons.every((b) => /\btitle="[^"]+"/.test(b) || /\bdata-tip="[^"]+"/.test(b)),
  ], [true, true, true, true, true, true]);
  const page = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  const trash = readFileSync("src/components/saved/TrashView.tsx", "utf8");
  // RS1 (2026-12-14 — docs/changes/2026-12-14-rs1-remove-from-saved.md): Remove in words, a bookmark with a minus, never
  // the trash; its hover says where the selected items stay
  const rmOf = (phone: boolean, n = 2) => renderToStaticMarkup(h(TS.ToolsSaved, { n, ids: "r1", idsN: 1, onMove: noop, onDownload: noop, busy: false, onRemove: noop, removeLabel: M.SAVED_COPY.removeFromSaved, removeSay: TH.removeSayOf(true, 0, n), phone }))
    .match(/<button\b(?:(?!<button)[\s\S])*data-set-remove[\s\S]*?<\/button>/)?.[0] ?? "";
  const MINUS = 'd="M6.5 3.5h11v17l-5.5-4-5.5 4z M9.5 10h5"';
  const TRASH = /M4 7h16|M4\.5 7h15/;
  check("(x) RS1 Remove from Saved, desktop and phone: the words beside a bookmark with a minus, no trash, its hover sentence; off with nothing selected", [
    ...[rmOf(false), rmOf(true)].flatMap((b) => [/class="([^"]+)"/.exec(b)?.[1], b.includes('<span class="t">Remove from Saved</span>'), b.includes(MINUS), TRASH.test(b), b.includes('data-tip-say="Takes them out of Saved. They stay in All generations."'), b.includes('aria-disabled="false"')]),
    rmOf(false, 0).includes('aria-disabled="true"'), TRASH.test(readFileSync("src/components/trending/TrendingSelect.tsx", "utf8")),
  ], ["ib tx", true, true, false, true, true, "sec tx", true, true, false, true, true, true, false]);
  check("(x) RS1 removeSayOf: one generation, a folder, reels / carousels (the Trending Hub), both", [
    TH.removeSayOf(true, 0, 1), TH.removeSayOf(false, 0, 1), TH.removeSayOf(false, 3, 0), TH.removeSayOf(true, 1, 0), TH.removeSayOf(true, 1, 2),
  ], [
    "Takes it out of Saved. It stays in All generations.", "Takes it out of this folder. It stays in All generations.", "Takes them out of this folder. They stay in the Trending Hub.",
    "Takes it out of Saved. It stays in the Trending Hub.", "Takes them out of Saved. Generations stay in All generations, reels and carousels in the Trending Hub.",
  ]);
  const trCss = readFileSync("src/components/trending/trending.css", "utf8");
  check("(x) RS1 the wiring: both bars take the view's words and the selection's sentence; narrow desktops shed the words, the phone's bar takes two lines", [
    (page.match(/<ToolsSaved [^\n]*onRemove=\{\(\) => void setRemove\(\)\} removeLabel=\{removeLabel\} removeSay=\{setRemoveSay\}/g) ?? []).length,
    page.includes("const setRemoveSay = removeSayOf(allView, bar.rows.length, outSet.n);"),
    /@media \(max-width:1319px\)\{\s*\.tr-root \.tr-pill \.ib\.tx\{width:30px;padding:0\}\s*\.tr-pill \.ib\.tx \.t\{display:none\}/.test(trCss),
    trCss.includes(".tr-abar:has(.tx){flex-wrap:wrap;"),
  ], [2, true, true, true]);
  check("(x) SV4 the wiring: the page's set counts rows (outSavesOf), Download files, the toasts' not-sent in rows; the heading says outputs then files; the Trash counts rows, downloads files", [
    page.includes("const outSet = outSavesOf(outSel, outTilesAll, outTilesShown);"), page.includes("const files = bar.rows.length + outSet.files;"),
    (page.match(/<ToolsSaved [^\n]*files=\{files\} downloadSay=\{SAVED_COPY\.downloadTip\}/g) ?? []).length, page.includes("title={SAVED_COPY.setTitle(countWordsOf(shape), total, files)}"),
    page.includes("const notSent = new Set(skipped.ids).size + new Set(skipped.outputs).size;"), page.includes("SAVED_COPY.outputsHeadN(genRows, genGrid.length)") /* SL6 REPIN: the Generated shelf's heading */, /feedSelOf/.test(page),
    trash.includes("const set = outSavesOf(sel, tiles, tiles);"), trash.includes("<SetDownloadButton n={set.files}"), trash.includes("TRASH_COPY.restore(set.n)"), /feedSelOf/.test(trash),
  ], [true, true, 2, true, true, true, false, true, true, true, false]);
}

// ── (y) OP7 (2026-12-07 — docs/changes/2026-12-07-op7-saved-reads.md): the tree and a "saved" list page read the shown
// targets in ONE call (supabase saved_shown_targets) — the same answer as every pointer + the outputs' visibility; the
// function missing → the old reads; CT-8 a move takes only the pointers still in `from` and answers the real count ─────
{
  const { MemTrash } = await import("./saved-memdb");
  const O = (n: number) => `0b000000-0000-4000-8000-00000000000${n}`;
  const mem = new MemSaved();
  const tr = new MemTrash(mem);
  mem.characters.set(ELENA, U);
  mem.charNames.set(ELENA, "Elena");
  for (let n = 1; n <= 6; n++) tr.add(U, O(n), { character_id: ELENA, created_at: `2026-10-2${n}T08:00:00.000Z` });
  tr.add(U, O(7), { archived_at: "2026-10-23T00:00:00.000Z" });
  const R = (n: number) => `profile:instagram:OP7R${n}`;
  for (let n = 1; n <= 9; n++) mem.store.set(R(n), memItem(R(n)));
  const anna = await S.createFolder(mem, U, "Anna", null);
  const sub = await S.createFolder(mem, U, "gym", anna.id);
  const deep = await S.createFolder(mem, U, "deep", sub.id);
  const other = await S.createFolder(mem, U, "other", null);
  await S.saveItems(mem, U, anna.id, [R(1), R(2), `${R(3)}#2`, R(3)]);
  await S.saveItems(mem, U, sub.id, [R(2), R(4), `${R(5)}#1`, `${R(5)}#3`]);
  await S.saveItems(mem, U, deep.id, [R(6), R(1)]);
  await S.saveItems(mem, U, other.id, [R(7), R(8), R(9), R(1)]);
  await S.saveOutputs(mem, U, anna.id, [O(1), O(2), O(3)]);
  await S.saveOutputs(mem, U, sub.id, [O(2), O(4)]);
  await S.saveOutputs(mem, U, other.id, [O(5), O(6)]);
  mem.gens.get(O(3))!.trashed_at = "2026-11-02T00:00:00.000Z"; // in Trash: its pointers stay, no folder shows it
  mem.gens.get(O(6))!.archived_at = "2026-11-02T00:00:00.000Z"; // archived: the same
  const both = async <T,>(read: () => Promise<T>): Promise<[T, T]> => {
    mem.shownFn = false;
    const a = await read();
    mem.shownFn = true;
    return [a, await read()];
  };
  const [t0, t1] = await both(() => S.tree(mem, U));
  check("(y) OP7 the tree: the same nodes, counts and totals the old way and from the shown targets", [JSON.stringify(t1) === JSON.stringify(t0), t1.reels, t1.outputs, t1.folders.length], [true, t0.reels, t0.outputs, 2]);
  const pages: [string | null, boolean, number, number][] = [[null, false, 0, 4], [null, false, 4, 4], [null, false, 8, 4], [null, false, 0, 0], [anna.id, false, 0, 3], [anna.id, true, 0, 3], [anna.id, true, 3, 3], [sub.id, true, 0, 60], [other.id, false, 0, 2], [other.id, false, 2, 2]];
  const lists = await Promise.all(pages.map(([f, rec, offset, limit]) => both(() => S.listSaved(mem, U, f, { recursive: rec, offset, limit: limit || undefined }))));
  check("(y) OP7 a \"saved\" page (All saved, a folder, with its subfolders; windows and the last one): the same entries, outputs, saves and totals", lists.map(([a, b]) => JSON.stringify(a) === JSON.stringify(b)), pages.map(() => true));
  const [, allNew] = lists[3];
  check("(y) OP7 … the outputs in Trash or archived are in no folder's count or page", [allNew.output_total, allNew.outputs.map((o) => o.row.id).sort()], [4, [O(1), O(2), O(4), O(5)]]);
  const reads: string[] = [];
  const spy = { ...Object.fromEntries(Object.getOwnPropertyNames(Object.getPrototypeOf(mem)).filter((k) => k !== "constructor").map((k) => [k, (mem as unknown as Record<string, (...a: unknown[]) => unknown>)[k].bind(mem)])), ask: () => {} } as unknown as typeof mem;
  const wrap = (k: "saves" | "ownRows" | "shownTargets") => {
    const f = spy[k].bind(spy) as (...a: unknown[]) => Promise<unknown>;
    (spy as unknown as Record<string, unknown>)[k] = (...a: unknown[]) => {
      reads.push(`${k}${k === "saves" ? (a[1] && (a[1] as { itemIds?: unknown }).itemIds ? ":page" : ":all") : ""}`);
      return f(...a);
    };
  };
  wrap("saves");
  wrap("ownRows");
  wrap("shownTargets");
  await S.tree(spy, U);
  const treeReads = reads.splice(0);
  await S.listSaved(spy, U, null, { limit: 4 });
  check("(y) OP7 what is read: the tree = the shown targets only (no pointer, no visibility read); a page = the shown targets + ITS pointers + its rows", [treeReads, reads.splice(0)], [["shownTargets"], ["shownTargets", "saves:page", "ownRows"]]);
  await S.listSaved(spy, U, null, { filters: { sort: "posted" } });
  check("(y) OP7 any other sort or a filter reads every pointer as before", reads.splice(0).includes("saves:all"), true);
  mem.shownFn = false;
  await S.tree(spy, U);
  check("(y) OP7 the function not there → the old reads (every pointer, then the visibility)", reads.splice(0), ["shownTargets", "saves:all", "ownRows"]);
  mem.shownFn = true;
  check("(y) OP7 shownTargetsOf: the function's answer read, entries of another shape dropped", S.shownTargetsOf({ f1: [["r1", null, -1, "2026-11-01T00:00:00+00:00"], [null, O(1), -1, "2026-11-02T00:00:00+00:00"], ["p1", null, 2, "2026-11-03T00:00:00+00:00"], [null, null, -1, "x"], ["r2", null, -1, 5], "junk"], f2: "junk" }), [
    { folder_id: "f1", item_id: "r1", generation_id: null, media_index: -1, created_at: "2026-11-01T00:00:00+00:00" },
    { folder_id: "f1", item_id: null, generation_id: O(1), media_index: -1, created_at: "2026-11-02T00:00:00+00:00" },
    { folder_id: "f1", item_id: "p1", generation_id: null, media_index: 2, created_at: "2026-11-03T00:00:00+00:00" },
  ]);
  // CT-8: two moves of the same saves at once — the second finds them gone from `from` and says so
  const ptr = mem.saveRows.filter((x) => x.folder_id === other.id && (x.item_id === R(7) || x.item_id === R(8))).map((x) => x.id);
  const m1 = await mem.moveSaves(U, ptr, anna.id, other.id);
  const m2 = await mem.moveSaves(U, ptr, sub.id, other.id);
  check("(y) CT-8 a move takes only the pointers still in `from`: the first moves 2, the second (same saves, another folder) 0 — they stay where the first put them", [m1, m2, mem.saveRows.filter((x) => ptr.includes(x.id)).map((x) => x.folder_id)], [2, 0, [anna.id, anna.id]]);
  const mv = await S.moveItems(mem, U, other.id, sub.id, [R(9)]);
  check("(y) CT-8 moveItems answers the count that really moved", [mv.moved, mv.already], [1, 0]);
  const src = (await import("node:fs")).readFileSync("src/lib/saved/store.ts", "utf8");
  // the function failing for any reason (a lost grant here) → the plain reads, no 500; asked again only after the pause
  {
    const calls: string[] = [];
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "in", "order", "range", "is", "gt", "limit"]) q[k] = () => q;
    (q as { then: unknown }).then = (res: (v: unknown) => void) => res({ data: [], error: null });
    const admin = {
      from: (t: string) => (calls.push(t), q),
      rpc: () => (calls.push("rpc"), Promise.resolve({ data: null, error: { code: "42501", message: "permission denied for function saved_shown_targets" } })),
    } as unknown as import("@supabase/supabase-js").SupabaseClient;
    S.resetSavedPicturesProbe();
    const warn = console.warn;
    console.warn = () => {};
    const t1 = await S.tree(S.dbSaved(admin), U).then((t) => t.folders.length, (e) => `threw ${(e as Error).message}`);
    const t2 = await S.tree(S.dbSaved(admin), U).then((t) => t.folders.length, (e) => `threw ${(e as Error).message}`);
    console.warn = warn;
    check("(y) OP7 the function failing (not only missing) → the plain reads (no error), and not asked again during the pause", [t1, t2, calls.filter((c) => c === "rpc").length, calls.includes("saved_items")], [0, 0, 1, true]);
    S.resetSavedPicturesProbe();
  }
  const route = (await import("node:fs")).readFileSync("src/app/api/saved/folders/route.ts", "utf8");
  const hook = (await import("node:fs")).readFileSync("src/components/saved/useSaved.ts", "utf8");
  check("(y) OP7 the picker's \"Already here\" asks for the holding alone (only=holding — no second tree), the route answers it before the tree", [
    /readHolding = [\s\S]{0,400}only: "holding"/.test(hook), route.indexOf('get("only") === "holding"') > 0 && route.indexOf('get("only") === "holding"') < route.indexOf("tree(db, user.id)"),
  ], [true, true]);
  check("(y) CT-8 dbSaved's move filters on folder_id = from and counts the rows it changed", /\.update\(\{ folder_id: to \}\)\.eq\("user_id", userId\)\.eq\("folder_id", from\)[^\n]*\.select\("id"\)/.test(src), true);
}

// ── (sp15) SP-W5 15 (2026-12-13): the list read's Server-Timing — measure only ──
{
  const TMm = (await import("@/lib/saved/timing").catch(() => null)) as Record<string, unknown> | null;
  const { readFileSync } = await import("node:fs");
  if (!TMm || typeof TMm.timedSavedDb !== "function") check("(sp15) lib/saved/timing.ts timedSavedDb exists", false, true);
  else {
    type Db = Parameters<typeof S.listSaved>[0];
    const timedSavedDb = TMm.timedSavedDb as (db: Db, t: Record<string, number>, now?: () => number) => Db;
    const build = async () => {
      const db = new MemSaved();
      db.characters.set(ELENA, U);
      const R1 = "profile:instagram:TT1";
      const R2 = "profile:instagram:TT2";
      db.store.set(R1, memItem(R1, { caption: "one", created_at: "2026-10-01T10:00:00.000Z" }));
      db.store.set(R2, memItem(R2, { caption: "two", created_at: "2026-10-02T10:00:00.000Z" }));
      const f = await S.createFolder(db, U, "Timing", null);
      await S.saveItems(db, U, f.id, [R1, R2], ELENA);
      return { db, f };
    };
    const a = await build();
    const b = await build();
    let clock = 0;
    const t: Record<string, number> = {};
    const timed = timedSavedDb(b.db as unknown as Db, t, () => (clock += 5));
    const plain = await S.listSaved(a.db as unknown as Db, U, null);
    const viaT = await S.listSaved(timed, U, null);
    const strip = (x: unknown) => JSON.stringify(x).replace(/"[0-9a-f-]{36}"/g, '"id"').replace(/"created_at":"[^"]+"/g, "").replace(/"saved_at":"[^"]+"/g, "");
    check("(sp15) timedSavedDb: the list's answer is the store's own (same reads); each read the list made timed under its part (a fake clock: 5 ms a call)",
      [strip(viaT) === strip(plain), Object.keys(t).sort(), Object.values(t).every((v) => v > 0)], [true, Object.keys(t).sort().filter((k) => ["folders", "shown", "saves", "items", "own", "names"].includes(k)), true]);
    check("(sp15) … at least the folders and the pointers' read are timed", [typeof t.folders, typeof (t.saves ?? t.shown)], ["number", "number"]);
    // a read that throws: no time, the same error; a method the db does not have stays absent; others as they are
    const boom = { folders: async () => { throw new Error("db down"); }, ask: function (this: unknown) { return this === boom; } } as unknown as Db;
    const t2: Record<string, number> = {};
    const tb = timedSavedDb(boom, t2);
    let err = "";
    try { await tb.folders(U); } catch (e) { err = (e as Error).message; }
    check("(sp15) a read that throws keeps no time and throws as before; a missing method (shownTargets) stays missing; any other method is called on the store itself",
      [err, t2.folders, tb.shownTargets, (tb.ask as unknown as () => boolean)()], ["db down", undefined, undefined, true]);
    const route = readFileSync("src/app/api/saved/items/route.ts", "utf8");
    check("(sp15) the route: Server-Timing in SAVED_LIST_TIMING_PARTS' order (gate first: the clock starts before the session), the same body NextResponse.json sent, the store timed",
      [TMm.SAVED_LIST_TIMING_PARTS, /export async function GET\(req: NextRequest\) \{\s*const t0 = performance\.now\(\);\s*const \{ user, refusal \} = await requireActiveUser\(\);/.test(route),
        /const body = JSON\.stringify\(\{ \.\.\.list, people \}\);/.test(route), /"Server-Timing": timingOf\(SAVED_LIST_TIMING_PARTS, t\)/.test(route), /listSaved\(timedSavedDb\(dbSaved\(admin, \{ columns: user\.actorColumns \}\), t\)/.test(route)],
      [["gate", "folders", "shown", "saves", "rank" /* SV3 */, "items", "viral", "own", "names", "people", "list", "json", "bytes", "n"], true, true, true, true]);
  }
}

// ── (sd1) SD1 (2026-12-14 — docs/changes/2026-12-14-sd1-drag-selection.md): a drag onto a folder carries the whole selection,
// reels and outputs; a drop = the set bar's Move to… (the press itself: feed:ui-golden (sd1); the gesture in a browser:
// scripts/saved-drag-walk.mts) ──
{
  const set = { ids: ["e1", "e2"], outputs: ["o1", "o2"] };
  check("(sd1) dragItemsOf: a selected reel or output carries the whole set, both kinds; one outside it goes alone", [
    V.dragItemsOf({ id: "e2" }, set), V.dragItemsOf({ row: "o1" }, set), V.dragItemsOf({ id: "e9" }, set), V.dragItemsOf({ row: "e1" }, set),
  ], [set, set, { ids: ["e9"], outputs: [] }, { ids: [], outputs: ["e1"] }]);
  check("(sd1) the payload comes back as it went; anything else (empty, text, the old id list, wrong types) = nothing", [
    V.readDragData(V.dragDataOf(set)), V.readDragData(""), V.readDragData("-100:1\n-100:2"), V.readDragData("null"), V.readDragData('{"ids":"x","outputs":[1,"o"]}'),
  ], [set, { ids: [], outputs: [] }, { ids: [], outputs: [] }, { ids: [], outputs: [] }, { ids: [], outputs: ["o"] }]);
  const at = (o: Record<string, string[]>) => (id: string) => o[id]?.map((folder_id) => ({ folder_id }));
  const E1 = at({ e1: ["A"], e2: ["A", "B"] });
  const O1 = at({ o1: ["A"], o2: ["B"] });
  const plan = (to: string, all = false, d = set) => V.dropPlanOf(d, to, all, E1, O1);
  check("(sd1) dropPlanOf in a folder: the same groups as the set bar's Move to… (each subfolder its own), less the target's", [plan("C"), plan("B")], [
    { kind: "move", ...(({ groups, skipped }) => ({ groups, skipped: skipped.ids.length + skipped.outputs.length }))(V.moveGroupsOf(set.ids, set.outputs, E1, O1)) },
    { kind: "move", groups: [{ from: "A", ids: ["e1", "e2"], outputs: ["o1"] }], skipped: 0 },
  ]);
  check("(sd1) … everything already in the target → here (nothing sent); none with a save here any more → gone; some gone → skipped, counted", [
    plan("A", false, { ids: ["e1"], outputs: ["o1"] }), plan("C", false, { ids: ["x"], outputs: ["y"] }), plan("C", false, { ids: ["e1", "x"], outputs: ["y"] }),
  ], [{ kind: "here", skipped: 0 }, { kind: "gone", skipped: 2 }, { kind: "move", groups: [{ from: "A", ids: ["e1"], outputs: [] }], skipped: 2 }]);
  check("(sd1) … from All saved → saved there too (never moved), the ones gone left out; all of them there → here", [plan("C", true, { ids: ["e1", "x"], outputs: ["o1"] }), plan("B", true), plan("B", true, { ids: ["e2"], outputs: ["o2"] })], [
    { kind: "save", ids: ["e1"], outputs: ["o1"], skipped: 1 }, { kind: "save", ids: set.ids, outputs: set.outputs, skipped: 0 }, { kind: "here", skipped: 0 },
  ]);
  check("(sd1) the words", [V.SAVED_DROP_COPY.here("Elena"), V.SAVED_DROP_COPY.movedBack(["Valentine"]), V.SAVED_DROP_COPY.movedBack(["A", "B"])], ["Already in Elena", "Moved back to Valentine", "Moved back to their 2 folders"]);

  // the one write and its Undo, over a fake route
  const W = await import("@/components/saved/useSaved");
  const real = globalThis.fetch;
  let answers: { moved: number; already: number }[] = [];
  const sent: unknown[] = [];
  globalThis.fetch = (async (_u: unknown, init?: RequestInit) => {
    if (init?.method !== "PATCH") return new Response(JSON.stringify({ folders: [], reels: 0, outputs: 0, folder_count: 0, trash: { count: 0, ready: true } }), { status: 200 });
    const b = JSON.parse(String(init.body));
    sent.push([b.from, b.to, b.ids ?? [], b.generation_ids ?? []]);
    const a = answers.shift();
    return new Response(JSON.stringify(a ? { ...a, folder: { id: b.to, path: "T" } } : { error: "no" }), { status: a ? 200 : 500 });
  }) as typeof fetch;
  try {
    const groups = [{ from: "A", ids: ["e1", "e2"], outputs: ["o1"] }, { from: "T", ids: ["e7"] }, { from: "B", ids: [], outputs: ["o2"] }, { from: "C", ids: [] }];
    answers = [{ moved: 3, already: 0 }, { moved: 1, already: 0 }];
    const all = await W.moveSavedGroups(groups, "T");
    check("(sd1) moveSavedGroups: one write per group (the target's own and an empty one never sent), the counts added up; all moved, none already there → back = the groups sent", [sent.splice(0), all], [
      [["A", "T", ["e1", "e2"], ["o1"]], ["B", "T", [], ["o2"]]], { moved: 4, already: 0, folder: { id: "T", path: "T" }, back: [groups[0], { from: "B", ids: [], outputs: ["o2"] }] },
    ]);
    answers = [{ moved: 2, already: 1 }, { moved: 1, already: 0 }];
    const some = await W.moveSavedGroups(groups, "T");
    answers = [{ moved: 2, already: 0 }, { moved: 1, already: 0 }];
    const gone = await W.moveSavedGroups(groups, "T");
    check("(sd1) … one already there (the route does not say which), or one that did not move → no Undo", [some.back, some.already, gone.back], [null, 1, null]);
    sent.splice(0);
    answers = [{ moved: 3, already: 0 }, { moved: 0, already: 0 }];
    check("(sd1) undoSavedMove: each group back to its own folder; how many came back, of how many", [await W.undoSavedMove(all.back!, "T"), sent.splice(0)], [{ n: 3, of: 4 }, [["T", "A", ["e1", "e2"], ["o1"]], ["T", "B", [], ["o2"]]]]);
  } finally {
    globalThis.fetch = real;
  }

  const { readFileSync } = await import("node:fs");
  const page = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  const tree = readFileSync("src/components/saved/SavedTree.tsx", "utf8");
  const drop = page.slice(page.indexOf("const dropOn = async"), page.indexOf("// ── the tiles and the lightbox ──"));
  check("(sd1) the wiring: the reels' grid and the outputs' both drag (never the phone); more than one = the shared stack; a failed write empties no set and says so; the lock let go whatever happens", [
    // SL2 REPIN: not in the Studio either (there the media drags into the bar)
    /onDragStart=\{phone \|\| embed \? undefined : onReelDrag\}/.test(page), /onDragStart=\{phone \|\| embed \? undefined : onOutDrag\}/.test(page), /if \(d\.ids\.length \+ d\.outputs\.length < 2\) return;[\s\S]*showDragStack\(e\.dataTransfer, dragStackOf\(/.test(page),
    /\} catch \(err\) \{(?:(?!setPicks|setOutSel)[\s\S])*SAVED_DROP_COPY\.kept[\s\S]*\} finally \{\s*removing\.current = false;/.test(drop), page.includes('import "@/components/ui/dragGhost.css";'),
  ], [true, true, true, true, true]);
  check("(sd1) the tree: a closed folder under a held drag opens after 600 ms; All saved and Trash take no drop", [/const SPRING_MS = 600;/.test(tree), /data-folder="">/.test(tree) && !/onDrop=[^>]*data-folder=""/.test(tree), !/onDrop=[^>]*data-folder="trash"/.test(tree)], [true, true, true]);
}

// ── (fl1) FL1 (2026-12-14 — docs/changes/2026-12-14-fl1-saved-filters.md): the Filters popover — the rules, the URL, the
// markup of the shared parts (components/ui/filters), the page's wiring (in a browser: scripts/saved-filters-walk.mts) ──
{
  const D = await import("@/lib/filters/dateWindow");
  const P = await import("@/lib/filters/people");
  const F = await import("@/components/ui/filters/Filters");
  const { createElement: h } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const page = (await import("node:fs")).readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  const DAN = "00000000-0000-4000-8000-0000000000d1", JOR = "00000000-0000-4000-8000-0000000000d2", GONE = "00000000-0000-4000-8000-0000000000d3", NOBODY = "00000000-0000-4000-8000-0000000000d9";
  const names = { [DAN]: "Daniel", [JOR]: "Joris", [GONE]: "Lena" };

  // the dates, in this machine's own calendar (local times on purpose)
  const at = (day: number, hour: number, min = 0) => new Date(2026, 11, day, hour, min).toISOString();
  const now = new Date(2026, 11, 14, 15, 30).getTime();
  check("(fl1) the date windows start at a local midnight: today · today and the 6 days before · and the 29 before; no window = everything", [
    [at(14, 0), at(14, 23), at(13, 23, 59)].map((x) => D.inWindow(x, "today", now)), [at(8, 0), at(7, 23, 59)].map((x) => D.inWindow(x, "7d", now)),
    [new Date(2026, 10, 15, 0).toISOString(), new Date(2026, 10, 14, 23, 59).toISOString()].map((x) => D.inWindow(x, "30d", now)), [D.inWindow(null, null, now), D.inWindow(null, "today", now), D.inWindow("?", "30d", now)],
    D.dayStartOf(now) === new Date(2026, 11, 14).getTime(), ["today", "7d", "30d", "1y", null].map(D.readDateWindow),
  ], [[true, true, false], [true, false], [true, false], [true, false, false], true, ["today", "7d", "30d", null, null]]);
  const ADMIN = "00000000-0000-4000-8000-0000000000da", SEAT = "00000000-0000-4000-8000-0000000000db";
  const live = [{ id: DAN, name: "Daniel" }, { id: JOR, name: "Joris" }];
  const teamOf = (name: string, mode = true) => ({ mode, account: { id: ADMIN, name }, people: [{ id: ADMIN, name }, ...live] });
  check("(fl1) the people: the live ones in order, then a removed one the items name, once; nobody for an item with no person or no name; none outside team mode", [
    P.peopleRowsOf(teamOf("Adam"), names, [JOR, GONE, null, NOBODY, GONE, undefined]).map((r) => r.label), P.peopleRowsOf(teamOf("Adam", false), names, [GONE]),
  ], [["Adam", "Daniel", "Joris", "Lena"], []]);
  check("(fl1) the shared login is not a person: whoever is named admin (any case, trimmed) — the account's own row, met in the items or not; a seat of its own; someone removed, met through the names; an owner with a real name and an « Administrator » are", [
    ...["admin", " Admin "].map((n) => P.peopleRowsOf(teamOf(n), { ...names, [ADMIN]: n }, [ADMIN, GONE]).map((r) => r.label)), 
    ...["admin", "Admin "].map((n) => P.peopleRowsOf({ ...teamOf("Adam"), people: [...teamOf("Adam").people, { id: SEAT, name: n }] }, { ...names, [SEAT]: n }, [SEAT, GONE]).map((r) => r.label)),
    ...["admin", "Admin "].map((n) => P.peopleRowsOf(teamOf("Adam"), { ...names, [SEAT]: n }, [SEAT, GONE]).map((r) => r.label)), P.peopleRowsOf(teamOf("Administrator")).map((r) => r.label),
  ], [...Array(2).fill(["Daniel", "Joris", "Lena"]), ...Array(4).fill(["Adam", "Daniel", "Joris", "Lena"]), ["Administrator", "Daniel", "Joris"]]);
  const rowsIn = P.peopleRowsOf(teamOf("admin"), names);
  check("(fl1) one person filters: the first of the URL's ids with a row; unknown, the shared login and an id nobody has are ignored", [
    P.readPeopleIds(`${DAN.toUpperCase()}, unknown,x,${DAN}`), P.readPeopleIds(null), P.pickedPerson([ADMIN, NOBODY, JOR, DAN], rowsIn), P.pickedPerson([ADMIN], rowsIn), P.pickedPerson(undefined, rowsIn),
  ], [[DAN], [], JOR, null, null]);

  // the URL
  const url = (q: string) => M.readSavedUrl(new URLSearchParams(q));
  const all = `by=made&who=${DAN},unknown&kind=video&ct=unsent&remade=yes&with=${ELENA}&when=7d`;
  const u = url(all);
  check("(fl1) the URL: every filter read and written back as it was; a URL without them reads and writes as before; unknown values ignored", [
    u.more, JSON.stringify(url(M.savedSearch(u).replace(/^\?/, ""))) === JSON.stringify(u), M.moreCount(u.more),
    "more" in url("type=reel&q=rain"), "more" in url("by=x&who=zz&kind=gif&ct=maybe&remade=1&with=nope&when=1y"), "more" in url(`by=made&with=${ELENA}`), url("remade=no&with=nope").more?.with ?? null,
    M.savedSearch({ ...url("type=reel"), more: M.MORE_NONE }) === M.savedSearch(url("type=reel")),
  ], [{ by: "made", who: [DAN], kind: "video", from: null, ct: "unsent", remade: "yes", with: ELENA, when: "7d" }, true, 5, false, false, false, null, true]);
  // SL1 (2026-12-16): From read and written back; it counts as a filter (every page read first)
  check("(sl1) the URL's From: trending | ours, unknown ignored; written back; a filter (not a windowed list)", [
    url("from=ours").more?.from, url("from=trending").more?.from, "more" in url("from=x"), M.savedSearch(url("from=ours&kind=photo")), M.windowedList({ type: null, character: null, q: "", more: { ...M.MORE_NONE, from: "trending" } }, "saved"),
  ], ["ours", "trending", false, "kind=photo&from=ours", false]);
  check("(fl1) any of them = not a windowed list (every page is read first); the route's own read (and the MCP's) knows none of them", [
    M.windowedList({ type: null, character: null, q: "", more: M.MORE_NONE }, "saved"), ...(["who", "kind", "ct", "remade", "when"] as const).map((k) => M.windowedList({ type: null, character: null, q: "", more: { ...M.MORE_NONE, [k]: u.more![k] } }, "saved")),
    JSON.stringify(M.readListQuery(new URLSearchParams(all))) === JSON.stringify(M.readListQuery(new URLSearchParams(""))),
  ], [true, false, false, false, false, false, true]);
  const usable = (who: string[], people: ReturnType<typeof P.peopleRowsOf>, ct = true) => M.usableMore({ ...u.more!, who }, { people, ct });
  check("(fl1) a solo account's link names people, an account off the Content Tracker its state: neither filters; several people = the first in the list", [M.moreCount(usable([DAN], [], false)), M.moreCount(usable([DAN], rowsIn)), usable([ADMIN, JOR, DAN], rowsIn).who, usable([ADMIN], rowsIn).who], [3, 5, [JOR], []]);

  // the rules
  const save = (by: string | null, saved_at: string) => ({ folder_id: "f", folder: "F", saved_at, character_id: null, note: null, saved_by: by }) as unknown as import("@/lib/saved/model").SaveRef;
  const entry = (id: string, saves: ReturnType<typeof save>[]) => ({ item: { id, type: "reel", media: [] }, slide: null, saves, saved_at: saves[0].saved_at }) as unknown as import("@/lib/saved/model").SavedEntry;
  const output = (id: string, saves: ReturnType<typeof save>[], video = false) => ({ row: { id, status: "completed", params: video ? { kind: "video" } : {}, model: video ? "seedance-2" : "seedream", image_urls: [video ? "https://x/a.mp4" : "https://x/a.png"], created_at: at(1, 1) }, saves, saved_at: saves[0].saved_at }) as unknown as import("@/lib/saved/model").SavedOutput;
  const E1 = entry("e1", [save(DAN, at(14, 9)), save(JOR, at(2, 9))]), E2 = entry("e2", [save(null, at(10, 9))]), E3 = entry("e3", [save(NOBODY, at(1, 9))]);
  const O1 = output("o1", [save(DAN, at(14, 9))]), O2 = output("o2", [save(JOR, at(14, 9))], true), O3 = output("o3", [save(null, at(14, 9))]);
  const made: Record<string, boolean | undefined> = { e1: true, e2: false, e3: undefined };
  const makers: Record<string, string | null | undefined> = { o1: JOR, o2: null, o3: undefined };
  const ctx = (more: Partial<import("@/lib/saved/model").SavedMore>) => ({ more: { ...M.MORE_NONE, ...more }, facts: { now, makerOf: (id: string) => makers[id], remadeOf: (id: string) => made[id] } });
  const run = (more: Parameters<typeof ctx>[0]) => [[E1, E2, E3].map((e) => M.entryPasses(e, ctx(more)) ?? null), [O1, O2, O3].map((o) => M.outputPasses(o, ctx(more)) ?? null)];
  const T = true, N = false;
  check("(fl1) Saved by: any of an item's saves", [run({ who: [JOR] }), run({ who: [DAN] })], [[[T, N, N], [N, T, N]], [[T, N, N], [T, N, N]]]);
  check("(fl1) … and the date: one same save answers both (Joris saved e1 on the 2nd, not today)", [run({ who: [JOR], when: "today" }), run({ when: "7d" })], [[[N, N, N], [N, T, N]], [[T, T, N], [T, T, T]]]);
  check("(fl1) Made by: outputs only, by their maker; not recorded = nobody's; a run not read yet is neither", [run({ by: "made", who: [JOR] }), run({ by: "made", who: [DAN] })], [[[N, N, N], [T, N, null]], [[N, N, N], [N, N, null]]]);
  // REPIN (SL1 2026-12-16): Kind asks reels and outputs alike (these entries have no file: they read as photos)
  check("(fl1) Kind: Photos | Videos over both kinds (SL1); Content Tracker keeps outputs only", [run({ kind: "photo" }), run({ kind: "video" }), run({ ct: "sent" })[0]], [[[T, T, T], [T, N, T]], [[N, N, N], [N, T, N]], [N, N, N]]);
  const vid = { ...E2, item: { id: "e4", type: "reel", media: [{ kind: "video", url: "https://x/r.mp4" }] } } as typeof E2;
  check("(sl1) Kind reads the entry's own file (a reel = Videos); From: Trending = the reels, posts and pictures, Our generations = the outputs", [M.entryKindOf(vid), M.entryKindOf(E2), run({ from: "trending" }), run({ from: "ours" })], ["video", "photo", [[T, T, T], [N, N, N]], [[N, N, N], [T, T, T]]]);
  // REPIN (SL1 2026-12-16): two that exclude each other = Remade (Trending only) and the Content Tracker (ours only)
  check("(fl1) Remade hides outputs; an answer not read yet is neither; two filters that exclude each other = nothing", [run({ remade: "yes" }), run({ remade: "no" }), run({ remade: "yes", ct: "sent" })], [[[T, N, null], [N, N, N]], [[N, T, null], [N, N, N]], [[N, N, N], [N, N, N]]]);
  check("(fl1) the Content Tracker, per tile: there or on its way = sent; a failed send or none = not sent yet; not read = neither", [(["done", "sending", "failed", null, undefined] as const).map((s) => M.ctPasses("sent", s) ?? null), (["done", "sending", "failed", null, undefined] as const).map((s) => M.ctPasses("unsent", s) ?? null), M.ctPasses(null, undefined)], [[T, T, N, N, null], [N, N, T, T, null], T]);
  check("(fl1) keepPassing counts what has no answer; the save a tile signs = the one the filter found it by", [
    M.keepPassing([1, 2, 3, 4], (n) => (n === 4 ? undefined : n > 1)), M.signedSaveOf(E1.saves, ctx({ who: [JOR] }))?.saved_by === JOR, M.signedSaveOf(E1.saves, null)?.saved_by === DAN, M.signedSaveOf(E1.saves, ctx({ by: "made", who: [JOR] }))?.saved_by === DAN,
  ], [{ kept: [2, 3], unread: 1 }, true, true, true]);
  const rem = (done: boolean, madeN: number | null | "failed", read = true) => V.remadeOf({ done, marksRead: read, usesRead: read, made: madeN }) ?? null;
  check("(fl1) remade = the Done mark OR the ✦ number, never against either; 0 counts only once everything is read", [rem(true, null, false), rem(false, 2), rem(false, 0), rem(false, 0, false), rem(false, null), rem(false, "failed")], [true, true, false, null, null, null]);
  const { usesOf } = await import("@/lib/originals");
  const uses = usesOf([]);
  check("(fl1) a tile's runs, as its badge asks them: a picture's own, a lone reel's, a whole carousel's", [
    V.runsOfEntry(uses, { slide: 3, item: { id: "-1:1", type: "carousel", media: [1, 2] } } as never).n, V.runsOfEntry(uses, { slide: null, item: { id: "-1:1", type: "reel", media: [1] } } as never).n, V.runsOfEntry(uses, { slide: null, item: { id: "-1:1", type: "carousel", media: [1, 2] } } as never).n,
  ], [3, 0, null]);
  const { makerOf } = await import("@/components/feed/feedItems");
  const R = "00000000-0000-4000-8000-00000000aaaa";
  const job = { params: { workflow: { runId: R, stepId: "s", key: "k" } } };
  check("(fl1) makerOf: the run's person, else the row's, else not recorded; undefined while its run is unread", [
    makerOf({ job, run: null } as never, new Map([[R, { startedBy: DAN }]]) as never, JOR, () => false), makerOf({ job, run: null } as never, new Map(), JOR, () => false), makerOf({ job: { params: {} }, run: null } as never, new Map(), null, () => true), makerOf({ job, run: null } as never, new Map(), JOR, () => true) ?? "unread",
  ], [DAN, JOR, null, "unread"]);

  // what the outputs' read asks
  const asked: string[] = [];
  const q: Record<string, unknown> = {};
  for (const k of ["eq", "in", "is", "not", "order", "range", "limit"]) q[k] = () => q;
  q.select = (c: string) => (asked.push(c), q);
  (q as { then: unknown }).then = (res: (v: unknown) => void) => res({ data: [], error: null });
  const admin = { from: () => q } as unknown as import("@supabase/supabase-js").SupabaseClient;
  for (const t of [{ columns: true }, {}]) await S.dbSaved(admin, t).ownRows("u", ["o1"]);
  await S.dbSaved(admin, { columns: true }).ownRows("u", ["o1"], true);
  check("(fl1) the list's outputs carry started_by where the team columns are read — not the MCP's, not the lean read", asked.map((c) => /\bstarted_by\b/.test(c)), [true, false, false]);

  // the shared parts
  const off = renderToStaticMarkup(h(F.FiltersButton, { count: 0, onClear: () => {}, children: null }));
  const on = renderToStaticMarkup(h(F.FiltersButton, { count: 3, onClear: () => {}, children: null }));
  check("(fl1) the button: its word, a dialog behind it, closed; lit with its count only when filters are on", [/class="flt-btn"[^>]*aria-haspopup="dialog" aria-expanded="false"/.test(off) && !off.includes('class="n"'), /class="flt-btn on" aria-label="Filters · 3 on"/.test(on) && on.includes('<span class="n">3</span>')], [true, true]);
  const pressed = (html: string) => [...html.matchAll(/aria-pressed="(true|false)"[^>]*data-key="([^"]*)"/g)].map((m) => `${m[2]}${m[1] === "true" ? "*" : ""}`);
  const person = (value: string | null) => renderToStaticMarkup(h(F.PersonFilter<"saved" | "made">, { sides: M.SAVED_COPY.filterPerson, side: "made", onSide: () => {}, people: rowsIn, value, onPick: () => {} }));
  const cur = (html: string) => (html.match(/<button type="button" class="cur" aria-expanded="false">.*?<\/button>/) ?? [""])[0].replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
  check("(fl1) Person: Saved by | Made by, then ONE closed dropdown (no list): Everyone, or the person with their initial", [
    pressed(person(null)), cur(person(null)), cur(person(DAN)), /<i class="who">D<\/i>/.test(person(DAN)), person(DAN).includes('class="row'),
  ], [["saved", "made*"], "|Everyone|", "|D|Daniel|", true, false]);
  check("(fl1) Saved: Any time lit when no window is on, else the window; the hint sits under Remade's title; the empty result has its way out", [
    pressed(renderToStaticMarkup(h(F.DateFilter, { label: "Saved", value: null, onPick: () => {} }))), pressed(renderToStaticMarkup(h(F.DateFilter, { label: "Saved", value: "7d", onPick: () => {} }))),
    renderToStaticMarkup(h(F.ChipFilter<"yes" | "no">, { label: "Remade", hint: M.SAVED_COPY.filterRemadeHint, opts: M.SAVED_COPY.filterRemadeOpts, value: null, onPick: () => {} })).includes(`<span class="hint">${M.SAVED_COPY.filterRemadeHint}</span>`),
    /Nothing matches<\/span><button type="button">Clear filters<\/button>/.test(renderToStaticMarkup(h(F.NothingMatches, { onClear: () => {} }))),
  ], [["any*", "today", "7d", "30d"], ["any", "today", "7d*", "30d"], true, true]);

  // the page
  check("(fl1) the wiring: after the search in row 2 and in the phone's sheet, the same sections; names in team mode only, the Content Tracker only when connected; the output counts asked only while Remade is on", [
    // REPIN (SL1 2026-12-16): the button counts the popover's own filters (Kind and From are the row's)
    /\{search\(false\)\}\s*<FiltersButton count=\{popoverCount\(flt\)\}[^\n]*>\s*\{moreSections\}/.test(page), /<div className="flt ph">\{moreSections\}<\/div>/.test(page), /\{peopleRows\.length > 0 && \(\s*<PersonFilter/.test(page), /\{ct\.connected && <ChipFilter label=\{SAVED_COPY\.filterCt\}/.test(page),
    /useOutputCounts\(useMemo\(\(\) => \(flt\.remade && entries \?/.test(page), page.includes('import "@/components/ui/filters/filters.css";'),
  ], Array(6).fill(true));
}

// ── (sv1) 2026-12-14: the Trending Hub's sorts among the saves ──
{
  const { MemTrash } = await import("./saved-memdb");
  const { SAVED_SORT_TIP, SAVED_SORT_WORD } = await import("@/components/saved/savedSort");
  const T = await import("@/components/trending/trendingModel");
  type Entry = import("@/lib/saved/model").SavedEntry;
  type Stats = NonNullable<ReturnType<typeof memItem>["stats"]>;
  const NOW = Date.parse("2026-12-14T12:00:00.000Z");
  const ago = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
  const st = (o: Partial<Stats>): Stats => ({ views: null, likes: null, comments: null, shares: null, saves: null, followers: null, posted_at: null, engagement_rate: null, measured_at: null, ...o });
  const entry = (id: string, saved: number, o: Parameters<typeof memItem>[1] = {}, slide: number | null = null): Entry => ({ item: memItem(id, { created_at: ago(5), ...o }), slide, saves: [], saved_at: ago(saved) });
  const ids = (es: readonly Entry[]) => es.map(M.entryIdOf);
  const by = (es: readonly Entry[], s: import("@/lib/saved/model").SavedSort) => ids(M.sortEntries(es, s, NOW));
  // old: 132x a year ago · hot: 76x yesterday · low: 0.4x · none: no multiplier, the most views · bare / bare2: no number at all
  const eng = { likes: 100, comments: 0, shares: 0, saves: 0 };
  const list = [
    entry("bare2", 9), entry("low", 1, { stats: st({ ...eng, views: 1000, likes: 900, viral_multiplier: 0.4, posted_at: ago(2) }) }),
    entry("hot", 7, { stats: st({ ...eng, views: 2000, likes: 200, viral_multiplier: 76, posted_at: ago(1) }) }),
    entry("old", 8, { stats: st({ ...eng, views: 3000, likes: 300, viral_multiplier: 132, posted_at: ago(365) }) }),
    entry("bare", 2), entry("none", 6, { stats: st({ views: 9000, likes: null, posted_at: ago(3) }) }),
  ];
  check("(sv1) Trending (all time): 132x before 76x before 0.4x; Trending now: the age wears it; without a multiplier last, saved newest first", [by(list, "trending"), by(list, "trending_now")], [
    ["old", "hot", "low", "bare", "none", "bare2"], ["hot", "low", "old", "bare", "none", "bare2"],
  ]);
  check("(sv1) Most viewed · Most liked: high to low, an unknown number (hidden likes) last, saved newest first", [by(list, "views"), by(list, "likes")], [["none", "old", "hot", "low", "bare", "bare2"], ["low", "old", "hot", "bare", "none", "bare2"]]);
  const same = [entry("a", 3, { stats: st({ views: 5, viral_multiplier: 2 }) }), entry("b", 1, { stats: st({ views: 5, viral_multiplier: 2 }) }), entry("z", 1, { stats: st({ views: 5, viral_multiplier: 2 }) })];
  check("(sv1) ties: the last saved first, then the id (never the Hub's added date)", (["trending", "views"] as const).map((s) => by([...same].reverse(), s)), [["b", "z", "a"], ["b", "z", "a"]]);
  check("(sv1) no multiplier in the list: views per hour since posting, as in the Hub", by([entry("slow", 1, { stats: st({ views: 1000, posted_at: ago(10) }) }), entry("fast", 2, { stats: st({ views: 500, posted_at: ago(1) }) })], "trending"), ["fast", "slow"]);
  const post = { type: "carousel" as const, stats: st({ views: null, likes: 250 }), media: [0, 1].map(() => ({ ...memItem("x").media[0], kind: "image" as const })) };
  check("(sv1) a carousel and one of its pictures: the post's own numbers; no views → last under Most viewed", [by([...list, entry("post", 4, post), entry("post", 5, post, 1)], "likes").slice(0, 5), by([...list, entry("post", 4, post)], "views").slice(-3)], [["low", "old", "post", "post#2", "hot"], ["bare", "post", "bare2"]]);
  const rows = T.reelRowsOf(list.filter((e) => e.item.stats?.viral_multiplier).map((e) => e.item), [], null, []);
  const opts = { median: T.medianEngagement(rows), now: NOW };
  check("(sv1) the same order as the Trending Hub's own comparator on the same reels; nothing dropped, the list given untouched", [
    ...(["trending_now", "trending", "views", "likes"] as const).map((s) => JSON.stringify([...rows].sort(T.sortRows(s, opts)).map((r) => r.item.id)) === JSON.stringify(by(list.filter((e) => e.item.stats?.viral_multiplier), s))), by(list, "trending").length, list[0].item.id,
  ], [true, true, true, true, 6, "bare2"]);

  // the store: over the whole list, whatever the page
  const mem = new MemSaved();
  mem.gens = new Map();
  const tr = new MemTrash(mem);
  const O = (n: number) => `00000000-0000-4000-8000-0000000007${String(n).padStart(2, "0")}`;
  const f = await S.createFolder(mem, U, "sorts", null);
  for (let i = 0; i < 7; i++) {
    const id = `profile:instagram:S${i}`;
    mem.store.set(id, memItem(id, { stats: st({ views: [10, 70, 30, 60, 20, 50, 40][i], viral_multiplier: i + 1 }) }));
    await S.saveItems(mem, U, f.id, [id]);
  }
  for (const n of [1, 2, 3]) {
    tr.add(U, O(n), { created_at: `2026-10-2${4 - n}T08:00:00.000Z` });
    await S.saveOutputs(mem, U, f.id, [O(n)]);
  }
  const page = async (sort: import("@/lib/saved/model").SavedSort, offset = 0) => S.listSaved(mem, U, f.id, { filters: { sort }, offset, limit: 3 });
  check("(sv1) listSaved: Most viewed over the whole list, cut page by page", [(await page("views")).entries, (await page("views", 3)).entries, (await page("views", 6)).entries].map((es) => es.map((e) => e.item.stats!.views)), [[70, 60, 50], [40, 30, 20], [10]]);
  const outs = await Promise.all(M.SORTS.map(async (s) => (await page(s)).outputs.map((o) => Number(o.row.id.slice(-2)))));
  check("(sv1) the outputs keep Saved newest under the four; posted as before", M.SORTS.slice(0, 6).map((s, i) => [s, JSON.stringify(outs[i]) === JSON.stringify(outs[0])]), [["saved", true], ["trending_now", true], ["trending", true], ["views", true], ["likes", true], ["posted", false]]);

  // the URL and the menu
  const url = (q: string) => M.readSavedUrl(new URLSearchParams(q));
  check("(sv1) the URL: every sort round trips, the default never written; unknown (and the Hub's own latest / newest) → the default; none of the new ones is a windowed read", [
    M.SORTS.map((s) => M.savedSearch(url(`sort=${s}`))), M.SORTS.every((s) => url(M.savedSearch(url(`sort=${s}`))).sort === s), ["best", "latest", "newest", "TRENDING", ""].map((s) => url(`sort=${s}`).sort),
    M.SORTS.filter((s) => M.windowedList({ type: null, character: null, q: "" }, s)), M.readListQuery(new URLSearchParams("sort=likes")).filters.sort,
  ], [["", "sort=trending_now", "sort=trending", "sort=views", "sort=likes", "sort=posted", "sort=length"], true, Array(5).fill("saved"), ["saved"], "likes"]);
  check("(sv1) the menu: its order, the Hub's words and tips, a tip on every row", [
    M.SORTS.map((s) => SAVED_SORT_WORD[s]), M.SORTS.filter(M.isRankSort).every((s) => SAVED_SORT_WORD[s] === T.SORT_WORD[s] && SAVED_SORT_TIP[s] === T.SORT_TIP[s]), M.SORTS.every((s) => SAVED_SORT_TIP[s].length > 0),
  ], [["Saved newest", "Trending now", "Trending (all time)", "Most viewed", "Most liked", "Posted newest", "Length"], true, true]);
  // ~2,600 saves
  const many = Array.from({ length: 2600 }, (_, i) => entry(`m${i}`, i / 100, { stats: st({ views: (i * 7919) % 100_003, likes: i, comments: 0, shares: 0, saves: 0, viral_multiplier: ((i * 31) % 997) / 10, posted_at: ago(i % 400) }) }));
  const t0 = performance.now();
  const n = M.sortEntries(many, "trending_now", NOW).length;
  const ms = performance.now() - t0;
  check("(sv1) 2,600 saves ranked well under 250 ms", [n, ms < 250], [2600, true]);
}

// ── (sv2) 2026-12-14: the ↗ of the followed profiles' reels, as in the Trending Hub; Posted newest by the posting day ──
{
  const { storedSource } = await import("@/lib/trending/stored");
  const H = await import("@/lib/trending/libraryHistory");
  const { SHARED_ITEMS_KEY } = await import("@/lib/trending/store");
  type Row = Record<string, unknown>;
  type Item = ReturnType<typeof memItem>;
  type Admin = Parameters<typeof H.libraryViralOf>[0];
  const ago = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  const st = (o: Row) => ({ views: null, likes: null, comments: null, shares: null, saves: null, followers: null, posted_at: null, engagement_rate: null, measured_at: null, ...o }) as unknown as NonNullable<Item["stats"]>;
  /** PostgREST as these reads use it: the filters, `alias:raw->a->b`, the order, ≤ 1 000 rows an answer; every request is
   *  noted, `broken` refuses or hangs one */
  const fake = (tables: Record<string, Row[]>, broken: (ask: string) => "error" | "hang" | null = () => null) => {
    const asks: string[] = [];
    let open = 0;
    const most = { open: 0 };
    const from = (table: string) => {
      const keep: ((r: Row) => boolean)[] = [];
      const told: string[] = [];
      const orders: [string, boolean][] = [];
      let cols = "", a = 0, z = 999;
      const at = (r: Row, path: string) => path.split("->").reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Row)[k] : undefined), r) ?? null;
      const q = {
        select: (c: string) => ((cols = c), q),
        eq: (c: string, v: unknown) => (told.push(`${c}=${String(v)}`), keep.push((r) => r[c] === v), q),
        is: (c: string) => (keep.push((r) => r[c] == null), q),
        gt: (c: string, v: number) => (keep.push((r) => (r[c] as number) > v), q),
        or: () => (keep.push((r) => r.copy_status !== "failed"), q),
        lte: (c: string, v: string) => (told.push(`${c}<=`), keep.push((r) => String(r[c]) <= v), q),
        in: (c: string, v: readonly unknown[]) => (told.push(`${c} in ${v.length}`), keep.push((r) => v.includes(r[c])), q),
        order: (c: string, o: { ascending: boolean }) => (orders.push([c, o.ascending]), q),
        limit: (n: number) => ((z = n - 1), q),
        range: (x: number, y: number) => ((a = x), (z = y), q),
        then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => {
          const ask = `${table} ${told.join(" ")}${a ? ` from ${a}` : ""}`;
          asks.push(ask);
          most.open = Math.max(most.open, ++open);
          const how = broken(ask);
          const answer = () => {
            open--;
            if (how === "error") return { data: null, error: { message: "canceling statement due to statement timeout", code: "57014" } };
            const rows = tables[table].filter((r) => keep.every((f) => f(r)));
            rows.sort((x, y) => orders.reduce((d, [c, up]) => d || String(x[c]).localeCompare(String(y[c])) * (up ? 1 : -1), 0));
            return { data: rows.slice(a, Math.min(z + 1, a + 1000)).map((r) => Object.fromEntries(cols.split(",").map((c) => c.trim()).map((c) => [c.split(":")[0], at(r, c.split(":")[1] ?? c)]))), error: null };
          };
          return (how === "hang" ? new Promise(() => {}) : new Promise((go) => setTimeout(go, 1)).then(answer)).then(ok, no);
        },
      };
      return q;
    };
    return { admin: { from } as unknown as Admin, asks, most };
  };
  const rowOf = (id: string, handle: string | null, stats: Row | null, o: Row = {}): Row => {
    const raw = { ...memItem(id, { source: handle ? "profile" : "telegram" }), ...(stats ? { stats: st(stats) } : {}), created_at: ago(1) };
    return { id, raw, files: null, status: "todo", models_done: [], source: raw.source, network: "instagram", type: "reel", media_count: 1, profile_handle: handle, profile_models: null, agency_created_at: raw.created_at, copy_status: "done", copy_attempts: 0, deleted_at: null, ...o };
  };
  const prof = (handle: string, o: Row = {}): Row => ({ handle, network: "instagram", country: "US", raw: { handle }, avatar_url: null, avatar_key: null, models: null, stored_reels: 0, stored_posts: 0, position: 0, removed_at: null, ...o });
  const P = (h: string, n: number) => `profile:instagram:${h}${n}`;

  // ana: 1,205 reels, the strongest among the OLDEST (past the first 1,000 rows read), one the mirror sent a number for,
  // one without views, one deleted from the Hub but still saved; bea: 5 reels + one of ana's shared; zed: not followed
  const items: Row[] = Array.from({ length: 1205 }, (_, i) => rowOf(P("ana", i), "ana", { views: i === 1200 ? 90_000 : 100 + ((i * 37) % 400), posted_at: ago(2 + i) }, { agency_created_at: ago(1 + i / 1000) }));
  (items[3].raw as { stats: Row }).stats.viral_multiplier = 52.7;
  (items[4].raw as { stats: Row }).stats.views = null;
  items.push(rowOf(P("ana", 9000), "ana", { views: 3000, posted_at: ago(6.5) }, { deleted_at: ago(0) }));
  for (let i = 0; i < 5; i++) items.push(rowOf(P("bea", i), "bea", { views: [900, 100, 120, 140, 5000][i], posted_at: ago(3 + i * 3) }));
  for (let i = 0; i < 6; i++) items.push(rowOf(P("zed", i), "zed", { views: 100 * (i + 1), posted_at: ago(3 + i) }));
  items.push(rowOf("-100:77", null, { views: 9, viral_multiplier: 7.7, posted_at: ago(3) }), rowOf("-100:78", null, { views: 9, posted_at: ago(3) }));
  const tables = { trending_items: items, trending_profiles: [prof("ana"), prof("bea", { raw: { handle: "bea", [SHARED_ITEMS_KEY]: [P("ana", 10)] } }), prof("zed", { removed_at: ago(9) })] };

  // what the Hub shows on those reels (stored.ts profileReels, every page)
  const hub = new Map<string, number | null>();
  const hubSrc = storedSource(fake(tables).admin, { ask: () => {} });
  for (const h of ["bea", "ana"]) {
    let cursor: string | undefined;
    do {
      const p: Awaited<ReturnType<typeof hubSrc.profileReels>> = await hubSrc.profileReels(h, { limit: 100, ...(cursor ? { cursor } : {}) });
      for (const it of p!.items) if (it.profile?.handle === h) hub.set(it.id, it.stats?.viral_multiplier ?? null);
      cursor = p!.next_cursor ?? undefined;
    } while (cursor);
  }
  H.resetLibraryHistory();
  const db = fake(tables);
  const everyId = items.map((r) => String(r.id));
  const got = await H.libraryViralOf(db.admin, everyId);
  const listed = [...hub.keys()].filter((id) => id !== P("ana", 3));
  check("(sv2) every reel of two followed profiles (1,205 and 5, one shared): the Hub's own number, to the decimal", [listed.length, listed.filter((id) => (got.get(id) ?? null) !== hub.get(id)), hub.get(P("ana", 1200))! > 1], [1209, [], true]);
  check("(sv2) a number the mirror sent is not computed; no views → none; a trend's reel (no profile) is not asked; a profile no longer followed → none; a reel deleted from the Hub, still saved → the same rule", [
    got.has(P("ana", 3)), got.get(P("ana", 4)) ?? null, got.has("-100:78"), got.get(P("zed", 0)) ?? null, (got.get(P("ana", 9000)) ?? 0) > 1,
  ], [false, null, false, null, true]);
  const libs = db.asks.filter((a) => a.includes("profile_handle="));
  check("(sv2) over 1,000 rows: a second read of that library, from its last date on (SV4: never skipping 1,000 rows the database opens); one read of the profiles", [libs.filter((a) => a.includes("=ana")).length, libs.filter((a) => a.includes("=ana agency_created_at<= from 1")).length, db.asks.filter((a) => a.startsWith("trending_profiles")).length], [2, 1, 1]);
  db.asks.length = 0;
  const again = await H.libraryViralOf(db.admin, [P("ana", 7), P("bea", 0)]);
  check("(sv2) the next page: the reels' own light read alone, the libraries kept", [db.asks, again.get(P("ana", 7)) === hub.get(P("ana", 7))], [["trending_items id in 2 source=profile type=reel"], true]);
  await H.libraryViralOf(db.admin, [P("ana", 7)], { now: Date.now() + H.HISTORY_TTL_MS });
  check("(sv2) … until HISTORY_TTL_MS", db.asks.filter((a) => a.includes("profile_handle=ana")).length, 2);

  // many profiles: pages asked together share the reads, ≤ HISTORY_PARALLEL open
  const wide = Array.from({ length: 90 }, (_, p) => Array.from({ length: 30 }, (_, i) => rowOf(P(`w${p}x`, i), `w${p}x`, { views: 100 + i, posted_at: ago(2 + i) }))).flat();
  const w = fake({ trending_items: wide, trending_profiles: Array.from({ length: 90 }, (_, p) => prof(`w${p}x`)) });
  H.resetLibraryHistory();
  const wids = wide.map((r) => String(r.id)).slice(0, 2600);
  const threes = await Promise.all([wids.slice(0, 1000), wids.slice(1000, 2000), wids.slice(2000)].map((x) => H.libraryViralOf(w.admin, x)));
  check("(sv2) 2,600 saves over their profiles, three pages at once: 26 light reads + one read a library, every reel with its number", [
    w.asks.filter((a) => a.includes("id in")).length, w.asks.filter((a) => a.includes("profile_handle=")).length, threes.reduce((n, m) => n + [...m.values()].filter((v) => v !== null).length, 0), w.most.open <= H.HISTORY_PARALLEL + 3,
  ], [26, 87, 2600, true]);

  // a failed read: that profile's reels alone go without, asked again the next time; everything down → the list still answered
  const warn = console.warn;
  const said: string[] = [];
  console.warn = (...x: unknown[]) => void said.push(x.join(" "));
  try {
    let down = true;
    const half = fake(tables, (a) => (down && a.includes("profile_handle=ana") ? "error" : null));
    H.resetLibraryHistory();
    const one = await H.libraryViralOf(half.admin, [P("ana", 7), P("bea", 0)]);
    down = false;
    const two = await H.libraryViralOf(half.admin, [P("ana", 7)]);
    check("(sv2) a library that can't be read: its reels alone without a number, said once, read again the next time", [one.has(P("ana", 7)), one.get(P("bea", 0)) === hub.get(P("bea", 0)), two.get(P("ana", 7)) === hub.get(P("ana", 7)), said.length], [false, true, true, 1]);

    const stuck = fake(tables, (a) => (a.includes("profile_handle=ana") ? "hang" : null));
    H.resetLibraryHistory();
    const clock = globalThis.setTimeout;
    globalThis.setTimeout = ((f: () => void, ms?: number) => clock(f, ms === H.HISTORY_WAIT_MS ? 50 : ms)) as typeof setTimeout;
    const late = await H.libraryViralOf(stuck.admin, [P("ana", 7), P("bea", 0)]).finally(() => (globalThis.setTimeout = clock));
    check("(sv2) a library read that never answers is given up after HISTORY_WAIT_MS (8 s)", [late.has(P("ana", 7)), late.get(P("bea", 0)) === hub.get(P("bea", 0)), H.HISTORY_WAIT_MS], [false, true, 8000]);

    // listSaved over the same store
    const mem = new MemSaved() as InstanceType<typeof MemSaved> & { viral?: (ids: readonly string[]) => Promise<ReadonlyMap<string, number | null>> };
    const f = await S.createFolder(mem, U, "viral", null);
    const picks = [P("ana", 1200), P("ana", 3), P("ana", 4), P("bea", 0), P("ana", 600)];
    for (const id of picks) {
      mem.store.set(id, items.find((r) => r.id === id)!.raw as Item);
      await S.saveItems(mem, U, f.id, [id]);
    }
    const numbers = async (filters: Partial<import("@/lib/saved/model").SavedFilters> = {}, limit?: number) => (await S.listSaved(mem, U, f.id, { filters, limit })).entries.map((e) => [e.item.id, e.item.stats?.viral_multiplier ?? null]);
    const want = (id: string) => [id, id === P("ana", 3) ? 52.7 : hub.get(id)];
    const plain = await numbers();
    const good = fake(tables);
    const asked: number[] = [];
    mem.viral = (x) => (asked.push(x.length), H.libraryViralOf(good.admin, x));
    for (const fn of [true, false]) {
      mem.shownFn = fn;
      const saved = await numbers();
      check(`(sv2) listSaved, its first page${fn ? "" : " (without the shown targets' function)"}: the same entries in the same order, each with the Hub's number (the mirror's kept, none without views)`, [saved.map((x) => x[0]), saved], [plain.map((x) => x[0]), plain.map((x) => want(x[0] as string))]);
    }
    const ranked = (await numbers({ sort: "trending" }, 2)).map((x) => x[0]);
    check("(sv2) Trending (all time) ranks on it: the computed numbers beside the mirror's", [ranked, hub.get(P("ana", 1200))! > 52.7], [[P("ana", 1200), P("ana", 3)], true]);
    asked.length = 0;
    await numbers({ sort: "likes" }, 2);
    await numbers({ q: "rain" }, 3);
    await numbers({ sort: "trending_now" }, 2);
    check("(sv2) the numbers asked for: the page's reels only; every one under a Trending sort", asked, [2, 3, 5]);
    check("(sv2) the store's items are never rewritten", (mem.store.get(P("ana", 1200)) as Item).stats?.viral_multiplier ?? null, null);
    said.length = 0;
    mem.viral = async () => { throw new Error("db down"); };
    check("(sv2) every read down: the list as it was, no error, one line in the log", [await numbers(), said.length], [plain, 1]);
  } finally {
    console.warn = warn;
  }
  check("(sv2) the wiring: dbSaved reads them from lib/trending/libraryHistory.ts", /async viral\(ids, rows\) \{[\s\S]{0,160}libraryViralOf\(admin, ids, \{ rows, shared: sharedLibraries \}\)/.test(await (await import("node:fs/promises")).readFile("src/lib/saved/store.ts", "utf8")), true);

  // Posted newest: the day the reel went up, not the day it was added
  const e = (id: string, added: number, posted: number | null, saved = 1): import("@/lib/saved/model").SavedEntry => ({ item: memItem(id, { created_at: ago(added), stats: posted === null ? null : st({ posted_at: ago(posted) }) } as Partial<Item>), slide: null, saves: [], saved_at: ago(saved) });
  const posted = (es: import("@/lib/saved/model").SavedEntry[]) => M.sortEntries(es, "posted").map((x) => x.item.id);
  const { SORT_TIP } = await import("@/components/trending/trendingModel");
  const { SAVED_SORT_TIP } = await import("@/components/saved/savedSort");
  check("(sv2) Posted newest: by stats.posted_at, else the day it was added; ties saved newest; its line on hover is the Hub's Latest", [
    posted([e("added-last", 1, 300), e("fresh", 20, 2), e("unknown", 10, null), e("old", 5, 40)]), SAVED_SORT_TIP.posted === SORT_TIP.latest, SAVED_SORT_TIP.posted,
  ], [["fresh", "unknown", "old", "added-last"], true, "Newest posted on the network first"]);
  const same = ago(4);
  const tie = (id: string, saved: number) => { const x = e(id, 1, null, saved); return { ...x, item: { ...x.item, stats: st({ posted_at: same }) } }; };
  check("(sv2) … two posted at the same time: the last saved first", posted([tie("a", 5), tie("z", 1), tie("m", 3)]), ["z", "m", "a"]);
}

// ── (sl5) 2026-12-16: a tile's saved tag = who saved it (never where); pressed, it lists every folder it is in ──
{
  const W = await import("@/lib/saved/whereRead");
  const rows = [
    { folder_id: "f-old", saved_by: "u-adam", created_at: "2026-12-01T10:00:00Z", media_index: -1 },
    { folder_id: "f-new", saved_by: null, created_at: "2026-12-15T10:00:00Z", media_index: null },
    { folder_id: "f-slide", saved_by: "u-dan", created_at: "2026-12-10T10:00:00Z", media_index: 2 },
    { folder_id: 7, created_at: "2026-12-10T10:00:00Z" },
  ];
  check("(sl5) a whole post's pointers: newest first, the slide's left out, a bad row skipped, no saver = null", W.whereSavesOf(rows, { kind: "entry", id: "p", slide: null }), [
    { folder_id: "f-new", saved_by: null, saved_at: "2026-12-15T10:00:00Z" }, { folder_id: "f-old", saved_by: "u-adam", saved_at: "2026-12-01T10:00:00Z" },
  ]);
  check("(sl5) a picture's pointers: that slide's only", W.whereSavesOf(rows, { kind: "entry", id: "p", slide: 2 }).map((x) => x.folder_id), ["f-slide"]);
  check("(sl5) an output's: every row (no slides)", W.whereSavesOf(rows, { kind: "output", id: "g" }).map((x) => x.folder_id), ["f-new", "f-slide", "f-old"]);
  check("(sl5) not an array: none", W.whereSavesOf(null, { kind: "output", id: "g" }), []);
  const asked: string[] = [];
  const client = (answer: { data: unknown; error: { message: string } | null }): import("@/lib/saved/whereRead").WhereClient => ({
    from: (t) => ({ select: (cols) => ({ eq: (col, id) => { asked.push(`${t} ${cols} ${col}=${id}`); return Promise.resolve(answer); } }) }),
  });
  await W.readWhere(client({ data: [], error: null }), { kind: "output", id: "g1" });
  await W.readWhere(client({ data: [], error: null }), { kind: "entry", id: "-100:4", slide: null });
  check("(sl5) the read: saved_items by generation_id (an output) or item_id (a reel, with media_index)", asked, ["saved_items folder_id, saved_by, created_at generation_id=g1", "saved_items folder_id, saved_by, created_at, media_index item_id=-100:4"]);
  let threw = false;
  try { await W.readWhere(client({ data: null, error: { message: "no column" } }), { kind: "output", id: "g1" }); } catch { threw = true; }
  check("(sl5) a failed read throws (the page keeps the view's own saves)", threw, true);

  const { readFileSync } = await import("node:fs");
  const page = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  const grid = readFileSync("src/components/feed/FeedGrid.tsx", "utf8");
  const reels = readFileSync("src/components/trending/TrendingReels.tsx", "utf8");
  const tag = readFileSync("src/components/ui/TileTag.tsx", "utf8");
  check("(sl5) the page: no folder tag any more (wheresOf / whereTagOf / savedIn gone); reels and outputs get savedByTagOf", [
    /wheresOf|whereTagOf|savedIn=/.test(page), /savedBy: savedByTagOf\(s0\)/.test(page), /savedByTagOf\(signedOf\(o\.saves\)\)/.test(page),
  ], [false, true, true]);
  check("(sl5) no one named: the tag still says Saved and the day; the tip says a click shows where", /const who = savedTagOf\(saverOf\(s0\), s0\.saved_at\);\s+const base = who \?\? \{ name: SAVED_COPY\.savedTag, date: savedOnDate\(s0\.saved_at\)/.test(page) && /SAVED_COPY\.whereTip/.test(page), true);
  // SL6 REPIN: every output, team mode or not (no name known: "Generated" / "Uploaded"), with its mark
  check("(sl5) outputs also say who made them (the Feed's FT1 tag)", /const outGrid = withByTags\(outItems, madeTagOf\);/.test(page) && /const who = madeByOf\(it\);/.test(page), true);
  check("(sl5) the popup reads saved_items itself (every folder, not the view's), the view's saves first", [/readWhere\(createClient\(\) as never, of\)/.test(page), /<SavedWhere anchor=\{whereAnchor\}/.test(page)], [true, true]);
  check("(sl5) Trash: no press (no where to show)", [/savedTags=\{outSavedTags\}/.test(page), /outSavedTags = trashView \? undefined/.test(page), /onSavedTag=\{trashView \? undefined : onReelSavedTag\}/.test(page)], [true, true, true]);
  check("(sl5) the grid: the page's tag wins over savedIn; pressed only outside Select mode", [/const ownTag = done && savedTag \? savedTag : null/.test(grid), /!select && onSavedTag \?/.test(grid)], [true, true]);
  check("(sl5) a reel's tag sits inside its tile's <button>: a span role=button (no button in a button), only outside Select mode", [/onPress=\{onSavedTag && !select \?/.test(reels), /: undefined\}\s+inside\s+\/>/.test(reels), /<span\s+role="button"\s+tabIndex=\{0\}/.test(tag)], [true, true, true]);
}

// ── (sl6) 2026-12-17: generations filed with the reels they copy — Generated on top, To copy (Trending + uploads) under;
// the Save starts on her content folder (its reels' folder, else the last one used); All generations ──
{
  const S = await import("@/lib/saved/store");
  const { MemSaved } = await import("./saved-memdb");
  check("(sl6) originals → item ids: the '#n' cut, once each, junk left out", S.originalItemsOf(["profile:instagram:A#0", "profile:instagram:A#1", "-100:7#2", 4, null, "plain"]), ["profile:instagram:A", "-100:7", "plain"]);
  check("(sl6) originals not a list: none", S.originalItemsOf({ a: 1 }), []);

  const U = "u-sl6", DAN = "p-dan", ADAM = "p-adam";
  const m = new MemSaved();
  const f = (id: string, name: string, parent: string | null, character_id: string | null = null) => m.folderRows.push({ id, user_id: U, parent_id: parent, name, sort: 0, created_at: "2026-12-01T00:00:00Z", character_id });
  f("elena", "Elena", null, "c-elena");
  f("biker", "Biker girl", "elena");
  f("outdoor", "Outdoor lifestyle", "elena");
  // SL7 (12-21): no Generations folder; a generation sits loose in her own folder — the scope's `elena` itself

  f("aria", "Aria", null, "c-aria");
  let n = 0;
  const save = (folder: string, o: { item?: string; gen?: string; by?: string; at: string }) =>
    m.saveRows.push({ id: `s${++n}`, user_id: U, folder_id: folder, item_id: o.item ?? null, generation_id: o.gen ?? null, media_index: -1, character_id: null, note: null, sort: 0, created_at: o.at, saved_by: o.by ?? null });
  save("biker", { item: "r1", at: "2026-12-10T00:00:00Z" });
  save("biker", { item: "r2", at: "2026-12-10T00:00:01Z" });
  save("outdoor", { item: "r3", at: "2026-12-11T00:00:00Z" });
  save("aria", { item: "r1", at: "2026-12-12T00:00:00Z" }); // her reel in another girl's folder: out of scope
  save("outdoor", { gen: "g-old", by: DAN, at: "2026-12-13T00:00:00Z" });
  save("elena", { gen: "g-adam", by: ADAM, at: "2026-12-14T00:00:00Z" });
  const scope = ["elena", "biker", "outdoor"];
  const src = (map: Record<string, string[]>) => Object.assign(Object.create(m), { sourcesOfRows: async () => new Map(Object.entries(map)) }) as typeof m;
  check("(sl6) made from a reel in her Biker girl folder → Save starts there", await S.homeInside(src({ g1: ["r1"] }), U, scope, ["g1"], DAN), "biker");
  check("(sl6) two rows from reels in two of her folders → the folder holding most (Biker girl: 2 of 3)", await S.homeInside(src({ g1: ["r1"], g2: ["r2"], g3: ["r3"] }), U, scope, ["g1", "g2", "g3"], DAN), "biker");
  check("(sl6) a reel saved only in ANOTHER girl's folder doesn't count → this person's last output folder of hers (Daniel: Outdoor)", await S.homeInside(src({ g1: ["r9"] }), U, scope, ["g1"], DAN), "outdoor");
  check("(sl6) …another person's last one is theirs (Adam: one loose in her own folder)", await S.homeInside(m, U, scope, ["g1"], ADAM), "elena");
  check("(sl6) no person known: the newest output save of hers, whoever saved it", await S.homeInside(m, U, scope, ["g1"], null), "elena");
  check("(sl6) nothing of hers saved yet by this person → null (the caller keeps her own folder)", await S.homeInside(m, U, scope, ["g1"], "p-new"), null);
  check("(sl6) no scope → null", await S.homeInside(m, U, [], ["g1"], DAN), null);

  const M6 = await import("@/lib/saved/model");
  // UA1 REPIN (12-21): the uploads still Imported are their own count between them; one counted as an Original is an original
  check("(sl6) card words: generated, imported, originals — SL7 REPIN: 'to copy' → 'originals'; UA1 REPIN: uploads are 'imported'", [M6.SAVED_COPY.cardWords(11, 6), M6.SAVED_COPY.cardWords(11, 6, 2), M6.SAVED_COPY.cardWords(5, 0), M6.SAVED_COPY.cardWords(6, 6), M6.SAVED_COPY.cardWords(3, 3, 3), M6.SAVED_COPY.cardWords(10, 4, 1, 2), M6.SAVED_COPY.cardWords(1, 1, 0, 1)], ["6 generated · 5 originals", "4 generated · 2 imported · 5 originals", "5 originals", "6 generated", "3 imported", "1 generated · 1 imported · 8 originals", "1 original"]);
  check("(sl6) From's words: All · Generated · Originals · Imported (the keys kept for old links) — SL7 REPIN: 'To copy' → 'Originals'; UA1: + Imported (key uploads)", M6.SAVED_COPY.fromOpts.map(([k, l]) => `${k}=${l}`), ["all=All", "ours=Generated", "trending=Originals", "uploads=Imported"]);
  const rowsT = [{ id: "a", parent_id: null, name: "A", sort: 0, created_at: "" }, { id: "b", parent_id: "a", name: "B", sort: 0, created_at: "" }];
  const savesT = [{ folder_id: "a", item_id: "r", generation_id: null, media_index: -1 }, { folder_id: "b", item_id: null, generation_id: "up1", media_index: -1 }, { folder_id: "b", item_id: null, generation_id: "g1", media_index: -1 }];
  const t = M6.buildTree(rowsT, savesT, undefined, { imported: new Set(["up1"]), original: new Set() });
  check("(sl6) the tree counts the uploads among the outputs (a folder and its parent) — UA1 REPIN: the Imported ones", [t[0].total, t[0].outputs, t[0].imported, t[0].children[0].imported, t[0].upOriginals], [3, 2, 1, 1, 0]);
  const tO = M6.buildTree(rowsT, savesT, undefined, { imported: new Set(), original: new Set(["up1"]) });
  check("(ua1) an upload counted as an Original: counted apart (the card's originals), not Imported", [tO[0].imported, tO[0].upOriginals, M6.SAVED_COPY.cardWords(tO[0].total, tO[0].outputs, tO[0].imported, tO[0].upOriginals)], [0, 1, "1 generated · 2 originals"]);
  const tG = M6.buildTree(rowsT, savesT, undefined, { imported: new Set(), original: new Set() });
  check("(ua1) an upload counted as Generated: a generation like any other", [tG[0].imported, tG[0].upOriginals, M6.SAVED_COPY.cardWords(tG[0].total, tG[0].outputs, tG[0].imported, tG[0].upOriginals)], [0, 0, "2 generated · 1 original"]);
  check("(sl6) …no upload set: not counted (absent)", ["imported" in M6.buildTree(rowsT, [], undefined)[0], "upOriginals" in M6.buildTree(rowsT, [], undefined)[0]], [false, false]);
  const out = (model: string, mode: string, params?: Record<string, unknown>) => ({ row: { id: model, model, mode, ...(params ? { params } : {}) }, saves: [{ folder_id: "x", folder: "X", saved_at: "2026-12-17T00:00:00Z", character_id: null, note: null, saved_by: null }], saved_at: "2026-12-17T00:00:00Z" }) as unknown as import("@/lib/saved/model").SavedOutput;
  const { EDIT_MODE } = await import("@/lib/editedMediaModel");
  const ctx = (from: "ours" | "trending" | "uploads") => ({ more: { ...M6.MORE_NONE, from }, facts: { now: Date.now(), makerOf: () => null, remadeOf: () => false } });
  const froms = ["ours", "trending", "uploads"] as const;
  const passesOf = (o: import("@/lib/saved/model").SavedOutput) => froms.filter((f) => M6.outputPasses(o, ctx(f)));
  // UA1 REPIN (12-21, Bartolic: "uploads should count as uploads/imported unless we move it to other"): an upload is
  // Imported (was To copy / Originals), Generated or an Original once counted so; a generation is Generated
  check("(sl6) UA1 REPIN: an upload is Imported until counted; counted, it is Generated or an Original; a generation is Generated", [
    passesOf(out("upload", EDIT_MODE)), passesOf(out("upload", EDIT_MODE, { saved_as: "generated" })), passesOf(out("upload", EDIT_MODE, { saved_as: "original" })), passesOf(out("upload", EDIT_MODE, { saved_as: "junk" })), passesOf(out("seedream", "image")), passesOf(out("seedream", "image", { saved_as: "original" })),
  ], [["uploads"], ["ours"], ["trending"], ["uploads"], ["ours"], ["ours"]]);
  const entryOf = { item: { id: "r", media: [] }, slide: null, saves: [{ folder_id: "x", folder: "X", saved_at: "2026-12-17T00:00:00Z", character_id: null, note: null, saved_by: null }], saved_at: "2026-12-17T00:00:00Z" } as unknown as import("@/lib/saved/model").SavedEntry;
  check("(ua1) a reel / post saved from Trending is an Original: never Generated, never Imported", froms.filter((f) => M6.entryPasses(entryOf, ctx(f))), ["trending"]);
  const urlU = M6.readSavedUrl(new URLSearchParams("from=uploads"));
  check("(ua1) the address keeps From Imported (from=uploads), there and back", [urlU.more?.from, M6.savedSearch(urlU)], ["uploads", "from=uploads"]);

  const { readFileSync } = await import("node:fs");
  const page = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  const tree = readFileSync("src/components/saved/SavedTree.tsx", "utf8");
  const route = readFileSync("src/app/api/saved/outputs/route.ts", "utf8");
  const feed = readFileSync("src/components/feed/FeedNext.tsx", "utf8");
  // UA1 REPIN: Generated, then the uploads still Imported (their own heading), then the Originals heading over the uploads
  // counted as Originals and the reels
  check("(sl6) the shelves: Generated, Imported, then the Originals heading, the uploads counted so, the reels — one sentinel under all", [
    page.indexOf('data-shelf="generated"') < page.indexOf('data-shelf="imported"') && page.indexOf("data-saved-uploads") < page.indexOf('data-shelf="copy"') && page.indexOf('data-shelf="copy"') < page.indexOf("data-saved-up-originals") && page.indexOf("data-saved-up-originals") < page.indexOf("&& reelGrid(tiles)}") /* RV1 REPIN */,
    (page.match(/\{hasMore && sentinelEl\}/g) ?? []).length,
  ], [true, 1]);
  check("(sl6) every output's foot tag carries its mark (made / upload), named or not", /return \{ name, date, tip, mark: up \? "upload" : "made" \};/.test(page), true);
  check("(sl6) All generations: the pane's row = All saved with From Generated; leaving it puts From back to All", [/generated=\{tree\.folders \? \{ count: Math\.max\(0, tree\.outputs - tree\.imported - tree\.upOriginals\), on: allGenOn, onPick: goAllGenerated \} : null\}/.test(page), /more: \{ \.\.\.MORE_NONE, kind: flt\.kind, from: "ours" \}/.test(page), (page.match(/\.\.\.\(allGenOn \? \{ more: \{ \.\.\.MORE_NONE, kind: flt\.kind \} \} : \{\}\)/g) ?? []).length, /data-all-generated/.test(tree)], [true, true, 2, true]);
  check("(sl6) the Save's start: the route passes the person; the Feed's quick Save asks the server after its own guess", [/findOutputs\(dbSaved\(createAdminClient\(\), \{ columns: user\.actorColumns \}\), user\.id, b\.ok\.urls, actorOf\(user\)\)/.test(route), /findSavedOutputs\(\[it\.url\]\)/.test(feed)], [true, true]);
}

// ── (ef1) EF1 (2026-12-21 — docs/changes/2026-12-21-saved-empty-folder-ef1.md): Empty folder… — every save in a folder and
//    its subfolders leaves Saved in ONE Trash row, both kinds (an output in Trash's pointer too); the folders stay, her
//    folder too (Delete is refused there); other folders, the Trash's own pointers, the store and the rows untouched ──
{
  const TS = await import("@/lib/saved/trash");
  const { MemTrash } = await import("./saved-memdb");
  const mem = new MemSaved();
  const tr = new MemTrash(mem);
  mem.characters.set(ELENA, U);
  mem.charNames.set(ELENA, "Elena");
  const O = (n: number) => `0e000000-0000-4000-8000-00000000000${n}`;
  for (const n of [1, 2, 3]) tr.add(U, O(n));
  const R1 = "profile:instagram:EF1A";
  const R2 = "profile:instagram:EF1B";
  mem.store.set(R1, memItem(R1));
  mem.store.set(R2, memItem(R2));
  const her = await S.createFolder(mem, U, "Elena", null);
  await mem.updateFolder(U, her.id, { character_id: ELENA });
  const sub = await S.createFolder(mem, U, "im.elena", her.id);
  const deep = await S.createFolder(mem, U, "picks", sub.id);
  const keep = await S.createFolder(mem, U, "Keep", null);
  await S.saveItems(mem, U, her.id, [R1]);
  await S.saveItems(mem, U, sub.id, [R1, R2]);
  await S.saveOutputs(mem, U, deep.id, [O(1), O(2)]);
  await S.saveItems(mem, U, keep.id, [R1]);
  await S.saveOutputs(mem, U, keep.id, [O(1)]);
  await TS.trashRows(tr, U, [O(2)], "2026-12-21T10:00:00.000Z");
  check("(ef1) her folder: Delete is refused, so Empty folder… is the way to start fresh", await refused(S.deleteFolder(mem, U, her.id, true)), [409, M.SAVED_ERR.herFolderDelete("Elena")]);

  const calls: [number, unknown][] = [];
  const del = mem.deleteSaves.bind(mem);
  mem.deleteSaves = async (u: string, ids: readonly string[], trash?: { label: string }) => (calls.push([ids.length, trash]), del(u, ids));
  const storeBefore = mem.store.size;
  const gensBefore = JSON.stringify([...tr.gens.values()].map((g) => [g.id, g.trashed_at]));
  const e = await S.emptyFolder(mem, U, her.id);
  check("(ef1) emptied: its 5 saves and its subfolders' (both kinds, O2's hidden one too); the outputs that left named", [e.unsaved, [...e.outputs].sort()], [5, [O(1), O(2)]]);
  check("(ef1) …ONE delete, ONE Trash row named by the count and the path", calls, [[5, { label: "5 saves from Elena" }]]);
  check("(ef1) …the folders stay, her folder still hers", [mem.folderRows.filter((f) => !f.system).map((f) => f.name), mem.folderRows.find((f) => f.id === her.id)?.character_id], [["Elena", "im.elena", "picks", "Keep"], ELENA]);
  check("(ef1) …another folder's saves, the Trash's own pointer, the store and every row untouched", [
    mem.saveRows.filter((x) => x.folder_id === keep.id).map((x) => x.item_id ?? x.generation_id), mem.saveRows.filter((x) => x.folder_id === tr.trashFolderOf(U)?.id).map((x) => x.generation_id), mem.store.size === storeBefore, JSON.stringify([...tr.gens.values()].map((g) => [g.id, g.trashed_at])) === gensBefore,
  ], [[R1, O(1)], [O(2)], true, true]);
  const t = await S.tree(mem, U);
  check("(ef1) …the tree: Elena 0 (her subfolders 0), Keep 2", M.flatTree(t.folders).map((n) => `${n.name}=${n.total}`), ["Elena=0", "im.elena=0", "picks=0", "Keep=2"]);
  check("(ef1) an empty folder: nothing to take out, no delete sent", [await S.emptyFolder(mem, U, her.id), calls.length], [{ unsaved: 0, outputs: [] }, 1]);
  await S.saveItems(mem, U, her.id, [R1]);
  await S.saveItems(mem, U, deep.id, [R2]);
  check("(ef1) a subfolder: its own and its subfolders' only — the parent's save stays", [await S.emptyFolder(mem, U, sub.id), mem.saveRows.filter((x) => x.folder_id === her.id).map((x) => x.item_id), calls.at(-1)], [{ unsaved: 1, outputs: [] }, [R1], [1, { label: "1 save from Elena / im.elena" }]]);
  check("(ef1) another user's folder, the system Trash folder, an unknown id → No such folder", [
    await refused(S.emptyFolder(mem, OTHER, keep.id)), await refused(S.emptyFolder(mem, U, tr.trashFolderOf(U)!.id)), await refused(S.emptyFolder(mem, U, "0e000000-0000-4000-8000-0000000000ff")),
  ], [[404, M.SAVED_ERR.noFolder], [404, M.SAVED_ERR.noFolder], [404, M.SAVED_ERR.noFolder]]);

  // the words
  check("(ef1) the question names the count, says the folders stay and what is kept", [M.SAVED_COPY.emptyConfirm("Katzu", 159, 159), M.SAVED_COPY.emptyConfirm("anna-branding", 343, 19), M.SAVED_COPY.emptyConfirm("walking reels", 1)], [
    "Empty “Katzu”? All 159 saves in it leave Saved, subfolders included — the folders stay. Nothing is deleted: the outputs stay in All generations. Trash keeps it 30 days.",
    "Empty “anna-branding”? All 343 saves in it leave Saved, subfolders included — the folders stay. Nothing is deleted: reels stay on Trending Hub, outputs in All generations. Trash keeps it 30 days.",
    "Empty “walking reels”? Its 1 save leaves Saved, subfolders included — the folders stay. Nothing is deleted: the reel stays on Trending Hub. Trash keeps it 30 days.",
  ]);

  // the wiring
  const { readFileSync } = await import("node:fs");
  const route = readFileSync("src/app/api/saved/folders/route.ts", "utf8");
  const tree = readFileSync("src/components/saved/SavedTree.tsx", "utf8");
  const page = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  const use = readFileSync("src/components/saved/useSaved.ts", "utf8");
  check("(ef1) the route: ?empty=1 → emptyFolder inside the Trash receipt (Undo)", /\(b\.ok\.empty \? emptyFolder\(db, user\.id, b\.ok\.id\) : deleteFolder\(db, user\.id, b\.ok\.id, b\.ok\.force\)\);\s*const \{ value, trash \} = await withTrashReceipt\(run\);/.test(route), true);
  check("(ef1) the menu: Empty folder… right before Delete, off while the folder holds nothing; its own question and button", [
    tree.indexOf('data-row="empty"') > 0 && tree.indexOf('data-row="empty"') < tree.indexOf('data-row="delete"'), /aria-disabled=\{r\.count === 0 \|\| undefined\}/.test(tree), /onClick=\{\(\) => r\.count > 0 && setConfirm\("empty"\)\}/.test(tree), /SAVED_COPY\.emptyConfirm\(r\.name, r\.count, r\.outputs\)/.test(tree), /"data-empty-go": true/.test(tree),
  ], [true, true, true, true, true]);
  check("(ef1) the page passes onEmpty; the client offers Undo and tells the saved marks", [/onDelete, onEmpty \}\}/.test(page), /&empty=1`, \{ method: "DELETE" \}\)\s*\.then\(undoable\)\s*\.then\(\(a\) => \(tell\(a\.outputs \?\? \[\]\), a\)\)\s*\.finally\(rereadTree\)/.test(use)], [true, true]);
}

// ── (ao6) the connector's save_to_folder: the app's Save, from Claude (lib/mcp/appSave.ts) ──
{
  const A = await import("@/lib/mcp/appSave");
  const { MemTrash } = await import("./saved-memdb");
  const mem = new MemSaved();
  const tr = new MemTrash(mem);
  for (const [id, name] of [[ELENA, "Elena"], [ISA, "Isa"]]) {
    mem.characters.set(id, U);
    mem.charNames.set(id, name);
  }
  const O = (n: number) => `0f000000-0000-4000-8000-00000000000${n}`;
  for (const n of [1, 2]) tr.add(U, O(n), { character_id: ISA });
  tr.add(U, O(3), { character_id: ELENA });
  tr.add(U, O(4), { character_id: ISA, status: "processing" });
  tr.add(U, O(5), { character_id: ISA, trashed_at: "2026-12-20T00:00:00.000Z" });
  tr.add(OTHER, O(6), { character_id: ISA });
  const isa = await S.createFolder(mem, U, "Isa", null);
  await mem.updateFolder(U, isa.id, { character_id: ISA });
  const uni = await S.createFolder(mem, U, "real uni girl", isa.id);
  const elena = await S.createFolder(mem, U, "Elena", null);
  await mem.updateFolder(U, elena.id, { character_id: ELENA });
  const free = await S.createFolder(mem, U, "Free", null);
  const save = (ids: string[], a: { folder?: string; folder_name?: string; anyway?: boolean }) => A.saveFound(mem, U, { ids, missing: [] }, a);
  const words = (p: Promise<unknown>) => p.then(() => "saved", (e: Error) => `${e.name}: ${e.message}`);
  const inFolder = (id: string) => mem.saveRows.filter((x) => x.folder_id === id).map((x) => x.generation_id).sort();

  const a = await save([O(1), O(2), O(1), O(4), O(5), O(6)], { folder_name: "isa/real uni girl" });
  check("(ao6) saved by the folder's path; running, in the Trash, another account's → not_saved in words", [a.folder.path, a.saved, a.already_there, a.generations, a.not_saved, inFolder(uni.id), "note" in a],
    ["Isa / real uni girl", 2, 0, [O(1), O(2)], [{ file: O(4), why: A.SAVE_TOOL_WORDS.notDone }, { file: O(5), why: A.SAVE_TOOL_WORDS.trashed }, { file: O(6), why: A.SAVE_TOOL_WORDS.notDone }], [O(1), O(2)], false]);
  const b = await save([O(1), O(2)], { folder: uni.id });
  check("(ao6) again, by id: already there, no second pointer", [b.saved, b.already_there, inFolder(uni.id).length], [0, 2, 2]);
  const g = await words(save([O(3)], { folder: uni.id }));
  check("(ao6) made for another character: refused with the question and her own folder, nothing written", [/^McpRefusal: This was made for Elena\. .*anyway: true/.test(g), g.includes(elena.id), g.endsWith("Nothing was saved."), inFolder(uni.id).length], [true, true, true, 2]);
  check("(ao6) anyway: true (the person's yes) → saved", [(await save([O(3)], { folder: uni.id, anyway: true })).saved, inFolder(uni.id).length], [1, 3]);
  check("(ao6) a folder in no character's folder: saved, with the Content Tracker's note", ((x) => [x.saved, /Content Tracker/.test(x.note ?? "")])(await save([O(1)], { folder: free.id })), [1, true]);
  const none = await Promise.all([words(save([O(1)], {})), words(save([O(1)], { folder: uni.id, folder_name: "Isa" })), words(save([O(1)], { folder_name: "Katzu" })), words(save([O(1)], { folder: O(9) })), words(save([O(4)], { folder: uni.id }))]);
  check("(ao6) no folder, two ways, an unknown name or id, nothing that can be saved → refused in words", none.map((w) => w.startsWith("McpRefusal: ") && w.endsWith("Nothing was saved.")), [true, true, true, true, true]);
}

// ── (rv1) RV1 (2027-01-02 — docs/changes/2027-01-02-saved-recent-rv1.md): Recently saved — everything in one list, newest
//    first, day by day: the address, the order and the pages (the saved order's own), the days, what waits for a page ──
{
  const u = M.readSavedUrl(new URLSearchParams("sort=recent"));
  check("(rv1) the address keeps it; it is its own button, not a row of the Sort menu; the route's read = the saved order", [u.sort, M.savedSearch(u), M.SORTS.includes("recent"), M.windowedList(u, "recent"), M.windowedList({ ...u, q: "x" }, "recent")], ["recent", "sort=recent", false, true, false]);
  const at = (d: number, h: number) => new Date(2027, 0, d, h).toISOString();
  type X = { id: string; at: string | null; shelf: "generated" | "imported" | "original" };
  const x = (id: string, when: string | null, shelf: X["shelf"]): X => ({ id, at: when, shelf });
  const items = [x("g1", at(2, 9), "generated"), x("g2", at(1, 20), "generated"), x("u1", at(2, 8), "imported"), x("r1", at(2, 10), "original"), x("r2", at(2, 10), "original"), x("r3", at(1, 21), "original"), x("?", null, "original")];
  const say = (ds: ReturnType<typeof V.recentDaysOf<X>>) => ds.map((d) => [new Date(d.day).getDate(), d.blocks.map((b) => `${b.shelf}: ${b.items.map((i) => i.id).join(" ")}`)]);
  check("(rv1) the local days, newest first; in a day one block per kind, the kind saved last first; the same moment: as given; no date: last", say(V.recentDaysOf(items)).slice(0, 2), [[2, ["original: r1 r2", "generated: g1", "imported: u1"]], [1, ["original: r3", "generated: g2"]]]);
  check("(rv1) … the one without a date is the last", V.recentDaysOf(items).at(-1)!.blocks.map((b) => b.items.map((i) => i.id)), [["?"]]);
  const pageOf = (es: string[], os: string[], et: number, ot: number) => V.recentFloorOf({ entries: es.map((saved_at) => ({ saved_at })), outputs: os.map((saved_at) => ({ saved_at })), offset: 0, limit: 2, entry_total: et, output_total: ot } as never);
  check("(rv1) the floor: where the list that reaches back the least ends; a list all in sets none; nothing missing = no floor", [pageOf([at(2, 9), at(2, 8)], [at(2, 7), at(1, 1)], 9, 9), pageOf([at(2, 9), at(2, 8)], [at(1, 1)], 2, 1), pageOf([at(2, 9), at(2, 8)], [at(1, 1)], 3, 1), V.recentFloorOf(null)], [Date.parse(at(2, 8)), -Infinity, Date.parse(at(2, 8)), -Infinity]);
  check("(rv1) what is drawn: at or after it", [V.sinceFloor(items, Date.parse(at(2, 9))).map((i) => i.id), V.sinceFloor(items, -Infinity).length], [["g1", "r1", "r2"], items.length]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
