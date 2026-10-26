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
  check("(a) the meta: distinct reels, the folder count", M.treeMeta(saves, rows), { reels: 4, folders: 6 });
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
  check("(h) folder delete: ?id (&force=1)", [M.readFolderDelete(new URLSearchParams(`id=${F}&force=1`)), M.readFolderDelete(new URLSearchParams(`id=${F}`)), M.readFolderDelete(new URLSearchParams("id=x"))], [{ ok: { id: F, force: true } }, { ok: { id: F, force: false } }, { error: "Send ?id=<folder id>[&force=1]." }]);
  check("(h) save: ids deduped, the agency's id shapes; the note trimmed (empty → null); refusals", [
    M.readSaveBody({ folder_id: F, ids: ["-1004285810078:3095", "profile:instagram:DAbc", "-1004285810078:3095"], character_id: ELENA, note: "  rain  " }),
    M.readSaveBody({ folder_id: F, ids: ["a"], note: "   " }),
    M.readSaveBody({ folder_id: F, ids: [] }), M.readSaveBody({ folder_id: F, ids: ["bad id!"] }), M.readSaveBody({ folder_id: F, ids: Array.from({ length: 201 }, (_, i) => `x:${i}`) }),
    M.readSaveBody({ folder_id: F, ids: ["a"], character_id: "elena" }), M.readSaveBody({ folder_id: F, ids: ["a"], note: "x".repeat(2001) }), M.readSaveBody({ ids: ["a"] }),
  ], [
    { ok: { folder_id: F, ids: ["-1004285810078:3095", "profile:instagram:DAbc"], character_id: ELENA, note: "rain" } },
    { ok: { folder_id: F, ids: ["a"], character_id: null, note: null } },
    { error: M.SAVED_ERR.badIds(200) }, { error: M.SAVED_ERR.badIds(200) }, { error: M.SAVED_ERR.badIds(200) },
    { error: M.SAVED_ERR.badCharacter }, { error: M.SAVED_ERR.noteLong(2000) }, { error: "Send { folder_id, ids[], character_id?, note? }." },
  ]);
  check("(h) move: from ≠ to; unsave: folder_id null = every folder", [
    M.readMoveBody({ from: F, to: G, ids: ["a"] }), M.readMoveBody({ from: F, to: F, ids: ["a"] }), M.readMoveBody({ from: F, ids: ["a"] }),
    M.readUnsaveBody({ folder_id: null, ids: ["a"] }), M.readUnsaveBody({ folder_id: F, ids: ["a", "a"] }), M.readUnsaveBody({ folder_id: "x", ids: ["a"] }),
  ], [
    { ok: { from: F, to: G, ids: ["a"] } }, { error: M.SAVED_ERR.sameFolder }, { error: "Send { from, to, ids[] } (folder ids)." },
    { ok: { folder_id: null, ids: ["a"] } }, { ok: { folder_id: F, ids: ["a"] } }, { error: "Send { folder_id (null = every folder), ids[] }." },
  ]);
  check("(h) the list query: folder, recursive, the filters, the limit (≤ 1000)", [
    M.readListQuery(new URLSearchParams(`folder=${F}&recursive=1&type=carousel&character=${ELENA}&sort=length&q=rain&limit=50`)),
    M.readListQuery(new URLSearchParams("folder=x&type=video&sort=nope&limit=5000")),
  ], [
    { folder: F, recursive: true, filters: { type: "carousel", character: ELENA, sort: "length", q: "rain" }, limit: 50 },
    { folder: null, recursive: false, filters: { type: null, character: null, sort: "saved", q: "" }, limit: 1000 },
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
  check("(i) the words", [M.SAVED_COPY.meta(1, 1), M.SAVED_COPY.meta(12, 3), M.SAVED_COPY.savedTo("Anna / walking reels"), M.SAVED_COPY.emptyAll, M.SAVED_COPY.deleteConfirm("rain", 6)], [
    "1 reel in 1 folder", "12 reels in 3 folders", "Saved to Anna / walking reels", "Save reels from Trending into folders of your own. Nothing is copied twice.", "Delete “rain”? Its 6 saved reels leave Saved — the reels stay on Trending.",
  ]);
}

// ── (j) the tables missing (phase-bg not applied): "Saved is being set up" ─────────────────────────────────────────────
{
  const { savedFail } = await import("@/lib/saved/route");
  // a fake admin whose every read answers PostgREST's "relation does not exist"
  const q: Record<string, unknown> = {};
  for (const k of ["select", "eq", "in", "order", "range", "is", "gt", "limit"]) q[k] = () => q;
  (q as { then: unknown }).then = (res: (v: unknown) => void) => res({ data: null, error: { code: "PGRST205", message: "Could not find the table 'public.saved_folders'" } });
  const admin = { from: () => q } as unknown as import("@supabase/supabase-js").SupabaseClient;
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
  check("(k) saves(): the reels' pointers only", (await mem.saves(U)).length, 0);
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
    const { admin, log } = recorder((table) => (table === "generations" ? { data: [{ id: G(1), trashed_at: "2026-10-24T09:00:00.000Z" }] } : {}));
    await TS.restoreRows(TS.dbTrash(admin), U, [G(1)]);
    check("(k) the queries of Restore (the rows, the mark cleared, the pointers removed)", shape(log), [
      `generations: select("id, trashed_at").eq("user_id", "${U}").is("archived_at", null).in("id", ["${G(1)}"])`,
      `generations: update({"trashed_at":null}).eq("user_id", "${U}").in("id", ["${G(1)}"])`,
      `saved_items: delete().eq("user_id", "${U}").in("generation_id", ["${G(1)}"])`,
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
      `saved_folders: select("id, parent_id, name, sort, created_at, updated_at").eq("user_id", "${U}").is("system", null).order("created_at", {"ascending":true}).order("id", {"ascending":true}).range(0, 999)`,
      `saved_folders: select("id, parent_id, name, sort, created_at, updated_at").eq("user_id", "${U}").order("created_at", {"ascending":true}).order("id", {"ascending":true}).range(0, 999)`,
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
    renderToStaticMarkup(h(SavedTree, { tree: nodes, reels: 0, selected: trashOn ? "trash" : null, open: new Set<string>(), onToggle: () => {}, onSelect: () => {}, onCreate: noop, onRename: noop, onMoveFolder: () => {}, onDelete: noop, trash: { count }, trashOn, onTrash: () => {} }));
  const p1 = pane(false, 3);
  const rows = [...p1.matchAll(/data-folder="([^"]*)"/g)].map((m) => m[1]);
  check("(k) the pane: All saved, the folders, then Trash LAST", rows, ["", "a", "trash"]);
  const trow = p1.slice(p1.indexOf('data-folder="trash"') - 200);
  check("(k) the Trash row: the name, the count, no ⋯ menu, no chevron button", [trow.includes(">Trash<"), trow.includes('<span class="k">3</span>'), trow.includes("data-folder-menu"), trow.includes('<button type="button" class="svd-cv"')], [true, true, false, false]);
  const p2 = pane(true, 0);
  check("(k) Trash open: its row lit, All saved not; no count at 0", [/class="lib-frow svd-trow on" aria-current="true"/.test(p2), /class="lib-frow on"/.test(p2), p2.slice(p2.indexOf('data-folder="trash"')).includes('class="k"')], [true, false, false]);
}

// VT2 (2026-10-25 — designer round 11 + Daniel's changes A and B): Saved's Sound and Select left its rows (the app's one
// volume in the floating control; the hover box / the hold enter Select mode, Done leaves it)
{
  const { readFileSync } = await import("node:fs");
  const page = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  check("VT2 Saved: no Sound / Select buttons, no rs.trending.sound pref; Done on the set bar and the phone's summary", [
    /SoundButton|SelectButton|SOUND_KEY|rs\.trending\.sound|useStripTools/.test(page), /onDone=\{endSelect\}\s*\/>/.test(page), /<PhoneSelSummary bar=\{bar\} onSelectAll=\{selectAll\} onDone=\{endSelect\} \/>/.test(page),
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
    /const selOn = selectModeOn\(picks\);/.test(page), /const clearSel = endSelect;/.test(page), /setPicks\(\(p\) => \(p \? new Map\(\) : p\)\);\s*clearInputs\("set"\);/.test(page),
  ], [true, true, false]);
  check("SP1 Saved: a paint sets reels (setPickOf; a carousel never — Trending's `selectable`); the grid gets it; the way in (hold, box, a paint's first reel) starts the Copy sheet shut", [
    /const paintPick = \(id: string, value: boolean\) => \{\s*const r = rowById\.get\(id\);\s*if \(!r \|\| !selectable\(r\)\) return;\s*setPicks\(\(p\) => \(p \? setPickOf\(p, id, r, value\) : p\)\);/.test(page), /onHold=\{holdSelect\}\s*onPaint=\{paintPick\}/.test(page),
    /const holdSelect = \(id: string\) => \{[\s\S]{0,260}setCopyOpen\(false\);\s*setPicks\(new Map\(\[\[id, r\]\]\)\);/.test(page),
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

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
