// MCP saved golden (slice SV1, 2026-10-19 — opus5-changes/2026-10-19-saved/BRIEF.md §5; docs/SAVED.md) — offline, free,
// NO network: the Saved store a memory one (scripts/saved-memdb.ts), the marks a memory one, the MCP protocol over the
// SDK's InMemoryTransport with the saved group registered (registerSaved + its deps).
//   A  tools/list: the eight tools, each once, each described, every input field described; facts only (no "you should")
//   B  every tool's answer shape, pinned (the keys, in order) — list_saved_folders · list_saved · save_items ·
//      unsave_items · move_saved · create_saved_folder · rename_saved_folder · delete_saved_folder
//   C  the behaviour through the tools: a path created on save, a second save = already, also_in, done_for (a mark by
//      hand), for {id, name}, recursive, move with `to` created, delete refused then forced, the refusals as isError in
//      words (a bad id is a schema refusal; another user's folder is never seen)
//   D  AR5 (2026-10-24) the Feed's Trash: list_feed (the Feed: no failed / cancelled job, nothing in Trash; include:
//      "trash" adds them with trashed_at; the compact view; next_cursor) · feed_trash (short ids resolved; already /
//      missing; the Trash folder kept out of list_saved_folders) · feed_restore; before phase-bk: feed_trash and include
//      "trash" refused in words, list_feed as before; another owner's jobs never touched
//   E  SO1 (2026-10-28) the owner's own jobs in any folder: job_ids on save_items / unsave_items / move_saved (a short id
//      resolved; neither list → refused; one count over both kinds; another owner's job / an unknown id → missing),
//      list_saved's outputs (jobCompact + saves) + output_count + type "output", list_saved_folders' reels / outputs, a
//      job in Trash hidden and back after feed_restore, delete with force keeps every job
//   F  PI1 (2026-10-28) a picture of a post by itself: tools/list (the ids' words name `<id>#<n>`, 1-based), save_items
//      { ids: ["<id>#2"] } (its own pointer; again = already; past the end / #0 → missing / a schema refusal), list_saved's
//      picture / pictures (the post and its picture two items), list_saved_folders counting it, move_saved / unsave_items
//      on that exact save (the whole post's untouched); before phase-bq: refused in the pictures' words, a whole post saves
//                                                                       npm run mcp:saved-golden   (exit 0 = all passed)
globalThis.fetch = (async (input: unknown) => {
  throw new Error(`the golden tried the network: ${String(input).slice(0, 80)}`);
}) as typeof fetch;

const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
const T = await import("@/lib/mcp/tools/saved");
const { keysOfItem } = await import("@/lib/trending/marks");
const { MemSaved, MemTrash, memItem } = await import("./saved-memdb");
const { IdError } = await import("@/lib/mcp/ids");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
let pass = 0;
const fails: string[] = [];
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else fails.push(`${name}\n  got  ${g}\n  want ${w}`);
  console.log(`${g === w ? "PASS" : "FAIL"}  ${name}`);
}

const U = "11111111-1111-4111-8111-111111111111";
const OTHER = "99999999-9999-4999-8999-999999999999";
const ELENA = "22222222-2222-4222-8222-222222222222";
const R1 = "profile:instagram:AAA1";
const R2 = "profile:instagram:BBB2";
const R3 = "-1004285810078:3095";

const mem = new MemSaved();
const trash = new MemTrash(mem);
mem.characters.set(ELENA, U);
mem.store.set(R1, memItem(R1, { author_handle: "@lena.moves", media: [{ ...memItem(R1).media[0], duration_seconds: 9 }] }));
mem.store.set(R2, memItem(R2, { author_handle: "@maya.daily" }));
mem.store.set(R3, memItem(R3, { author_handle: "@jules", source: "telegram", original_url: "" }));
// a done mark by hand on R1 for Elena (keysOfItem's first key — the post key)
const markKey = keysOfItem(mem.store.get(R1)!)[0];
const marks: Any = {
  read: async (_u: string, keys: string[]) => (keys.includes(markKey) ? [{ user_id: U, source_key: markKey, character_id: ELENA, run_id: null, marked_at: "2026-10-19T08:00:00Z" }] : []),
  upsert: async () => {
    throw new Error("golden: no mark is written");
  },
  remove: async () => false,
  characters: async (u: string) => (u === U ? [{ id: ELENA, name: "Elena/Valentine", agency_names: ["Elena"] }] : []),
  ownsRun: async () => false,
};

