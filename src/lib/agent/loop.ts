// One turn of the in-app agent (Hairline A3, brief §3 "The route and the loop"; docs/AGENT.md "The loop"):
//   the cap (today's Σ cost_usd < profiles.agent_daily_cap_usd, else the words and NO call) → the thread's turn lock →
//   the MCP server for this user in-process (the internal token's guard) → the memory's index → the owner's message saved
//   FIRST → the SDK's tool runner (streaming; the static system + the tools cached; server-side compaction and the
//   clearing of old tool results on; at most 25 tool calls) → every assistant message saved as it completes, with its
//   usage and cost, then the user message carrying its tool_results → the turn's cost → done.
// Stop: the owner's Stop (POST …/stop sets stop_requested_at; read every 1.5 s — the stop may land on another instance)
// or the browser leaving (the request's signal) aborts the request in flight; what streamed is kept (its text), a
// tool_use left without a result gets one ("Not run: …") so the thread still replays. The turn's deadline (280 s, the
// route's maxDuration less a margin) stops it the same way.
// Errors reach the owner in words, never a stack (the API's typed errors → AGENT_WORDS).
import { randomUUID } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  BetaContentBlock,
  BetaContentBlockParam,
  BetaMessage,
  BetaMessageParam,
  BetaToolResultBlockParam,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { createGuard } from "@/lib/mcp/guard";
import type { McpCtx } from "@/lib/mcp/types";
import { readReview } from "@/lib/reviews/store";
import {
  AGENT_BETAS,
  AGENT_CONTEXT_MANAGEMENT,
  AGENT_EFFORT,
  AGENT_MAX_ITERATIONS,
  AGENT_MAX_TOKENS,
  AGENT_MODEL,
  AGENT_THINKING,
  COMPACT_NOW_CONTEXT,
  COMPACT_NOW_TEXT,
  PREFIX_CACHE,
  agentClient,
} from "@/lib/agent/provider";
import { AGENT_SYSTEM } from "@/lib/agent/system";
import { capWords, underCap, usageCostUsd, usageRecord } from "@/lib/agent/cost";
import { userContent } from "@/lib/agent/context";
import { dbMemoryStore, memoryIndex } from "@/lib/agent/memory";
import { agentTool, connectMcp, memoryTool, type ToolEvent, type TurnTools } from "@/lib/agent/tools";
import { attachmentBlocks, viewFramesTool } from "@/lib/agent/sight";
import { attachmentIdsIn, type Attachment } from "@/lib/agent/attachments";
import { internalToken } from "@/lib/agent/token";
import {
  agentCap,
  agentSpentToday,
  setTitleOnce,
  endTurn,
  insertMessage,
  lockTurn,
  stopRequested,
  threadHistory,
  type ThreadRow,
} from "@/lib/agent/store";
import { STOPPED_WORDS, foldedCount } from "@/lib/agent/view";

/** The stream's events (the route writes each as an SSE event of the same name). */
export type AgentEvent =
  | { type: "turn"; turnId: string; threadId: string }
  | { type: "text"; delta: string }
  | ({ type: "tool" } & ToolEvent)
  | { type: "review"; id: string; kind: string | null; number: number | null }
  | { type: "usage"; input: number; output: number; cacheRead: number; cacheWrite: number }
  | { type: "cost"; usd: number }
  | { type: "note"; text: string; tone: "mute" | "red" }
  | { type: "compacted"; folded: number }
  | { type: "done"; reason: "end" | "stopped" | "limit" | "cap" | "refusal" | "max_tokens" }
  | { type: "error"; message: string };

export const AGENT_WORDS = {
  busy: "The agent is still answering in this thread — wait for it, or press Stop.",
  rateLimited: "The agent is busy right now — send again in a minute.",
  unreachable: "The agent could not be reached — send again.",
  overloaded: "The agent is overloaded right now — send again in a minute.",
  rejected: "The agent could not read this thread — start a new thread and send again.",
  failed: "Something went wrong on the agent's side — send again.",
  inactive: "This account is switched off.",
  refusal: "The model declined this request. Ask it another way.",
  truncated: "The answer was cut off at its length limit.",
  stoppedTool: "Not run: the owner stopped the agent before this call.",
} as const;

