# 2026-11-25 · Blueprints: the page in the app's own look (BP2)

Bartolic: the live page "was supposed to just be a mockup" — the layout and the flow stay, the finish is raised to the
Playground's (components/playground/playground.css):

- **The bar:** glass, the blueprint as a menu (no native select), her avatar + the reel's handle, the steps as one
  segmented row with each step's model under its name, the next button with its arrow.
- **Menus, not selects:** model, folder and long settings are the Playground's 28 px outlined menus on the popup glass
  (`bits.tsx` Menu, portalled through `AnchoredPop`); short settings (resolution) are a segmented switch.
- **The settings:** 44 px rows with a hairline (Model, Settings), the pictures in an outlined box (number, tick, name;
  a video shows its first frame), the prompt with its length and "Blueprint's prompt" to undo edits, Generate with ⌘↵.
- **The result:** the Playground's output card — the try shown big (Try N · model · how long ago or the running
  clock), "Original" and "Use this" / "In use" in its header — and the strip of tries under it (the one in use ticked).
  Generating = the app's skeleton + the sweep bar + a clock; a failure says why in the card.
- **The Reel tab:** the same card for the reel (Use this frame in its header), the frames as the strip, 4 reels a row.
- **The ambient:** the reel's poster behind the glass, as on every other screen (`useAmbient`).
- **Phone:** the result first, compact step tabs, Generate kept in view.

No logic changed (`src/lib/blueprints/**` untouched). Gates: tsc 0 · lint 0 errors · blueprints:golden 20/20 ·
shell:golden 147/147 · build clean. Screens: project files `studio-blueprints/design-v2/` (a harness with sample data).
