# 2026-11-05 · CH1 — the Character page: her Library folder as a section, the voices as waveforms, the references in the lightbox (Fable; one Opus agent) — 

**Ask.** Daniel, 2026-11-05 ~13:0xZ (spoken): "the character wardrobe or library, whatever, needs to be visible on the character
page. So yeah, any items you can also add them through the character page … it should be like references, and it should be
exactly the same thing as in the library. And also … the voices make it look better … instead make it like a … visual indicator of
the voice, not just like the basic play button … an option to download and or like open in new … a visual representation of the
voice, so it looks nice. Just a UI change, really." ~13:2xZ, added: "all the references on the character, when you click on them,
they should show in full … in Lightbox, just like everything else." Brief: `opus5-changes/2026-11-05-character-library-voices-ch1/BRIEF.md`.

**The slice.**
- **Library section** (after References, before Voice): "Library" + "Her folder in the Library — the clothing and references
  linked to her", **Add from the Library** and **Open in the Library** (`/library?folder=character:<id>`) in the head (the phone:
  under it). The body is the Library's own character folder, mounted — NEW `src/components/library/CharacterFolder.tsx` =
  `useLibraryData` + `useLibraryBody` (`characterFolders`, her folder fixed) + the page's detail, which moved as it was from
  `LibraryPage.tsx` into NEW `LibraryDetail.tsx` (`useLibraryDetail`, `DetailPanel`) — the page mounts the same; its markup is
  unchanged (`library:ui-golden` 120/120 with no repin; the golden now also pins the section's detail byte for byte the page's).
  A tile → the detail as a right panel in the section (the phone: the tall sheet) with "Remove from <name>". Adding: the SECTION is
  a drop zone for files ("Drop to upload to <name>" → the Library's upload into `outfits`, then ONE link POST); the Upload tile
  opens the file dialog; Add from the Library = the pick window (it picks one picture → one at a time) → `POST
  /api/wardrobe/links` → the Library read again. Empty: "Nothing linked yet — drop pictures here or add from the Library."
- **Voices**: NEW `VoiceTile.tsx` + `src/lib/voiceWave.ts` (pure). Per voice: the name, Download · Open, the note, ◯▶ (28, the
  hairline ring), 48 bars (2 px, 1 px apart, rounded, 28 px; the played part in ink) and "0:03 / 0:07"; a click on the bars seeks.
  The bars are the sample's own peaks (fetch → `OfflineAudioContext.decodeAudioData` → 48 RMS buckets, once per sample) where the
  browser may read the file — our storage (CORS); the agency's media host answers no CORS headers (probed), so its samples draw a
  pattern seeded from the voice's id (stable, never flat) and nothing is fetched. One `<audio preload="none">` per tile, no
  controls; one voice at a time; the app's one volume. A sample the browser may not play: the seeded bars, ◯▶ off ("No sample
  from the agency"), no actions.
- **References in the lightbox (§1b)**: a click on a reference picture (desktop and phone) opens the app's lightbox
  (`Lightbox.tsx`, on document.body) on the ORIGINAL, the group's pictures the set (← →, the strip), Download original, Open
  original ↗, Copy id; the tile's menu (make it the main one, use, name, remove) moved to a "…" on the tile's corner (desktop:
  hover / focus / open; touch screens: always); the phone has no menu, as before.

**Files.** NEW `src/components/library/{CharacterFolder.tsx,LibraryDetail.tsx}`, `src/components/characters/VoiceTile.tsx`,
`src/lib/voiceWave.ts`, this file. EDIT `src/components/library/{LibraryPage.tsx (the detail moved out — same markup),
LibraryBody.tsx (emptyLinked)}`, `src/components/characters/{CharacterPage.tsx (LibrarySection, VoiceSection → VoiceTile),
References.tsx (the lightbox, the "…"), characterModel.ts (the words, libraryHref), characters.css}`, `scripts/characters-ui-golden.mts`,
`docs/{LIBRARY.md,CHARACTERS_BULK_WAN.md,TRENDING.md}`. Untouched: `src/lib/wan/**`, `src/lib/apiRoute.ts`, `src/app/api/**`,
`supabase/**`, the shell, the pick window (`Library.tsx` / `openLibrary.tsx` — its renders pinned byte for byte), `.env*`. No SQL,
no upload, no paid call.

**Gates (agent).** tsc 0 · lint 0 errors (27 warnings, none in the slice's files) · characters:ui 117 (was 91; 3 repins named) ·
library:ui 120 (unchanged) · wan 7/7 · mcp:notes 92 tools · feed:ui 286 · saved 203 · media:ui 73 · reviews:ui 65 · trending:copy 94 ·
wardrobe:uses 47 · wardrobe:links 32 · workflows:library-ui 170 · shell 149 · hardening 95 · team 212 · build clean. Notes:
`opus5-changes/2026-11-05-character-library-voices-ch1/NOTES.md`.

**Migration?** No.

**Fable's walk** (to do): Anna's page at 1440 light + dark and 390 — the section (her tiles, a tile's detail, Remove from, a drop
upload there, Add from the Library), the voice tiles (play, the bars, seek, Download / Open), a reference in the lightbox (← →,
the "…" menu still works), the phone's tap; 0 console errors.

**Fable's part (13:3x–14:0xZ).** Daniel's addition mid-build (§1b, sent to the agent): a References tile opens full size in the lightbox. Glue: a
reference's lightbox title reads its group and tag ("Face · Main · every model") instead of the asset's uuid (`refLightboxItems.id`; the golden
repinned). The gates re-run: tsc 0 · lint 0 · characters:ui 117 · library:ui 120 · shell 149 · hardening 95 · wardrobe:links 32 · mcp:notes 92
tools · wan 7/7 · build clean.
**Walk (`design/showcase/ch1-walk.mjs`, untracked; the dev server; as daniel in the team; Anna Lush's page): 19/19, 0 console errors.** 1440
light: the Library section between References and Voice — the head, "Open in the Library" → `/library?folder=character:<id>`, "Add from the
Library", the empty line; the voice tile: 48 bars, the play button, Download and Open with the sample's URL, no native controls; a 640×800 PNG
dropped on the section → "Drop to upload to Anna Lush" → the row in `outfits` + the link to her → the tile in the section → its detail with
"Remove from Anna Lush" → unlinked (the picture stays in the Library); Add from the Library → the pick window → a picture chosen → linked and
shown; play → the sample plays (the time advances, the button reads Pause) → pause; the References: 10 openable tiles with the "…" menu
control, a click opens the lightbox, → moves to the next picture of the group, Escape closes; dark; the phone (390): the section, a tap on a
reference opens the phone lightbox. Cleanup: the links and the dropped row removed (the file stays in storage).
**Pushed as 2a76b5a (14:02Z) → run 42041225399 green (Vercel) → the /login etag flipped 14:04:50Z → LIVE:** prod-api-session-check 7/7; the walk against the live site 19/19, 0 console errors (14:07Z — the dropped picture went through the live presign and R2, was linked to Anna Lush and its row removed after; the voice played; the lightbox on desktop and the phone).
