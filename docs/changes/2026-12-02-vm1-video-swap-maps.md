# VM1 · Video swap: the Image Studio's describe step, both maps, one video (2026-12-02)

**Asked (Bartolic, voice):** the describe step in the video "needs to be the same, completely the same … also take the
body"; Body or Pose in the video to test which is better; "it always makes both depth maps, but it only generates one …
it doesn't make sense to spend twice here on video."

**Built (outline `character-swap-video` version 2)**
- Every video run makes both maps on the keyframe: Depth Anything V2, then SAM 3's mask of the woman (her gender's word,
  the same `samPrompt` as the cut-out) and the room-only map (`room` op). ≈ $0.0055 more per run.
- The describe step is the Image Studio's Character swap call (`neonFields(match, keyframe, bodyRefs)`): the match's
  system prompt and user message; in Body match Neon also sees her bust and body. The swap prompt is the match's template
  (`swapPromptFor` with her look), Seedream gets the match's map, PNG. ONE swap, ONE video per run.
- The run's `match`: the Video Studio's bar has Match Body · Pose (one of them, Pose by default). On a try, the Swap step
  shows Depth map AND Room only; the one in use says "Used for this swap"; "Use this map" on the other = Swap again: both
  maps reused, the meta prompt, the swap and the cut-out run again (then the video, if one was made). A press never fans
  out into two videos (the picture swap's "both = two pictures" is unchanged).
- Version-1 runs (no mask / room step) read and continue as before, with the reel's words.

**Note for the owner:** the character page's "Video swap: Neon writes her as" field no longer reaches new video runs (the
describe step is the template now, which never writes her look into Neon's ask). Kept, not removed; the hair and tattoo
lines still go into Wan's prompt.

**Gates:** tsc 0, lint 0 errors, wan:golden 7/7, character-swap-video 221/221 (repins: the outline's steps and version,
the R sequences with mask/room, B inputs + match, prices +SAM 3, `samPrompt` sent on every try; V fixtures marked
version 1; new VM1 checks), character-swap 289/289, system-runs 25/25, studio-play 102/102, workflows parity 549/549,
`npm run build` clean. studio-source 48/49 fails on main too ("S an aimed drop"), not this change. No paid run.

## MD1 (same day): Pose is the default everywhere
Bartolic: "can we default to pose also please and not body". `MATCH_DEFAULT` = "pose" (the picture swap's bar, its
workflow input's default, the video swap through `VIDEO_MATCH_DEFAULT = MATCH_DEFAULT`); the ⓘ text says so. A draft that
already holds Body keeps it until Pose is tapped. Gates: tsc 0, lint 0 errors, wan 7/7, character-swap 292/292,
character-swap-video 222/222, system-runs 25/25.
