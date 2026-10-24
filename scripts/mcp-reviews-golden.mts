// MCP reviews golden (Hairline A1, 2026-10-12; docs/REVIEWS.md, docs/MCP.md "Reviews") — offline, free, NO network, the
// database the in-memory fake (scripts/reviews-fake-db.ts), the MCP protocol over the SDK's InMemoryTransport with the
// REAL registration (buildServer):
//   A  tools/list: the four review tools once each, every tool and field described, the loop said in each description,
//      no provider name; the count = 74 + these 4 = 78 (+ the tools other Hairline slices register beside it — E3's
//      export_zip, list_agency_names; listed by name so a stray tool still fails)
//   B  present_review: the answer {review_id, number, url, status: waiting}; shape refusals in words (nothing saved)
//   C  get_review: the view (counts, items, settings_changes); wait_seconds waits for the owner's Send (status marked)
//      and answers at once when it lands; a review not of this account → refused
//   D  list_reviews (status / kind / limit / cursor) and close_review (done + run_ids; cancelled)
//   npm run mcp:reviews-golden        exit 0 = all passed; otherwise the failures, exit 1
process.env.ATLAS_KEY_SECRET = "mcp-reviews-golden-throwaway-secret";
process.env.OPENROUTER_API_KEY = "golden-openrouter-not-a-key";
globalThis.fetch = (async (input: RequestInfo | URL) => {
  throw new Error(`golden: no network (${String(input)})`);
}) as typeof fetch;

const server = await import("@/lib/mcp/server");
const tools = await import("@/lib/mcp/tools/reviews");
const S = await import("@/lib/reviews/store");
const { FakeDb } = await import("./reviews-fake-db");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  if (ok) pass++;
  else fails.push(`${name}${d ? ` — ${d.slice(0, 500)}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && d ? ` — ${d.slice(0, 500)}` : ""}`);
}
const U = "11111111-1111-4111-8111-111111111111";
const ELENA = "22222222-2222-4222-8222-222222222222";
const S3 = "https://storage.realstagram.ai";
/** tools other Hairline slices register beside A1 (named, so a stray one still fails the count) */
const OTHER_SLICES = ["export_zip", "list_agency_names", "list_account_types",
  // SV1 (2026-10-19): the Saved folders' tools
  "list_saved_folders", "list_saved", "save_items", "unsave_items", "move_saved", "create_saved_folder", "rename_saved_folder", "delete_saved_folder",
  // AR5 (2026-10-24): the Feed's Trash
  "list_feed", "feed_trash", "feed_restore"];

const db = new FakeDb();
db.tables.characters.push({ id: ELENA, user_id: U, name: "Elena/Valentine" });
const refuse = async () => {
  throw new Error("golden: the guard is never asked (the review tools are free)");
};
const ctx: Any = {
  userId: U, tokenId: "t", tokenName: "golden", admin: db,
  guard: { assertCanSpend: refuse, assertSlot: refuse, stamp: () => ({ via: { token: "t", tokenName: "golden", at: "" } }), budget: refuse },
};
let t = Date.parse("2026-10-12T13:54:00.000Z");
S.setReviewsDeps({ now: () => (t += 1000) });

const s = server.buildServer(ctx);
const [a, b] = InMemoryTransport.createLinkedPair();
await s.connect(a);
const client = new Client({ name: "golden", version: "0" });
await client.connect(b);
const call = async (name: string, args: Any) => {
  const r: Any = await client.callTool({ name, arguments: args });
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

// ── A. tools/list ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const list = await client.listTools();
  const all = list.tools as Any[];
  const names = all.map((x) => x.name);
  const mine = all.filter((x) => (tools.REVIEWS_TOOL_NAMES as readonly string[]).includes(x.name));
  const others = names.filter((n) => OTHER_SLICES.includes(n));
  check(`A tools/list: 78 + the other slices' ${others.length} (${others.join(", ") || "none"}) = ${78 + others.length}; the four review tools once each`,
    all.length === 78 + others.length && new Set(names).size === names.length && mine.length === 4, `${all.length}: ${names.slice(-8).join(", ")}`);
  check("A the names are final: present_review, get_review, list_reviews, close_review", tools.REVIEWS_TOOL_NAMES.join() === "present_review,get_review,list_reviews,close_review");
  const bare = mine.flatMap((x) => [...((x.description ?? "").length > 200 ? [] : [x.name]), ...Object.entries(x.inputSchema.properties ?? {}).filter(([, p]: Any) => (p.description ?? "").length < 20).map(([k]) => `${x.name}.${k}`)]);
  check("A every tool and every field described", bare.length === 0, bare);
  // R1 (2026-10-15, "less opinion, more primitives"): present_review states the loop as facts; no tool steers the agent
  check("A present_review says what happens (the owner marks at /reviews — R2, its one button, get_review reads the marks); no steering in any",
    /at \/reviews/.test(mine.find((x) => x.name === "present_review").description) && !/Agent tab/.test(mine.find((x) => x.name === "present_review").description) && /get_review reads the marks/.test(mine.find((x) => x.name === "present_review").description) &&
    mine.every((x) => !/not a yes|you are blocked|tell the owner|act on them/i.test(JSON.stringify(x))));
  check("A present_review's items describe the five shapes; wait_seconds ≤ 45", /plan \(choice "approve"\)/.test(mine.find((x) => x.name === "present_review").inputSchema.properties.items.description) &&
    mine.find((x) => x.name === "get_review").inputSchema.properties.wait_seconds.maximum === 45);
  check("A get_review / list_reviews read-only; present / close not destructive", mine.find((x) => x.name === "get_review").annotations?.readOnlyHint === true && mine.find((x) => x.name === "list_reviews").annotations?.readOnlyHint === true &&
    mine.find((x) => x.name === "close_review").annotations?.destructiveHint === false);
  check("A no provider name in the review tools", !/atlas|openrouter|runpod/i.test(JSON.stringify(mine)));
}