async function connect(userId: string) {
  const server = new McpServer({ name: "golden", version: "0" });
  const ctx: Any = { userId, tokenId: "t", tokenName: "golden", admin: {}, guard: {} };
  // AR5: the Trash over the same memory; a job id resolves as get_job's would (a uuid as is; 4+ hex → the owner's one job)
  const resolveJob = async (_admin: unknown, uid: string, raw: string) => {
    const t = raw.trim().toLowerCase();
    if (/^[0-9a-f-]{36}$/.test(t)) return t;
    const hits = [...trash.gens.values()].filter((g) => g.user_id === uid && g.id.replace(/-/g, "").startsWith(t.replace(/-/g, "")));
    if (hits.length !== 1) throw new IdError(`No job "${raw}" in this account (list_jobs has yours).`);
    return hits[0].id;
  };
  T.registerSaved(server, ctx, { saved: () => mem, marks: () => marks, trash: () => trash, resolveJob });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "golden", version: "0" });
  await client.connect(b);
  return client;
}
const client = await connect(U);
const call = async (name: string, args: Any = {}, c = client) => {
  const r: Any = await c.callTool({ name, arguments: args });
  const text = String(r.content?.[0]?.text ?? "");
  let body: Any = r.structuredContent;
  if (!body) {
    try {
      body = JSON.parse(text);
    } catch {
      body = {};
    }
  }
  return { err: r.isError === true, text, body };
};
const keys = (o: Any) => (o && typeof o === "object" ? Object.keys(o) : null);

// ── A. tools/list ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const list = await client.listTools();
  const all = list.tools as Any[];
  check("A the eleven tools (SV1's eight + AR5's list_feed · feed_trash · feed_restore), each once, in order", all.map((x) => x.name), [...T.SAVED_TOOL_NAMES]);
  check("A each described (≥ 60 chars), every input field described", all.map((x) => x.description.length >= 60 && Object.values(x.inputSchema?.properties ?? {}).every((p: Any) => typeof p.description === "string" && p.description.length > 5)), all.map(() => true));
  check("A facts only: no steering words", all.filter((x) => /\byou should\b|\balways\b|\bnever forget\b|\bmake sure\b/i.test(x.description)).map((x) => x.name), []);
  check("A the read tools say so (readOnlyHint)", all.filter((x) => x.annotations?.readOnlyHint).map((x) => x.name), ["list_saved_folders", "list_saved", "list_feed"]);
}

