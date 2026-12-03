# DG3 · Describe & generate: Neon can also see the references (2026-12-03)

**Asked (the owner):** "we should have a template which also looks at all the references as well, because Neon is a very
strong model … it will connect everything together … where to decide whether to take the references or not".

**Built** (held until the owner's describe-prompt test, then his pick: "Nah lets go with A")
- A tick box on the Instructions row, **Neon sees the references**. When it is on, Neon gets the original first and then the
  references, in the order Seedream gets them. The ask says which picture is which ("your picture 3" = Seedream's Image 2).
  It is still one Neon call per picture.
- The instructions are now the owner's picks from the test (`/mnt/project-files/describe-test`), verbatim. Claude's starters are gone.
  **A** "Describe · a192 style" (`DESCRIBE_INSTRUCTIONS`) is the default, box off. **C** "Describe · a192 style, sees her
  references" (`DESCRIBE_REFS_INSTRUCTIONS`, A plus one paragraph) turns the box on. Picking either sets the box, and his
  own templates keep the bar's choice. With the box on, the ask is the one the test used (`describeAsk(labels, true)`).
- The run: input `neonRefs` (describe-generate definition), `describeFields(…, refs)` in the recipe. A try's Meta prompt
  step shows every picture Neon saw, with each reference named by its Seedream number.

**Gates:**
- tsc 0, lint 0 errors.
- describe:golden 33/33.
- character-swap 292/292 (H repinned: five built-ins).
- character-swap-video 222/222, wan:golden 7/7.
- studio:source-golden: same failures as main.
