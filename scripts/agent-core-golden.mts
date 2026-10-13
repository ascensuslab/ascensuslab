// The in-app agent's core golden (Hairline A3, brief §6): PURE and offline (fetch blocked, no API key used, no DB) —
//   A  the cost table (Haiku 5.5's two rate cards, the 100 K tier on the prompt incl. cache reads + writes, 1 h writes,
//      compaction iterations summed), the cap's sentence verbatim, the cost label's zero rule
//   B  the money gate: which calls are paid (dry_run only where the schema has it), every refusal of approved_by
//      (none / bad shape / no review / not a plan / not queued / no item / not approved / used once), the allowed path
//   C  the tool list conversion over a FAKE MCP client: schemas + descriptions pass through, approved_by only on paid
//      tools and stripped before the call, a paid call without a plan never reaches the client, dry_run reaches it,
//      a refusal (isError) → a refused event + an error result, the 26th call refused, present_review's review event
//   D  the memory handlers over a fake store (the docs' strings), path traversal refused, the index inline vs listed
//   E  the summaries, F the thread view + the live events (the same shape), G the turn's context block, H the system
//      prompt (Daniel's rules verbatim from docs/HAIRLINE_2026-10.md §5.2, no host names), I the provider's constants,
//      J the API errors in words + the "Not run" results of a stopped turn
//   npm run agent:core-golden        exit 0 = all passed
import { readFileSync } from "node:fs";

globalThis.fetch = (async (input: RequestInfo | URL) => {
  throw new Error(`agent core golden is offline: fetch ${String(input)}`);
}) as typeof fetch;