// ── B / C. the answers ───────────────────────────────────────────────────────────────────────────────────────────────
{
  const empty = await call("list_saved_folders");
  // SO1 repin: + outputs (the saved jobs)
  check("B list_saved_folders (empty): {folders, reels, outputs, folder_count}", [empty.err, keys(empty.body), empty.body.folders], [false, ["folders", "reels", "outputs", "folder_count"], []]);

  const s1 = await call("save_items", { folder: "Anna/walking reels", ids: [R1, R2, "profile:instagram:NOPE"], character: ELENA, note: "slow" });
  check("B save_items: {folder {id, path}, saved, already, missing, created}", [s1.err, keys(s1.body), keys(s1.body.folder)], [false, ["folder", "saved", "already", "missing", "created"], ["id", "path"]]);
  check("C save_items: the path created (2 levels), 2 saved, the missing id named", [s1.body.folder.path, s1.body.created, s1.body.saved, s1.body.already, s1.body.missing], ["Anna/walking reels", 2, 2, 0, ["profile:instagram:NOPE"]]);
  const s2 = await call("save_items", { folder: "anna/WALKING REELS", ids: [R1] });
  check("C save_items again (case aside): already, nothing created, no second pointer", [s2.body.saved, s2.body.already, s2.body.created, mem.saveRows.length], [0, 1, 0, 2]);
  await call("save_items", { folder: "Anna", ids: [R1, R3] });

  const lf = await call("list_saved_folders");
  // SO1 repin: + outputs per folder
  check("B list_saved_folders: each {id, path, level, reels, outputs, own}", keys(lf.body.folders[0]), ["id", "path", "level", "reels", "outputs", "own"]);
  check("C list_saved_folders: the tree order, paths with '/', the counts", lf.body.folders.map((f: Any) => `${f.path}|${f.level}|${f.reels}|${f.own}`), ["Anna|1|3|2", "Anna/walking reels|2|2|2"]);
  check("C list_saved_folders: the overall counts", [lf.body.reels, lf.body.folder_count], [3, 2]);

  const ls = await call("list_saved", { folder: "Anna/walking reels" });
  // SO1 repin: + outputs (the saved jobs) and output_count
  check("B list_saved: {folder, recursive, items, outputs, count, output_count, total}", [ls.err, keys(ls.body)], [false, ["folder", "recursive", "items", "outputs", "count", "output_count", "total"]]);
  const r1 = ls.body.items.find((x: Any) => x.id === R1);
  // PI1 repin: + picture (n, 1-based — null = the whole post / a reel) and pictures (the post's count) after type
  check("B list_saved's item: id · type · picture · pictures · handle · seconds · folder · also_in? · for · note · done_for · saved_at", [keys(r1), r1.picture, r1.pictures], [["id", "type", "picture", "pictures", "handle", "seconds", "folder", "for", "note", "done_for", "saved_at"], null, 1]);
  check("C list_saved: for {id, name}, the note, done_for (a mark by hand), the length", [r1.for, r1.note, r1.done_for, r1.seconds, r1.handle], [{ id: ELENA, name: "Elena/Valentine" }, "slow", [ELENA], 9, "@lena.moves"]);
  const lsAll = await call("list_saved", {});
  const r1all = lsAll.body.items.find((x: Any) => x.id === R1);
  check("C list_saved with no folder: every reel once; also_in names the other folder", [lsAll.body.folder, lsAll.body.count, r1all.folder, r1all.also_in], [null, 3, "Anna", ["Anna/walking reels"]]);
  const rec = await call("list_saved", { folder: "Anna", recursive: true, limit: 2 });
  check("C list_saved recursive + limit: count 2, total 3", [rec.body.recursive, rec.body.count, rec.body.total], [true, 2, 3]);
  const lsChar = await call("list_saved", { character: ELENA });
  check("C list_saved character: the saves made for her", lsChar.body.items.map((x: Any) => x.id).sort(), [R1, R2].sort());

  const mv = await call("move_saved", { from: "Anna/walking reels", to: "Elena/gym", ids: [R1, R2] });
  check("B move_saved: {moved, already, to {id, path}}", [mv.err, keys(mv.body), keys(mv.body.to)], [false, ["moved", "already", "to"], ["id", "path"]]);
  check("C move_saved: `to` created; both moved", [mv.body.to.path, mv.body.moved, mv.body.already], ["Elena/gym", 2, 0]);
  const mv2 = await call("move_saved", { from: "Anna", to: "Elena/gym", ids: [R1] });
  check("C move_saved: a reel already in `to` leaves `from` (already)", [mv2.body.moved, mv2.body.already, mem.saveRows.filter((x) => x.item_id === R1).length], [0, 1, 1]);

  const un = await call("unsave_items", { folder: "Anna", ids: [R3] });
  check("B unsave_items: {folder, removed}", [un.err, keys(un.body), un.body], [false, ["folder", "removed"], { folder: "Anna", removed: 1 }]);

  const cf = await call("create_saved_folder", { path: "Elena/gym/night" });
  check("B create_saved_folder: {id, path, created}", [keys(cf.body), cf.body.path, cf.body.created], [["id", "path", "created"], "Elena/gym/night", 1]);
  const rn = await call("rename_saved_folder", { folder: "Elena/gym/night", name: "  late night " });
  check("B rename_saved_folder: {id, path}", [keys(rn.body), rn.body.path], [["id", "path"], "Elena/gym/late night"]);

  const del1 = await call("delete_saved_folder", { id: "Elena" });
  check("C delete_saved_folder: holding saves → refused in words (isError)", [del1.err, del1.text], [true, "That folder holds 2 saved reels — remove them first, or delete with force (the reels stay on Trending)."]);
  const storeSize = mem.store.size;
  const del2 = await call("delete_saved_folder", { id: "Elena", force: true });
  check("B delete_saved_folder: {path, folders, unsaved}; the store's reels stay", [keys(del2.body), del2.body, mem.store.size === storeSize], [["path", "folders", "unsaved"], { path: "Elena", folders: 3, unsaved: 2 }, true]);

  // refusals
  const bad = await call("save_items", { folder: "Anna", ids: ["bad id!"] });
  check("C a bad trending id: a schema refusal (isError), nothing saved", [bad.err, mem.saveRows.length], [true, 0]);
  const deep = await call("create_saved_folder", { path: "a/b/c/d/e" });
  check("C five levels: refused in words", [deep.err, deep.text], [true, "Folders go 4 levels deep at most."]);
  const notChar = await call("save_items", { folder: "Anna", ids: [R2], character: "elena" });
  check("C a character that is not an id: refused in words", [notChar.err, notChar.text], [true, "character is a character's id (list_characters)."]);
  const missing = await call("unsave_items", { folder: "Nope", ids: [R1] });
  check("C an unknown folder: refused in words (never created by unsave)", [missing.err, missing.text, (await mem.folders(U)).some((f) => f.name === "Nope")], [true, "No such folder in your Saved (list_saved_folders has yours).", false]);
  const other = await connect(OTHER);
  const o = await call("list_saved_folders", {}, other);
  const o2 = await call("list_saved", { folder: "Anna" }, other);
  check("C another user sees none of it", [o.body.folders, o2.err], [[], true]);
}

