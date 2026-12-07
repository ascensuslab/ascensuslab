// TW1 — the Trash page's "Added by" / "Deleted by" (2026-12-07, Adam: every Trash row shows who added it and who deleted
// it, the Library's tag + the first name). Offline, free, NO network, no database: the service-role client is a recording
// fake. docs/TRASH.md "Who added it, who deleted it (TW1)".
//   A  model: readTrashBy, authorOfRows (each kind's person column; several people / one missing → null), deleterFromEvents
//      (the kind's actions only, the window, one person → them; two / a job's → null), trashTagsOf (team mode only, the live
//      people, the kept name for a deleter who left, the tooltips)
//   B  store: trashDelete keeps payload.by on the row it wrote (the payload otherwise unchanged; a number that would not come
//      back exactly → no stamp); keepInTrash writes `by` in its insert; no deleter → no extra write
//   C  listTrashPage: added_by / deleted_by per trash row (a partly restored row → no author), a Feed output's maker (its run,
//      else its row) and deleter (its Trash pointer), a delete made before TW1 → the event log (one person) or nothing
//   D  the wiring: trash_restore keeps extra payload keys (`payload || …`) and reads only tables / nulls; POST
//      /api/saved/trash stamps the pointer through team.actorOf; no DDL in the change

import { readFileSync } from "node:fs";
import {
  TRASH_DELETE_ACTIONS,
  authorOfRows,
  deleterFromEvents,
  readTrashBy,
  trashTagsOf,
  type TrashEvent,
} from "../src/lib/trash/model";
import { jsonRoundTrips, keepInTrash, listTrashPage, trashDelete } from "../src/lib/trash/store";
import type { SupabaseClient } from "@supabase/supabase-js";

globalThis.fetch = (() => {
  throw new Error("no network in this golden");
}) as typeof fetch;