const cost = await import("@/lib/agent/cost");
const money = await import("@/lib/agent/money");
const tools = await import("@/lib/agent/tools");
const mem = await import("@/lib/agent/memory");
const sum = await import("@/lib/agent/summary");
const view = await import("@/lib/agent/view");
const client = await import("@/lib/agent/client");
const ctx = await import("@/lib/agent/context");
const sys = await import("@/lib/agent/system");
const prov = await import("@/lib/agent/provider");
const loop = await import("@/lib/agent/loop");
const Anthropic = (await import("@anthropic-ai/sdk")).default;
const att = await import("@/lib/agent/attachments");
const sight = await import("@/lib/agent/sight");
const store = await import("@/lib/agent/store");

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  if (ok) pass++;
  else fails.push(`${name}${d ? ` — ${d.slice(0, 400)}` : ""}`);
}
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── A · cost ──────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const P = cost.HAIKU_55_PRICES;
  check("A1 the table: ≤100K $0.10 / $0.50 / read $0.01 / write 5m $0.125 / 1h $0.20",
    eq(P.upTo100k, { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite5m: 0.125, cacheWrite1h: 0.2 }));
  check("A2 the table: >100K $0.50 / $2.50 / read $0.05 / write 5m $0.625 / 1h $1", eq(P.over100k, { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite5m: 0.625, cacheWrite1h: 1 }) && P.tierTokens === 100_000);
  // the smoke turn of 2026-10-13: 4 in, 10 out, 59 945 written (5 min)
  check("A3 a first turn: 4 in · 10 out · 59 945 cache write = $0.00749853", near(cost.usageCostUsd({ input_tokens: 4, output_tokens: 10, cache_creation_input_tokens: 59945 }), 0.00749853));
  check("A4 a cached turn: 4 in · 112 out · 59 763 read · 258 write = $0.00068628",
    near(cost.usageCostUsd({ input_tokens: 4, output_tokens: 112, cache_read_input_tokens: 59763, cache_creation_input_tokens: 258 }), 0.00068628));
  check("A5 the 100 K tier counts reads + writes: 1 in + 100 000 read → the high card",
    near(cost.requestCostUsd({ input_tokens: 1, cache_read_input_tokens: 100_000 }), (1 * 0.5 + 100_000 * 0.05) / 1e6));
  check("A6 exactly 100 000 tokens stays on the low card", near(cost.requestCostUsd({ input_tokens: 100_000 }), 0.01));
  check("A7 1 h writes at 2×: 1000 written, 400 of them 1 h",
    near(cost.requestCostUsd({ cache_creation_input_tokens: 1000, cache_creation: { ephemeral_1h_input_tokens: 400, ephemeral_5m_input_tokens: 600 } }), (600 * 0.125 + 400 * 0.2) / 1e6));
  const its = { input_tokens: 10, output_tokens: 10, iterations: [
    { type: "compaction", input_tokens: 90_000, output_tokens: 3_000 },
    { type: "message", input_tokens: 10, output_tokens: 10 },
  ] };
  check("A8 a compaction iteration is billed (iterations summed, the top level not counted twice)",
    near(cost.usageCostUsd(its), (90_000 * 0.1 + 3_000 * 0.5 + 10 * 0.1 + 10 * 0.5) / 1e6));
  check("A9 no usage = $0", cost.usageCostUsd(null) === 0 && cost.usageCostUsd({}) === 0);
  check("A10 the cap's sentence verbatim", cost.capWords(2) === "Today's agent budget ($2.00) is used up; it resets at midnight UTC.", cost.capWords(2));
  check("A11 the cap's sentence with another cap", cost.capWords(0) === "Today's agent budget ($0.00) is used up; it resets at midnight UTC.");
  check("A12 underCap: 1.99 < 2 yes · 2 no · 0 cap never", cost.underCap(1.99, 2) && !cost.underCap(2, 2) && !cost.underCap(0, 0));
  check("A13 the cost label: $0 → nothing (a zero is never shown)", cost.turnCostLabel(0) === null && cost.turnCostLabel(-1) === null);
  check("A14 the cost label: ≈ $0.02 · ≈ $0.12 · under a cent ≈ $0.004", cost.turnCostLabel(0.0213) === "≈ $0.02" && cost.turnCostLabel(0.123) === "≈ $0.12" && cost.turnCostLabel(0.0043) === "≈ $0.004",
    [cost.turnCostLabel(0.0213), cost.turnCostLabel(0.123), cost.turnCostLabel(0.0043)]);
  check("A15 usageRecord keeps the four counts + the iterations' types", eq(cost.usageRecord(its)?.iterations, [
    { type: "compaction", input_tokens: 90000, output_tokens: 3000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    { type: "message", input_tokens: 10, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
  ]));
}

// ── B · money ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const RID = "3c1a0000-1111-2222-3333-444455556666";
const plan = (o: Partial<{ kind: string; status: string; decisions: unknown }> = {}) => ({
  id: RID,
  kind: o.kind ?? "plan",
  status: o.status ?? "queued",
  items: [{ key: "069f" }, { key: "239d" }, { key: "c3f8" }],
  decisions: (o.decisions ?? { items: { "069f": { decision: "approved" }, c3f8: { decision: "rejected" } }, queued_keys: ["069f", "239d"] }) as never,
});
{
  check("B1 the paid tools (12)", money.PAID_TOOLS.size === 12 && ["run_workflow", "run_preset", "generate_video", "upscale_video", "run_model", "generate_carousel", "run_carousel_batch", "continue_run"].every((t) => money.PAID_TOOLS.has(t)));
  check("B2 free tools are not paid", !money.isPaidCall("list_jobs", {}, false) && !money.isPaidCall("present_review", {}, false) && !money.isPaidCall("save_workflow", {}, false));
  check("B3 a paid tool is paid", money.isPaidCall("run_workflow", { id: "builtin:video" }, true));
  check("B4 dry_run: true on a tool that HAS dry_run is free", !money.isPaidCall("run_workflow", { dry_run: true }, true));
  check("B5 dry_run: true on a tool WITHOUT dry_run stays paid (the server would drop the key and run)", money.isPaidCall("upscale_video", { dry_run: true }, false));
  check("B6 dry_run: \"true\" (a string) stays paid", money.isPaidCall("run_workflow", { dry_run: "true" }, true));
  const split = money.splitApproval({ id: "x", approved_by: { review_id: RID, item_key: "069f" } });
  check("B7 splitApproval strips approved_by off the MCP arguments", eq(split.args, { id: "x" }) && eq(split.approval, { review_id: RID, item_key: "069f" }));
  const reader = (r: unknown) => async (id: string) => (id === RID ? (r as never) : null);
  const none = new Set<string>();
  const W = money.MONEY_WORDS;
  const words = async (approval: unknown, r: unknown = plan(), used = none) => {
    const a = await money.approvalRefusal("run_workflow", approval, reader(r), used);
    return "words" in a ? a.words : `ok:${a.key}`;
  };
  check("B8 no approval → the Plan words", (await words(undefined)) === W.needsPlan("run_workflow") && W.needsPlan("x").includes("Nothing was sent."));
  check("B9 a bad shape", (await words({ review_id: RID })) === W.badShape && (await words("rv_3c1a")) === W.badShape);
  check("B10 an unknown / malformed review id", (await words({ review_id: "rv_3c1a", item_key: "069f" })) === W.noReview && (await words({ review_id: "3c1a0000-1111-2222-3333-999999999999", item_key: "069f" })) === W.noReview);
  check("B11 not a plan", (await words({ review_id: RID, item_key: "069f" }, plan({ kind: "sources" }))) === W.notPlan("sources"));
  check("B12 a waiting plan is not a yes", (await words({ review_id: RID, item_key: "069f" }, plan({ status: "waiting" }))) === W.notQueued("waiting"));
  check("B13 a cancelled plan is not a yes", (await words({ review_id: RID, item_key: "069f" }, plan({ status: "cancelled" }))) === W.notQueued("cancelled"));
  check("B14 an item the plan does not have", (await words({ review_id: RID, item_key: "ffff" })) === W.noItem("ffff"));
  check("B15 a rejected item", (await words({ review_id: RID, item_key: "c3f8" })) === W.notApproved("c3f8"));
  check("B16 an approved item of a queued plan passes", (await words({ review_id: RID, item_key: "069f" })) === `ok:${RID}:069f`);
  check("B17 an item that went with the queued run passes", (await words({ review_id: RID, item_key: "239d" })) === `ok:${RID}:239d`);
  check("B18 a done plan still counts (the run ended)", (await words({ review_id: RID, item_key: "069f" }, plan({ status: "done" }))) === `ok:${RID}:069f`);
  check("B19 one paid call per approved item per turn", (await words({ review_id: RID, item_key: "069f" }, plan(), new Set([`${RID}:069f`]))) === W.usedOnce("069f"));
  check("B20 the review id is matched case-blind", (await words({ review_id: RID.toUpperCase(), item_key: "069f" })) === `ok:${RID}:069f`);
}

// ── C · the tool list conversion (a fake MCP client) ───────────────────────────────────────────────────────────────────
{
  const defs = [
    { name: "list_jobs", description: "List the jobs.", inputSchema: { type: "object" as const, properties: { limit: { type: "integer" } } } },
    { name: "run_workflow", description: "Run a workflow.", inputSchema: { type: "object" as const, properties: { id: { type: "string" }, dry_run: { type: "boolean" } }, required: ["id"] } },
    { name: "upscale_video", description: "Upscale.", inputSchema: { type: "object" as const, properties: { url: { type: "string" } } } },
    { name: "present_review", description: "Present.", inputSchema: { type: "object" as const, properties: { kind: { type: "string" } } } },
  ];
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const answers: Record<string, unknown> = {
    list_jobs: { content: [{ type: "text", text: JSON.stringify({ jobs: [{ id: "a" }, { id: "b" }], count: 2 }) }] },
    run_workflow: { content: [{ type: "text", text: JSON.stringify({ dry_run: true, estimate: { usd: 0.59 } }) }] },
    upscale_video: { content: [{ type: "text", text: "Today's cap for this token is $2.00; … Nothing was sent." }], isError: true },
    present_review: { content: [{ type: "text", text: JSON.stringify({ review_id: RID, number: 2, url: "/agent/reviews/x", status: "waiting" }) }] },
  };
  const fake: (n: string, a: Record<string, unknown>) => Promise<never> = async (name, args) => {
    calls.push({ name, args });
    return answers[name] as never;
  };
  const events: unknown[] = [];
  const turn = { calls: 0, usedApprovals: new Set<string>() };
  const hooks = { readReview: async (id: string) => (id === RID ? (plan() as never) : null), onEvent: (e: unknown) => events.push(e), turn };
  const list = defs.map((d) => tools.agentTool(d, fake, hooks));
  const [lj, rw, up, pr] = list as [never, never, never, never] as unknown as { name: string; description?: string; input_schema: { properties: Record<string, unknown>; required?: unknown }; run: (i: unknown) => Promise<unknown> }[];
  check("C1 names + descriptions pass through as is", list.map((t) => (t as { name: string }).name).join() === "list_jobs,run_workflow,upscale_video,present_review" && lj!.description === "List the jobs.");
  check("C2 a free tool's schema passes through unchanged", eq(lj!.input_schema.properties, { limit: { type: "integer" } }) && !("approved_by" in lj!.input_schema.properties));
  check("C3 a paid tool gets approved_by (its own properties kept, required kept)", "approved_by" in rw!.input_schema.properties && "id" in rw!.input_schema.properties && eq(rw!.input_schema.required, ["id"]) && "approved_by" in up!.input_schema.properties);
  const out1 = await lj!.run({ limit: 5 });
  check("C4 a free call reaches the MCP client with its arguments", eq(calls[0], { name: "list_jobs", args: { limit: 5 } }), calls);
  check("C5 the answer comes back as the MCP's text block", JSON.stringify(out1).includes('\\"count\\":2'), out1);
  check("C6 events: start then done with the summary + the duration", eq((events[0] as { status: string }).status, "start") && (events[1] as { status: string; summary: string }).status === "done" && (events[1] as { summary: string }).summary === "2 jobs", events);
  let threw = "";
  try { await rw!.run({ id: "builtin:video" }); } catch (e) { threw = (e as Error).message; }
  check("C7 a paid call without a plan is refused and NEVER reaches the client", threw === money.MONEY_WORDS.needsPlan("run_workflow") && calls.length === 1, { threw, calls });
  check("C8 …and its event is 'refused' with the first sentence", (events[2] as { status: string }).status === "refused" && String((events[2] as { summary: string }).summary).startsWith("Not run: run_workflow spends money"), events[2]);
  await rw!.run({ id: "builtin:video", dry_run: true });
  check("C9 dry_run: true reaches the client (free)", eq(calls[1], { name: "run_workflow", args: { id: "builtin:video", dry_run: true } }));
  await rw!.run({ id: "builtin:video", approved_by: { review_id: RID, item_key: "069f" } });
  check("C10 an approved call reaches the client WITHOUT approved_by", eq(calls[2], { name: "run_workflow", args: { id: "builtin:video" } }), calls[2]);
  threw = "";
  try { await rw!.run({ id: "builtin:video", approved_by: { review_id: RID, item_key: "069f" } }); } catch (e) { threw = (e as Error).message; }
  check("C11 the same approved item twice in a turn is refused", threw === money.MONEY_WORDS.usedOnce("069f") && calls.length === 3);
  threw = "";
  try { await up!.run({ url: "u", approved_by: { review_id: RID, item_key: "239d" } }); } catch (e) { threw = (e as Error).message; }
  check("C12 an MCP refusal (isError) → an error result with its words + a refused event", threw.startsWith("Today's cap for this token") && (events.at(-1) as { status: string }).status === "refused", { threw, last: events.at(-1) });
  await pr!.run({ kind: "sources" });
  const prDone = events.at(-1) as { status: string; summary: string; review: unknown };
  check("C13 present_review → done 'Sources 2 · rv_3c1a' + the review {id, kind, number}", prDone.summary === "Sources 2 · rv_3c1a" && eq(prDone.review, { id: RID, kind: "sources", number: 2 }), prDone);
  turn.calls = 60;
  threw = "";
  try { await lj!.run({}); } catch (e) { threw = (e as Error).message; }
  check("C14 the 61st call of a turn is refused: stop and summarise", threw === tools.TOOL_LIMIT_WORDS && threw.includes("60 tool calls"), threw);
  const memT = tools.memoryTool(mem.memoryStoreInMemory(), { onEvent: () => {}, turn: { calls: 0, usedApprovals: new Set() } }) as unknown as { name: string; type: string; cache_control: unknown };
  check("C15 the memory tool: memory_20250818, named memory, carries the 1 h cache breakpoint (last in the list)", memT.type === "memory_20250818" && memT.name === "memory" && eq(memT.cache_control, { type: "ephemeral", ttl: "1h" }));
}

// ── D · memory ────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const store = mem.memoryStoreInMemory();
  const H = mem.memoryHandlers(store) as unknown as Record<string, (c: unknown) => Promise<string>>;
  check("D1 view of the empty root: the listing header + the root line", (await H.view!({ command: "view", path: "/memories" })).startsWith("Here're the files and directories up to 2 levels deep in /memories, excluding hidden items and node_modules:\n0\t/memories"));
  check("D2 create", (await H.create!({ command: "create", path: "/memories/preferences.md", file_text: "- 480p for tests\n" })) === "File created successfully at: /memories/preferences.md");
  check("D3 view a file: 6-wide numbers + a tab", (await H.view!({ command: "view", path: "/memories/preferences.md" })) === "Here's the content of /memories/preferences.md with line numbers:\n     1\t- 480p for tests");
  check("D4 str_replace", (await H.str_replace!({ command: "str_replace", path: "/memories/preferences.md", old_str: "480p", new_str: "480p (never 1080 unasked)" })).startsWith("The memory file has been edited."));
  check("D5 str_replace not found", (await H.str_replace!({ command: "str_replace", path: "/memories/preferences.md", old_str: "zzz", new_str: "" })) === "No replacement was performed, old_str `zzz` did not appear verbatim in /memories/preferences.md.");
  await H.insert!({ command: "insert", path: "/memories/preferences.md", insert_line: 1, insert_text: "- 720p 60 fps upscale\n" });
  check("D6 insert after line 1", (await store.get("/memories/preferences.md"))?.content === "- 480p (never 1080 unasked) for tests\n- 720p 60 fps upscale\n", await store.get("/memories/preferences.md"));
  check("D7 insert out of range", (await H.insert!({ command: "insert", path: "/memories/preferences.md", insert_line: 9, insert_text: "x" })).startsWith("Error: Invalid `insert_line` parameter: 9"));
  check("D8 rename + the destination guard", (await H.rename!({ command: "rename", old_path: "/memories/preferences.md", new_path: "/memories/prefs.md" })) === "Successfully renamed /memories/preferences.md to /memories/prefs.md");
  await H.create!({ command: "create", path: "/memories/chars/elena.md", file_text: "Elena: videos use Frame 46" });
  check("D9 rename onto an existing file is refused", (await H.rename!({ command: "rename", old_path: "/memories/prefs.md", new_path: "/memories/chars/elena.md" })) === "Error: The destination /memories/chars/elena.md already exists");
  let bad = 0;
  for (const p of ["/memories/../secrets.env", "/etc/passwd", "/memories%2e%2e/x", "memories/x\\..\\y", "/memoriesX/a"]) {
    try { await H.view!({ command: "view", path: p }); } catch (e) { if (e instanceof mem.MemoryPathError) bad++; }
  }
  check("D10 path traversal / outside /memories refused (5 of 5)", bad === 5, bad);
  check("D11 the root cannot be deleted", (await H.delete!({ command: "delete", path: "/memories" })).startsWith("Error: The /memories directory itself"));
  check("D12 delete a directory deletes what is under it", (await H.delete!({ command: "delete", path: "/memories/chars" })) === "Successfully deleted /memories/chars" && (await store.list()).length === 1);
  const idx = mem.memoryIndex(await store.list());
  check("D13 the index inlines small memory", idx.startsWith("Your memory (/memories) as it is now") && idx.includes("--- /memories/prefs.md\n- 480p"), idx);
  const big = mem.memoryIndex([{ path: "/memories/a.md", content: "x".repeat(5000) }]);
  check("D14 the index lists a big memory by file", big.startsWith("Your memory (/memories) holds these files") && big.includes("4.9K\t/memories/a.md") && !big.includes("xxxx"), big);
  check("D15 an empty memory says so", mem.memoryIndex([]) === "Your memory (/memories) is empty.");
}