// ── D. AR5: the Feed's Trash ─────────────────────────────────────────────────────────────────────────────────────────
{
  const J = (n: number) => `ab${n}00000-0000-4000-8000-000000000000`;
  const at = (m: number) => `2026-10-24T08:${String(m).padStart(2, "0")}:00.000Z`;
  trash.add(U, J(1), { created_at: at(1) });
  trash.add(U, J(2), { created_at: at(2), mode: "swap", image_urls: ["https://storage.realstagram.ai/generations/u/x/output_0.png"] });
  trash.add(U, J(3), { created_at: at(3), status: "failed", error: "the key was refused", image_urls: null });
  trash.add(U, J(4), { created_at: at(4), status: "cancelled", image_urls: null });
  trash.add(U, J(5), { created_at: at(5), status: "processing", image_urls: null });
  trash.add(OTHER, J(6), { created_at: at(6) });

  const f0 = await call("list_feed", {});
  check("D list_feed: {jobs, count}; each job compact (get_job's view)", [f0.err, keys(f0.body), keys(f0.body.jobs[0])?.slice(0, 6)], [false, ["jobs", "count"], ["id", "short_id", "status", "done", "kind", "mode"]]);
  check("D list_feed: the Feed — no failed / cancelled job, a running one in, newest first; another owner's never", f0.body.jobs.map((j: Any) => `${j.id.slice(0, 3)}:${j.status}`), ["ab5:running", "ab2:done", "ab1:done"]);

  const t1 = await call("feed_trash", { ids: ["ab10", J(2), J(6), "ffff"] });
  check("D feed_trash: {trashed, already, missing} — a short id resolved; another owner's job and an unknown id = missing", [t1.err, keys(t1.body), t1.body], [false, ["trashed", "already", "missing"], { trashed: 2, already: 0, missing: ["ffff", J(6)] }]);
  check("D … nothing deleted: the rows marked, one pointer each in the ONE Trash folder; the other owner's row untouched", [
    trash.gens.size, !!trash.gens.get(J(1))!.trashed_at, !!trash.gens.get(J(2))!.trashed_at, trash.gens.get(J(6))!.trashed_at, trash.pointersOf(U).length, mem.folderRows.filter((f) => f.system === "trash").length,
  ], [6, true, true, null, 2, 1]);
  const t2 = await call("feed_trash", { ids: [J(1)] });
  check("D feed_trash again: already", t2.body, { trashed: 0, already: 1, missing: [] });
  const f1 = await call("list_feed", {});
  check("D list_feed after: the trashed ones gone from the Feed", f1.body.jobs.map((j: Any) => j.id.slice(0, 3)), ["ab5"]);
  const f2 = await call("list_feed", { include: "trash" });
  check("D list_feed include \"trash\": the Trash too, each with trashed_at", f2.body.jobs.map((j: Any) => `${j.id.slice(0, 3)}:${j.trashed_at ? "T" : "-"}`), ["ab5:-", "ab2:T", "ab1:T"]);
  const f3 = await call("list_feed", { include: "trash", mode: "swap" });
  check("D list_feed filters: mode", f3.body.jobs.map((j: Any) => j.id.slice(0, 3)), ["ab2"]);
  const f4 = await call("list_feed", { include: "trash", limit: 2 });
  check("D list_feed: a full page answers next_cursor (the last job's created_at)", [f4.body.count, f4.body.next_cursor], [2, at(2)]);
  const lf = await call("list_saved_folders");
  check("D the Trash folder never shows among the Saved folders", lf.body.folders.map((f: Any) => f.path).includes("Trash"), false);

  const r1 = await call("feed_restore", { ids: [J(1), J(5), "ab60"] });
  check("D feed_restore: {restored, already, missing} — one back, one never in Trash, the other owner's short id unknown here", [r1.err, keys(r1.body), r1.body], [false, ["restored", "already", "missing"], { restored: 1, already: 1, missing: ["ab60"] }]);
  check("D … back in the Feed, its pointer gone", [(await call("list_feed", {})).body.jobs.map((j: Any) => j.id.slice(0, 3)), trash.pointersOf(U).map((p) => p.generation_id)], [["ab5", "ab1"], [J(2)]]);
  const bad = await call("feed_trash", { ids: [] });
  check("D feed_trash with no ids: a schema refusal (isError)", bad.err, true);

  // before phase-bk
  trash.missing = true;
  const m1 = await call("feed_trash", { ids: [J(1)] });
  const m2 = await call("list_feed", { include: "trash" });
  const m3 = await call("list_feed", {});
  check("D before phase-bk: feed_trash refused in words, nothing written", [m1.err, m1.text, trash.gens.get(J(1))!.trashed_at], [true, "The Trash migration is not applied yet — nothing was moved.", null]);
  check("D … include \"trash\" refused in words; list_feed as before", [m2.err, m2.text, m3.err, m3.body.count > 0], [true, "The Trash migration is not applied yet — nothing is in Trash.", false, true]);
  trash.missing = false;
}

