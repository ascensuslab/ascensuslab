// MCP saved golden (slice SV1, 2026-10-19 — opus5-changes/2026-10-19-saved/BRIEF.md §5; docs/SAVED.md) — offline, free,
// NO network: the Saved store a memory one (scripts/saved-memdb.ts), the marks a memory one, the MCP protocol over the
// SDK's InMemoryTransport with the saved group registered (registerSaved + its deps).
//   A  tools/list: the eight tools, each once, each described, every input field described; facts only (no "you should")
//   B  every tool's answer shape, pinned (the keys, in order) — list_saved_folders · list_saved · save_items ·
//      unsave_items · move_saved · create_saved_folder · rename_saved_folder · delete_saved_folder
//   C  the behaviour through the tools: a path created on save, a second save = already, also_in, done_for (a mark by
//      hand), for {id, name}, recursive, move with `to` created, delete refused then forced, the refusals as isError in
//      words (a bad id is a schema refusal; another user's folder is never seen)
//                                                                       npm run mcp:saved-golden   (exit 0 = all passed)
globalThis.fetch = (async (input: unknown) => {
  throw new Error(`the golden tried the network: ${String(input).slice(0, 80)}`);
}) as typeof fetch;

const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
const T = await import("@/lib/mcp/tools/saved");
const { keysOfItem } = await import("@/lib/trending/marks");
const { MemSaved, memItem } = await import("./saved-memdb");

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
  T.registerSaved(server, ctx, { saved: () => mem, marks: () => marks });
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
  check("A the eight tools, each once, in order", all.map((x) => x.name), [...T.SAVED_TOOL_NAMES]);
  check("A each described (≥ 60 chars), every input field described", all.map((x) => x.description.length >= 60 && Object.values(x.inputSchema?.properties ?? {}).every((p: Any) => typeof p.description === "string" && p.description.length > 5)), all.map(() => true));
  check("A facts only: no steering words", all.filter((x) => /\byou should\b|\balways\b|\bnever forget\b|\bmake sure\b/i.test(x.description)).map((x) => x.name), []);
  check("A the read tools say so (readOnlyHint)", all.filter((x) => x.annotations?.readOnlyHint).map((x) => x.name), ["list_saved_folders", "list_saved"]);
}

// ── B / C. the answers ───────────────────────────────────────────────────────────────────────────────────────────────
{
  const empty = await call("list_saved_folders");
  check("B list_saved_folders (empty): {folders, reels, folder_count}", [empty.err, keys(empty.body), empty.body.folders], [false, ["folders", "reels", "folder_count"], []]);

  const s1 = await call("save_items", { folder: "Anna/walking reels", ids: [R1, R2, "profile:instagram:NOPE"], character: ELENA, note: "slow" });
  check("B save_items: {folder {id, path}, saved, already, missing, created}", [s1.err, keys(s1.body), keys(s1.body.folder)], [false, ["folder", "saved", "already", "missing", "created"], ["id", "path"]]);
  check("C save_items: the path created (2 levels), 2 saved, the missing id named", [s1.body.folder.path, s1.body.created, s1.body.saved, s1.body.already, s1.body.missing], ["Anna/walking reels", 2, 2, 0, ["profile:instagram:NOPE"]]);
  const s2 = await call("save_items", { folder: "anna/WALKING REELS", ids: [R1] });
  check("C save_items again (case aside): already, nothing created, no second pointer", [s2.body.saved, s2.body.already, s2.body.created, mem.saveRows.length], [0, 1, 0, 2]);
  await call("save_items", { folder: "Anna", ids: [R1, R3] });

  const lf = await call("list_saved_folders");
  check("B list_saved_folders: each {id, path, level, reels, own}", keys(lf.body.folders[0]), ["id", "path", "level", "reels", "own"]);
  check("C list_saved_folders: the tree order, paths with '/', the counts", lf.body.folders.map((f: Any) => `${f.path}|${f.level}|${f.reels}|${f.own}`), ["Anna|1|3|2", "Anna/walking reels|2|2|2"]);
  check("C list_saved_folders: the overall counts", [lf.body.reels, lf.body.folder_count], [3, 2]);

  const ls = await call("list_saved", { folder: "Anna/walking reels" });
  check("B list_saved: {folder, recursive, items, count, total}", [ls.err, keys(ls.body)], [false, ["folder", "recursive", "items", "count", "total"]]);
  const r1 = ls.body.items.find((x: Any) => x.id === R1);
  check("B list_saved's item: id · type · handle · seconds · folder · also_in? · for · note · done_for · saved_at", keys(r1), ["id", "type", "handle", "seconds", "folder", "for", "note", "done_for", "saved_at"]);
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

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log(fails.join("\n"));
  process.exit(1);
}
