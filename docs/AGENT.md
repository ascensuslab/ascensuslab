# The in-app agent (Hairline A3, 2026-10-13)

The Agent tab's composer talks to **Claude Haiku 5.5 on the Anthropic API** (D5; Daniel 2026-10-13: "agent needs to work …
anthropic api haiku 5.5 needs to work"). It answers in the thread, calls **the same tools the MCP server has** (in-process —
never a second implementation), presents reviews (docs/REVIEWS.md) and remembers per user. Claude over MCP (the Connect
button) keeps working unchanged. Slice log: `opus5-changes/2026-10-12-hairline/a3/NOTES.md`.

## Files
| file | what |
|---|---|
| `supabase/phase-ay-agent.sql` | **APPLIED 2026-10-13.** `agent_threads`, `agent_messages`, `agent_memory`, `api_tokens.internal`, `profiles.agent_daily_cap_usd` |
| `src/lib/agent/model.ts` | the model id + its UI name — **the one place to change the model** |
| `src/lib/agent/provider.ts` | the client (`ANTHROPIC_API_KEY`, server only), max_tokens, the 25-call ceiling, thinking off, effort, the betas, compaction + clearing, the 1 h prefix cache |
| `src/lib/agent/loop.ts` | one turn (`runTurn`) — the loop below; the SSE events; errors in words |
| `src/lib/agent/tools.ts` | the MCP server in-process → runnable tools (+ the money gate, the ceiling, the tool events); the memory tool |
| `src/lib/agent/money.ts` | the paid tools, `approved_by`, the refusals (pure) |
| `src/lib/agent/memory.ts` | the memory tool's handlers over `agent_memory` (+ the index sent with each turn) |
| `src/lib/agent/system.ts` | the system prompt (static; Daniel's rules §5.2 verbatim) |
| `src/lib/agent/context.ts` | a user turn's blocks: his text + one `<turn-context>` block (the time, the memory index, the ⌘K hand-off) |
| `src/lib/agent/cost.ts` | Haiku 5.5's price table, the cap's sentence, the cost label (pure) |
| `src/lib/agent/store.ts` | the tables: threads, the paged messages, the replay, the turn lock, Stop, today's spend, the cap |
| `src/lib/agent/view.ts`, `summary.ts` | stored blocks → turns (the owner's text, text / tool lines / notes, the cost); the one-line tool summaries |
| `src/lib/agent/client.ts`, `copy.ts` | the browser: the thread hook, the SSE reader, Stop; the strings |
| `src/app/api/agent/threads/…` | the routes below |
| `src/components/agent/AgentTab.tsx`, `Turn.tsx`, `agent.css` | the live composer + the turns in the thread (desktop + phone) |
| `scripts/agent-core-golden.mts`, `scripts/agent-ui-golden.mts` | `npm run agent:core-golden` (103), `npm run agent:ui-golden` (67) — offline |
| `design/showcase/hairline-a3-walk.mjs` | the live walk (a real conversation, ≈ $0.02) |

## Routes (session; the service role scoped to the user)
- `POST /api/agent/threads {fresh?}` → `{thread: {id, title, running}, turns, before}` — the current thread (the open one
  touched last) or a new one.
- `GET /api/agent/threads/:id/messages?before=<seq>` → the same shape, an older page (turns cut by the page edge merge by id).
- `POST /api/agent/threads/:id/messages {text, ask?}` → **SSE** (Node, `maxDuration` 300): `turn` · `text` {delta} · `tool`
  {name, status start | done | refused, summary, ms} · `review` {id, kind, number} · `usage` · `cost` {usd} · `note` {text,
  tone} · `done` {reason end | stopped | cap | refusal | max_tokens} · `error` {message, in words}.
- `POST /api/agent/threads/:id/stop` → `{stopping}`.

## The loop (one turn)
1. **The cap**: Σ `agent_messages.cost_usd` since 00:00 UTC < `profiles.agent_daily_cap_usd` (default 2.00, service role
   only) — else NO call and the words "Today's agent budget ($2.00) is used up; it resets at midnight UTC."
2. **The turn lock** on the thread (`active_turn_id`; a lock older than 6 min is dead).
3. **The tools**: the user's internal token ("In-app agent", made on first use, `internal: true`, a new token's caps: $2 /
   day of paid jobs, 1 in flight) → `buildServer(ctx)` exactly as `/api/mcp/<token>` → an MCP client over
   `InMemoryTransport` → each listed tool (name, description, JSON schema as is) runs `client.callTool` (the SDK's `mcpTool`
   conversion). Every guard, claim, refusal sentence and `via` stamp is the MCP's. + the memory tool, last.
4. **The owner's message is saved first** (his text + the `<turn-context>` block), then the SDK's **tool runner** streams:
   `system` (static, cache breakpoint 1 h) · the tools (breakpoint on the last, 1 h) · the replayed thread + the new message
   (automatic caching, 5 min) · `thinking: disabled` · effort medium · `max_tokens` 4096 · `context_management` (below).
5. **Every assistant message is saved as it completes** (its full `content`, `usage`, `cost_usd`, `model`), then the user
   message carrying its `tool_result`s. A `refusal` / `max_tokens` with a tool call never runs the tool (a "Not run" result
   is saved so the thread replays). Between requests the cap is checked again.
6. **The end**: the cost (the turn's rows) → `usage` + `cost` + `done`; the lock off; the title (the first message) once.

**Stop**: POST …/stop sets `stop_requested_at`; the turn reads it every 1.5 s (the stop may land on another instance) and
aborts the request in flight; the browser leaving aborts it too; 280 s is the turn's own deadline. What streamed is kept
(its text); a tool call left without a result gets "Not run: the owner stopped the agent before this call."; a marker row
(no blocks, `usage.stopped`, the stopped request's cost) makes the thread say "The agent stopped — send again." after a
reload too.

## Context
- **Prompt caching**: the 81 tools + the system ≈ **60 K tokens** (measured): written once an hour (1 h TTL, $0.012), read
  at $0.01 / MTok after (≈ $0.0006 a request). The system is byte-identical on every request — the time, the memory index
  and the search hand-off ride in the user message — so the history is append-only (no cache resets; thinking could be
  turned on without breaking earlier thinking blocks).
- **Server-side compaction** (`compact-2026-01-12`, `compact_20260112`): at 90 000 input tokens (under Haiku's 100 K cheap
  tier, over the API's 50 K minimum) — ≈ 30 K of conversation on top of the tools. The `compaction` block is saved like any
  other block and replayed; the API drops what came before it.
- **Clearing old tool results** (`context-management-2025-06-27`, `clear_tool_uses_20250919`): past 75 000 tokens, keeping
  the newest 6, at least 10 000 freed per clearing (it resets the cache), never the memory tool's.
- Lean answers: the MCP's own (ids + short fields).

## Money (the server enforces it)
The paid tools — `run_workflow`, `run_preset`, `continue_run`, `generate_video`, `generate_image`, `upscale_video`,
`run_model`, `generate_carousel`, `carousel_again`, `retry_carousel_slide`, `create_carousel_batch`, `run_carousel_batch` —
get an extra argument in the schema the model sees, `approved_by: {review_id, item_key}`, stripped before the MCP call. The
call is refused (in words, nothing sent) unless the review is the user's, a **Plan**, **queued or done** (Queue pressed —
"an unanswered paid question is not a yes"), and the item was approved (or went with the queued run); one paid call per
approved item per turn. `dry_run: true` passes free on the tools whose schema has `dry_run`. The normal path stays the
Plan's Queue: the APP starts the run. Everything else (listings, reviews, notes, saves, the memory, trending copies) is free.

## Memory ("training it while you talk")
`memory_20250818`, client-executed over `agent_memory` (one row per file, `/memories/…`; paths normalised, `..` /
encoded traversal refused; ≤ 100 000 characters a file, ≤ 200 files). The memory docs' return strings. Each turn's
`<turn-context>` carries the index (the files' text while the whole is ≤ 4 000 characters, else the list). The prompt says
what to keep (preferences, characters, recurring asks, decisions) and never secrets.

## The UI (desktop + phone)
The composer: ↵ sends, ⇧↵ a new line, the field grows to 4 lines, it locks while a turn runs and **Stop** replaces Send;
+ stays inert (attachments: R3); `/agent?ask=` prefills and focuses. The thread merges the turns with the reviews by time:
the owner's entry (his letter · You · time), the agent's (its text with ids in mono — uuids included — the tool lines:
chevron · name · summary · duration, a refusal in --m-red), **the working line** while it runs ("Working · list_jobs", the
RGB-sweep tint, no spinner), the cost under a finished turn only when > $0 ("≈ $0.02"). Errors in words in --m-red; a
stream that closes early: "The agent stopped — send again."

## How to change the model
`src/lib/agent/model.ts` (id + name) and the price table in `src/lib/agent/cost.ts`; check the thinking / effort rules of
the new model in `provider.ts` (Haiku 5.5: `disabled` only at effort high or below), then `npm run agent:core-golden`.

## Known gaps (named)
- **Background work kicked with `after()` runs at the END of a turn**: the SSE response lives for the whole turn, and Next
  runs `after()` callbacks once the response is done. So `copy_trending_media {items}` (a batch) does not progress inside a
  turn — the system prompt's Sources recipe copies per id (answered at once). A run's inline advance kicked the same way
  waits for the turn's end too (the minute tick takes it otherwise).
- The tools are ≈ 60 K tokens: compaction has ≈ 30 K of room under the cheap tier. Tool search (`defer_loading`) would cut
  that — later, on Daniel's word.
- One thread at a time in the UI (the API has `fresh`); no thread list yet.
- `strict` tool schemas are off (the MCP's zod schemas carry keywords strict mode may refuse); the MCP validates inputs.
- An API error mid-turn is shown live but not stored (a reload shows the turn up to the error).