// ── E. SO1 (2026-10-28): the owner's own jobs in any Saved folder ───────────────────────────────────────────────────
{
  const J = (n: number) => `ab${n}00000-0000-4000-8000-000000000000`;
  const list = await client.listTools();
  const tool = (n: string) => (list.tools as Any[]).find((x) => x.name === n);
  check("E tools/list: save_items / unsave_items / move_saved take job_ids (described), ids no longer required", ["save_items", "unsave_items", "move_saved"].map((n) => [
    typeof tool(n).inputSchema.properties.job_ids?.description === "string", (tool(n).inputSchema.required ?? []).includes("ids"), (tool(n).inputSchema.required ?? []).includes("job_ids"),
  ]), [[true, false, false], [true, false, false], [true, false, false]]);
  check("E tools/list: list_saved's type takes \"output\"", tool("list_saved").inputSchema.properties.type.enum, ["reel", "carousel", "output"]);

  const none = await call("save_items", { folder: "Jobs/best" });
  check("E save_items with neither ids nor job_ids: refused in words (isError), no folder made", [none.err, none.text, (await mem.folders(U)).some((f) => f.name === "Jobs")], [true, "Give ids (trending reels), job_ids (your jobs), or both.", false]);
  const s1 = await call("save_items", { folder: "Jobs/best", job_ids: ["ab10", J(6), "ffff"], note: "pick" });
  check("E save_items job_ids: a short id resolved and saved; another owner's job and an unknown id = missing; the path created", [s1.err, keys(s1.body), s1.body.saved, s1.body.already, s1.body.missing, s1.body.created, s1.body.folder.path], [
    false, ["folder", "saved", "already", "missing", "created"], 1, 0, [J(6), "ffff"], 2, "Jobs/best",
  ]);
  const p1 = mem.saveRows.filter((x) => x.generation_id === J(1) && x.folder_id === s1.body.folder.id);
  check("E … one pointer: generation_id = the job, item_id null, the note", p1.map((x) => [x.item_id, x.note]), [[null, "pick"]]);
  const s2 = await call("save_items", { folder: "jobs/BEST", ids: [R2], job_ids: [J(1), J(5)] });
  check("E save_items both lists: one count over both kinds (R2 + J5 new, J1 already)", [s2.body.saved, s2.body.already, s2.body.missing, s2.body.created], [2, 1, [], 0]);

  const ls = await call("list_saved", { folder: "Jobs/best" });
  check("E list_saved: {folder, recursive, items, outputs, count, output_count, total}", [ls.err, keys(ls.body), ls.body.count, ls.body.output_count, ls.body.total], [false, ["folder", "recursive", "items", "outputs", "count", "output_count", "total"], 1, 2, 3]);
  const o1 = ls.body.outputs.find((x: Any) => x.id === J(1));
  check("E list_saved's output: get_job's compact view + saves [{folder, note, saved_at}]", [keys(o1)?.slice(0, 6), keys(o1)?.at(-1), o1.saves.map((x: Any) => [x.folder, x.note, typeof x.saved_at])], [
    ["id", "short_id", "status", "done", "kind", "mode"], "saves", [["Jobs/best", "pick", "string"]],
  ]);
  const lo = await call("list_saved", { folder: "Jobs/best", type: "output" });
  check("E list_saved type \"output\": the jobs only", [lo.body.count, lo.body.outputs.map((x: Any) => x.id.slice(0, 3)).sort()], [0, ["ab1", "ab5"]]);
  const lf = await call("list_saved_folders");
  const jb = lf.body.folders.find((f: Any) => f.path === "Jobs/best");
  check("E list_saved_folders: {folders, reels, outputs, folder_count}; Jobs/best = 1 reel, 2 jobs, 3 own", [keys(lf.body), [jb.reels, jb.outputs, jb.own], lf.body.outputs], [["folders", "reels", "outputs", "folder_count"], [1, 2, 3], 2]);

  // a job in Trash: hidden from list_saved and the counts; back after feed_restore (its save kept)
  await call("feed_trash", { ids: [J(1)] });
  const lt = await call("list_saved", { folder: "Jobs/best" });
  const ft = await call("list_saved_folders");
  check("E a job in Trash: out of list_saved and the counts — its save kept", [lt.body.outputs.map((x: Any) => x.id.slice(0, 3)), ft.body.folders.find((f: Any) => f.path === "Jobs/best").outputs, mem.saveRows.some((x) => x.generation_id === J(1) && x.folder_id === s1.body.folder.id)], [["ab5"], 1, true]);
  await call("feed_restore", { ids: [J(1)] });
  const lr = await call("list_saved", { folder: "Jobs/best" });
  check("E … feed_restore: back in the folder (only the Trash's pointer went)", [lr.body.outputs.map((x: Any) => x.id.slice(0, 3)).sort(), mem.saveRows.filter((x) => x.generation_id === J(1)).length], [["ab1", "ab5"], 1]);

  const mv = await call("move_saved", { from: "Jobs/best", to: "Jobs/other", job_ids: ["ab10"] });
  check("E move_saved job_ids: moved, `to` created", [mv.err, mv.body.moved, mv.body.already, mv.body.to.path], [false, 1, 0, "Jobs/other"]);
  const un = await call("unsave_items", { folder: "Jobs/other", job_ids: [J(1)] });
  check("E unsave_items job_ids: the pointer only — the job stays", [un.body, trash.gens.has(J(1)), trash.gens.get(J(1))!.trashed_at], [{ folder: "Jobs/other", removed: 1 }, true, null]);
  const other = await connect(OTHER);
  const o = await call("save_items", { folder: "Mine", job_ids: [J(1)] }, other);
  check("E another owner saving this owner's job: missing, nothing written for it", [o.body.saved, o.body.missing, mem.saveRows.some((x) => x.user_id === OTHER && x.generation_id === J(1))], [0, [J(1)], false]);
  const gens = trash.gens.size;
  const del = await call("delete_saved_folder", { id: "Jobs", force: true });
  check("E delete_saved_folder force: the saves go, every job stays", [del.body.unsaved, trash.gens.size === gens], [2, true]);
}

