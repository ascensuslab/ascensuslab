# DG3 · Describe & generate: Neon can also see the references (2026-12-03)

**Asked (the owner):** "we should have a template which also looks at all the references as well, because Neon is a very
strong model … it will connect everything together … where to decide whether to take the references or not".

**Built (held, not merged, until the owner's describe-prompt tests are done)**
- A tick box on the Instructions row, **Neon sees the references**. When it is on, Neon gets the original first and then the
  references, in the order Seedream gets them. The ask says which picture is which ("your picture 3" = Seedream's Image 2).
  It is still one Neon call per picture.
- A second built-in starter, "Describe · with her references (starter)" (`DESCRIBE_REFS_INSTRUCTIONS`, Claude's). Picking
  it ticks the box, and picking the picture-only starter unticks it; the owner's own templates keep the bar's choice.
- The run: input `neonRefs` (describe-generate definition), `describeFields(…, refs)` in the recipe. A try's Meta prompt
  step shows every picture Neon saw, with each reference named by its Seedream number.

**Gates:**
- tsc 0, lint 0 errors.
- describe:golden 33/33.
- character-swap 292/292 (H repinned: five built-ins).
- character-swap-video 222/222, wan:golden 7/7.
- studio:source-golden: same failures as main.
