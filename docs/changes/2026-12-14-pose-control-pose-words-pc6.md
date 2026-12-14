# PC6 · Pose control: the writer writes her pose part by part, sexy and feminine, with the realism kept (2026-12-14)

**His words.** 15:25Z: "can we make the pose descripting better maybe with the prompt like really focus on the pose
description and the thing is this is a attractive sexy pose so focus on making it a sexy pose so usually its trying to
show off the butt more and you know feminine not just like a robot". 15:34Z on the first test: "i think its a little
better but we lost some realism so bring back that". 15:39Z on the second: "yeah its pretty good i wanna try more images".

**What changed.** Pose control's writer (Gemini 3.8 Flash) gets `PC_POSE_BLOCK` after its instructions
(`templates.ts` `pcWriterSystem`; `neonFields` uses it whenever a writer model is given, which only Pose control's run
and its try view do). The block asks for her pose part by part (hips, lower back and butt, legs, torso, head, arms and
hands), what each part does for the look, in plain physical words; a real girl's candid pose, never stiff or robotic;
no glamour words (alluring, seductive, sultry …: they stage the look); never her size or shape; non-explicit; and the
real-camera capture written as fully as without it. The video swap's writer (DeepSeek) is unchanged. Seedream's
prompt (pcPromptFor) is unchanged: only the writer's words in "The photo:" change.

**Tests (paid, his asks, ATLAS_API_KEY_TEAM3K).** His 6 Trending pictures on Elena and Aria with the Blurred depth map +
skeleton, as the engine runs it: `pose-control-bench/six-elena-aria/` (old words), `pose-first/` (first block: a
little better, less real), `pose-realism/` (this block). One write per picture, both characters on the same words.

**Gates.** tsc 0 · eslint on the changed files 0 · character-swap golden 376/376 (3 new PC6 checks) ·
character-swap-video 225/225 · studio:play 143/143 · wan 7/7 · build clean. `swap:golden` reads a Mac-only file
(pre-existing, unrelated).