let pass = 0;
const fails: string[] = [];
function check(name: string, cond: boolean, got?: unknown) {
  if (cond) pass++;
  else fails.push(`${name}${got === undefined ? "" : ` — got ${JSON.stringify(got)}`}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const section = (s: string) => console.log(`\n${s}`);

const DANIEL = "9834611f-1c9d-4374-b6cb-e2c761cec2c4";
const ADAM = "11111111-2222-4333-8444-555555555555";
const ACCOUNT = "561c2781-1ac1-4914-8501-82ccb4669f37";
const people = { [DANIEL]: "daniel", [ADAM]: "adam" };

// ── A ──
section("A the model");
check("A readTrashBy: a stored { id, name } → itself (the id lowercased)", eq(readTrashBy({ id: DANIEL.toUpperCase(), name: " daniel " }), { id: DANIEL, name: "daniel" }));
check("A readTrashBy: no name → name null; not an id / not an object → null",
  eq(readTrashBy({ id: DANIEL }), { id: DANIEL, name: null }) && readTrashBy({ id: "x" }) === null && readTrashBy(null) === null && readTrashBy([DANIEL]) === null);
check("A authorOfRows: a Library picture → uploaded_by + its created_at",
  eq(authorOfRows("library_picture", [{ id: "a", uploaded_by: DANIEL, made_by: "user", created_at: "2026-12-06T10:00:00Z" }]), { by: DANIEL, at: "2026-12-06T10:00:00Z" }));
check("A authorOfRows: each kind's column (links added_by + added_at, character created_by, reference added_by, folder created_by, saves saved_by)",
  authorOfRows("library_links", [{ item_id: "i", added_by: ADAM, added_at: "2026-12-01T00:00:00Z" }])?.by === ADAM &&
    authorOfRows("library_links", [{ added_by: ADAM, added_at: "2026-12-01T00:00:00Z" }])?.at === "2026-12-01T00:00:00Z" &&
    authorOfRows("character", [{ created_by: DANIEL }])?.by === DANIEL &&
    authorOfRows("character_picture", [{ added_by: DANIEL }])?.by === DANIEL &&
    authorOfRows("saved_folder", [{ created_by: ADAM }])?.by === ADAM &&
    authorOfRows("saved_items", [{ saved_by: ADAM }, { saved_by: ADAM }])?.by === ADAM);
check("A authorOfRows: two people among the rows, a row without one, no column for the kind (templates), no rows → null (never a wrong name)",
  authorOfRows("saved_items", [{ saved_by: ADAM }, { saved_by: DANIEL }]) === null &&
    authorOfRows("saved_items", [{ saved_by: ADAM }, { saved_by: null }]) === null &&
    authorOfRows("template", [{ id: "t", created_by: DANIEL }]) === null &&
    authorOfRows("library_picture", []) === null && authorOfRows("library_picture", null) === null &&
    authorOfRows("library_picture", [{ made_by: "user" }]) === null);
check("A authorOfRows: several rows by one person → the newest day",
  authorOfRows("saved_items", [{ saved_by: ADAM, created_at: "2026-12-01T00:00:00Z" }, { saved_by: ADAM, created_at: "2026-12-03T00:00:00Z" }])?.at === "2026-12-03T00:00:00Z");

const at = (iso: string, ms: number) => new Date(Date.parse(iso) + ms).toISOString();
const DEL = "2026-12-07T12:28:21.000Z";
const ev = (ms: number, action: string, actor: string | null): TrashEvent => ({ at: at(DEL, ms), action, actor_id: actor });
check("A deleterFromEvents: the kind's delete 0.3 s after → that person",
  deleterFromEvents({ kind: "library_picture", deleted_at: DEL }, [ev(300, "DELETE /api/wardrobe", DANIEL)]) === DANIEL);
check("A deleterFromEvents: another kind's action, or outside −2 s … +15 s → null",
  deleterFromEvents({ kind: "library_picture", deleted_at: DEL }, [ev(300, "DELETE /api/characters", DANIEL)]) === null &&
    deleterFromEvents({ kind: "library_picture", deleted_at: DEL }, [ev(16_000, "DELETE /api/wardrobe", DANIEL)]) === null &&
    deleterFromEvents({ kind: "library_picture", deleted_at: DEL }, [ev(-2_500, "DELETE /api/wardrobe", DANIEL)]) === null);
check("A deleterFromEvents: the same person three times → them; two people in the window → null; a job's (no actor) → null",
  deleterFromEvents({ kind: "library_picture", deleted_at: DEL }, [ev(100, "DELETE /api/wardrobe", DANIEL), ev(200, "DELETE /api/wardrobe", DANIEL), ev(400, "DELETE /api/wardrobe", DANIEL)]) === DANIEL &&
    deleterFromEvents({ kind: "library_picture", deleted_at: DEL }, [ev(100, "DELETE /api/wardrobe", DANIEL), ev(200, "DELETE /api/wardrobe", ADAM)]) === null &&
    deleterFromEvents({ kind: "library_picture", deleted_at: DEL }, [ev(100, "DELETE /api/wardrobe", null)]) === null);
check("A deleterFromEvents: a Feed output ← POST /api/saved/trash; an MCP reference delete ← character_asset_delete",
  deleterFromEvents({ kind: "feed_output", deleted_at: DEL }, [ev(150, "POST /api/saved/trash", ADAM)]) === ADAM &&
    deleterFromEvents({ kind: "character_picture", deleted_at: DEL }, [ev(150, "character_asset_delete", DANIEL)]) === DANIEL);
check("A every page kind has its delete actions", Object.values(TRASH_DELETE_ACTIONS).every((a) => a.length > 0));

const entry = { added_by: DANIEL, added_at: "2026-12-06T10:00:00Z", deleted_by: ADAM, deleted_by_name: "adam", deleted_at: "2026-12-07T10:00:00Z" };
const tags = trashTagsOf(entry, true, people);
check("A trashTagsOf: added = « daniel · 6 Dec », tooltip « Added by daniel · 6 Dec »",
  eq(tags.added, { name: "daniel", date: "6 Dec", tip: "Added by daniel · 6 Dec" }), tags.added);
check("A trashTagsOf: deleted = « adam » (the row already says the day), tooltip « Deleted by adam · 7 Dec »",
  eq(tags.deleted, { name: "adam", date: "", tip: "Deleted by adam · 7 Dec" }), tags.deleted);
check("A trashTagsOf: an individual account → no tag", eq(trashTagsOf(entry, false, people), { added: null, deleted: null }));
const gone = trashTagsOf({ ...entry, added_by: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", deleted_by: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", deleted_by_name: "lucas" }, true, people);
check("A trashTagsOf: a person no longer on the team → no « Added by » (AB1's rule), the deleter's kept name",
  gone.added === null && gone.deleted?.name === "lucas");
check("A trashTagsOf: nothing known → no tag", eq(trashTagsOf({ deleted_at: DEL }, true, people), { added: null, deleted: null }));

// ── a recording fake of the service-role client ──
type Call = { table: string; op: string; args: unknown[]; filters: [string, ...unknown[]][] };
type Handler = (c: Call) => { data: unknown; error: unknown };
function fakeAdmin(handle: Handler, rpc?: (name: string, args: Record<string, unknown>) => { data: unknown; error: unknown }) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const c: Call = { table, op: "select", args: [], filters: [] };
    const b: Record<string, unknown> = {};
    for (const m of ["select", "insert", "update", "upsert", "delete"]) {
      // the first write verb names the call; a select after it (… .insert().select("id")) does not
      b[m] = (...args: unknown[]) => {
        if (m !== "select" || c.op === "select") {
          c.op = m;
          c.args = args;
        }
        return b;
      };
    }
    for (const m of ["eq", "in", "is", "not", "gte", "lte", "order", "limit", "range"]) {
      b[m] = (...args: unknown[]) => {
        c.filters.push([m, ...args]);
        return b;
      };
    }
    b.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => {
      calls.push(c);
      try {
        return Promise.resolve(handle(c)).then(ok, ko);
      } catch (e) {
        return Promise.reject(e).then(ok, ko);
      }
    };
    return b;
  };
  const admin = {
    from,
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ table: `rpc:${name}`, op: "rpc", args: [args], filters: [] });
      return rpc ? rpc(name, args) : { data: null, error: { code: "PGRST202" } };
    },
  } as unknown as SupabaseClient;
  return { admin, calls };
}
const filter = (c: Call, m: string, col: string) => c.filters.find((f) => f[0] === m && f[1] === col)?.[2];

// ── B ──
section("B the store keeps who deleted");
{
  const payload = { v: 1, tables: [{ t: "wardrobe_items", rows: [{ id: "w1", uploaded_by: DANIEL, size: 1234, ratio: 0.5625 }] }], nulls: [] };
  const { admin, calls } = fakeAdmin(
    (c) => {
      if (c.table === "trash_items" && c.op === "select") return { data: [{ id: "t1", payload }], error: null };
      if (c.table === "trash_items" && c.op === "update") return { data: null, error: null };
      return { data: [], error: null };
    },
    () => ({ data: [{ id: "w1" }], error: null }),
  );
  const rows = await trashDelete(admin, ACCOUNT, "library_picture", ["w1"], { by: { id: DANIEL, name: "daniel" } });
  const up = calls.find((c) => c.table === "trash_items" && c.op === "update");
  const read = calls.find((c) => c.table === "trash_items" && c.op === "select");
  check("B trashDelete: the deleted rows answered as before", eq(rows, [{ id: "w1" }]));
  check("B trashDelete: the row it wrote read back by its first row's id (the account's, the kind's)",
    !!read && filter(read, "eq", "payload->tables->0->rows->0->>id") === "w1" && filter(read, "eq", "user_id") === ACCOUNT && filter(read, "eq", "kind") === "library_picture");
  check("B trashDelete: payload.by = the deleter, the rest of the payload unchanged, scoped to the account and the row",
    !!up && eq((up.args[0] as { payload: unknown }).payload, { ...payload, by: { id: DANIEL, name: "daniel" } }) && filter(up, "eq", "id") === "t1" && filter(up, "eq", "user_id") === ACCOUNT,
    up?.args);
}
{
  const { admin, calls } = fakeAdmin(() => ({ data: [], error: null }), () => ({ data: [{ id: "w1" }], error: null }));
  await trashDelete(admin, ACCOUNT, "library_picture", ["w1"], { by: null });
  check("B trashDelete: no deleter known (and no receipt) → no read back, no update", calls.length === 1 && calls[0].table === "rpc:trash_delete", calls.map((c) => c.table + ":" + c.op));
}
{
  const payload = { v: 1, tables: [{ t: "wardrobe_items", rows: [{ id: "w1", big: 2 ** 60 }] }], nulls: [] };
  const { admin, calls } = fakeAdmin((c) => (c.op === "select" ? { data: [{ id: "t1", payload }], error: null } : { data: null, error: null }), () => ({ data: [{ id: "w1" }], error: null }));
  const log = console.error;
  console.error = () => {};
  await trashDelete(admin, ACCOUNT, "library_picture", ["w1"], { by: { id: DANIEL, name: "daniel" } });
  console.error = log;
  check("B trashDelete: a number past 2^53 in the rows → no stamp (the restore must put back what was deleted)", !calls.some((c) => c.op === "update"));
  check("B jsonRoundTrips: safe integers and short decimals yes; 2^60, 0.1234567890123456789 no",
    jsonRoundTrips({ a: [1, 2.5, 0.5625, -3, "x", null, { b: 1e6 }] }) && !jsonRoundTrips({ a: 2 ** 60 }) && !jsonRoundTrips([0.12345678901234568]));
}
{
  const { admin, calls } = fakeAdmin(() => ({ data: [{ id: "t9" }], error: null }));
  await keepInTrash(admin, ACCOUNT, "library_links", [{ item_id: "i", character_id: "c", added_by: ADAM }], { label: "x", by: { id: DANIEL, name: "daniel" } });
  const ins = calls.find((c) => c.op === "insert");
  const p = (ins?.args[0] as { payload?: Record<string, unknown> } | undefined)?.payload;
  check("B keepInTrash: payload { v, tables, nulls, by } in its one insert",
    !!p && eq(p.by, { id: DANIEL, name: "daniel" }) && Array.isArray(p.tables) && eq(p.nulls, []) && calls.length === 1);
  const { admin: a2, calls: c2 } = fakeAdmin(() => ({ data: [{ id: "t9" }], error: null }));
  await keepInTrash(a2, ACCOUNT, "library_links", [{ item_id: "i" }], { label: "x", by: null });
  check("B keepInTrash: no deleter → no `by` key", !("by" in ((c2[0]?.args[0] as { payload: object }).payload)));
}

// ── C ──
section("C the page's read");
{
  const RUN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const G1 = "dddddddd-dddd-4ddd-8ddd-dddddddddd01"; // made by a run, trashed after TW1 (pointer saved_by)
  const G2 = "dddddddd-dddd-4ddd-8ddd-dddddddddd02"; // a row of its own (started_by), trashed before TW1 (event log)
  const FOLDER = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const trashRows = [
    { id: "t1", kind: "library_picture", label: "a", thumb: null, count: 1, deleted_at: "2026-12-07T10:00:00Z", by: { id: ADAM, name: "adam" }, t0: "wardrobe_items", rows: [{ id: "w1", uploaded_by: DANIEL, created_at: "2026-12-06T10:00:00Z" }] },
    // before TW1: no by → the event log (one person)
    { id: "t2", kind: "character_picture", label: "b", thumb: null, count: 1, deleted_at: DEL, by: null, t0: "character_assets", rows: [{ id: "a1", added_by: DANIEL }] },
    // before TW1, two people deleting at once → nothing
    { id: "t3", kind: "saved_items", label: "c", thumb: null, count: 2, deleted_at: "2026-12-05T08:00:00.000Z", by: null, t0: "saved_items", rows: [{ id: "s1", saved_by: ADAM }, { id: "s2", saved_by: DANIEL }] },
    // partly restored: tables[0] is no longer the kind's table → no author
    { id: "t4", kind: "character", label: "d", thumb: null, count: 1, deleted_at: "2026-12-04T08:00:00Z", by: { id: DANIEL, name: null }, t0: "character_assets", rows: [{ id: "a2", added_by: ADAM }] },
    { id: "t5", kind: "template", label: "e", thumb: null, count: 1, deleted_at: "2026-12-03T08:00:00Z", by: { id: DANIEL, name: "daniel" }, t0: "workflow_presets", rows: [{ id: "p1", name: "e" }] },
  ];
  const gens = [
    { id: G1, status: "completed", model: "m", mode: "image", params: { workflow: { runId: RUN, stepId: "s", key: "k" } }, image_urls: ["https://x/a.png"], created_at: "2026-12-01T00:00:00Z", trashed_at: "2026-12-07T09:00:00Z" },
    { id: G2, status: "completed", model: "m", mode: "image", params: {}, image_urls: ["https://x/b.png"], created_at: "2026-12-02T00:00:00Z", trashed_at: "2026-12-06T09:00:00.000Z" },
  ];
  const { admin, calls } = fakeAdmin((c) => {
    if (c.table === "trash_items") return { data: trashRows, error: null };
    if (c.table === "generations" && String(c.args[0]).includes("trashed_at")) return { data: gens, error: null, count: gens.length } as never;
    if (c.table === "generations") return { data: [{ id: G2, started_by: ADAM }], error: null };
    if (c.table === "workflow_runs") return { data: [{ id: RUN, started_by: DANIEL, created_at: "2026-11-30T00:00:00Z" }], error: null };
    if (c.table === "saved_folders") return { data: [{ id: FOLDER }], error: null };
    if (c.table === "saved_items") return { data: [{ generation_id: G1, saved_by: DANIEL }, { generation_id: G2, saved_by: null }], error: null };
    if (c.table === "account_events")
      return {
        data: [
          { at: at(DEL, 200), action: "character_asset_delete", actor_id: DANIEL },
          { at: "2026-12-05T08:00:00.300Z", action: "DELETE /api/saved/items", actor_id: DANIEL },
          { at: "2026-12-05T08:00:00.400Z", action: "DELETE /api/saved/items", actor_id: ADAM },
          { at: "2026-12-06T09:00:00.250Z", action: "POST /api/saved/trash", actor_id: ADAM },
        ],
        error: null,
      };
    return { data: [], error: null };
  });
  const { entries, ready } = await listTrashPage(admin, ACCOUNT);
  const by = (id: string) => entries.find((e) => e.id === id);
  check("C ready, every row there", ready && entries.length === 7, entries.length);
  check("C a Library picture: added by its uploaded_by (+ day), deleted by payload.by (+ name)",
    by("t1")?.added_by === DANIEL && by("t1")?.added_at === "2026-12-06T10:00:00Z" && by("t1")?.deleted_by === ADAM && by("t1")?.deleted_by_name === "adam", by("t1"));
  check("C a reference deleted before TW1: added_by from its row, deleted_by from the event log (the MCP's tool)", by("t2")?.added_by === DANIEL && by("t2")?.deleted_by === DANIEL, by("t2"));
  check("C saves by two people, deleted while two people deleted → neither tag", by("t3")?.added_by === null && by("t3")?.deleted_by === null, by("t3"));
  check("C a partly restored row → no author; its deleter stays", by("t4")?.added_by === null && by("t4")?.deleted_by === DANIEL);
  check("C a template: no author column → no author; its deleter", by("t5")?.added_by === null && by("t5")?.deleted_by === DANIEL);
  check("C a Feed output made by a run: added by the run's started_by (+ the run's day), deleted by its Trash pointer's saved_by",
    by(`g:${G1}`)?.added_by === DANIEL && by(`g:${G1}`)?.added_at === "2026-11-30T00:00:00Z" && by(`g:${G1}`)?.deleted_by === DANIEL, by(`g:${G1}`));
  check("C a Feed output of its own: added by generations.started_by (+ its day), trashed before TW1 → the event log",
    by(`g:${G2}`)?.added_by === ADAM && by(`g:${G2}`)?.added_at === "2026-12-02T00:00:00Z" && by(`g:${G2}`)?.deleted_by === ADAM, by(`g:${G2}`));
  const evRead = calls.find((c) => c.table === "account_events");
  check("C the event log read once, the account's, only the delete actions of the rows without a deleter",
    calls.filter((c) => c.table === "account_events").length === 1 && filter(evRead!, "eq", "account_id") === ACCOUNT &&
      eq([...(filter(evRead!, "in", "action") as string[])].sort(), [...new Set([...TRASH_DELETE_ACTIONS.character_picture, ...TRASH_DELETE_ACTIONS.saved_items, ...TRASH_DELETE_ACTIONS.feed_output])].sort()));
  check("C the Trash pointers read in the account's Trash folder", calls.some((c) => c.table === "saved_items" && filter(c, "eq", "folder_id") === FOLDER && filter(c, "eq", "user_id") === ACCOUNT));
}
{
  // the extra reads failing never fail the page
  const { admin } = fakeAdmin((c) => {
    if (c.table === "trash_items") return { data: [{ id: "t1", kind: "library_picture", label: "a", thumb: null, count: 1, deleted_at: DEL, by: null, t0: "wardrobe_items", rows: [] }], error: null };
    if (c.table === "account_events") return { data: null, error: { code: "42P01", message: "missing" } };
    return { data: [], error: null };
  });
  const r = await listTrashPage(admin, ACCOUNT);
  check("C the event log missing → the page as before, no tag", r.entries.length === 1 && r.entries[0].deleted_by === null && r.entries[0].added_by === null);
}

// ── D ──
section("D the wiring");
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const restoreSql = src("supabase/2026-12-05-trash-restore-keeps-what-failed.sql");
check("D trash_restore reads only payload.tables / .nulls and keeps the payload's other keys (`payload || …`)",
  !/payload\s*->\s*'by'/.test(restoreSql) && /set payload = it\.payload \|\| jsonb_build_object\('tables', left_tables, 'nulls', left_nulls\)/.test(restoreSql) &&
    (restoreSql.match(/it\.payload -> '(\w+)'/g) ?? []).every((m) => /'tables'|'nulls'/.test(m)));
check("D POST /api/saved/trash keeps the person on the Trash pointer through team.actorOf",
  /trashRows\(dbTrash\(createAdminClient\(\)\), user\.id, b\.ok, undefined, actorOf\(user\)\)/.test(src("src/app/api/saved/trash/route.ts")));
check("D the pointer write: saved_by only with a person, again without it when the column is missing",
  /\.\.\.\(stamp && by \? \{ saved_by: by \} : \{\}\)/.test(src("src/lib/saved/trash.ts")) && /missingColumn\(error, "saved_by"\)/.test(src("src/lib/saved/trash.ts")));
check("D the page draws both tags through TileTag, team mode only (trashTagsOf)",
  /trashTagsOf\(e, team\.mode, people\)/.test(src("src/components/trash/TrashPage.tsx")) && /<TileTag tag=\{tags\.deleted\} className="by del"/.test(src("src/components/trash/TrashPage.tsx")));

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log(fails.map((f) => `  - ${f}`).join("\n"));
  process.exit(1);
}
