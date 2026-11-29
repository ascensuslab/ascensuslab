# TE2 · Image Studio: templates by engine; video templates stay in Video Studio (2026-11-29, agency agent)

**Claim:** `src/lib/studio/templateKind.ts` (new, pure), `src/lib/studio/play.ts` (`StudioTemplate.kind`,
`TemplateKind`, `readTemplateKind`), `src/lib/studio/templates.ts`, `src/app/api/studio/templates/route.ts`,
`src/lib/models/imagePicker.ts` (`imageFamilyByKey`), `src/lib/models/videoPicker.ts` (a misplaced doc comment back on
`modeOf`), `src/components/studio/play/{TemplatePicker,TemplatesPage,StudioPlay}.tsx`, `useTemplates.ts`,
`play.css` (a TE2 line), `src/components/edit/EditPage.tsx` (one prop), `scripts/{studio-play,edit}-golden.mts`.

**Ask (Adam):** Image Studio's Template menu still listed "Elena video swap WAN 3.0", a Wan VIDEO template — not
logical. Do for images what TE1 did for videos.

**Decision.**
- A template knows its Studio: `values.kind` = "image" | "video" (JSON in the existing `values` column — **no
  migration**). The engine tags are that kind's families: the same key exists in both kinds (wan, vega, grok, flux,
  luma, midjourney, minimax, apps), so **the kind separates them, never the key**.
- **No kind (saved before TE2):** engine tags → video (TE1 only ever wrote tags from Video Studio and /studio/templates'
  video chips, so every such tag is a video family); no tags → both Studios list it (`templateKindOf`).
- Saving: a new template is stamped with the Studio's kind (Image Studio, Edit = "image"; Video Studio = "video") and,
  in the Studios, the current engine family (Image Studio: `imageFamilyOf(...).key`). The pencil edits engines among the
  current kind's families; giving engines to a kind-less template stamps the kind. "Save to template" changes neither.
  Server: `kind` left out on an update = kept (the merge keeps it), `null` = cleared, anything else refused.
- **Image Studio's menu** = Video Studio's: "For <Engine> · n" (image templates of the current family + image templates
  with no engine + kind-less untagged ones, the picked character's first, chips kept), then a collapsed "Other engines ·
  n" (the other image families' templates, still pickable). Video templates never appear in Image Studio; image
  templates never in Video Studio. **Edit** (`kind="image"`, no engine): no video template; grouping by character as
  before. Blueprints' step panel passes no kind: unchanged (every template, nothing stamped).
- `/studio/templates`: each row shows its Studio (Image / Video, "Image + Video" for a kind-less one) before its engines;
  the open template has a "Studio" chip row (Image / Video; switching empties the engine tags, they are per-kind
  families) and an "Engine" row of that Studio's families; "Use in Studio" opens that template's own Studio.
- Backfill: the account's only template, "Elena video swap WAN 3.0" (`f8cb8771-…`, engines ["wan"]) → `values.kind =
  "video"` (read, merged; prompt, characters, engines and `updated_at` unchanged). No other template exists.

**Gates.** tsc 0 · lint 0 errors (46 warnings, none new) · wan:golden 7/7 · studio:play-golden 40/40 (+5 TE2) ·
edit:golden 25/25 (+1 TE2) · build clean. Walk: a throwaway stand-in page (deleted, never committed) with the real
`TemplatePicker` and fake templates of both kinds (one kind-less tagged Wan, one kind-less untagged), 1440 light + dark
and 390: Image Studio with Seedream (For Seedream · 3, Other engines · 1 = the Nano Banana one), with Nano Banana (its
own first, Seedream's under Other engines), Video Studio with Wan (the Wan video + the old Wan-tagged one + the
untagged; Seedance under Other engines; no image template); the pencil on the kind-less one in Image Studio offers
Seedream / Nano Banana / GPT Image / Grok Imagine and saves `kind: "image"`; a new save in Image Studio sends
`kind: "image"`, `engines: ["nano-banana"]`; 0 console errors, no horizontal scroll. **Not walked signed in** (no
`WAN_USER` / `WAN_PASS` on this Mac): `/studio/images`, `/studio/videos`, `/edit` and `/studio/templates` themselves
were not opened.

**Migration?** No.
