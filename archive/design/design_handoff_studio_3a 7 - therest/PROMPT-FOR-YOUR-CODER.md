# Paste this to your coding agent

Copy everything below the line into your coder agent (Claude Code or similar), with this folder attached or available in the repo.

---

I'm implementing a redesigned **Studio** screen for Realstagram, an AI image/video generation studio for people who train their own character LoRAs.

Attached is a design handoff folder. Start by reading `README.md` in full, then `ADDENDUM-01-dark-and-components.md` and `ADDENDUM-02-lightbox-and-theme-toggle.md` and `ADDENDUM-03-brand-mark.md` and `ADDENDUM-04-bulk-and-batch.md` and `ADDENDUM-05-corrections-and-three-screens.md` and `ADDENDUM-06-batch-history.md` and `ADDENDUM-07-describe-history-auth-credits.md` — together they are the spec, and they are self-sufficient. `screens/studio-3a-gallery.html` is the design itself; open it in a browser at 1440×900 to see what you're building. `screens/studio-3a-dark.html` and `screens/studio-3a-1280.html` show the dark theme and the minimum viewport.

Important framing:

- The HTML is a **design reference**, not production code. Recreate it in our existing stack using our established patterns and libraries — do not copy the prototype's markup or its `image-slot.js` (that's a mockup-only drag-and-drop placeholder; in production those boxes are plain images from the results API).
- It is **high fidelity**: colours, type, spacing, radii and states are final. Match them precisely. `styles.css` is the dual-theme token source of truth and `components/sheet.css` is a per-component reference implementation — port it class by class, don't ship it.
- Sample data in the mock (ids like `0412`, seeds, timings, prompts) is illustrative — wire it to real data.
- **Every surface in `reference/functional-inventory.html` is now designed** (Studio, lightbox, Bulk, Batch monitor, History, Describe, Auth, Credits). Nothing left to invent — if something is missing or under-specified, ask rather than improvise.

Three rules the design exists to serve, in priority order — if you hit a tradeoff, resolve it this way:

1. Media is the hero. Renders get the space; chrome recedes.
2. The user is an expert. Never hide numbers — steps, cfg, sampler, scheduler, denoise, seeds are features. Every parameter reachable in ≤1 click.
3. No brand hue. Green and red mean job state and nothing else. The primary button is ink black, never coloured.

**Before you write code**, answer the questions at the end of `ADDENDUM-01-dark-and-components.md` (4 of them), plus tell me:

- your implementation plan and how you'd decompose this into components
- anything in the spec that conflicts with our codebase's conventions, and what you'd do instead
- anything under-specified that you'd otherwise have to guess at

I'll take your answers back to the designer and confirm before you build.
