# 2026-11-27 · The model catalog refreshed from Atlas; GPT Image 2.6 in Daily (MS1)

Asked (Bartolic): "check the atlas platform for any new models and add them specifically gpt 2.6 things … and add them to
daily cause they are good"; and "qwen image edit for example is gone".

- **Full catalog sync** (`npm run models:sync`): 417 → 507 media models. 129 added, 39 removed because Atlas retired them
  (the old Qwen Image Edit / Edit Plus / Max ids `alibaba/qwen-image/*` and `atlascloud/qwen-image/*`, Seedance v1.5 Pro,
  Kling 1.6 / 2.0 / 2.1, GPT Image 1, Youchuan v8.1 / v8.2 (now Midjourney v8.1 / v8.2), ERNIE Image Turbo). None was curated
  and no code named them. Qwen Image editing on Atlas is now Qwen Image 2.0 / 2.0 Pro / 3.0 / 3.0 Pro Edit. Prices and the
  curated schemas drifted with it (Kling v3.0 lost cfg_scale / negative_prompt / resolution / shot_type).
- **Curated (+27, 73 → 100):** GPT Image 2.6 Sunburst and Flare (Edit + Text-to-Image), Nano Banana 2.1 Developer (Edit,
  Reference-to-Image, Text-to-Image), MiniMax H3-Image Developer (Edit, Text-to-Image), FLUX 3 (Edit, Text-to-Image), Qwen
  Image 3.0 Pro Edit, Seedance 2.5 Flash Text-to-Video, MiniMax H3 Max Reference-to-Video, Gemini Omni 1.2 Flash
  (Image-, Reference-, Text-to-Video, Video Edit), Kling 4.0 and Kling 4.0 Flash (Image-, Reference-, Text-to-Video, Video
  Edit) and Kling Image 4.0 Text-to-Image (Bartolic: the app offers everything Atlas has; every Atlas media model is in
  the snapshot either way, the curated set is the short list). There is no developer build of GPT Image 2.6 yet.
- **Daily · pictures** (`DAILY_MODELS.image`, the Studio and Blueprints model menu): + GPT Image 2.6 Sunburst and GPT Image
  2.6 Flare (the Edit models), and Grok Image 2.0 Developer Edit (the newest Grok Image, its developer build).
- **File fields lose the "URL" word in their label** (`normalizeSchema`): Grok's `image_urls` read "Image URLs" and looked
  like it only took links; it is the normal pick / upload box, now labelled "Images" (likewise any `…_url(s)` file field
  without a schema title).
- **`models:sync -- --mirror=<dir>`**: reads every URL from `<dir>/<host><path>` instead of the network. The cloud
  containers cannot reach Atlas; the files were mirrored on the Mac (public lists + schemas/examples, no key) and synced
  here.
- Playground pictures regenerated (`models:pictures`): new developers get monograms, a FAMILIES drawing for the new
  audio-to-audio family, the Meshy v7.1 vendor word aliased to Meshy; 7 stale generated pictures removed.

Gates: tsc 0 · lint 0 errors · build clean · models 166/166 (+1: the file-field label) · models:page 320/320 (it also had one failing check on main,
the nav strip without Edit, now repinned) · quote 80/80 · models:run 133/133 · mcp:models 133/133 · workflows:catalog 55/55
· blueprints 34/34 · studio:play 29/29 · edit 24/24 · wan · brand 44/44. Repins: the catalog counts (417 → 507, 793 → 883,
curated 73 → 100, the filter / family / developer counts); the normaliser, estimate and quote checks that were tied to
Kling v3.0 Pro and Seedance 2.5 now read frozen copies (`scripts/fixtures/models/frozen/`) so live drift no longer breaks
them. No paid run; no logged-in walk (the cloud container cannot reach the database).
