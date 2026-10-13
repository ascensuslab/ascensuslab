// The in-app agent's tools = the MCP server's tools, in-process (Hairline A3, brief §1 "The one mechanism"): the server
// is built for the signed-in user exactly as /api/mcp/<token> builds it (buildServer(ctx) — the same guard, claims,
// refusal sentences, `via` stamp and review tools), an MCP CLIENT is connected to it over the SDK's InMemoryTransport,
// and every listed tool becomes a runnable tool for the Anthropic tool runner whose `run` calls client.callTool — the
// JSON schema passes through as input_schema, the description as is (the SDK's own mcpTool helper does the conversion of
// the answer). Never a second implementation of a tool.
// The runner adds, around each call: the money gate (src/lib/agent/money.ts — a paid call needs an approved Plan; the
// `approved_by` argument it adds to the paid tools' schemas is stripped before the MCP call), the per-turn ceiling
// (25 calls; past it the agent is told to stop and summarise), and the tool events the thread draws (start · done ·
// refused, with a one-line summary — src/lib/agent/summary.ts). Plus the memory tool (memory_20250818) over agent_memory,
// LAST in the list with the cache breakpoint: tools are rendered first, so the whole list is one cached prefix.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mcpTool, type MCPCallToolResultLike, type MCPToolLike } from "@anthropic-ai/sdk/helpers/beta/mcp";
import { betaMemoryTool } from "@anthropic-ai/sdk/helpers/beta/memory";
import { ToolError } from "@anthropic-ai/sdk/lib/tools/ToolError";
import type { BetaRunnableTool } from "@anthropic-ai/sdk/lib/tools/BetaRunnableTool";
import type { BetaToolResultContentBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { buildServer } from "@/lib/mcp/server";
import type { McpCtx } from "@/lib/mcp/types";
import { APPROVED_BY_SCHEMA, approvalRefusal, isPaidCall, PAID_TOOLS, splitApproval, type ReviewForApproval } from "@/lib/agent/money";
import { memoryHandlers, type MemoryStore } from "@/lib/agent/memory";
import { AGENT_MAX_TOOL_CALLS, PREFIX_CACHE } from "@/lib/agent/provider";
import { reviewOf, toolSummary } from "@/lib/agent/summary";

export type ToolEvent =
  | { name: string; status: "start" }
  | { name: string; status: "done" | "refused"; summary: string; ms: number; review?: { id: string; kind: string | null; number: number | null } | null };

export type CallTool = (name: string, args: Record<string, unknown>) => Promise<MCPCallToolResultLike>;

export const TOOL_LIMIT_WORDS =
  `This turn has used its ${AGENT_MAX_TOOL_CALLS} tool calls. Do not call another tool: tell the owner in a few lines what you did and what is left, then stop.`;
export const NO_ANSWER_WORDS = "The tool did not answer in time; nothing more is known about this call.";

/** The per-turn state the tools share. */
export type TurnTools = { calls: number; usedApprovals: Set<string>; /** view_frames' stills this turn (≤ 24) */ frames?: number };

type Obj = Record<string, unknown>;
const contentText = (c: string | readonly BetaToolResultContentBlockParam[]): string =>
  typeof c === "string" ? c : c.map((b) => (b.type === "text" ? b.text : "")).join(" ");

/** One MCP tool as a runnable tool with the gate and the events (exported for the golden: a fake `call`). */
export function agentTool(
  def: MCPToolLike,
  call: CallTool,
  hooks: { readReview: (id: string) => Promise<ReviewForApproval | null>; onEvent: (e: ToolEvent) => void; turn: TurnTools },
): BetaRunnableTool<Obj> {
  const paid = PAID_TOOLS.has(def.name);
  const props = (def.inputSchema.properties ?? {}) as Obj;
  const hasDryRun = Object.prototype.hasOwnProperty.call(props, "dry_run");
  const schema: MCPToolLike = paid ? { ...def, inputSchema: { ...def.inputSchema, properties: { ...props, approved_by: APPROVED_BY_SCHEMA } } } : def;
  // the SDK's conversion of the MCP answer (text / image / resource blocks; isError → ToolError with its content)
  const base = mcpTool(schema, { callTool: (p) => call(p.name, p.arguments ?? {}) });
  return {
    ...base,
    async run(input: Obj) {
      const { turn, onEvent } = hooks;
      const started = Date.now();
      const refuse = (words: string): never => {
        onEvent({ name: def.name, status: "refused", summary: toolSummary(def.name, {}, words, true), ms: Date.now() - started });
        throw new ToolError(words);
      };
      turn.calls += 1;
      if (turn.calls > AGENT_MAX_TOOL_CALLS) refuse(TOOL_LIMIT_WORDS);
      const { args, approval } = splitApproval(input);
      let approvalKey: string | null = null;
      if (isPaidCall(def.name, args, hasDryRun)) {
        const a = await approvalRefusal(def.name, approval, hooks.readReview, turn.usedApprovals);
        if ("words" in a) refuse(a.words);
        else approvalKey = a.key;
      }
      onEvent({ name: def.name, status: "start" });
      try {
        const out = await base.run(args);
        if (approvalKey) turn.usedApprovals.add(approvalKey);
        onEvent({
          name: def.name,
          status: "done",
          summary: toolSummary(def.name, args, out, false),
          ms: Date.now() - started,
          review: reviewOf(def.name, args, out, false),
        });
        return out;
      } catch (e) {
        if (e instanceof ToolError) {
          onEvent({ name: def.name, status: "refused", summary: toolSummary(def.name, args, e.content, true), ms: Date.now() - started });
          throw e;
        }
        // a transport error / timeout: the words, never a stack
        console.error(`agent tool ${def.name}: ${e instanceof Error ? e.message : String(e)}`);
        onEvent({ name: def.name, status: "refused", summary: NO_ANSWER_WORDS, ms: Date.now() - started });
        throw new ToolError(NO_ANSWER_WORDS);
      }
    },
  };
}

/** The memory tool over a store, with the same events (and the per-turn count). Carries the cache breakpoint. */
export function memoryTool(store: MemoryStore, hooks: { onEvent: (e: ToolEvent) => void; turn: TurnTools }): BetaRunnableTool {
  const base = betaMemoryTool(memoryHandlers(store));
  return {
    ...base,
    cache_control: PREFIX_CACHE,
    async run(input, context) {
      const started = Date.now();
      hooks.turn.calls += 1;
      const args = (input ?? {}) as Obj;
      if (hooks.turn.calls > AGENT_MAX_TOOL_CALLS) {
        hooks.onEvent({ name: "memory", status: "refused", summary: toolSummary("memory", {}, TOOL_LIMIT_WORDS, true), ms: 0 });
        throw new ToolError(TOOL_LIMIT_WORDS);
      }
      hooks.onEvent({ name: "memory", status: "start" });
      try {
        const out = await base.run(input, context);
        const failed = /^Error:|^No replacement was performed|does not exist/.test(contentText(out));
        hooks.onEvent({ name: "memory", status: failed ? "refused" : "done", summary: toolSummary("memory", args, out, false), ms: Date.now() - started });
        return out;
      } catch (e) {
        const words = e instanceof Error ? e.message : String(e);
        hooks.onEvent({ name: "memory", status: "refused", summary: toolSummary("memory", args, words, true), ms: Date.now() - started });
        throw new ToolError(words);
      }
    },
  } as BetaRunnableTool;
}

/** The MCP request timeout for one tool call: the tools' own waits are ≤ 50 s, a run start uploads files — the turn's
 *  deadline bounds it (the SDK's default is 60 s). */
const CALL_TIMEOUT_MS = 270_000;

/** Builds the MCP server for this ctx, connects a client over the in-memory transport, lists the tools. */
export async function connectMcp(ctx: McpCtx): Promise<{ defs: MCPToolLike[]; call: CallTool; close: () => Promise<void> }> {
  // the turn streams for minutes: a tool's background work (a batch copy, a carousel batch) starts NOW, in this
  // function, not after the answer (next/server after() would hold it until the stream closes — Daniel, 2026-10-13)
  const server = buildServer(ctx, {
    background: (work) => {
      void work().catch((e) => console.error(`agent: background work failed: ${e instanceof Error ? e.message : String(e)}`));
    },
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "realstagram-in-app-agent", version: "1.0.0" });
  await client.connect(b);
  const listed = await client.listTools();
  const defs = listed.tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })) as MCPToolLike[];
  const call: CallTool = async (name, args) =>
    (await client.callTool({ name, arguments: args }, undefined, { timeout: CALL_TIMEOUT_MS, maxTotalTimeout: CALL_TIMEOUT_MS })) as MCPCallToolResultLike;
  return {
    defs,
    call,
    close: async () => {
      await client.close().catch(() => {});
      await server.close().catch(() => {});
    },
  };
}
