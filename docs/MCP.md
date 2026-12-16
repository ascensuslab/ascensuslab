# The MCP connector — Claude writes the Studio's prompt (MC1, 2026-12-02)

**What it is.** `POST https://www.ascensuslab.com/api/mcp/<token>` is a remote MCP server (Streamable HTTP, stateless,
JSON answers). The owner adds it to the Claude they already use — claude.ai (Settings › Connectors › Add custom
connector, the URL as is), Claude Code (`claude mcp add --transport http ascensuslab <url>`) — and talks to Claude there.
The token is made, shown once and revoked in the app's **Settings › Connections** (the Claude connector card, `components/costs/ConnectPanel.tsx` — SR1,
`/api/account/api-tokens`, `lib/mcp/auth.ts`, table `api_tokens`); the token in the path is the credential.

**MC1 (the owner, 2026-12-02: "strip it and start making the MCP from scratch").** The 84 tools of 2026-10 → 11-19 are
gone (their doc: `archive/docs/MCP_84_TOOLS.md`). The connector does one job: in the Image Studio or the Video Studio,
with a plain model as the engine, Claude sees what is open — the model and its settings, the character, every input on
the left with its tag (img1, img2, vid1) as pictures it can look at, the prompt box — and writes the prompt. The owner's
flow: "hey Claude, do you see my inputs? make the prompt for replacing the woman in img2 with Isa, wearing the outfit
from img1". Claude answers in the chat, and can also put the prompt straight into the Studio's box. Nothing is generated
or spent through the connector: the owner presses Generate.

## The tools (`src/lib/mcp/studio.ts`)
| tool | what it does |
|---|---|
| `get_studio { studio? }` (read-only, free) | The Studio last in front (or the one named, `image` / `video`): `engine` (`model` name + id, or `custom` = Character swap / Carousel / a tool, which write their own prompts), `settings` (as Generate sends them), `character` (name + her look, `characters.settings.look`), `inputs` (`@img1`… with label and source; unticked ones only counted), `template`, `prompt`, `tries`, `updated` (how long ago the page sent it). Then each input: a line `@img1 — picture: <label> (from <source>)` and the picture as a JPEG preview (≤ 1280 px), a video as 4 frames spread over its length (≤ 1024 px). Only our own storage is read (`isOwnStorageFile`); previews are made in memory, the stored files are never touched. |
| `write_prompt { prompt, studio? }` | Leaves the prompt for that Studio; the open page puts it in the box within ~3 s (replacing what is there, a toast says so) and takes it away. Refused while a custom engine is open. A prompt not taken within 30 min is dropped. |

The server's instructions (`MCP_INSTRUCTIONS`, `lib/mcp/types.ts`) say the same in two sentences. Every tool that is not
read-only logs one account event (`server.ts logToolCalls`).

## How the Studio reaches the server (`src/lib/studio/live.ts` pure, `liveStore.ts` server, `/api/studio/live`)
- The page (`components/studio/play/live/useLive.ts`, used by `StudioPlay`) PUTs a `LiveState` 0.8 s after anything
  changes and whenever the tab comes to the front — so the Studio last in front is the one `get_studio` reads.
- Kept in `workflow_presets` (no migration, as the Studio's sessions): slug `studio:live` = the page's state, slug
  `studio:live-write` = a prompt Claude wrote and the page has not taken yet; one row each per person (`values.actor`)
  and Studio, `user_id` = the account.
- The page polls `GET /api/studio/live?studio=` every 3 s while the tab is in front (the waiting prompt; 1 row read),
  and every 30 s with `&claude=1` for the badge; `DELETE ?studio=&id=` once it took a prompt.

## The badge (`components/studio/play/live/ClaudeBadge.tsx`)
Beside "Image Studio" / "Video Studio": **Claude connected** (green dot) while one of the person's live tokens was used in
the last 15 minutes (`api_tokens.last_used_at`, stamped at most once a minute by the MCP route), else **Claude
disconnected**. Its tooltip says when Claude last looked, or that there is no connector yet; a tap opens Settings ›
Connectors. claude.ai does not tell a server whether a connector is added, so "connected" means Claude has been using it.

## Kept from before
The route (`app/api/mcp/[token]/route.ts`), the token check (`auth.ts`), the stateless transport (`http.ts`), the guard
(`guard.ts`: the token's pause and caps — no paid tool uses it now), the account event log, `/api/mcp/*`'s ffmpeg + sharp
in `next.config.ts`. The Settings box still shows Safety (daily cap, jobs in flight) though no tool spends.
