# 2026-12-01 — CSW7 · Her pictures follow her; the Studio's work is kept (slice 7)

**Ask.** Two items Bartolic parked "for after the redesign", in the Image Studio and the Video Studio:
1. Switching the character replaces her reference pictures: every picture in the bar that came from the previous
   character's reference pictures becomes the new character's picture of the same slot / role, in the same place, with
   the same img tag and the same use / leave-out tick. Trending frames, uploads, tries and depth maps stay. A picture with
   no match is taken out and the toast says which ("Elena has no Expressions picture: it was taken out.").
2. Work is kept when leaving the Studio: Studio → Feed (or any page) → back, and a hard reload, put the bar back exactly —
   per Studio and per account.

**Decisions.**
- **The origin is explicit**: `StudioPic.her = { id, ref }` (`lib/studio/play.ts`, read back by `readPics`, so it rides
  in the draft and in a try's stamp; no DB change). `ref` is Her photos' own reference (`characterPictures`): `slot:N`,
  `template:<key>`, `url:<file>` (an extra). Her photos and Templates stamp it (`SourcePane`). A picture without the mark
  (a bar kept from before, a "Use again") is found by its file among the previous character's pictures.
- **The match** (`lib/studio/herSwitch.ts`, pure): the same slot of the 18 first; else her picture of the same kind —
  face (01–05), **bust (06–07: bust-up, half body)**, body (08–13), expressions (14–18); an unslotted picture by the role
  it was stored with — ★ / default first, then Her photos' order; a made sheet → the same sheet; an extra → her extra of
  the same label. A match never doubles a picture already in the bar (the next candidate is taken; none left → out,
  worded "no other … picture"). Only the **previous** character's pictures move (another character's stay); a switch to
  or from Nobody moves nothing. The kept picture takes her successor's file, label ("Face front"), name and mark.
- **Where**: the page's pictures (a plain model's bar; Character swap's picture to reproduce too, if it is one of hers),
  Cut-out's and Depth map's picture, Neon's pictures (`keep/followHer.ts`). One toast, about the bar on show (Keyframe:
  none). Character swap's her three already follow the character and are left alone.
- **Tags are positional** (CSW3's rule, `lib/studio/tags.ts`): a replaced picture keeps its place, so its tag; a picture
  taken out shifts the ones after it down by one, as a manual Remove does. The prompt is not rewritten.
- **What was kept already**: the draft (engine, her, pictures with ticks and order, prompt, template, settings, tries),
  the tools' inputs and Keyframe's frames, Neon's draft — in localStorage per Studio, but **not per account**. **What was
  not**: the try on show, the right side's source, its filters and scroll place (in memory only), the bar's scroll, Your
  tries' template filter, her three replaced for Character swap's bar, Keyframe's playhead.
- **Now** (`lib/studio/keep.ts` pure + `keep/useKept.ts`): every key is `<base>@<account>[~<person>]`
  (`keeperOf(useTeam())`); a key from before is taken over once by the first account that reads it, then removed
  (`readAdopt`). The view (`studio-keep:v1:<studio>@…`: the try on show, the source, each feed's scroll place,
  Trending's Which, Saved's folder, the bar's scroll, the template filter, her three, Keyframe's playhead) is read once on
  arrival, put back, then written 250 ms after a change and at once on leaving (unmount, `pagehide`). A scroll place is
  put back as the feed's pictures arrive (`keep/useScrollBack.ts`: again on each growth until reached, the person scrolls,
  or 15 s). A try opened by its link (`?open=`) keeps Output. A kept Saved folder that is gone → every folder.

**Files.** New: `src/lib/studio/herSwitch.ts`, `src/lib/studio/keep.ts`, `src/components/studio/play/keep/`
(`followHer.ts`, `useKept.ts`, `useScrollBack.ts`), `scripts/studio-keep-golden.mts` (`npm run studio:keep-golden`).
Wiring: `lib/studio/play.ts` (the mark), `StudioPlay.tsx` (per-account draft, the view, the character menu → `followHer`,
the bar's scroll, the feeds' keep), `source/SourcePane.tsx` (the mark on her pictures, places + filters),
`tools/useTools.ts` + `tools/useHelper.ts` (per-account keys).

**Gates.** `tsc` 0 · lint 0 errors · `wan:golden` 7/7 · `studio:keep-golden` 35/35 (new) · `studio:play-golden` 91/91 ·
`studio:source-golden` 38/38 · `character-swap:golden` 80/80 · `character-swap-video:golden` 121/121 · `next build`
clean. Walk (dev server, fake signed-in user + fake Supabase, nothing paid): Aria → Elena in a plain model's bar (3
replaced, the expression taken out, the frame untouched, the tick kept); Trending scrolled 1 400 px + 4 tries → Feed →
Back and a hard reload: the bar, the prompt, the tries, the source and its scroll identical; the pre-account key adopted.
Screenshots: `/mnt/project-files/character-swap-build/slice7/` (1440 light + dark, 390). The only console errors are the
fake Supabase's missing Realtime socket (the harness has none).

**Migration.** None.