/** The turn's deadline: the route's maxDuration (300 s) less a margin for the last writes. */
const TURN_MS = 280_000;
const STOP_POLL_MS = 1_500;

/** An API error in the owner's words (most specific first — the SDK's typed errors; their status decides, so a second copy
 *  of the SDK in the bundle — the CJS / ESM pair — reads the same). */
export function apiErrorWords(e: unknown): string {
  const typed = e instanceof Anthropic.APIError || (e instanceof Error && "status" in e && "headers" in e && "requestID" in e);
  if (typed) {
    const status = (e as { status?: number }).status;
    const name = (e as Error).constructor.name;
    if (e instanceof Anthropic.APIConnectionError || name === "APIConnectionError" || name === "APIConnectionTimeoutError") return AGENT_WORDS.unreachable;
    if (status === 429) return AGENT_WORDS.rateLimited;
    if (status === 400) return AGENT_WORDS.rejected;
    if (status === 529) return AGENT_WORDS.overloaded;
    return AGENT_WORDS.failed;
  }
  return e instanceof Error && e.message ? e.message.slice(0, 300) : AGENT_WORDS.failed;
}

/** tool_result "Not run" blocks for the tool_use blocks of `content` (a stopped turn must still replay). */
export function notRunResults(content: readonly { type: string; id?: string }[]): BetaToolResultBlockParam[] {
  return content
    .filter((b) => b.type === "tool_use" && typeof b.id === "string")
    .map((b) => ({ type: "tool_result" as const, tool_use_id: b.id!, content: AGENT_WORDS.stoppedTool, is_error: true }));
}

