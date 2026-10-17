# The in-app agent — RETIRED 2026-10-15 (R1)

**R2 (2026-10-17, Daniel: "remove the agent tab completely"):** the Agent tab is gone — the reviews are at `/reviews` (the board; `/reviews/<id>` opened; History lights; `/agent*` redirects), Connect is the "Claude connector" box on Costs (`/credits#connect`); `agent:ui-golden` → `reviews:ui-golden`; slice log `opus5-changes/2026-10-17-agent-tab/NOTES.md`.

The Agent tab's chat (Hairline A3, 2026-10-13: Claude Haiku 5.5 on the Anthropic API, the MCP's tools in-process, its
memory, compaction, attachments and `view_frames`, conversations, the $2 / day cap, `/agent?ask=`) was **removed on
2026-10-15** on Daniel's word: "I think we should not be using the agent through the API … I like using Sonnet through
subscription through MCP, and also having the freedom to do whatever I want with the model instead of the model being kind
of lost. So I think we should remove the whole agent API thing. Instead, focus on giving it tools to build upon." **What
stayed:** the Agent tab (same name, same URL) as the thread of **reviews** + the board + the Connect panel
(`src/components/agent/`, docs/REVIEWS.md); the whole MCP server (docs/MCP.md, the one-page `docs/MCP_CHEATSHEET.md`);
the reviews tables + Realtime; the app's two Haiku calls — the Trending outfit pick and the wardrobe describe — on
`src/lib/haiku/` (`model.ts` the id + name, `client.ts`, `cost.ts` the price table + the cap's words, `sight.ts` frames +
the ≤ 1024 px picture), capped per day by `profiles.agent_daily_cap_usd` (the column keeps its name; the words say "outfit
picks"). **What went:** `src/lib/agent/*`, `src/app/api/agent/**`, the composer / turns / attachments / conversation menu,
the `approved_by` paid guard, the ⌘K "Ask the agent about this" row and the lightbox's "Ask the agent" row, the presign
scope `{kind: "agent"}`, `agent:core-golden` (`agent:ui-golden` keeps the reviews thread, the cards and the templates).
**The data stays:** `agent_threads`, `agent_messages`, `agent_memory` are kept, commented "retired" by
`supabase/phase-bc-agent-retired.sql` (comments only; drop on Daniel's word); `api_tokens.internal` stays harmless (no code
makes an internal token any more; the token list still skips old ones). The A3 code is in git history before the R1 commit
(`a6c2ebf` is its last change); slice log `opus5-changes/2026-10-15-agent-removal/NOTES.md`.