// ── F. PI1 (2026-10-28): a picture of a post saved by itself ─────────────────────────────────────────────────────────
{
  const P = "profile:instagram:POST7";
  const img = (n: number) => ({ kind: "image" as const, url: `https://storage.realstagram.ai/trending/instagram/${P}/${n}.jpg`, poster_url: null, width: 1080, height: 1350, duration_seconds: null, bytes: null, content_type: "image/jpeg" });
  mem.store.set(P, memItem(P, { type: "carousel", author_handle: "@lena.moves", media: [img(0), img(1), img(2)] }));
  const list = await client.listTools();
  const tool = (n: string) => (list.tools as Any[]).find((x) => x.name === n);
  check("F tools/list: save_items / unsave_items / move_saved — the ids' words name \"<id>#<n>\" (1-based, as the lightbox shows it); the pattern takes it", ["save_items", "unsave_items", "move_saved"].map((n) => {
    const ids = tool(n).inputSchema.properties.ids;
    const re = new RegExp(ids.items.pattern);
    return [/"<id>#<n>" for picture n of a post \(1-based, as the lightbox shows it\)/.test(ids.description), re.test(`${P}#2`), re.test(P), re.test(`${P}#0`)];
  }), [[true, true, true, false], [true, true, true, false], [true, true, true, false]]);
  check("F tools/list: list_saved describes picture / pictures; save_items names a post's picture", [/picture \(n, 1-based/.test(tool("list_saved").description), /pictures \(the post's count\)/.test(tool("list_saved").description), /one picture of a post, "<id>#<n>"/.test(tool("save_items").description)], [true, true, true]);

  const s1 = await call("save_items", { folder: "Pics", ids: [`${P}#2`] });
  check("F save_items { ids: [\"<id>#2\"] }: saved, its own pointer (media_index 1 — 0-based in the column)", [s1.err, s1.body.saved, s1.body.already, s1.body.missing, mem.saveRows.filter((x) => x.item_id === P).map((x) => x.media_index)], [false, 1, 0, [], [1]]);
  const s2 = await call("save_items", { folder: "Pics", ids: [`${P}#2`, P, `${P}#4`] });
  check("F again + the whole post + a picture past the end: already 1, saved 1 (two pointers now), missing the #4", [s2.body.saved, s2.body.already, s2.body.missing, mem.saveRows.filter((x) => x.item_id === P).map((x) => x.media_index).sort()], [1, 1, [`${P}#4`], [-1, 1]]);
  const bad = await call("save_items", { folder: "Pics", ids: [`${P}#0`] });
  check("F `#0` is not an address: a schema refusal (isError), nothing saved", [bad.err, mem.saveRows.filter((x) => x.item_id === P).length], [true, 2]);
  const ls = await call("list_saved", { folder: "Pics" });
  check("F list_saved: the post and its picture are two items — picture null / 2, pictures 3 each", ls.body.items.map((x: Any) => [x.id, x.picture, x.pictures, x.type]), [[P, null, 3, "carousel"], [P, 2, 3, "carousel"]]);
  const lf = await call("list_saved_folders");
  check("F list_saved_folders: Pics holds 2 (the post + its picture)", [lf.body.folders.find((f: Any) => f.path === "Pics")?.reels, lf.body.folders.find((f: Any) => f.path === "Pics")?.own], [2, 2]);
  const mv = await call("move_saved", { from: "Pics", to: "Pics/b", ids: [`${P}#2`] });
  check("F move_saved `<id>#2`: that save only — the whole post stays in Pics", [mv.err, mv.body.moved, mv.body.already, mv.body.to.path, (await call("list_saved", { folder: "Pics" })).body.items.map((x: Any) => x.picture)], [false, 1, 0, "Pics/b", [null]]);
  const again = await call("save_items", { folder: "Pics/b", ids: [`${P}#2`] });
  check("F the real route's twin: `<id>#2` into Pics/b again → already", [again.body.saved, again.body.already], [0, 1]);
  const un0 = await call("unsave_items", { folder: "Pics/b", ids: [P] });
  check("F unsave_items with the bare post in Pics/b: nothing (its picture's save is not the post's)", [un0.body.removed, mem.saveRows.filter((x) => x.item_id === P).length], [0, 2]);
  const un = await call("unsave_items", { folder: "Pics/b", ids: [`${P}#2`] });
  check("F unsave_items `<id>#2`: that save only; the store untouched", [un.body, mem.saveRows.filter((x) => x.item_id === P).map((x) => x.media_index), mem.store.has(P)], [{ folder: "Pics/b", removed: 1 }, [-1], true]);
  // before phase-bq
  mem.pictures = false;
  const m1 = await call("save_items", { folder: "Pics", ids: [`${P}#3`] });
  const m2 = await call("save_items", { folder: "Pics/b", ids: [P] });
  check("F before phase-bq: a picture refused in its words (isError), nothing written; a whole post saves as before", [m1.err, m1.text, m2.err, m2.body.saved, mem.saveRows.filter((x) => x.item_id === P).length], [true, "Saved pictures are being set up — the migration is not applied yet", false, 1, 2]);
  mem.pictures = true;
  const del = await call("delete_saved_folder", { id: "Pics", force: true });
  check("F delete_saved_folder force: the saves go (the post's two), the post stays in the store", [del.body.unsaved, mem.store.has(P)], [2, true]);
}

// ── TM1 (2026-11-04 — docs/TEAM.md): the token's PERSON stamps what the tools write (saved_by / created_by) — the store
//    factories get { by: ctx.actorId } once phase-by's columns are there, { by: null } before (team.ts actorOf); the real
//    dbSaved writing the columns from it is pinned in scripts/team-golden.mts (D) ──
{
  const PERSON = "99999999-9999-4999-8999-999999999999";
  const seen: Any[] = [];
  const connectAs = async (ctx: Any) => {
    const server = new McpServer({ name: "golden", version: "0" });
    T.registerSaved(server, ctx, {
      saved: ((_a: unknown, team?: Any) => (seen.push({ store: "saved", ...(team ?? {}) }), mem)) as Any,
      marks: ((_a: unknown, team?: Any) => (seen.push({ store: "marks", ...(team ?? {}) }), marks)) as Any,
      trash: () => trash,
      resolveJob: async (_a: unknown, _u: string, raw: string) => raw,
    });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const c = new Client({ name: "golden", version: "0" });
    await c.connect(b);
    return c;
  };
  const member = await connectAs({ userId: U, actorId: PERSON, actorColumns: true, role: "manager", tokenId: "t", tokenName: "golden", admin: {}, guard: {} });
  const r1 = await call("save_items", { folder: "Team/by", ids: [R1] }, member);
  check("TM1 save_items through a member's token: the save store is asked with { by: the token's person } (saved_by / created_by)",
    [r1.err, seen.filter((x) => x.store === "saved").every((x) => x.by === PERSON), seen.some((x) => x.store === "saved")], [false, true, true]);
  seen.length = 0;
  await call("list_saved", { folder: "Team/by" }, member);
  check("TM1 list_saved: the marks store too gets { by: the person } (a mark it writes is signed)", seen.some((x) => x.store === "marks" && x.by === PERSON), true);
  seen.length = 0;
  const before = await connectAs({ userId: U, actorId: PERSON, actorColumns: false, tokenId: "t", tokenName: "golden", admin: {}, guard: {} });
  await call("save_items", { folder: "Team/by", ids: [R2] }, before);
  check("TM1 before phase-by (actorColumns false): { by: null } — nothing stamped", seen.filter((x) => x.store === "saved").map((x) => x.by), seen.filter((x) => x.store === "saved").map(() => null));
  seen.length = 0;
  const owner = await connectAs({ userId: U, actorId: U, actorColumns: true, role: "owner", tokenId: "t", tokenName: "golden", admin: {}, guard: {} });
  await call("save_items", { folder: "Team/by", ids: [R1] }, owner);
  check("TM1 the owner's token: { by: the owner } (an owner's saves are signed too — \"Saved by\" shows in team mode)", seen.filter((x) => x.store === "saved").every((x) => x.by === U) && seen.length > 0, true);
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log(fails.join("\n"));
  process.exit(1);
}