export async function runTurn(o: {
  admin: SupabaseClient;
  userId: string;
  thread: ThreadRow;
  text: string;
  ask?: string | null;
  /** the message's files (checked by the route: the user's own, on our storage) */
  attachments?: readonly Attachment[];
  /** "Compact now": fold the thread into a summary (COMPACT_NOW_CONTEXT), no answer */
  compact?: boolean;
  signal?: AbortSignal;
  emit: (e: AgentEvent) => void;
  now?: Date;
}): Promise<void> {
  const { admin, userId, thread, emit } = o;
  const now = o.now ?? new Date();
  const started = Date.now();

  // 1. the daily cap (no call over it) and the account
  const [{ capUsd, active }, spent] = await Promise.all([agentCap(admin, userId), agentSpentToday(admin, userId, now)]);
  if (!active) {
    emit({ type: "error", message: AGENT_WORDS.inactive });
    return;
  }
  if (!underCap(spent, capUsd)) {
    emit({ type: "note", text: capWords(capUsd), tone: "mute" });
    emit({ type: "done", reason: "cap" });
    return;
  }

  // 2. one turn at a time per thread
  const turnId = randomUUID();
  if (!(await lockTurn(admin, userId, thread.id, turnId, now))) {
    emit({ type: "error", message: AGENT_WORDS.busy });
    return;
  }
  emit({ type: "turn", turnId, threadId: thread.id });

  const abort = new AbortController();
  let stopped = false;
  const stopNow = () => {
    stopped = true;
    abort.abort();
  };
  o.signal?.addEventListener("abort", stopNow, { once: true });
  const deadline = setTimeout(stopNow, TURN_MS);
  const poll = setInterval(() => {
    void stopRequested(admin, thread.id, turnId).then((s) => s && stopNow(), () => {});
  }, STOP_POLL_MS);

  let mcp: Awaited<ReturnType<typeof connectMcp>> | null = null;
  let turnCost = 0;
  const totals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  let lastAt = now.toISOString();
  let compaction: unknown = undefined;
  let reason: Extract<AgentEvent, { type: "done" }>["reason"] = "end";
  let pendingToolUse: BetaContentBlock[] | null = null; // an assistant message saved whose tool results are not yet saved
  let stoppedUsage: BetaMessage["usage"] | null = null; // a request stopped before it said anything: still billed

  /** how many messages a compaction in the next answer folds (set once the runner exists) */
  let foldable = () => 0;
  const saveAssistant = async (m: Pick<BetaMessage, "content" | "usage" | "model" | "id">) => {
    const folded = m.content.some((b) => b.type === "compaction") ? foldable() : null;
    const cost = usageCostUsd(m.usage);
    turnCost += cost;
    totals.input += m.usage?.input_tokens ?? 0;
    totals.output += m.usage?.output_tokens ?? 0;
    totals.cacheRead += m.usage?.cache_read_input_tokens ?? 0;
    totals.cacheWrite += m.usage?.cache_creation_input_tokens ?? 0;
    await insertMessage(admin, {
      threadId: thread.id,
      userId,
      turnId,
      role: "assistant",
      content: m.content,
      usage: { ...(usageRecord(m.usage) ?? {}), ...(folded !== null ? { folded } : {}) },
      costUsd: cost,
      model: m.model ?? AGENT_MODEL,
    });
    lastAt = new Date().toISOString();
    if (folded !== null) {
      compaction = { at: lastAt, message_id: m.id ?? null, folded };
      emit({ type: "compacted", folded });
    }
  };
  const saveUser = async (content: BetaContentBlockParam[] | BetaMessageParam["content"], extra?: { attachments?: readonly Attachment[]; compact?: boolean }) => {
    // a message's attachments ride on its row (usage.attachments) for the thread's thumbs; the blocks hold what went.
    // A "Compact now" turn's line is marked (usage.compact): the thread shows "Compacted · n messages folded" instead.
    const usage = { ...(extra?.attachments?.length ? { attachments: extra.attachments } : {}), ...(extra?.compact ? { compact: true } : {}) };
    await insertMessage(admin, {
      threadId: thread.id,
      userId,
      turnId,
      role: "user",
      content: content as unknown[],
      ...(Object.keys(usage).length ? { usage } : {}),
    });
    lastAt = new Date().toISOString();
  };

  try {
    // 3. the MCP server for this user, in-process (the internal token: its guard, claims and via stamp)
    const token = await internalToken(admin, userId);
    const ctx: McpCtx = {
      userId,
      tokenId: token.tokenId,
      tokenName: token.tokenName,
      admin,
      guard: createGuard(admin, token),
      deadlineMs: started + TURN_MS,
    };
    mcp = await connectMcp(ctx);
    const memory = dbMemoryStore(admin, userId);
    const [files, history] = await Promise.all([memory.list(), threadHistory(admin, thread.id)]);

    // 4. the owner's message first (its files as the model sees them: pictures, a video's poster + its line)
    const atts = o.compact ? [] : (o.attachments ?? []);
    const text = o.compact ? COMPACT_NOW_TEXT : o.text;
    const content = userContent(text, { now, memoryIndex: memoryIndex(files), ask: o.ask ?? null }, await attachmentBlocks(atts));
    await saveUser(content, { attachments: atts, compact: o.compact });
    if (!o.compact && !thread.title) await setTitleOnce(admin, thread.id, o.text);
    // the ids view_frames resolves: every attachment line of the thread and of this message
    const texts = [...history, { role: "user" as const, content }].flatMap((m) =>
      Array.isArray(m.content) ? m.content.flatMap((b) => (b.type === "text" ? [b.text] : [])) : [],
    );
    const attachmentIds = attachmentIdsIn(texts);

    const turn: TurnTools = { calls: 0, usedApprovals: new Set() };
    const onEvent = (e: ToolEvent) => {
      emit({ type: "tool", ...e });
      if (e.status !== "start" && e.review) emit({ type: "review", ...e.review });
    };
    const read = (id: string) => readReview(admin, userId, id);
    // the MCP's tools, then the agent's own eye, then the memory (last: it carries the cache breakpoint)
    const tools = [
      ...mcp.defs.map((d) => agentTool(d, mcp!.call, { readReview: read, onEvent, turn })),
      viewFramesTool({ admin, userId, attachmentIds, onEvent, turn }),
      memoryTool(memory, { onEvent, turn }),
    ];

    const runner = agentClient().beta.messages.toolRunner(
      {
        model: AGENT_MODEL,
        max_tokens: AGENT_MAX_TOKENS,
        betas: [...AGENT_BETAS],
        system: [{ type: "text", text: AGENT_SYSTEM, cache_control: PREFIX_CACHE }],
        tools,
        messages: [...history, { role: "user", content }],
        thinking: AGENT_THINKING,
        output_config: { effort: AGENT_EFFORT },
        context_management: o.compact ? COMPACT_NOW_CONTEXT : AGENT_CONTEXT_MANAGEMENT,
        // automatic caching for the growing conversation (the tools + system have their own breakpoints)
        cache_control: { type: "ephemeral" },
        max_iterations: o.compact ? 1 : AGENT_MAX_ITERATIONS,
        stream: true,
      },
      { signal: abort.signal },
    );

    // a compaction folds every message since the last one (a "Compact now" turn: not its own line)
    foldable = () => foldedCount(runner.params.messages) - (o.compact ? 1 : 0);

    for await (const stream of runner) {
      try {
        for await (const ev of stream) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") emit({ type: "text", delta: ev.delta.text });
        }
      } catch (e) {
        if (!stopped) throw e;
      }
      if (stopped) {
        // keep what streamed: its text (a half tool call is dropped); billed tokens counted
        const snap = stream.currentMessage;
        const text = (snap?.content ?? []).filter((b) => b.type === "text" && b.text.trim());
        if (snap && text.length) await saveAssistant({ ...snap, content: text });
        else if (snap?.usage) stoppedUsage = snap.usage;
        reason = "stopped";
        break;
      }
      const message = await stream.finalMessage();
      await saveAssistant(message);
      const hasToolUse = message.content.some((b) => b.type === "tool_use");
      if (message.stop_reason === "refusal") {
        if (hasToolUse) await saveUser(notRunResults(message.content));
        emit({ type: "note", text: AGENT_WORDS.refusal, tone: "red" });
        reason = "refusal";
        break;
      }
      if (message.stop_reason === "max_tokens") {
        // a tool input cut off can still look valid: never run it
        if (hasToolUse) await saveUser(notRunResults(message.content));
        emit({ type: "note", text: AGENT_WORDS.truncated, tone: "mute" });
        reason = "max_tokens";
        break;
      }
      if (!hasToolUse) break;
      pendingToolUse = message.content;
      const toolMsg = await runner.generateToolResponse(abort.signal);
      if (toolMsg) await saveUser(toolMsg.content);
      pendingToolUse = null;
      if (stopped) {
        reason = "stopped";
        break;
      }
      // the cap between requests: the next one is not sent once today's spend reaches it
      if (!underCap(spent + turnCost, capUsd)) {
        emit({ type: "note", text: capWords(capUsd), tone: "mute" });
        reason = "cap";
        break;
      }
    }
    if (pendingToolUse) await saveUser(notRunResults(pendingToolUse));
  } catch (e) {
    if (pendingToolUse) await saveUser(notRunResults(pendingToolUse)).catch(() => {});
    if (stopped || e instanceof Anthropic.APIUserAbortError) {
      reason = "stopped";
    } else {
      console.error(`agent turn ${turnId}: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`);
      emit({ type: "error", message: apiErrorWords(e) });
      reason = "end";
      turnCost = Math.round(turnCost * 1e8) / 1e8;
      emit({ type: "cost", usd: turnCost });
      return;
    }
  } finally {
    clearTimeout(deadline);
    clearInterval(poll);
    // a stopped turn leaves a marker row: no blocks (never replayed), usage.stopped (the thread draws "The agent stopped —
    // send again." after a reload too) and the cost of a request stopped before it said anything (the cap counts it)
    if (reason === "stopped") {
      const usd = usageCostUsd(stoppedUsage);
      turnCost += usd;
      await insertMessage(admin, {
        threadId: thread.id,
        userId,
        turnId,
        role: "assistant",
        content: [],
        usage: { ...(usageRecord(stoppedUsage) ?? {}), stopped: true },
        costUsd: usd,
        model: AGENT_MODEL,
      }).catch((e) => console.error(`agent turn ${turnId}: the stop marker was not saved: ${e instanceof Error ? e.message : String(e)}`));
    }
    o.signal?.removeEventListener("abort", stopNow);
    await mcp?.close();
    await endTurn(admin, thread.id, turnId, {
      lastMessageAt: lastAt,
      ...(compaction !== undefined ? { compaction } : {}),
    });
  }
  turnCost = Math.round(turnCost * 1e8) / 1e8;
  emit({ type: "usage", ...totals });
  emit({ type: "cost", usd: turnCost });
  if (reason === "stopped") emit({ type: "note", text: STOPPED_WORDS, tone: "mute" });
  emit({ type: "done", reason });
}