// ── E · summaries ─────────────────────────────────────────────────────────────────────────────────────────────────────
{
  check("E1 list_jobs → '0 jobs'", sum.toolSummary("list_jobs", {}, JSON.stringify({ jobs: [], count: 0 }), false) === "0 jobs");
  check("E2 an id first: a uuid → 4 hex", sum.toolSummary("get_run", {}, JSON.stringify({ run_id: "fde5a1b2-0000-0000-0000-000000000000", items: [1, 2, 3], status: "settled" }), false) === "fde5 · 3 items · settled");
  check("E3 a refusal = its first sentence", sum.toolSummary("x", {}, "Not run: the plan is waiting. Nothing was sent.", true) === "Not run: the plan is waiting.");
  check("E4 memory → its command + path", sum.toolSummary("memory", { command: "create", path: "/memories/p.md" }, "File created successfully at: /memories/p.md", false) === "create /memories/p.md");
  check("E5 an estimate shows only when > 0", sum.toolSummary("run_workflow", {}, JSON.stringify({ dry_run: true, estimate: { usd: 0 } }), false) === "" && sum.toolSummary("run_workflow", {}, JSON.stringify({ estimate: { usd: 0.59 } }), false) === "≈ $0.59");
  check("E6 capped at 90 characters", sum.toolSummary("x", {}, "y".repeat(300), false).length <= 90);
}

