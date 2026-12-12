# SP-W5 3 · The picture the Lightbox opens on asks its original at once (2026-12-12)

Wave 4 part B 3 (`/mnt/project-files/audit-1207/wave4-1212/brief.md`). Walk 5: the Feed Lightbox's first sharp picture
0.6–0.95 → 1.0–1.2 s; steps sharp at once.

## What the time is (www, 12-12, an in-page clock from the press; `decode()` wrapped)
| step | ms after the press |
|---|---|
| the tile's 400 px preview drawn | 18–26 |
| the original asked for | **258–260** (ORIGINAL_REST_MS = 250) |
| the original loaded | 382–681 (125 ms from Cloudflare's cache, ~420 ms when the edge has to fetch it) |
| decoded, `.lb-orig.on` | 440–732 over 5 opens, then the 0.12 s fade |

`StagePicture` has not changed since OP12 (2bf634f, 12-08), and nothing the zoom work (PZ1/PZ2) added sits before the
first sharp frame; at rest there are no long frames and no running animations. Walk 5's 1.0–1.2 s is not reproduced:
it follows the picture opened (its size, a cold edge) and the walk's own clock. The one fixed part is the rest.

## What changed
The rest exists so a fast walk of steps downloads nothing; the item the Lightbox **opens** on has no step to rest from,
and the one original loaded ahead already waits for its load. So that item's stage asks for its original in the next
task after the preview is in (a 0 ms timer, not in the render: React's dev double effect would take the src away),
about 0.25 s sooner sharp. The Lightbox keeps the key it opened on (`openedOn`, set on open, cleared on the first step
and the close), so every item stepped to keeps ORIGINAL_REST_MS. The phone Lightbox keeps the rest. Nothing on screen
changes: the preview still draws first and the original still shows only once decoded.

Local check (dev, the branch): the opening original asked 53–88 ms after the press, a step back still at 283–300 ms;
0 console errors at 1440 light / dark and 390.

## Pins
`npm run feed-light:golden` C (red on main): StagePicture's `rest` (default true, `rest ? ORIGINAL_REST_MS : 0`), the
Lightbox's `openedOn` (set on open and on a first render already open, cleared on the first step), the stage's
`rest={item.key !== openedOn}`, the phone unchanged. Two B pins repinned (SP-W5 3 REPIN) for the new prop and timer.
