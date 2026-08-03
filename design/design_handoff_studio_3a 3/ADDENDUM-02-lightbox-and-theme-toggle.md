# Addendum 02 — media lightbox, theme toggle

Your four answers are all accepted as-is; nothing in them contradicted the design. This addendum closes **P0.4** and adds the one piece your dark-mode answer created: the toggle itself.

## Delivered

```
screens/studio-3a-lightbox.html        ← the tile "Open" action (light theme)
screens/studio-3a-lightbox-dark.html   ← the same, [data-theme="dark"]
components/controls.html               ← updated: theme toggle added to the rail group
screens/studio-3a-gallery.html         ← updated: toggle in the rail's bottom slot
screens/studio-3a-dark.html            ← updated: same, showing the overridden state
screens/studio-3a-1280.html            ← updated: same at the floor
```

## Media lightbox

Two columns: media stage (`1fr`) + meta rail (320px). Same `minmax(0,1fr)` / `min-height:0` shell rule as Studio.

**One deliberate exception to the theme system: the stage is `#08080a` in both themes.** It is not `--rs-surface`. Full-bleed media viewing on a light surface distorts how a render reads, and this is the one surface whose whole job is judging the image. The meta rail beside it *does* use theme tokens and flips normally — in dark the two merge, in light you get a dark stage against a light rail, which is intentional and matches every pro media tool. Don't "fix" this by tokenising the stage.

- **Top bar (48px, on the scrim)**: result id in mono, a kind badge (`image` / `video`), then position + scope — `4 / 14 · filter: all` — then Download and `Close · esc` as glass chips (`.rs-glassacts` styling).
- **Stage**: media centred, `aspect-ratio` preserved, `height:100%`, 56px hit zones left and right for prev/next that reveal on hover. Never crop the media; letterbox it.
- **Filmstrip (82px)**: the **current filter's** set in order, current item outlined 2px white, 50×66 thumbs. Queued/generating/failed items stay in the strip with their status word — navigation walks them too, so `←`/`→` never skips a slot and the position counter always matches the gallery.
- **Meta rail**: status pill, prompt with the trigger prefix and LoRA chips, an optional video row (scrub track + `0:02 / 0:05`), then the full params table — dimensions, model, sampler/scheduler, steps/cfg, denoise, seed, detailer, elapsed/cost, created.
- **Footer**: `Reuse exact inputs` as the primary (it's the reason people open a render), then Pin / Download, then Delete in the error treatment. Every button carries its **key hint** in mono.
- **Keyboard map**, rendered in the UI as a hint row: `← →` prev/next · `esc` close · `space` play video · `P R D ⌫` actions · `⇧←` first. Keyboard-only operation is a first-class path per your answer — nothing here needs the mouse.

Navigation is scoped to the active filter, as you specified. If the filter changes while the lightbox is open, rebase the position on the new set rather than closing.

## Theme toggle

Rail bottom slot, directly above the avatar — the slot was left empty for exactly this. It's a `.rs-rail-item`, same 34×28 / mono two-letter language as the nav items, and it **cycles three states**: `AU` (follows OS, the default) → `LT` → `DK`. Faint when following the OS, filled (`--rs-solid`) when the user has overridden. Per-device persistence, as you decided.

Three states rather than a two-way switch because "follows my OS" is a real state a user can be in and needs to be able to return to — a binary toggle silently strands them in a manual choice. Tooltip carries the current meaning ("Theme: follows system — click to override").

If the founder later wants it account-bound instead of per-device, nothing in the design changes; only where you persist it.

## Answers noted

- **Batch states** — staying at four pills; `cancelled` is batch-level, so it belongs to the Batch monitor's header, not the per-item vocabulary. I'll design it there.
- **Outside the shell** — login/signup only. I'll design that as a standalone frame; credits/buy stays inside the rail as you said.
- Your read on `--rs-ink` is exactly right, and the two silent-breakage warnings are the two I'd have repeated.

## Next, unblocked — nothing needed from you

Bulk + Batch monitor as a pair, then Describe, History, Login, Credits. Ping me if the Studio build turns up anything the sheet under-specifies — that's a design bug, not something to work around.