// ── F · the thread view + the live events ─────────────────────────────────────────────────────────────────────────────
{
  const T = "aaaaaaaa-0000-0000-0000-000000000001";
  const rows = [
    { id: "1", seq: 1, turn_id: T, role: "user" as const, content: [{ type: "text", text: "what did I make yesterday?" }, { type: "text", text: "<turn-context>\nNow: …\n</turn-context>" }], cost_usd: 0, created_at: "2026-10-13T12:00:00.000Z" },
    { id: "2", seq: 2, turn_id: T, role: "assistant" as const, content: [{ type: "text", text: "Checking." }, { type: "tool_use", id: "tu1", name: "list_jobs", input: { since: "2026-10-12" } }], cost_usd: "0.0007", created_at: "2026-10-13T12:00:02.000Z" },
    { id: "3", seq: 3, turn_id: T, role: "user" as const, content: [{ type: "tool_result", tool_use_id: "tu1", content: [{ type: "text", text: JSON.stringify({ jobs: [], count: 0 }) }] }], cost_usd: 0, created_at: "2026-10-13T12:00:03.000Z" },
    { id: "4", seq: 4, turn_id: T, role: "assistant" as const, content: [{ type: "text", text: "Nothing yesterday." }], cost_usd: 0.0006, created_at: "2026-10-13T12:00:04.000Z" },
  ];
  const v = view.threadView(rows);
  check("F1 one turn: the owner's text only (the context block hidden)", v.length === 1 && v[0]!.user?.text === "what did I make yesterday?");
  check("F2 the parts in order: text · tool (done, summary) · text", eq(v[0]!.parts.map((p) => p.type), ["text", "tool", "text"]) && (v[0]!.parts[1] as { status: string; summary: string }).status === "done" && (v[0]!.parts[1] as { summary: string }).summary === "0 jobs", v[0]!.parts);
  check("F3 the turn's cost = Σ its rows", near(v[0]!.costUsd, 0.0013));
  const v2 = view.threadView([rows[0]!, rows[1]!, { ...rows[2]!, content: [{ type: "tool_result", tool_use_id: "tu1", content: "Not run: x. Nothing was sent.", is_error: true }] }]);
  check("F4 an error tool_result → refused", (v2[0]!.parts[1] as { status: string }).status === "refused");
  let live = { turnId: "local", at: "x", user: { text: "hi", at: "x" }, parts: [], costUsd: 0, doneAt: null } as never as Parameters<typeof client.applyEvent>[0];
  for (const e of [
    { type: "turn", turnId: T, threadId: "t" },
    { type: "text", delta: "Check" }, { type: "text", delta: "ing." },
    { type: "tool", name: "list_jobs", status: "start" },
  ]) live = client.applyEvent(live, e);
  check("F5 live: the deltas join, the tool in flight is named (the working line)", live.turnId === T && (live.parts[0] as { text: string }).text === "Checking." && client.toolInFlight(live) === "list_jobs");
  for (const e of [{ type: "tool", name: "list_jobs", status: "done", summary: "0 jobs", ms: 331 }, { type: "text", delta: "Nothing yesterday." }, { type: "cost", usd: 0.0013 }]) live = client.applyEvent(live, e);
  check("F6 live: the tool line settles in place, a new text part after it, the cost", eq(live.parts.map((p) => p.type), ["text", "tool", "text"]) && client.toolInFlight(live) === null && live.costUsd === 0.0013);
  check("F7 live = stored: the same parts", eq(live.parts.map((p) => (p.type === "tool" ? `${p.name}:${p.status}:${p.summary}` : p.type === "text" ? p.text : "")), v[0]!.parts.map((p) => (p.type === "tool" ? `${p.name}:${p.status}:${p.summary}` : p.type === "text" ? p.text : ""))));
  const e2 = client.applyEvent(live, { type: "error", message: "The agent is busy right now — send again in a minute." });
  check("F8 an error is a red note in words", eq(e2.parts.at(-1), { type: "note", text: "The agent is busy right now — send again in a minute.", tone: "red" }));
  check("F9 the stopped words", view.STOPPED_WORDS === "The agent stopped — send again.");
  const vs = view.threadView([...rows.slice(0, 2), { id: "5", seq: 5, turn_id: T, role: "assistant" as const, content: [], cost_usd: 0.0001, created_at: "2026-10-13T12:00:05.000Z", stopped: true }]);
  check("F9b a stopped turn's marker row (no blocks) draws the stopped line after a reload, its cost counted", eq(vs[0]!.parts.at(-1), { type: "note", text: "The agent stopped — send again.", tone: "mute" }) && near(vs[0]!.costUsd, 0.0008));
  const merged = client.mergeTurns([{ ...v[0]!, parts: v[0]!.parts.slice(0, 1) }], [{ ...v[0]!, user: null, parts: v[0]!.parts.slice(1) }]);
  check("F10 a turn cut by the page edge merges by its id", merged.length === 1 && merged[0]!.parts.length === 3 && merged[0]!.user?.text === "what did I make yesterday?");
}

