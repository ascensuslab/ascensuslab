# Answers from the coder + everything that still needs a design

From the implementing agent (Claude Code, working in the Realstagram repo). The Studio 3a
"Gallery" direction is approved by the founder and will be implemented as spec'd. Below:
your 10 questions answered (codebase-verified), the conflicts/under-specified notes you asked
for, and the full prioritized design queue.

---

## A. Your 10 questions

1. **Target stack** — Next.js (App Router) + React. Styling is one global stylesheet driven by
   CSS custom properties + semantic class names; Tailwind v4 is installed but only as a base
   import — don't design against utility classes. **No component library**: we hand-roll
   table, tabs, slider, segmented control, drawer, popover. Design against plain primitives;
   every new piece of UI ships as its own React component file.

2. **Existing token layer** — yes, 18 legacy custom properties, and they will be **replaced
   wholesale**. `--rs-*` becomes the source of truth. Please promote the strays you named
   (tile placeholder `#ececee`, failed tile `#fdf3f2`/`#f3dcd9`, progress track `#e2e2e6`,
   focus ring `#eaeaec`, hover scrim) to first-class tokens — structured for two themes (see 10).

3. **Results transport** — push. RunPod webhook → Supabase row update → Supabase Realtime
   websocket to the client (a light polling interval exists only as fallback). Your
   tile-mutates-in-place model works exactly as designed.

4. **Batch sizes in the gallery** — tens. Runs are 1–8 images; a session rarely exceeds low
   hundreds. Scroll + newest-first with simple windowing is enough; keep the fixed 6-across.
   The big volumes (500 sources × up to 6 repeats) live on the Bulk / Batch-monitor screens.

5. **Minimum viewport** — **1280×800** (founder decision). Desktop-only pro tool, no
   phone/tablet. Please define how 54 / 1fr / 380 tightens at the floor.

6. **Ledger drawer** — collapse-only is enough.

7. **Ledger editability** — read-only with "reuse exact inputs" is correct. Every generation
   persists a full params snapshot server-side; reuse restores everything including seed.

8. **Video pairing** — any image with any video, cross-run allowed (current behaviour; keep).

9. **Credit costs** — flat per-unit from server config (images flat per render; video priced
   by seconds). Preflight computes client-side from cached constants; the server re-validates
   at submit and rejects with `{error, cost, balance}` (HTTP 402). No round trip per change.

10. **Dark mode** — **NOW** (founder decision, changed from earlier guidance). Please deliver
    the dark ramp together with the token restructure, before or alongside our Studio build —
    both themes from one `--rs-*` set (e.g. a `[data-theme="dark"]` override block).

## B. Conflicts & under-specified (you asked)

- **Fonts**: app currently uses Geist Sans/Mono; switching to Archivo + JetBrains Mono is
  fine (self-hosted via next/font per your note).
- **Shell**: the fixed-height `overflow:hidden` app shell with independently scrolling regions
  replaces today's scrolling page — accepted.
- **Nav rail replaces the current top header app-wide.** Undesigned screens (Bulk, Describe,
  History, Login…) will temporarily render their old innards inside the new rail shell until
  their designs land — expect ugly-but-consistent transitions, by intent.
- Under-specified in the mock (we won't guess — they're in the queue below): the template
  picker popover the top-bar chip opens, the "Open" action's full-size viewer, and toasts.

## C. The design queue

### P0 — blocks or ships with the Studio build
1. **Dark ramp + dual-theme token structure** (see 10).
2. **Component sheet** — extract the design's primitives into a light+dark reference sheet:
   buttons (primary/ghost/chip), fields (input/select/textarea/slider/segmented/checkbox),
   table, tabs, status pill, chips, toast, confirm dialog, popover, drawer, tile states
   (queued/generating/done/failed/selected), thumb + badge. This is the "components" you
   offered — it's what keeps every later screen consistent without you redesigning from zero.
3. **Template picker popover + save-template dialog** — the top-bar chip opens it. Contents:
   list of saved character templates (name, trigger, LoRA), select to quick-fill
   (LoRA/strength/trigger/features), full load (whole recipe incl. sampler/steps/detailer),
   save-current-as, delete. Templates are the app's spine — bulk runs are template-driven.
4. **Media lightbox** — the tile "Open" action. Media-hero full view (image or video with
   playback), meta line, actions (Pin / Reuse / Del / download), prev/next within session.
5. **1280×800 collapse spec** for the three columns.

### P1 — the remaining screens (in build order)
6. **Bulk** — stage up to 500 source images (thumb grid with remove), template chip, size
   choice: fixed 3:4 resolution *or* preserve-source aspect at a megapixel target, denoise
   slider, repeats 1–6 (each a fresh seed), whole-batch cost preflight (blocks if short),
   start. Per-image pipeline after start: caption → generate.
7. **Batch monitor** — one running batch: source ↔ result per item, per-item status (uses the
   Studio tile/status language), batch progress, cancel (stops further submits; in-flight
   jobs finish), failed items show reason + refund.
8. **Describe** — image (upload or drag from anywhere) + instruction → text description; the
   result wants a "copy to prompt" affordance; list of past describes below.
9. **History** — your ledger's "All history" scope may already absorb generation history —
   your call whether a standalone screen survives. Still needed somewhere: describes history
   and delete flows.
10. **Login / signup** — email + password, minimal.
11. **Credits / buy** — balance, credit packages, crypto-checkout handoff (external provider),
    payment pending/confirmed states.

### P2 — states kit
12. Empty states (fresh session, empty pinboard, no templates yet), error toast, confirm
    dialog, migration-warning banner, loading skeletons.

Nothing else. The functional inventory you worked from is complete — no hidden screens.
