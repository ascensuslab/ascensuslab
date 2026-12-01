# 2026-12-01 — CSW9 · Character swap's bar: her three without tags; Match explains itself (ⓘ)

**Ask (the owner, 13:27Z):** "it says face, bust, body. Yeah, I don't really like this. Just remove this tag, it's kind
of a useless tag." And on Match Body / Pose: "this is very confusing for someone who's first time using this … an info
element, like a circle … and then on hover, it says exactly the issues with both". 13:29Z, the wording: not "squeezed"
(her body *can* match the other woman's; sometimes it's fine), and Body's point is that the model never sees the other
woman's body, not that Neon describes her.

**Decision.**
- Her three pictures in Character swap's bar (both Studios: `swap/SwapPics.tsx`) carry no tag. An empty place still
  names the missing one ("Body"), and the click/drop titles still say which is which. `composer/PicsPanel.tsx` draws no
  tag pill when a slot's tag is empty and it has no length.
- An ⓘ after the Match switch (`swap/SwapBar.tsx` MATCH_INFO). Hover, keyboard focus or a tap shows "Body or Pose?":
  Body (the default): the original woman is cut out, Seedream gets only the room and a very slight silhouette of the
  pose (13:33Z; true: the room-only map's fill keeps a faint trace of where she stood), her own pictures are the only
  body the model sees, so her shape stays truer; the pose can drift a little. Pose: Seedream
  gets the full outline including the original woman; pose and framing exact, but her body can end up matching the
  original woman's. "When the exact pose matters most, try Pose." No "Both" button (not asked for).
- The tip is the Playground's setting help, generalised: `playground/SettingHelp.tsx` now exports `HelpTip` (any cue,
  any content); `HelpLabel` is built on it and unchanged. `Icon.info` added to `blueprints/bits.tsx`.

**Gates.** tsc 0 · eslint 0 on the changed files · character-swap 177/177 · character-swap-video 122/122 ·
studio-play 91/91 · studio-source 42/42 · studio-keep 35/35 · setting-help 29/29 · build clean. Walk (fake Supabase,
nothing paid): `/mnt/project-files/character-swap-build/match-info/` (1440 light + dark, 390; the only console errors
are the stand-in Supabase's missing realtime socket).

**Migration?** None.