// ── G · the turn's context ────────────────────────────────────────────────────────────────────────────────────────────
{
  const now = new Date("2026-10-13T14:02:31Z");
  const c = ctx.userContent("hi", { now, memoryIndex: "Your memory (/memories) is empty.", ask: "fde5" }) as { type: string; text: string }[];
  check("G1 the owner's text first, the context block second", c.length === 2 && c[0]!.text === "hi" && ctx.isContextBlock(c[1]!.text) && !ctx.isContextBlock(c[0]!.text));
  check("G2 the context: the time (UTC + weekday), the search hand-off, the memory", c[1]!.text === "<turn-context>\nNow: 2026-10-13 14:02 UTC (Tuesday)\nThe owner opened this from search about: fde5\nYour memory (/memories) is empty.\n</turn-context>", c[1]!.text);
  let e1 = "", e2 = "";
  try { ctx.readMessage("   "); } catch (e) { e1 = (e as Error).message; }
  try { ctx.readMessage("x".repeat(8001)); } catch (e) { e2 = (e as Error).message; }
  check("G3 the message checked: empty / too long in words", e1 === "The message is empty." && e2 === "The message is over 8000 characters." && ctx.readMessage("  a\r\nb ") === "a\nb");
}

// ── H · the system prompt ─────────────────────────────────────────────────────────────────────────────────────────────
{
  const doc = readFileSync(new URL("../docs/HAIRLINE_2026-10.md", import.meta.url), "utf8");
  const sec = doc.slice(doc.indexOf("### 5.2"), doc.indexOf("### 5.3"));
  const body = sec.slice(sec.indexOf("\n") + 1).trim();
  check("H1 Daniel's rules are §5.2 verbatim", body === sys.DANIEL_RULES, { body: body.slice(0, 120), rules: sys.DANIEL_RULES.slice(0, 120) });
  check("H2 the system prompt carries them", sys.AGENT_SYSTEM.includes(sys.DANIEL_RULES));
  check("H3 no host names (Atlas only as \"Atlas key\")", !/OpenRouter|RunPod|Vercel|Supabase|Trigger\.dev|BytePlus|Cloudflare/i.test(sys.AGENT_SYSTEM) && (sys.AGENT_SYSTEM.match(/Atlas/g) ?? []).length === (sys.AGENT_SYSTEM.match(/Atlas key/g) ?? []).length);
  check("H4 the review mechanism + the money rule", sys.AGENT_SYSTEM.includes("Sources → Plan → Queue → Results") && sys.AGENT_SYSTEM.includes("present a Plan before any spend") && sys.AGENT_SYSTEM.includes("approved_by"));
  check("H5 the zero rule + the memory rules (never secrets)", sys.AGENT_SYSTEM.includes('never write "$0.00"') && sys.AGENT_SYSTEM.includes("Never store secrets"));
  check("H6 static: no date or id in the system prompt (one cached prefix)", !/20\d\d-\d\d-\d\d|[0-9a-f]{8}-[0-9a-f]{4}/.test(sys.AGENT_SYSTEM));
}

