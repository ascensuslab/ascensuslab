# KU1 · Her knee-up is every engine's default third picture (2026-12-15)

**Ask (Daniel, 2026-12-15 05:53Z):** "I want the default to be the knee-up instead of the full body for the third image
most of the time. Obviously, Quen takes the expressions and the knee-up, right?"

**What "the knee-up" is.** Slot 07 ("Half body") on her References page: head to mid-thigh, white bikini, plain
background. It has the framing of the old grey swap body ("Body, no face, clothes grey"). Slot 08 ("Body front") is head
to feet. All six live characters have a 07.

**Before (after NG1):** Pose control, Motion control and Describe & generate started with 01 face · 06 bust-up ·
08 body front. Qwen 2.1 took 01 face · her body ★ (= 08 body front, head to feet) · Expressions 2x2. So Qwen was **not**
taking the knee-up.

**Now:** `herBustBody` (lib/characterSwap/herBody.ts) picks her body as 07 knee-up, else 08 body front, else her body ★,
else her first body picture. Pose control (`herThree`), Motion control (`hwHerDefaults`) and Describe & generate
(`describeHerRefs`, via hwHerDefaults) all read it. Qwen 2.1 (`qwen21PicsOf`) sends `herKneeUp` as its body, unless one
of her body pictures is tagged for Qwen 2.1 (for_use), else her body pick as before. Its character step takes any of her
pictures by id (`refAssets`), so the server needs no change. New constant `KNEE_UP_SLOT = 7` (characterSlots.ts).

Unchanged: Seedance creative already sends her Bodies sheet (front · side · back, cut just above the knee). The Carousel
Grid takes only her bust-up. A picture picked by hand still goes as picked. The prompts call image 4 / image 3 "her
body", which holds for a knee-up. The Qwen writer's sheet (BFS_FULLBODY_TEMPLATE, locked wording) still calls `<image3>`
"a full-length reference" in its never-zoom-out rule. Not changed.

**Gates:** tsc 0 · eslint on changed files 0 errors · build clean · character-swap 418/418 · happywan 45/45 (+ KU1 check)
· studio-keep 49/49 · describe 82/82 · workflows:builtins 328/328 · character-swap-video 225/225 · slots 78/78 ·
references 28/28. No paid run.
