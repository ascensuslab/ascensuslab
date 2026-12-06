# SR2 · Studio Select: Unselect, and Remove from session (2026-12-06)

**Ask (Adam, 12-06):** in the Studio's Select mode the bar's **Clear** only unticked the picked tries — he thought it did
nothing. He chose: rename it **Unselect** (with a hover line), and add **Remove from session** for the picked tries.

**Built:**
- **Unselect** — the same button (unticks every picked try), its words and hover line now "Unselect" · "Untick every
  picked try (nothing is deleted)". `SetBarFrame` (`src/components/trending/TrendingSelect.tsx`) takes an optional
  `clearAs`; the Feed and Saved › Trash keep "Clear" as before.
- **Remove {n} from session** (`src/components/studio/play/session/RemoveTries.tsx`) — off with nothing picked; a press asks
  first in the session menu's own inline confirm (`st-sesssure`, under the button): « Remove 3 tries from “Session 2”? ·
  Only the grouping changes. They stay in History and All generations. · Remove / Cancel ». Remove takes them out of the
  open session at once, empties the selection and toasts « Removed from session · They stay in History and All
  generations. »; a save that fails puts them back and says « Not removed ».
- Kept on the session (no migration): `workflow_presets.values.out` — the removed tries' keys, deduped, the newest last,
  capped at 1000 (the oldest drop off first). `PATCH /api/studio/sessions { id, remove: [key…], mergedIds? }` → `{ session }`
  (1–500 keys of the strip's key shape, else 400; 404 when the session is gone). US1's folded earlier "Session 1" rows get
  the same keys, and the folded view shows the union. A later whole-session Clear keeps `out` as it is.
- Read everywhere the session's tries are: `SessionFilter.out` (`useSessions`), `inSession` (browser tries: Keyframe, Draw),
  `useStudioRuns` (runs read and sent on this visit), and the strip's tiles in `StudioPlay` (one take). The count, the
  template menu, the Sessions button and the full view all read that list.

**What "a try" is:** the strip's tile — what Select picks. A run's tile key is the run id; a Character swap / Describe &
generate run shows one tile per take, keyed `<run>#<take>`, so removing one take leaves the run's other takes in the
session (removing every take empties it). Keyframe and Draw tries use their own ids (`frame:…`, …).

**Checks:** `npm run unified-studio:golden` section E (isOut, inSession with an id, cleanTryKeys, withOut, readOut, the
folded union, the words, the wiring).

**Not changed:** runs, pictures, History, All generations, Saved; old sessions without `out` read as before.