// ── I · the provider ──────────────────────────────────────────────────────────────────────────────────────────────────
{
  check("I1 the model is pinned: claude-haiku-5-5, named Claude Haiku 5.5", prov.AGENT_MODEL === "claude-haiku-5-5" && prov.AGENT_MODEL_NAME === "Claude Haiku 5.5");
  check("I2 max_tokens 16384 · 60 tool calls · thinking off · effort medium", prov.AGENT_MAX_TOKENS === 16384 && prov.AGENT_MAX_TOOL_CALLS === 60 && eq(prov.AGENT_THINKING, { type: "disabled" }) && prov.AGENT_EFFORT === "medium");
  check("I3 compaction under the 100 K tier and over the 50 K minimum", prov.COMPACT_TRIGGER_TOKENS < 100_000 && prov.COMPACT_TRIGGER_TOKENS >= 50_000);
  const edits = prov.AGENT_CONTEXT_MANAGEMENT.edits ?? [];
  check("I4 context management: clear_tool_uses (memory kept) + compact_20260112", edits.length === 2 && edits[0]!.type === "clear_tool_uses_20250919" && eq((edits[0] as { exclude_tools?: string[] }).exclude_tools, ["memory"]) && edits[1]!.type === "compact_20260112");
  check("I5 the betas: compaction + context management", eq([...prov.AGENT_BETAS], ["compact-2026-01-12", "context-management-2025-06-27"]));
  check("I6 the cached prefix lives 1 h", eq(prov.PREFIX_CACHE, { type: "ephemeral", ttl: "1h" }));
}

// ── J · errors in words, a stopped turn still replays ─────────────────────────────────────────────────────────────────
{
  const H = new Headers();
  const W = loop.AGENT_WORDS;
  check("J1 429 → busy words", loop.apiErrorWords(new Anthropic.RateLimitError(429, {}, "rate", H)) === W.rateLimited);
  check("J2 400 → the thread words", loop.apiErrorWords(new Anthropic.BadRequestError(400, {}, "bad", H)) === W.rejected);
  check("J3 529 → overloaded · 500 → failed", loop.apiErrorWords(new Anthropic.InternalServerError(529, {}, "o", H)) === W.overloaded && loop.apiErrorWords(new Anthropic.InternalServerError(500, {}, "x", H)) === W.failed);
  check("J4 a connection error → unreachable", loop.apiErrorWords(new Anthropic.APIConnectionError({ message: "x" })) === W.unreachable);
  check("J5 never a stack: an Error's own message, capped", loop.apiErrorWords(new Error("The memory could not be read (x).")) === "The memory could not be read (x)." && loop.apiErrorWords(new Error("y".repeat(900))).length <= 300);
  const nr = loop.notRunResults([{ type: "text" }, { type: "tool_use", id: "tu1" }, { type: "tool_use", id: "tu2" }]);
  check("J6 a stopped turn's tool_use blocks get 'Not run' results (is_error)", nr.length === 2 && eq(nr[0], { type: "tool_result", tool_use_id: "tu1", content: W.stoppedTool, is_error: true }));
}

