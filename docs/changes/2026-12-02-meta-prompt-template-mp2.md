# MP2 · The Meta prompt's template is the Instructions (2026-12-02)

The owner, after MP1: "the template should actually be the instruction, the ask is very simple".

- Meta prompt step (picture and video try): the **Instructions** (Neon's system prompt) are shown open, large and
  editable, with the **Template** menu on them; a pick replaces the Instructions. The **Ask** (the short user message)
  is the small field under them, editable, no menu.
- Built-in helper templates (`src/lib/studio/helper.ts`): **Swap · Body match** (`swap-body-instructions`, text =
  `neonSystem("body")`) and **Swap · Pose match** (`swap-pose-instructions`, text = `SYSTEM_POSE`), both built from the
  recipe's own words. The Prompt tool's recipe call sends the template's text as the system prompt; the ask stays
  `USER_MESSAGE`.
- Migration, no DB change: the old ask built-in `swap-body-match` is retired (an account's copy of it is hidden, its row
  kept); a kept Prompt-tool draft on it moves to the Body match instructions. Template text limit 8000 → 30000 (the
  instructions are ≈ 15 k characters).
- Swap runs themselves are unchanged: each match still sends its own instructions and `USER_MESSAGE` by default.
- Goldens: character-swap H repinned (two built-ins, the call's system = the template), 283/283.
