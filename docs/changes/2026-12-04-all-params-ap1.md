# AP1 · Every model in the Studio shows all of its settings, as the provider defines them (2026-12-04)

Bartolic (owner): "i see the quality settings have been removed in some models like gpt image 2.6 like all models must
have all parameters same from atlas".

**Why they were gone.** ST1 (2026-11-30, `docs/changes/2026-11-30-st1-studio-simple-settings.md`) showed only a
hand-picked list per Studio (`STUDIO_SHOWN`: Image = shape + resolution; Video = resolution, length, shape, sound) and set
every other setting at send time by a rule table, ignoring any saved value. Quality, complexity, background, output format,
negative prompt, guidance, steps, the seed… were hidden for every model.

**Now.** The Studios' Settings are the model's own schema, exactly as the Playground draws it (`panelOf` over the fields
normalised from the provider's schema by `lib/models/schema.ts` — no list per model, so a new setting on the provider
shows up by itself), the Seed row included. Nothing is hidden or forced.

ST1's rule table stays as the **starting values** only (`studioStarts` / `startValueOf` in `src/lib/studio/play.ts`):
quality ladders on their top step, one picture per request, a random seed, no watermark, PNG pictures. Each is visible
in its row and can be changed; a value the person picked (or a try / template saved) wins. So nothing a try sends changes
until a setting is touched.

Kept as before: the size classes (SZ1b) and free sizes (FM1/FM2), Smart / Auto duration, the shape tiles.
Not in this change: the composed engines (Character swap, Describe & generate, Carousel) keep their fixed model calls.

**Code.** `src/lib/studio/play.ts` (STUDIO_SHOWN, studioShown, studioShownSettings, studioAuto removed; studioStarts),
`src/components/studio/play/StudioPlay.tsx` (every row + the Seed; the saved settings over the starting values),
`scripts/studio-play-golden.mts` (AP1 checks: every Studio model's fold = every setting of its schema; GPT Image 2.6
quality + complexity shown, start max / high; a picked value is sent as picked).

**Gates.** tsc 0 · eslint 0 errors on the touched files · studio:play-golden 139/139 (run with a .css stub; it crashes
on a CSS import on main too) · size:golden 37/37 · wan:golden green. No logged-in walk (no env in the cloud container).