// ── K · attachments + sight (the A3 follow-up, 2026-10-13) ─────────────────────────────────────────────────────────
{
  const U = "9834611f-1c9d-4374-b6cb-e2c761cec2c4";
  const ST = "https://storage.realstagram.ai";
  const f = (name: string, type: string, size: number) => ({ name, type, size });
  const c1 = att.checkFiles([f("a.jpg", "image/jpeg", 1000), f("b.mp4", "video/mp4", 2e6)], 0);
  check("K1 a picture and a video are taken", c1.take.map((t) => t.kind).join() === "image,video" && c1.refused.length === 0);
  const c2 = att.checkFiles([f("x.gif", "image/gif", 10), f("big.png", "image/png", 26 * 1024 * 1024), f("huge.mov", "video/quicktime", 501 * 1024 * 1024), f("e.webp", "image/webp", 0)], 0);
  check("K2 the refusals in words: kind, 25 MB, 500 MB, empty", eq(c2.refused, [att.ATTACH_WORDS.notMedia("x.gif"), att.ATTACH_WORDS.imageTooBig("big.png"), att.ATTACH_WORDS.videoTooBig("huge.mov"), att.ATTACH_WORDS.empty("e.webp")]) && c2.take.length === 0, c2.refused);
  check("K3 the words verbatim", att.ATTACH_WORDS.imageTooBig("p.png") === "p.png is over 25 MB — pictures up to 25 MB." && att.ATTACH_WORDS.tooMany === "Up to 4 files per message." && att.ATTACH_WORDS.notMedia("x") === "x is not a picture (jpg, png, webp) or a video (mp4, mov, webm).");
  const c3 = att.checkFiles([f("1.jpg", "image/jpeg", 1), f("2.jpg", "image/jpeg", 1), f("3.jpg", "image/jpeg", 1)], 2);
  check("K4 at most 4 per message (2 attached + 3 → 2 taken, the words once)", c3.take.length === 2 && eq(c3.refused, [att.ATTACH_WORDS.tooMany]));
  check("K5 a file with no type goes by its extension", att.kindOfFile({ name: "clip.MOV", type: "" }) === "video" && att.kindOfFile({ name: "doc.pdf", type: "" }) === null);
  const mine = `${ST}/uploads/${U}/agent/1790334028947-075b10d5.mp4`;
  check("K6 the own-folder rule: the user's own uploads yes · another user's no · another host no · '..' no",
    att.isUsersOwnFile(mine, U) && !att.isUsersOwnFile(`${ST}/uploads/00000000-0000-0000-0000-000000000000/a.mp4`, U) &&
    !att.isUsersOwnFile("https://evil.example/uploads/" + U + "/a.mp4", U) && !att.isUsersOwnFile(`${ST}/uploads/${U}/../x.mp4`, U) && att.isUsersOwnFile(`${ST}/generations/${U}/x/output_0.mp4`, U));
  const ok = att.readAttachments([{ url: mine, kind: "video", name: "clip.mp4", bytes: 2e6, seconds: 14.04 }], U);
  check("K7 readAttachments keeps the shape (url, kind, name, bytes, seconds)", eq(ok, [{ url: mine, kind: "video", name: "clip.mp4", bytes: 2e6, seconds: 14.04 }]));
  const bad = (v: unknown) => { try { att.readAttachments(v, U); return "ok"; } catch (e) { return (e as Error).message; } };
  check("K8 readAttachments refuses: 5 files · a foreign url · a kind that is not its extension · over 25 MB",
    bad(Array(5).fill({ url: mine, kind: "video", name: "c", bytes: 1 })) === att.ATTACH_WORDS.tooMany &&
    bad([{ url: "https://evil.example/a.png", kind: "image", name: "a.png", bytes: 1 }]) === "a.png is not one of your files on our storage." &&
    bad([{ url: mine, kind: "image", name: "c.mp4", bytes: 1 }]) === att.ATTACH_WORDS.notMedia("c.mp4") &&
    bad([{ url: `${ST}/uploads/${U}/agent/p.png`, kind: "image", name: "p.png", bytes: 26 * 1024 * 1024 }]) === att.ATTACH_WORDS.imageTooBig("p.png"));
  check("K9 the short id: an upload's random part · a uuid name's 4 hex", att.mediaShortId(mine) === "075b" && att.mediaShortId(`${ST}/generations/x/3c07a1b2-0000-0000-0000-000000000000.png`) === "3c07");
  const line = att.videoLine({ name: "clip.mp4", url: mine, seconds: 14.04 });
  check("K10 the video line the model reads", line === `[video: clip.mp4 · 0:14 · id 075b — call view_frames to look at it] url: ${mine}`, line);
  const ids = att.attachmentIdsIn([line, att.pictureLine({ name: "p.png", url: `${ST}/uploads/${U}/agent/1-aa11bb22.png` }), "hello"]);
  check("K11 the thread's attachment ids → urls (view_frames {id})", ids.get("075b") === mine && ids.get("aa11") === `${ST}/uploads/${U}/agent/1-aa11bb22.png` && ids.size === 2, [...ids]);
  const t14 = att.frameTimes(14, 4);
  check("K12 the frame times: 4 over 0:14 → 0:00 · 0:04 · 0:09 · 0:13 (even, the last just before the end)", eq(t14, [0, 4.33, 8.67, 13]) && att.framesLine(t14, 14) === "4 frames of 0:14 at 0:00 · 0:04 · 0:09 · 0:13", [t14, att.framesLine(t14, 14)]);
  check("K13 one frame = the middle · 8 is the cap · `at` clamped into the clip and sorted", eq(att.frameTimes(10, 1), [4.5]) && att.frameTimes(60, 20).length === 8 && eq(att.frameTimes(10, 4, [12, -1, 3, 3]), [0, 3, 9]));
  check("K14 the caps: 8 a call, 24 a turn; pictures ≤ 1024 px, frames ≤ 768 px", att.FRAMES_PER_CALL === 8 && att.FRAMES_PER_TURN === 24 && att.IMAGE_EDGE === 1024 && att.FRAME_EDGE === 768);
  check("K15 the thread's line: 'Looked at 4 frames of 075b' (never the stills)", sum.toolSummary("view_frames", { url: mine }, [{ type: "text", text: "4 frames of 0:14 at 0:00 · 0:04 · 0:09 · 0:13" }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "x" } }] as never, false) === "Looked at 4 frames of 075b" &&
    sum.toolSummary("view_frames", { id: "3c07" }, "the picture 3c07", false) === "Looked at the picture 3c07");
  const c = ctx.userContent("what is in this picture?", { now: new Date("2026-10-13T14:00:00Z"), memoryIndex: "m" }, [{ type: "image", source: { type: "url", url: "u" } }, { type: "text", text: "[picture: p · id aa11] url: u" }]) as { type: string; text?: string }[];
  check("K16 the user message: the pictures first, then the owner's text, then the context", eq(c.map((b) => b.type), ["image", "text", "text", "text"]) && c[2]!.text === "what is in this picture?");
  const rows = [
    { id: "1", seq: 1, turn_id: "t", role: "user" as const, content: [{ type: "image", source: { type: "url", url: "u" } }, { type: "text", text: "[picture: p.png · id aa11] url: u" }, { type: "text", text: "what is in this picture?" }, { type: "text", text: "<turn-context>\nx\n</turn-context>" }], cost_usd: 0, created_at: "2026-10-13T12:00:00.000Z", attachments: [{ url: "u", kind: "image" as const, name: "p.png", bytes: 1 }] },
  ];
  const v = view.threadView(rows);
  check("K17 the thread: the owner's text (never the attachment line) + his files from the row", v[0]!.user?.text === "what is in this picture?" && v[0]!.user?.attachments?.[0]?.name === "p.png");
  let threw = "";
  const vf = sight.viewFramesTool({ admin: {} as never, userId: U, attachmentIds: new Map(), onEvent: () => {}, turn: { calls: 0, usedApprovals: new Set() } });
  try { await vf.run({ url: "https://evil.example/a.mp4" }); } catch (e) { threw = (e as Error).message; }
  check("K18 view_frames refuses a foreign url in words (no ffmpeg run)", threw === sight.SIGHT_WORDS.foreign, threw);
  threw = "";
  try { await vf.run({ url: `${ST}/uploads/00000000-0000-0000-0000-000000000000/a.mp4` }); } catch (e) { threw = (e as Error).message; }
  check("K19 …and another user's file", threw === sight.SIGHT_WORDS.foreign);
  threw = "";
  try { await vf.run({}); } catch (e) { threw = (e as Error).message; }
  check("K20 …and a call with no target", threw === sight.SIGHT_WORDS.noTarget);
  const vfs = vf as unknown as { name: string; input_schema: { properties: Record<string, { maximum?: number }> } };
  check("K21 view_frames is the agent's own tool: url · id · index · frames (1–8) · at", vfs.name === "view_frames" && vfs.input_schema.properties.frames!.maximum === 8 && ["url", "id", "index", "at"].every((k) => k in vfs.input_schema.properties));
}

