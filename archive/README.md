# archive

Frozen history, moved here 2026-09-26 (cleanup). Nothing in this tree is compiled, linted, or
type-checked, and nothing in it should be edited — links inside these files refer to the repo
layout as it was **before** 2026-09-26, not the current one.

- **docs/** — the `PHASE_*.md` and `FABLE_*.md` specs from the original build phases. Historical
  design/decision record only; superseded by `docs/` and `REPORT.md` at the repo root.
- **reference/** — the old ComfyUI/RunPod bench scripts, a captured webhook handler, and
  ground-truth option lists for the Krea2 image pipeline. Not part of the build.
- **design/** — the August 2026 design handoffs (`design_handoff_studio_3a*`), designer notes and
  request docs, and the banner/login image sources.
- **image-pipeline/** — the Krea2 image pipeline, removed from the app 2026-09-26 (tag
  `image-pipeline-final`): its README (what it was, how it worked, where to see it run), its docs
  and its ComfyUI workflow JSONs.
- **local/** — gitignored (see `.gitignore`): old zips, RunPod/Grok payload samples, and the
  August 2026 `opus5-changes` agent logs. Never tracked, never pushed.

The live map is `CLAUDE.md` → `REPORT.md` → `docs/`.