// ── B. present_review ────────────────────────────────────────────────────────────────────────────────────────────────
let rid = "";
{
  const body = {
    kind: "results", title: "Results 3 · run 41d2", character_id: ELENA, model: "Qwen 2.1",
    items: [{ key: "a", label: "069f · street", source: { url: `${S3}/s.jpg`, poster: `${S3}/s.jpg` }, choice: "yes_no",
      outputs: [{ id: "41d2/p-001", url: `${S3}/1.png`, status: "done" }, { id: "41d2/p-002", url: `${S3}/2.png`, status: "done" }, { id: "41d2/p-003", url: null, status: "failed", error: "Ran out of time sending the files; nothing was generated." }] }],
    note: "13 pictures. Pick what goes on.",
  };
  const r = await call("present_review", body);
  rid = r.body.review_id;
  check("B present_review → {review_id, number 1, url /reviews/<id> (R2), waiting}", !r.err && r.body.number === 1 && r.body.url === `/reviews/${rid}` && r.body.status === "waiting" && /Results 1 is at \/reviews, waiting/.test(r.body.line), r.body);
  const bad = await call("present_review", { kind: "plan", title: "x", items: [{ key: "a", label: "a", choice: "approve" }] });
  check("B a bad item → refused in words, every problem, nothing saved", bad.err && /Not presented — fix these/.test(bad.text) && /items\[0\]\.source/.test(bad.text) && db.tables.reviews.length === 1, bad.text);
  const nowf = await call("present_review", { kind: "plan", title: "x", items: [{ key: "a", label: "a", source: { kind: "clip", url: `${S3}/a.mp4` }, choice: "approve" }] });
  check("B a plan without its workflow → refused", nowf.err && /names the workflow/.test(nowf.text));
}