// ── L · conversations + Compact now ─────────────────────────────────────────────────────────────────────────────
{
  check("L1 the title = the first message's first 60 characters", store.titleOf("x".repeat(80)).length === 60 && store.titleOf("  what did I\n make yesterday?  ") === "what did I make yesterday?");
  check("L2 the compacted line", view.compactedLine(4) === "Compacted · 4 messages folded" && view.compactedLine(1) === "Compacted · 1 message folded");
  const msgs = [{ content: [{ type: "text", text: "a" }] }, { content: [{ type: "compaction", content: "s" }] }, { content: [{ type: "text", text: "b" }] }, { content: [] }, { content: "c" }];
  check("L3 foldedCount: the messages with content since the last compaction", view.foldedCount(msgs) === 2 && view.foldedCount([{ content: "x" }, { content: [{ type: "text", text: "y" }] }]) === 2);
  const rows = [
    { id: "1", seq: 1, turn_id: "c", role: "user" as const, content: [{ type: "text", text: "Compact the conversation." }, { type: "text", text: "<turn-context>\n</turn-context>" }], cost_usd: 0, created_at: "2026-10-13T12:00:00.000Z", compact: true },
    { id: "2", seq: 2, turn_id: "c", role: "assistant" as const, content: [{ type: "compaction", content: "summary" }], cost_usd: 0.0008, created_at: "2026-10-13T12:00:03.000Z", folded: 4 },
  ];
  const v = view.threadView(rows);
  check("L4 a Compact-now turn: no owner's line, one mute 'Compacted · 4 messages folded'", v[0]!.user === null && v[0]!.compact === true && eq(v[0]!.parts, [{ type: "note", text: "Compacted · 4 messages folded", tone: "mute" }]), v[0]);
  const live = client.applyEvent({ turnId: "x", at: "", user: null, parts: [], costUsd: 0, doneAt: null }, { type: "compacted", folded: 6 });
  check("L5 live: the compacted event draws the same line", eq(live.parts, [{ type: "note", text: "Compacted · 6 messages folded", tone: "mute" }]));
  const e = prov.COMPACT_NOW_CONTEXT.edits?.[0] as { type: string; trigger: { value: number }; pause_after_compaction: boolean };
  check("L6 Compact now = the threshold kind at its 50 000 minimum, paused after the summary (the same kind as the automatic one)", e.type === "compact_20260112" && e.trigger.value === 50_000 && e.pause_after_compaction === true && prov.COMPACT_NOW_TEXT === "Compact the conversation.");
}

console.log(`agent core golden: ${pass}/${pass + fails.length} passed`);
if (fails.length) {
  for (const f of fails) console.log(`FAIL ${f}`);
  process.exit(1);
}
