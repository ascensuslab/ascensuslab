# PR1 · Pictures read by DeepSeek, the video Character swap off (2026-12-03)

**Why.** OpenRouter spend was too high (≈ $25 in 4 days, almost all Gemini 4 Neon; the describe step alone ≈ $0.05 a
call). The owner: "switch for images and for videos right now disable it … make the whole engine unavailable, the custom
engine; people can still do videos normally with other models".

**Pictures.** One id: `MODELS.pictureReader` = `deepseek/deepseek-v4.1-flash-1017` (src/lib/llm-models.ts; DeepSeek
V4.1 Flash, the 17 Oct 2026 snapshot: text + pictures in, no video, ≈ $0.02 / $0.20 per million tokens). It is
`SWAP_NEON` (Character swap's meta prompt, Describe & generate, Write with this) and the Prompt tool's default; a kept
Prompt-tool draft on Neon moves to it (`migrateHelperDraft`). A Write again on a try Neon wrote goes to DeepSeek. The
price figure per call is `PICTURE_READER_USD` (≈ $0.003, an estimate; the real cost is the call's). A try's step names the
model its call named (`readerNameOf`: old tries still say Neon). The snapshot entry was added by hand (the sync cannot
reach OpenRouter from the cloud); `llm:sync` will rewrite it.

**Video.** `NEON_VIDEO_OFF` (src/lib/reels/definition.ts; null = back on). While set: the Video Studio lists Character
swap as "Unavailable" (not pickable) and moves a page off it (`engineOn` in StudioPlay); `POST /api/studio/swap/video`
answers 409; the reel recipe and the video swap recipe declare `off` and the runtime fails such a run before any step
(new, continued, retried or a paused one woken); old video tries show without their buttons; the llm node refuses a clip
sent to Neon by anyone. The other video models are untouched. No scheduled job called Neon on video.

**Goldens repinned:** character-swap (prices, the step's model name, + a Neon-era try), describe (price), models (the
snapshot +1), character-swap-video (the describe's model, + the off checks).