// ── C. get_review ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const g = await call("get_review", { review_id: rid });
  check("C get_review at once: waiting, counts, the outputs (failed = failed), next = blocked", !g.err && g.body.status === "waiting" && g.body.counts.total === 3 && g.body.counts.failed === 1 &&
    g.body.items[0].outputs.map((o: Any) => o.decision).join() === ",,failed" && /^Waiting/.test(g.body.next), g.body);
  // the owner marks and sends while the agent waits
  setTimeout(() => {
    void (async () => {
      await S.patchReview(db as Any, U, rid, { items: { "41d2/p-001": { decision: "yes", note: "this one" } } });
      await S.sendReview(db as Any, U, rid);
    })();
  }, 300);
  const t0 = Date.now();
  const w = await call("get_review", { review_id: rid, wait_seconds: 10 });
  check("C wait_seconds: answers when the owner's Send lands (marked), not at the end of the wait", !w.err && w.body.status === "marked" && Date.now() - t0 < 6000, { ms: Date.now() - t0, st: w.body.status });
  check("C the marks: yes + its note, the unmarked a no once sent, failed; next = act then close", w.body.items[0].outputs.map((o: Any) => o.decision).join() === "yes,no,failed" && w.body.items[0].outputs[0].note === "this one" && /close_review/.test(w.body.next), w.body.items);
  const nf = await call("get_review", { review_id: "99999999-9999-4999-8999-999999999999" });
  check("C a review not of this account → refused", nf.err && /No review/.test(nf.text));
  const notId = await call("get_review", { review_id: "rv_3c1a" });
  check("C the short id is not the review_id → told to use the UUID", notId.err && /UUID/.test(notId.text));
}

// ── D. list + close ──────────────────────────────────────────────────────────────────────────────────────────────────
{
  for (let i = 0; i < 3; i++) await call("present_review", { kind: "sources", title: `Sources ${i}`, items: [{ key: "a", label: "069f", source: { url: `${S3}/v.mp4`, poster: `${S3}/v.jpg` }, choice: "use" }] });
  const l = await call("list_reviews", { kind: "sources", limit: 2 });
  const l2 = await call("list_reviews", { kind: "sources", limit: 2, cursor: l.body.next_cursor });
  check("D list_reviews: newest first, kind filter, a cursor to the older page", !l.err && l.body.reviews.length === 2 && l.body.reviews[0].title === "Sources 2" && !!l.body.next_cursor && l2.body.reviews.length === 1 && l2.body.reviews[0].title === "Sources 0", { a: l.body, b: l2.body });
  const lm = await call("list_reviews", { status: "marked" });
  check("D list_reviews status marked: the sent Results review, its counts", lm.body.reviews.length === 1 && lm.body.reviews[0].review_id === rid && lm.body.reviews[0].counts.yes === 1);
  const c = await call("close_review", { review_id: rid, status: "done", run_ids: ["aaaaaaaa-0000-4000-8000-000000000001"] });
  check("D close_review done + run_ids", !c.err && c.body.status === "done" && c.body.run_ids[0] === "aaaaaaaa-0000-4000-8000-000000000001" && /Results 1 is done/.test(c.body.line), c.body);
  const again = await call("close_review", { review_id: rid, status: "cancelled" });
  check("D a done review is not cancelled after (refused)", again.err && /done already/.test(again.text));
  const x = await call("close_review", { review_id: l.body.reviews[0].review_id, status: "cancelled" });
  check("D close_review cancelled (from waiting)", !x.err && x.body.status === "cancelled");
}

