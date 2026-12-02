# MC1 · The connector is the Studio's prompt writer (2026-12-02)

**The owner:** "So every tool in the MCP, I think we should probably just strip it and start making the MCP from
scratch … whenever we are in any engine mode, so not in … the Carousel or Character swap … the Claude connector must
know the model, the parameters, the characters, and must know which images are in the input and what is written in the
prompt … analyze it and make the prompt for us. So we don't have to have like a chatbot inside the app … And also, there
should be like an indicator on Image Studio, next to the Image Studio name, like Claude Disconnected." Then: "claude must
be able to see the inputs on the left … i ask him … make the prompt for replacing the woman in img2 with isa and shes
also wearing the outfit from img1", and "i was thinking claude just responds in chat" — so reading is the core; writing
into the box is an extra Claude may use.

**What changed**
- The 84 tools are gone; the server registers `get_studio` and `write_prompt` (`src/lib/mcp/studio.ts`, `docs/MCP.md`).
  The tool modules' helpers the app still uses moved out of `src/lib/mcp/tools/` (see the commit); their goldens
  (`scripts/mcp-*-golden.mts`) went with the tools.
- The Image and Video Studio send what they have open to `/api/studio/live` (`play/live/useLive.ts`; `lib/studio/live.ts`,
  `liveStore.ts`; `workflow_presets` rows, no migration) and take a prompt Claude wrote into the box (a toast says so).
- "Claude connected / disconnected" beside the Studio's title (`play/live/ClaudeBadge.tsx`): connected = a token of the
  person's was used in the last 15 minutes. A tap opens Settings › Connectors.

**Choices made without asking** — "current" = the Studio last in front (a tab coming to the front sends again); the
state is per person, not per account; a custom engine (Character swap, Carousel, the tools) is shown as such and
`write_prompt` refuses for it; a video is shown to Claude as 4 frames; previews are JPEG ≤ 1280 px made in memory.

**Not done** — the Settings box still shows the spending limits, now unused; the connector is not added to the owner's
claude.ai account (only they can).