// ── E. U10: a Sources review straight from the feed's URLs; get_review answers the picks to copy ─────────────────────────
{
  const AG = "https://ascensus-storage.adam-mgmt-pro.workers.dev";
  const ids = ["profile:instagram:DAa001", "profile:instagram:DAb002", "profile:instagram:DAc003"];
  const p = await call("present_review", { kind: "sources", title: "Sources · @chxrryxft", items: ids.map((id) => ({ key: id, label: `${id.slice(-4)} · @chxrryxft`, source: { url: `${AG}/r/${id.slice(-4)}.mp4`, poster: `${AG}/r/${id.slice(-4)}.jpg`, seconds: 12, platform: "instagram", handle: "@chxrryxft" }, choice: "use" })) });
  check("E present_review sources from the feed's own media host (no copies first)", !p.err && p.body.status === "waiting", p.text);
  const off = await call("present_review", { kind: "sources", title: "x", items: [{ key: "a", label: "a", source: { url: "https://cdn.example.com/a.mp4", poster: "https://cdn.example.com/a.jpg" }, choice: "use" }] });
  check("E another host → refused in words (our storage or the feed's own media)", off.err && /our storage or the feed's own media/.test(off.text), off.text);
  await S.patchReview(db as Any, U, p.body.review_id, { items: { [ids[0]]: { decision: "use" }, [ids[1]]: { decision: "skip" }, [ids[2]]: { decision: "use" } } });
  await S.sendReview(db as Any, U, p.body.review_id);
  const g = await call("get_review", { review_id: p.body.review_id });
  check("E get_review: marked, picked = the ids to copy in the review's order", !g.err && g.body.status === "marked" && JSON.stringify(g.body.picked) === JSON.stringify([ids[0], ids[2]]), g.body.picked);
  const tl = (await client.listTools()).tools as Any[];
  const desc = (n: string) => String(tl.find((x) => x.name === n)?.description ?? "");
  check("E the descriptions: a sources item takes the feed item's media[].url / poster as given (no steering about copies)",
    /feed item's media\[\]\.url \/ poster exactly as list_trending/.test(JSON.stringify(tl.find((x) => x.name === "present_review")?.inputSchema ?? {})) && /A page in the app/.test(desc("present_review")));
}

// ── M. R1 (2026-10-15): a media list with marks — custom, choice "mark" (the shorthand), Good · Needs fix · Skip + a note ──
{
  const items = [
    { url: `${S3}/r1.mp4`, poster: `${S3}/r1.jpg`, label: "5e35/c-001 · gym", pair: { url: `${S3}/s1.mp4`, poster: `${S3}/s1.jpg` }, note: "looks down at the bar" },
    { url: `${S3}/r2.mp4`, label: "5e35/c-002 · mirror", pair: { url: `${S3}/s2.mp4` } },
    { key: "x3", label: "5e35/c-003 · car", media: { url: `${S3}/r3.mp4`, poster: `${S3}/r3.jpg` }, choice: "mark" },
  ];
  const p = await call("present_review", { kind: "custom", title: "Elena · 3 results", items });
  check("M present_review custom with mark items (shorthand: url → media, note → meta, no key → its place) → waiting", !p.err && p.body.status === "waiting", p.text);
  const row = db.tables.reviews.find((r: Any) => r.id === p.body?.review_id) as Any;
  check("M stored as mark items: keys 1, 2, x3; media + pair; the agent's line as meta; no options",
    row && JSON.stringify(row.items.map((it: Any) => [it.key, it.choice, it.media.url.endsWith("r1.mp4") || it.media.url.endsWith("r2.mp4") || it.media.url.endsWith("r3.mp4"), !!it.pair, it.meta ?? null, it.options.length])) ===
      JSON.stringify([["1", "mark", true, true, "looks down at the bar", 0], ["2", "mark", true, true, null, 0], ["x3", "mark", true, false, null, 0]]), row?.items);
  const badMark = await S.patchReview(db as Any, U, p.body.review_id, { items: { "1": { decision: "yes" } } }).then(() => "ok", (e: Any) => String(e?.message ?? e));
  check("M a mark item refuses another word (good, fix or skip)", /good, fix or skip/.test(badMark), badMark);
  await S.patchReview(db as Any, U, p.body.review_id, { items: { "1": { decision: "good" }, "2": { decision: "fix", note: "too bright" }, x3: { decision: "skip" } } });
  await S.sendReview(db as Any, U, p.body.review_id);
  const g = await call("get_review", { review_id: p.body.review_id });
  check("M get_review: marked; per item {key, label, mark, note?}; counts good = yes, fix / skip = no",
    !g.err && g.body.status === "marked" && JSON.stringify(g.body.items.map((i: Any) => [i.key, i.mark, i.note ?? null])) === JSON.stringify([["1", "good", null], ["2", "fix", "too bright"], ["x3", "skip", null]]) &&
      g.body.counts.yes === 1 && g.body.counts.no === 2 && g.body.counts.to_mark === 0, g.body);
  const mixed = await call("present_review", { kind: "custom", title: "x", items: [{ key: "a", label: "a", choice: "mark" }] });
  check("M a mark item without media → refused in words", mixed.err && /a mark item needs its media/.test(mixed.text), mixed.text);
}

await client.close();
await s.close();
console.log(`\n${pass}/${pass + fails.length} passed`);
if (fails.length) {
  console.log(`FAILURES:\n- ${fails.join("\n- ")}`);
  process.exit(1);
}
