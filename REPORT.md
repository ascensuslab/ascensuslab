# Ascensus Lab — Project Report / START HERE

**Current state (last LIVE update 2026-12-12).** Ascensus Lab = Realstagram renamed IN PLACE (Daniel, 2026-10-30: "a full rebranding, keep all my
subscriptions"); the backup is the tag `realstagram-final` (c717f79). **LIVE = 0c5eff25 on www.ascensuslab.com (agency agent, 2026-12-12 — DN3, the Library's deletes ask first; Deploy production green 03:00Z); the audit push AU1212 after it changes tests and docs only (`docs/changes/2026-12-12-audit-goldens-au1212.md`).** The older head entries follow: d44e724 (TP1 — three templates: a character's Templates view shows Bodies · Face · Faces, no longer the eight sheets; run 43498553746 green on 2026-11-13, the /login etag flipped and check 7/7 at 20:11Z; the eight old keys dropped from the six characters' `templates` 20:12:13Z, rows only; the live walk 12 screens, 0 console errors; `docs/changes/2026-11-13-three-templates-tp1.md`; before it 27e141b: SL — the 18 reference slots, her turn, her templates; run 43060090940 green — Vercel 16:38:55Z + the Trigger worker 16:41:23Z on 2026-11-11; the /login etag flipped; check 7/7; the live walk 14 screens at 1440 light + dark and 390, 0 console errors, 16:51Z). Before it: 7f40f97 (EM4 — the Members box invites by email: Settings › Members › Add to the team takes any email — a login that exists gets the seat + "You're on <team>", an address with no login gets one made (a first password), the seat and ONE invitation naming who added them; + ffbe7b7, `15-daniel-adam-owners.sql` APPLIED 22:49:27Z — the team's owner seats = admin · daniel · adam; BACKEND; 2026-11-09 23:50Z, run 42723323210 green — Vercel 23:50:08Z + the Trigger worker 23:52:10Z (src/lib changed), the /login etag flipped (7119… → 12ce…), check 7/7 at 23:52Z, the walk 28/28 ON THE LIVE SITE at 23:54Z — an unknown address added from the box as the admin owner seat, the invitation read back from Resend (delivered, "Admin added you to Ascensus Lab.", the login + a first password, one email), the first sign-in → /welcome?sent=1 → "Choose your Ascensus Lab password" → the Feed in the team, a member's 403, the existing path with no password, 409 / 400, dark, 390, 0 console errors; the test login, profile and seat deleted; before it 5e213ae (AU1 — the sign-in screens redrawn as the inside: the mark on a mono field, the inside's strip, underline fields, the phone stack bottom-anchored, no lockup image; BACKEND; 2026-11-08 14:2xZ, run 42487184384 green — Vercel only, the /login etag flipped to 7119…, check 7/7 at 14:27Z, the live page carries no auth-wall and no "Invite only."; before it 5efbbb2 (LB6b — the drag ghost shows the whole selection: a stacked drag image, ≤ 3 thumbnails in the tiles' 9:16 shape with the count badge, when a drag carries more than one picture; the features session, Daniel's "commit" 13:0xZ; 2026-11-06 13:11Z, run 42223179066 green — Vercel 13:11:16Z (the worker skipped), the /login etag flipped (f3c4… → 2204…), check 7/7 at 13:11:47Z; before it 1c8cae8 — LB6 — the Library's two cuts + Select mode like Trending: no Add to… on the desktop, the default-outfit function out of the UI (dormant data), Manage replaced by Trending's Select mode — the hover box / the hold, the set bar with Rename · Tag as / Move to · Remove · Done, the selection dragged onto her folders; the features session, Daniel's "commit" 12:1xZ; 2026-11-06 12:18Z, run 42216402870 green — Vercel 12:18:19Z (the worker skipped: no src/lib change), the /login etag flipped (e02e… → f3c4…), check 7/7 at 12:19:06Z; before it 968f335 — LB5 + WD1 — the Library flat: Characters → Raw · Clean · style folders, Pictures with the kind chips, her page Clean only, phase-cc + `12-library-flat.sql` APPLIED 10:44Z; who did it: the By / Added by rows on the opened item in team mode, `account_events` from the session gate + the MCP dispatcher (phase-ce), Settings › Activity for every member (phase-cd); the features session, Daniel's "commit" 11:09Z; 2026-11-06 11:13Z, run 42208125779 green — Vercel 11:11:26Z + the Trigger worker 11:13:18Z (src/lib changed), the /login etag flipped (1a52… → e02e…), check 7/7 at 11:30:56Z; before it a124cfb — SR7 — bigger media in the Wan 3.0 Prime bulk's rows (168 × 299 clips, 76 × 101 tiles) and on the Video stage (the clip fills the stage's height, `data-below` keeps the line / the actions in view); the features session's slice, committed and pushed by BACKEND on Daniel's "commit" given in BACKEND; 2026-11-05 19:52Z, run 42097612749 green — Vercel only (no src/lib change), the production deployment dpl_5UhU2GXV7fr4AvcC4GQ32uuHrBFa READY at a124cfb, check 7/7 at 19:52Z, the live Studio stylesheet (3njfyxo-gtd0o.css, 19:53Z) carries the row grid `16px 168px 168px`, `container-type:size`, both `data-below` rules, 168 × 299 and 76 × 101, and no `min(540px` any more; before it bfad511 — OF1 — the own-file rule learns an account's former owner ids: `account_file_owners` (phase-cb APPLIED 18:49:33Z — the team ← admin, the team ← daniel), read once per request / engine pass / MCP call; the content moved into the team works again; the worker redeploys on any src/lib change; + the features session's 2649c6b SR5 + SR6 beneath it; BACKEND; 2026-11-05 18:59Z, run 42087989317 green — Vercel 18:56:47Z + the Trigger worker 18:59:04Z, check 7/7, THE LIVE PREPARE on Anna Lush in the team with a Trending reel: 200, the run's measure · character · llm · script steps all done, paused before the model step as a Prepare should (run 6b10a7af — the one ≈ $0.01 LLM call); before it bc1ea7d — OS1b — the own-storage rule learns the `trends/…` root; + 7bcff9e LG1 — sign in by name, the username yours under Settings › Your account; LB4 — delete an EMPTY Library folder; BACKEND; 2026-11-05 17:18Z, run 42072946763 green — Vercel 17:18:40Z + the Trigger worker, check 7/7, the walks ON THE LIVE SITE 18/19 (name sign-in through the route, the first-sign-in email, a wrong password, by email, Forgot by name, the username box; the one miss = the walks' agent account's stale password) and 13/13 (New folder → Delete folder, the disabled item, 400/409, 390). FIXED by OF1 (above); before it 8a8e228 — LB3b — Library tiles show the whole picture on a white frame; 2026-11-05 15:08Z, run 42051496462 green — Vercel, the /login etag flipped 15:08:15Z, check 7/7; before it 2a76b5a — CH1 — the Character page: her Library folder as a section (a drop zone, Add from the Library, Remove from), the voices as waveforms (play / seek, Download · Open), the References open in the lightbox; BACKEND; 2026-11-05 14:04Z, run 42041225399 green — Vercel, the /login etag flipped 14:04:50Z, check 7/7, the walk 19/19 ON THE LIVE SITE — a real dropped upload linked to Anna Lush then removed, Add from the Library, play / pause, the lightbox with ← → on desktop and the phone; before it 2c54a41 — NV1c — the strip's marks are Daniel's picks from rendered options: Create = Lucide square-plus, Trending Hub = Lucide signal, Feed layout-grid and Media image kept; 2026-11-05 13:11Z, run 42033222816 green — Vercel, the /login etag flipped 13:11:16Z, check 7/7; before it 091e4c3 — LB3 — the Library reorganised: the characters' folders first (links — `phase-ca` APPLIED 12:21:45Z), then Everything with the clothing folders hoisted + Backgrounds / Misc under it; "Add to…" from the panel / Manage / a tile drag, "Remove from <name>"; the whole page a drag-and-drop upload zone; + NV1b the strip's marks = Lucide's layout-grid · sparkles · image · trending-up; the phone's Library grid full width (an LB1 bug); BACKEND; 2026-11-05 12:48Z, run 42029894998 green — Vercel, the /login etag flipped 12:48:21Z, check 7/7, the walk 20/20 ON THE LIVE SITE — the tree, a link from the panel, Remove from, Manage → Add to…, a tile drag, a real drag-and-drop upload through the live presign and R2 then linked and its row removed, dark, the phone; before it b8a17bb — NV1 — the strip's tabs grouped: Feed · Create (Studio · Playground · Workflows) · Media (Characters · Saved · Library · History) · Trending Hub, each with a mark; a group tab reads its current page and opens on hover / click / Enter; the phone bar = the same four with sheets; BACKEND; 2026-11-05 12:10Z, run 42024630234 green — Vercel, the /login etag flipped 12:10:41Z, check 7/7, the walk 16/16 ON THE LIVE SITE — the tabs and marks, hover, click, the keyboard path, a menu navigation, dark, the 1024 fit, the phone bar + the Media sheet; before it 95e3619 — ST1 — `09-admin-everything-into-the-team.sql` APPLIED 2026-11-05 11:18:03Z (Daniel: "make the team account have the same data as the admin for everyone, even the feed … even the keys" → "apply"): the rest of admin's content into the team — 4 002 generations, 942 runs / 6 709 steps, 48 workflows, the 4 keys, reviews, templates, the bulk / carousel legacy, copy jobs, 93 marks; the two duplicate characters (Aria and Elena/Valentine of 2026-09-25) deleted, 6 characters remain; admin keeps only its tokens, agent threads and spend claims; the logins rhein · andrei · adam made 11:04Z (`npm run login:make`, the emails delivered). The slice: Costs splits into Costs and Settings (/settings = Keys · Connectors · Team; /credits = the spend), members read the keys, owner seats manage them, BACKEND; 2026-11-05 09:56Z, run 42005903813 green — Vercel + the worker, the /login etag flipped 09:56:03Z, check 7/7, the walks ON THE LIVE SITE 11/11 as the owner seat (admin) and 11/11 as the member seat (daniel): the boxes in order, the member's read-only keys, no Members box for a member, Costs the spend only, /credits#hub → /settings#hub, the menu rows + the TEAM pill, 390; before it 1c0a4b9 — TEAM — a team account is a team with one seat too: the Members box, the team line + TEAM tag and the switch rows stay with one person on it — Daniel removed the only other seat and "the whole team thing is gone"; 2026-11-05 08:36Z, run 41995520090 green, the /login etag flipped 08:36:44Z, check 7/7, the walk as admin ALONE on the team 23/26 on the live site — the box shows with one seat, the script's login, the emails, the seat; the 3 misses were Daniel switching admin to personal in his browser mid-walk (403 "Add members from inside a team"), not the code; before it 4c41e47 — EM3 — accounts are made internally (`npm run login:make`, Fable on Daniel's word: the login + a first password emailed), the Members box seats EXISTING logins only ("Add to the team"; an unknown email refused), the TEAM pill in the account menu, BACKEND; 2026-11-05 08:27Z, run 41994287350 green — Vercel, the /login etag flipped 08:27:04Z, prod-api-session-check 7/7, the walk 26/26 ON THE LIVE SITE — the refusal, the script's login + the real emails to Resend's blackhole, the first sign-in + "Choose your password", the seat from the box, an owner seat removed, the phone; the test seat and login removed; before it 640f3e5 — EM2, the first password (the box made the login) + owner seats removable, 07:38Z, run 41988231649, the walk 32/32 on the live site; `08-admin-content-into-the-team.sql` APPLIED 07:42:44Z (Daniel: "put just all characters + saved + library from admin to there" → "apply"): admin's 8 characters (+ 51 assets, 8 agency names, 182 outfit picks), Saved (12 folders, 1 633 items + the 7 generations they point at) and Library (2 folders, 342 pictures) moved into the team, admin keeps its 4 002 other generations; before it 2031a01 — EM1, emails through Supabase + Resend: Invite by email, /welcome, Forgot password + /reset, 00:45Z, run 41943418876, the walk 19/19 on the live site; before it 31d9723 — TM1e, personal / team + the switch, 11-04 23:16Z, run 41932185498; before it 5611c03 — TM1b, the logins at @ascensuslab.com, the `admin` account the team, 21:51Z, run 41919685405, the four team SQL files APPLIED 21:51–21:53Z; before it b5362cd — LB2, 21:43Z, run 41918165465, phase-bz APPLIED 21:40Z; before it bc41391 — TM1, the team account, 17:18Z, run 41875614265, `/api/account/members` 200 for the signed-in owner with the self row and 401 without a session; before it ab92124 — LB1, the Library tab, 14:07Z, run 41844186181, /library 200 signed in; before it 1856f92 — WL1, "Wan 3.0 Prime", 13:11Z, run 41835162489, prod-api-session-check 7/7; before it ad58e9b — LT1, Saved and History open fast, "Trending Hub", 12:03Z, run 41825709691, prod-api-session-check 7/7; re-measured: `/api/saved/items` 0.4 s warm / 116 KB (was 1.9–4.1 s / 2 395 KB), page 2 0.5 s / 145 KB, History's runs list 0.24 s / 22 KB (was 1.0 s / 1 002 KB), the run lookup ~30 ms (was 3.2 s cold); before it dfa36e5 — TH2, Trend Hub both ways, 2026-11-01 15:30Z, run 41321021683; before it dafb743 — OS1, one storage, our side: the poster rule, 10:31Z, run 41297437119; before it 5f20500 — VO1, the agency's voices on the Characters page, 09:39Z, run 41293670131; before it 147e812 — Studio round 11, the door's model marks, the features session, 2026-10-31 21:21Z, run 41243009670; before it f14fdfb — SR1b, the door's tiles as Characters cards, 21:03Z, run 41241598250; before it 2391ea4 — wave 2 = SR3 + SR4, 20:07Z, run 41237235654; before it 9e79f11 — wave 1 = SR1 + SR2, 18:39Z, run 41230277604; before it 78ff00d — SY1b, the mirror reads the paged list, 16:19Z, run 41218577025; the first complete mirror run 16:20Z: 59 s, 299 trends written, 99 stale hidden, 152 account types + 8 briefs added, live counts = Trend Hub's 299 / 323 / 217 / 8; before it 7270185 — SY1 15:19Z, run 41213919175; before it 5c0aad9 — RT1 13:16Z, run 41204437553; before it 9033b63 — PC1's follow-up 10:37Z, run 41193341329; Phase-2 env; PK1 143a4a1 at 20:24Z; the switch's Phase 1 at ~18:12Z). STORAGE = `storage.ascensuslab.com` on the Ascensus Lab Cloudflare
account since 2026-10-30 ~22:40Z (Phase 2 of the switch: 165.5 GB / 122,314 objects copied by Super Slurper and verified by count + size per
prefix, the 65,038 stored URLs rewritten, the RunPod swap templates re-pointed, the nightly dump in `ascensuslab-internal`); PHASE 2b DONE ~23:01Z: client sign-in = `<name>@clients.ascensuslab.com` (3 accounts moved, check 7/7).** www.realstagram.ai
redirects browser paths and serves the machine paths; the old buckets were deleted 2026-10-31 on Daniel's word (Phase 3, below).
Plan Part A: `/Users/daniel/.claude/plans/swirling-stargazing-dusk.md`; `CLAUDE.md` has the ids; `docs/changes/2026-10-30-switch.md` "Phase 2 executed".
- **main** = 637b245: BM1 (the mark + splash) · SW1 (the Action, the legacy-host redirect, the switch SQL) · PK1 (every provider on the user's
  own key) · PV1 (one catalog over the providers, the Playground's Run through the engine) — all live.
- **HK1 live** (9c40f3d, 23:17Z; `phase-bt` APPLIED 23:26Z): PK1 F — the Atlas alias routes gone, the transitional `atlas_keys` view dropped; the backup reads
  workflow_runs in pages of 100 and workflow_steps of 250 (the statement timeout). `docs/changes/2026-10-30-housekeeping.md`.
- **FEATURES — 2026-11-11: SL, the 18 reference slots (Daniel: "just finish everything urself the designer is done, and delete old pics like
  only what we discussed will go in final references" → "apply for the migration!" → "push").** A character's References are a sheet of 18
  numbered slots (01 Face front … 18 Looking up and away; the number means the same picture for everyone), Extras under it, her turn beside it
  and her eight templates behind `Pictures | Templates`. Data: `supabase/phase-cf-character-asset-slots.sql` **APPLIED 13:05:56Z**
  (`character_assets.slot` + `nobg_url`, `characters.height_cm` + `turn` + `templates`); 01 = her face ★, 08 = her body ★, the other slots are
  extras under the slot's name, so every job and `src/lib/wan/**` are untouched. In production already: the six team characters' sets by slot
  with their no-background copies, templates and heights (Anna Lush 168, Aria / Katzu 166, Ember 165, Elena / Valentine 162), every old
  reference row deleted (rows only, no file). **Her turn = 60 REAL frames of her spin video, evenly spaced in time, cut out — never a mirrored
  or made in-between frame** (Daniel: "dont ever do that i confirmed the spin before without that" · "it doesnt have to exactly perfect"):
  all six have theirs since 16:55Z (Ember, Elena + Valentine with Elena's, Aria, Katzu r3, Anna Lush; `characters.turn`, data only). The map:
  `src/lib/characterSlots.ts`; the record: `docs/changes/2026-11-11-reference-slots-{sl1,ui1,ui2,ui3,ui4,ui7,int1}.md`, `docs/CHANGELOG.md`;
  the playbook for making a set: `docs/CHARACTER_REFERENCES.md` + `scripts/references/` (`import-sets.mts`, `import-turn.mts` are Fable-run).
  The spin scripts (`turn_real.py`, the prompts, the videos) are still in the untracked `opus5-changes/2026-11-10-references/spin/`. Spend on
  Daniel's private Atlas key: $31.40 of his $50 cap. NOT in this build (next slices): the Studio's pickers by slot (SL2), a no-background copy
  for pictures added in the app (SL3 — until then a new picture shows whole with its background), "Make her turn" in the app, re-making
  templates when a slot changes, a man's figures. Open: Valentine's old `avatar_url` shows again if her 01 is emptied.
- **BACKEND — 2026-11-09: EM4, the Members box invites by email (Daniel: "even if they dont have an account they should be able to just add
  email and they will recieve an email invitation to the team and in the email they will get a password" → "push").** Settings › Members ›
  Add to the team takes ANY email: a login that exists → the seat + "You're on <team>"; no login → the server makes it (a first password), seats
  it, points its profile at the team and sends ONE invitation ("<who> added you to <team>", the login + the first password); the first sign-in
  emails "Choose your password". EM3's "accounts are made internally" is over (`npm run login:make` stays for a login with no team).
  `docs/changes/2026-11-09-invite-by-email-em4.md`. **The team's owner seats = admin · daniel · adam** since 22:49Z (`15-daniel-adam-owners.sql`,
  ffbe7b7); members andrei · rhein · simon (simon added by hand 23:10Z). Cancelled: "Remove access" (plain Remove is enough). Found: an old dev
  server from 2026-11-05 still runs in this folder on port 3006 (PID 14758) — Next refuses a second one on 3005 until it is stopped.
  Before it: AU1 = 5e213ae (2026-11-08, the sign-in screens; `docs/changes/2026-11-08-auth-mono.md`; open: the phone glow reads as a round
  light — tighten on Daniel's word). Paused: Krea 2 (branch `krea2`, `opus5-changes/2026-11-06-krea2/PAUSED.md`); the Studio door brief awaits
  his seven answers.
- **In flight (Fable / BACKEND session):** **PHASE 3 essentially DONE 2026-10-31** (`docs/changes/2026-10-31-phase3.md`): the realstagram.ai
  registration moved to the Ascensus Lab account (~08:09Z), its zone active there (08:17Z), `storage.realstagram.ai` bound to the `ascensuslab`
  bucket (08:19Z), **the two old buckets deleted on Daniel's word (11:20Z)**, the old account's R2 + Images subscriptions ending 2026-11-27 — the
  old account holds nothing. The website's offline backup is in `/Volumes/SSD 1TB/Backups/ascensuslab/` (Daniel's external SSD; checksums verified; a README inside; the small files also in the SSD backup folder) (git bundle of all history + tags, the Realstagram
  source at c717f79, the design folders). LEFT, dated: **2026-11-13 (D+14)** — the old domain → 308 for everything (Adam's push must point at the
  new host first), `LEGACY_APP_HOSTS` dropped, `r2relay` + the migration tokens deleted. NEXT on Daniel's word: Adam's onboarding as an owner + the GitHub organisation (the goal: one storage — Adam's apps write trending media straight into the `ascensuslab` bucket).
  **RT1 — Trending goes live (2026-10-31 ~13:45Z; `docs/changes/2026-10-31-trending-live.md`):** the webhook rings a public Realtime Broadcast topic
  `trending:live` over HTTP when a trend's row is created or an item deleted (never the ≈ 36 000 daily updates of known rows); the open Trending
  feed re-reads within ~2 s (1.5 s debounce, 6 s cap), the 3-minute / focus poll as the fallback. No migration, no env, ≈ 600 rings/day against
  5 M included. Daniel's question answered: the store was already instant (push → row median 3.8 s); only the page waited. Deploy = the Action
  (a worker deploy too — `src/lib/trending/**` changed): run 41204437553 green 13:16Z, LIVE above.
  **SY1 — the mirror (pushed 2026-10-31 ~15:05Z; `docs/changes/2026-10-31-trending-mirror.md`):** Trend Hub's `GET /api/v1/sync` (an etag per object)
  drives an hourly worker task that refetches changed / missing trends, soft-deletes the unlisted (50 % guard), refreshes ≤ 10 dirty libraries a run
  (`library_etag`), stores all 217 account types (key uuid → text; +5 countries visible) and the 8 model briefs (no UI, parked); the webhook learns
  six events and skips unchanged etags; the 10-minute account-types task retired. Migration `phase-bv` APPLIED 15:28Z (Daniel's word, manual
  mode). First run 15:29Z timed out (their per-id endpoint ≈ 20 s a call) → SY1b (78ff00d): the paged list first. **Verified 16:21Z: live counts =
  Trend Hub's lists — 299 / 323 / 217 / 8 EQUAL**; 99 stale Telegram trends hidden; Account types shows 5 more countries. Hourly at :17.
  **One storage (2026-11-01):** the agency agent's brief (`docs/changes/2026-11-01-one-storage-brief.md`) reviewed — option B amended: Super
  Slurper has no destination prefix, so the agency's keys land 1:1 under `trends/` in `ascensuslab` (empty, no collision); URL rule
  `storage.ascensuslab.com/<agency key>`; the writer token is bucket-scoped (Daniel mints it); exclusions by key after the copy; the flip
  spread ≤ 10 k items/h; our slice OS1 = the poster rule + goldens. `docs/changes/2026-11-01-one-storage-review.md`. **Gate 0 PASSED
  ~11:25Z:** precheck success; the agency's `trends/` listed read-only = 396 916 objects / 449.77 GB (the brief's numbers + one day). **READY FOR THE
  COPY** — Daniel's go 2026-11-01 ~09:25Z ("go do it please"): a one-object test job completed and served from storage.ascensuslab.com, then the FULL
  Slurper job `d6e75e5e…` over `trends/` started 09:27Z, **completed 10:03Z: 398 328 objects / 450.7 GB transferred, 0 failed, 36 min; verified 10:15Z —
  329 of 330 folders equal in count + bytes (the one short folder = 40 files the agency imported meanwhile; the delta pass takes them).** **Dual write ON ~14:05Z** (the
  agency's writer, its own token; files imported at noon seen under `trends/` in our bucket at 13:10Z). **Delta pass DONE 14:51Z** (job `63e91863…`: 1 475
  transferred, 0 failed; verified 15:03Z — every folder equal or larger on our side, the two larger re-listed equal). **FLIPPED 2026-11-02 03:07Z** (the agency, in one go). **Step 8 checked 11-03 12:04Z:** 50/50 flipped items serve from our host with posters; **finding:**
  87 187 live library rows still carry the old Worker prefix (the mirror never rewrites an item whose etag is unchanged; the webhook burst did ≈ 55 %) → the
  backfill `supabase/one-storage-2026-11/01-media-url-flip-backfill.sql` **APPLIED 11-04 09:48Z** (Daniel: "apply"; 18 × 5 000-row updates): every live media
  URL on our host (194 809, 0 stale), 50/50 files + posters 200 — **one storage complete on our side**. **Step 9 DONE 11-04 ~09:50Z** (Daniel's word; the
  originals re-listed on the agency side first): 4 506 objects / 3.72 GB deleted by key, 0 left. Left: step 10 (our old `trending/…` copies, dated by Daniel).
  **Vercel team renamed** `ascensus-realstagram` → **Ascensus Lab / `ascensuslab`** 11-04 (Daniel's word; the Action uses the team id — unaffected).
  **LT1 — Saved and History open fast; "Trending Hub" (2026-11-04 12:01Z; `docs/changes/2026-11-04-load-time-lt1.md`; Daniel: "go"):** measured
  on production — Saved's one call 1.9–4.1 s / 2.4 MB (1 000 full items, 16 sequential reads), History's runs list 1.0 s / 1 MB (`items`, only
  its count read), History's run lookup 3.2 s cold (the planner ignored the partial expression index under RLS — no stats). Done: a FULL expression
  index `generations_wf_run_id_full_idx` (≈ 10:55Z; 28–44 ms, no code) · Saved in pages of 60 with lean media, parallel reads, more on scroll ·
  the runs list on the computed field `item_count` (phase-bx, APPLIED ≈ 11:40Z; 22 KB) · the strip, the phone strip, ⌘K, the Trending header and
  the lightbox say "Trending Hub" (routes, ids, the Studio's source keys unchanged). tsc 0 · lint 0 · saved 203 · history 92 · search 69 · shell 114 ·
  trending:ui 276 · media:ui 73 · hub 104 · mcp 127 · wan 7/7 · build clean · walk 12/12.
  **WL1 — the product says "Wan 3.0 Prime" (2026-11-04 13:06Z; `docs/changes/2026-11-04-wan-prime-label-wl1.md`; Daniel: "do wan label for now"):** the Video
  workflow has run on `alibaba/wan-3.0-prime/reference-to-video` since 10-07; the words in the Studio, the feed, History, the trending panel, the key
  panel, the built-in's name / step title and the MCP descriptions now say so (47 lines in 23 files, 13 goldens repinned, `src/lib/wan/**` untouched,
  92 tools). Old runs keep their snapshot name "Video · Wan 3.0" in History. A Prime / Standard choice (Standard a third cheaper) = a later slice
  with the features session. tsc 0 · lint 0 · every golden green · build clean · walk 6/7 (the one miss = the old snapshots, as decided).
  **LB1 — the Library tab (2026-11-04 14:05Z; `docs/changes/2026-11-04-library-tab-lb1.md`; Daniel: "we need library for clothing / background / misc
  items … a shared thing where we store whatever references we need" → "go"):** the wardrobe is a page at `/library` with a ninth strip tab after Saved
  (the phone: a Media tab root since NV1 2026-11-05 — until then the account menu's first row + a pushed screen); the pick window refactored into one reusable
  body (byte-identical renders but the three folder words); the kinds read **Clothing · Backgrounds · Misc** (display only); a picture's detail (name,
  folder, the derived line, the labels as rows, tags, Open original, Rename / Move / Remove) and **Default for…** (a character's ★ default outfit, the
  ★ chip on the tile); the search matches the name, the tags and the line (Daniel's 10-03 rule). No migration. `docs/LIBRARY.md`. tsc 0 · lint 0 ·
  library:ui 68 · shell 118 · models:page 321 · search 69 · wan 7/7 · build clean · walk 17/17. NEXT: the per-character wardrobe (a design round).
  **TM1 — the team account (2026-11-04 ~17:20Z; `docs/changes/2026-11-04-team-accounts-tm1.md`; the plan `2026-11-04-team-plan.md`; Daniel: "lets do
  the saved characters first with team members"):** members with their own logins made by the owner (`create_member`); the account = the owner's user
  id — nothing moved, every row's `user_id` stays the account; the 22 select-own read policies read through `acting_account_id()`;
  `requireActiveUser()` answers the account + the actor; eight actor columns stamped from now on; "Saved by X" only when an item is opened and only
  in team mode; members capped per UTC day ($25 default, 402 in words), keys owner-only (403; the MCP refuses); the Members box on Costs (owner
  only). **`phase-by` APPLIED 16:57Z** (Daniel: "run it", manual mode; the 01:18Z backup; verified; a second run a no-op). `docs/TEAM.md`. tsc 0 ·
  lint 0 · team 103 · keys 108 · mcp 127 · hardening 77 · shell 120 · workflows:routes 301 · wan 7/7 · build clean · walk 20/20 (two seats on
  production, 0 console errors; the walk removes its test member). NEXT: **TM2** — the content lifecycle (Saved → Generated → Done, by X) and the
  Feed as the approval queue (to_approve · done · not_content): Daniel's five answers + the queue's confirmation pending (defaults in the plan);
  then **TM3** (who did it on runs / marks / uploads, Costs by person, the Keys box for members). **Daniel, 2026-11-04 evening
  (testing TM1): "like exactly how Atlas does teams … one account is admin, but then other users will have their own logins …
  remove the @clients … just do daniel, adam, then also add andrei and rhein … so we will have 4 accounts".** → **TM1b** (before
  TM2): the `admin` account IS the team; the logins become `<name>@ascensuslab.com` (the client domain env + the stored e-mails
  rewritten in the same minutes — `supabase/team-2026-11/01-login-domain.sql` + `02-create-client-default.sql`, written, NOT
  applied); `daniel` attached as an owner seat by SQL; adam, andrei, rhein added by Daniel in Costs › Members (the box's words:
  a login at @ascensuslab.com, not a username); the junk `$wan_user` login removed (`03-leftover-logins.sql`). Daniel, 21:3xZ: "push apply, go" (the defaults stand: `daniel`'s content moved in · adam owner, andrei and rhein members at $25 · only `$wan_user` deleted)
  → **DONE 21:54Z** (`docs/changes/2026-11-04-team-logins-tm1b.md`): the env set 21:46Z, 5611c03 live 21:51Z, the four SQL files applied
  21:51–21:53Z (03 and 04 each refused once or twice and were fixed — the profile's self-reference, the agency-name clash on "aria", the NOT NULL
  cap); daniel is an owner seat of the team, his content moved in (the team now has two Arias and two Elena/Valentines — his old copies;
  Daniel decides). **Found at the end: a second owner is not yet an owner to the routes / the UI** — `/api/account/members` answers the daniel
  seat 403 and the Members box hides (TM1 tests "owner" as actor = account, not the members row's role) → **TM1c** (the role from the members row everywhere — `apiRoute`, the MCP token,
  the members route, Costs) — **LIVE 22:01Z as 23b5300**: the daniel seat answers the members route 200 as an owner. **TM1d (22:1xZ, Daniel: "i still see the add a member
  thing, that shouldnt be a thing, why is there a password too? adding members shoudl only be possible internally for now")**: the Add form
  and the password gone from the box, POST → 403 in words; the three seats made internally (adam owner, andrei · rhein members at $25) with
  passwords generated in Postgres → `opus5-changes/2026-11-04-team-logins/SEATS.txt` (600; Daniel hands them over, then deletes the file).
  The team: admin · Daniel · Adam owners, Andrei · Rhein members. NEXT for Daniel: hand over the three passwords.
  **TM1e (Daniel, late: "we need personal/team is seperate thing … a team is like a new account and then other people can join" → "admin
  account has all this content, but then on team account it should be fresh … ONLY TRENDING HUB is still there")** — IN FLIGHT
  (`docs/changes/2026-11-04-team-switch-tm1e.md`): the team = its own EMPTY account (`05-the-team-account.sql` **APPLIED 22:45Z** on Daniel's "apply"), the four seats move onto it, `admin` is Daniel's own again (the two duplicate characters are then his
  personal matter); the switch slice built: the seed's workspaces, `POST /api/account/switch`, the menu rows ("Daniel · personal" / "Ascensus Lab · team"),
  the Members box only in a team, a team's self row not a person; walk 13/13 on production data (daniel, both sides) — pushed 23:15Z (11-04), see the LIVE line. Daniel asked for the Atlas Cloud / RunPod docs check: Atlas = personal + separate team accounts with their own balance, roles on
  invite links, a dropdown switcher (ours now); RunPod = convert-personal-into-team (TM1b's wrong half).
  **TM1f (23:27Z, "how do i see my team on admin?")**: a person may sit on MANY accounts (`06-seats-on-many-accounts.sql` APPLIED — unique
  (account_id, member_user_id); `create_member` follows); the `admin` login is an owner seat of the team too (verified live: personal → the team → back). **`admin` and `daniel`
  are two separate accounts and two separate seats** (Daniel, 11-05: "admin and daniel are seperate accounts"; the admin seat first read
  "Daniel (admin)" — corrected to "admin"). NEXT for Daniel: the agency's keys inside the team; the duplicate characters in `admin` (his call).
  **EM1 — emails (Daniel, late 11-04: "lets do resend then … i wanna try resend" → "yes it works, please make the emails look nicer in theme")** —
  IN FLIGHT (`docs/changes/2026-11-05-emails-em1.md`): Fable's config DONE 23:4x–23:58Z (ascensuslab.com verified in Resend, the DNS, a fresh
  sending key into Supabase SMTP, the sender "Ascensus Lab" <noreply@ascensuslab.com>, five branded templates; a branded test link delivered to Daniel's
  gmail 00:06Z — a template change takes ~8 min to reach the auth service); the slice BUILT and walked 19/19 (Invite by email in the Members box inside a team, /welcome, Forgot password + /reset, U7's stub gone,
  removing a seat keeps the login); the templates on the token-hash callback (any device); `07-real-emails.sql` APPLIED 00:34Z — adam · andrei · rhein's
  invented logins gone, the July gmail login folded into `daniel`, Daniel signs in as daniel.bartolic@gmail.com; Email Routing enabled (Daniel's two
  clicks: the destination address + the admin@ → gmail rule). Pushed ~00:5xZ, see the LIVE line. NEXT for Daniel: invite adam, andrei, rhein by their
  real emails from inside the team; the Email Routing clicks; the agency's keys inside the team. NEXT for Daniel: Costs › Members as `admin` → add adam, andrei, rhein.
  **LB2 — references land in the Library, "Used in", the themed scrollbars (2026-11-04 21:4xZ; `docs/changes/2026-11-04-library-references-lb2.md`;
  Daniel, testing LB1: "add a random picture to the reference on anything. That should actually go to the library … you can go to the video
  that this thing was used in … the scroll on the left tab looks like the default browser thing").** Every picture added as an input anywhere
  is filed into Misc / references at upload (one hook in `uploadFile`; the file never moves; any size or format; the same picture = one row);
  `createRun` records the Library pictures a run's inputs use (`wardrobe_uses`, **phase-bz — APPLIED 21:40Z**);
  the picture's detail lists "Used in" → `/history/<run>`; the browser-drawn scrollbars gone everywhere (Chrome ≥ 121 ignores the hairline
  bar on an element with `scrollbar-width`). Gates: tsc 0 · lint 0 · wardrobe:uses 47 · library:ui 76 · workflows 333 · routes 301 · team 103 ·
  wan 7/7 · 92 tools · build clean · walk 12/12 (a real upload through the Image mode's picker). NEXT: Daniel's next run fills a "Used in" row (Fable checks the DB). Also parked by Daniel the same evening: **"adding krea2 back"** — the Krea2 image
  pipeline archived 2026-09-26 (`archive/image-pipeline/`, RunPod ComfyUI image-to-image). Daniel: "dont start on adding krea2 back
  that is a more difficult process so we will need to plan it out, it is similar to qwen but krea2 require[s] [a] lora so its not
  available for all its very specific" → NOT started; a plan first (a RunPod worker like the Qwen swap, per-character LoRAs).
  Still owed in writing by the agency: the token's scope; the revoke-cascade answer (TH2).
  **Vercel paused the team 2026-11-03 20:05Z** (`softBlock FAIR_USE_LIMITS_EXCEEDED`, overage `fluidCpuDuration` — Hobby's 4 CPU-hours/month,
  blown by the flip's ≈ 130 k webhook events in one night): every host answered 402 `DEPLOYMENT_DISABLED` for ~13 h. **Daniel upgraded the team to
  Pro 11-04 ~09:33Z** → the block gone at once, /login 200 (the TH2 etag), prod-api-session-check 7/7, the legacy host 308, the tick never failed
  (pg_cron queued its requests), no generation or run was in flight, the hourly mirror (Trigger.dev, unaffected) brought 144 new items meanwhile;
  the agency's webhook pushes during the pause were lost (each sent once) — the mirror heals by etag. Next: Spend Management on Pro (Daniel's click).
  **OS1 pushed ~10:45Z** (`docs/changes/2026-11-01-one-storage-os1.md`): a pass-through video on our host records the agency's own-host poster instead of
  making a still (`storeCopy.ts posterForStored`); the Worker host stays as the transition's display fallback; `trending:store` 189 → 208; TRENDING.md
  "One storage (OS1)"; AGENT_ONBOARDING §4 rewritten (the agency's keys 1:1, the token, the no-delete rule, the back-catalogue done). Deploy = the Action.
  **VO1 — the agency's model voices on the Characters page (2026-11-01 ~11:50Z; `docs/changes/2026-11-01-agency-voices-vo1.md`):** Adam's CRM serves its
  cloned model voices (`GET /api/v1/voices`, 3 today: Anna, Elena, Valentine); a character linked to an agency name shows one tile per voice with the
  sample's player under "Voice from the agency…", the cards say "Voice" / "Voice · 2"; the listing cached an hour per instance, the bearer server-side,
  nothing fetched by the server. VO2 (Seedance "Her voice" into `@Audio 1`, "Say this…" → `/speak`, an MCP tool) parked for the Seedance templates round.
  tsc 0 · lint 0 · characters:ui 91/91 · wan 7/7 · build clean · walk 16/16 (1440 light + dark, 390; 0 console errors).
  **TH2 — Trend Hub both ways (2026-11-01 15:24Z, LIVE 15:30Z; `docs/changes/2026-11-01-trend-hub-two-way-th2.md`; Daniel: "go"):** a person connects their
  agency CRM account once on Costs ("Trend Hub" box under the Claude connector — OAuth 2.1 + PKCE, public client `ascensuslab`, scope `trends`, the
  fixed callback `/api/agency/oauth/callback`); the tokens live in `agency_connections` (phase-bw, APPLIED ~15:09Z), encrypted with the key secret
  (the cipher moved to `src/lib/secretBox.ts`), refreshed with rotation behind a lease + compare-and-set; ONE allow-listed route `POST /api/trending/hub`
  carries any contract call to Trend Hub as the person; the lightbox's Retire / Unretire and Done-for-a-character go as the person when connected
  (`mark/route.ts` → `hub.ts markTrend`), else exactly as before. The change comes back by the mirror. Only Adam and the Managers can connect (the CRM's
  switch; Daniel's CRM account is a Specialist). New edit surfaces (add by link, tags, assign, notes, account types, briefs) = **TH3**, with the features
  session, on top of the route. Open for Adam: does revoke cascade per person + client (a re-connect revokes nothing until answered). tsc 0 · lint 0 ·
  hub 104/104 · hardening 74/74 · keys 108/108 · trending:ui 275/275 · wan 7/7 · build clean · walk 15/15 (Costs 1440 light + dark, 390). Pushed dfa36e5.
- **Features session — 2026-11-06: LB5 + WD1 committed 968f335 (Daniel's "commit", 11:09:30Z) and LIVE 11:13Z (run 42208125779 green — Vercel + the worker; check 7/7); the four SQL files APPLIED 10:44Z.** **LB6** (Daniel after seeing it: no Add to… on the desktop, the default-outfit function out of the UI, Trending-style Select mode — Manage retires) committed 1c8cae8 (Daniel's "commit", 12:16:26Z) and LIVE 12:18Z (run 42216402870 green — Vercel; check 7/7); `docs/CHANGELOG.md`'s LB6 entry, `docs/changes/2026-11-06-library-cuts-lb6.md`. **LB6b** (Daniel: the drag should show the multiple items held) — the stacked drag ghost with the count badge: committed 5efbbb2 (Daniel's "commit", 13:09:07Z) and LIVE 13:11Z (run 42223179066 green — Vercel; check 7/7). LB5 = the Library flat (Characters → Raw · Clean · style folders; Pictures with the kind chips; her page Clean only; phase-cc + `12-library-flat.sql`), WD1 = who did it (By / Added by rows on the opened item in team mode; `account_events` from the session gate + the MCP dispatcher — phase-ce; Settings › Activity for every member; phase-cd). `docs/CHANGELOG.md`'s 2026-11-06 entry has the whole of it; the logs `docs/changes/2026-11-06-{library-flat-lb5,who-did-it-wd1}.md`. Daniel's call: the ≈ 200 links of 11-05 sit in Raw (say "clean" to flip them).
- **Features session — 2026-11-05: SR7 committed (Daniel: "commit", given in BACKEND; BACKEND committed and pushed it, the features
  session's gates + BACKEND's build).** Bigger media: the bulk's rows 168 × 299 clips and 76 × 101 tiles (about two rows at 1440 × 900);
  the Video stage's clip fills the stage's height (412 × 732 at 1440 × 900; the pair 300 × 533 there, more on a wider window; `data-below`
  keeps the running line / the actions in view); the phone unchanged; CSS + one data attribute. Open for Daniel: the clip's right edge
  12 px from the floating sound tool at 1440 × 900. `docs/changes/2026-11-05-wan-bulk-round-12.md` § SR7.
- **Features session — 2026-11-05: SR5 + SR6 committed (Daniel: "commit").** Wan 3.0 Prime bulk, round 12 (the designer's 2026-11-01 handoff: the
  left pane = her pictures + the note + the settings only; tall rows with her version beside the original; `+ Outfit` / `+ Picture` per reel;
  `Pictures changed`; Back and ‹ › in the mode row; no engine change) + the Studio says less (no `Her page`, no names under tiles, no explainers,
  short price lines — Daniel's rule for every UI slice from now on). `docs/changes/2026-11-05-wan-bulk-round-12.md`. Open for Daniel: a stale
  reel's own screen (no `Pictures changed` line there), the first-use lines left in place, one real bulk on his key (none has ever run).
- **In flight (Fable / features session `ascensus-02`): the Studio redesign (round 11).** Daniel 2026-10-31: "Studio needs to be completely
  redesigned" → the designer brief + folder `design/2026-10-31-saturday-studio-brief/` (untracked) → the designer's round 11 handoff landed the
  same evening (`handoff/studio-round-11/`, the spec) → the code program `opus5-changes/2026-10-31-studio-round-11/BRIEF.md` (untracked), four
  slices: **SR1** door · routes `/studio/{wan,seedance,image,carousel}` (legacy `?mode=` redirected) · strip (Workflows last) · mode row;
  **SR2** Wan's inputs (her pictures = one grid of ticks, the one-row outfit, the numbering, RULE-actions); **SR3** Trending/Saved set bars per the
  rule + the panel (replaces the Copy sheet for a set; no Queue); **SR4** Wan bulk (a table; one `builtin:video` batch with a prompt per item).
  **Wave 1 (SR1 + SR2) gated 2026-10-31 evening, awaiting Daniel's commit word:** tsc 0 · lint 0 · studio:ui 314/314 · wan 7/7 · shell 114 ·
  models 164 · models:page 321 · history 90 · feed 286 · media 73 · trending:ui 255 · trending:copy 94 · saved 189 · build clean · walk 60/61 at
  1440 light + dark and 390 (the one miss = a dev-only React warning on `/studio/<bad>`'s 404 — the same on `/history/<bad>`, app-wide, logged).
  **Wave 2 (SR3 + SR4) gated the same night, awaiting Daniel's commit word:** the rule-based set bars + the panel on Trending / Saved / the library (Queue for a set retired), Wan 3.0 bulk (one batch, a prompt per reel); studio:ui 342 · trending:ui 275 · build clean · walks green — **LIVE = 2391ea4** (20:07Z). **SR1b** (the door's tiles as Characters cards, five-column grid — Daniel: "keep it consistent, commit") LIVE = f14fdfb; + the model marks on the Wan / Seedance cards (Daniel's pick B) after it. `docs/changes/2026-10-31-studio-round-11.md`. PC1 (the model cards) LIVE = 3f375c4 + 9033b63 (`docs/changes/2026-10-31-playground-cards.md`).
  **Seedance 2.5 templates** (Daniel: "we need to design the Seedance templates first"): the designer brief is being written in the same folder
  (`seedance-templates/`); the engine gaps are known (no draft switch, no draft_id stored, no fetch step) — memory `seedance-template-pipeline-2026-10-31`.
  Parked for Daniel: Workflows on the phone tab bar; hiding the empty account-type placeholders (BACKEND's reader rule); a UI for the 8 model briefs.
- **Two orchestrator sessions in this folder since 2026-10-31** (Daniel): **BACKEND** (this one: infrastructure, the switch, migrations,
  accounts, the Action, Adam's onboarding) and **new features** (`ascensus-02`: product slices). Both follow `docs/WORKING_TOGETHER.md`; each
  keeps its own In-flight line here; BACKEND holds port 3005, features 3006; one `next build` at a time (they message each other first);
  every migration goes through BACKEND.
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-12, AU1212:** tests + docs only — the sync gate PG1 and eight stale goldens repinned (`docs/changes/2026-12-12-audit-goldens-au1212.md`); TB2 fixed by TB3 (the Normal badge on the stats' glass, `docs/changes/2026-12-12-tb3-normal-badge.md`).
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-12, DN3:** every Library delete asks first (models named, raw / clean partner check boxes), and Delete is back in a model's folder bars (`docs/changes/2026-12-12-dn3-delete-confirm.md`).
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-12, ST2:** the Studio's Trending panel draws the Trending Hub's card (multiplier badge, stacked numbers on the media) on every view (`docs/changes/2026-12-12-studio-trending-card-st2.md`).
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-12, DN2:** the selection bar's « Remove from <model> (n) » as a worded button with her photo in her folder (was a trash icon; `LibrarySelect.tsx`; `docs/changes/2026-12-12-dn2-remove-from-in-bar.md`).
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-12, DN1:** Library Done ⇔ an outfit extracted — uploads into Done land in Raw, deleting a raw's last outfit sends it back to Raw (Trash put-back / Undo → Done again; `src/lib/wardrobeDoneSync.ts`, `npm run done-sync:golden`); data repaired (19 links, `scripts/done-sync-repair.mts`); no migration (`docs/changes/2026-12-12-dn1-done-needs-outfit.md`).
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-07, OC1 + OC2:** Library « Clean outfits » decides per photo — the reader (Qwen3.8 Flash) picks « Outfit · Front » / « Outfit · Front + back » and spots micro bottoms; OC2 (`outfit-clean` v2): a micro bottom goes to GPT Image 2.6 first, anything else to Seedream 5.5 Edit, the Qwen check, one retry on the same engine, no length check any more; two tries that both fail the check keep the one with fewer issues, saved and marked « To check »; only no picture at all stays in Raw with the reason. Each photo is one run of the system workflow `outfit-clean` (Trigger worker); the panel has no engine picker / Quality row; no migration (`docs/changes/2026-12-07-oc1-outfit-auto.md`, OC1 and OC2 sections). OC1 ran once for real (10 photos: 6 saved, 4 refused, 3 wrongly); OC2 not yet seen on a real run.
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-07, RD4 + RD5:** Library, managing outfits at scale — model lists as a photo stack with the full list on hover and searchable menus (RD4); a right-click menu on pictures, « Remove from » per model and « Delete » in All outfits, all through the existing Trash with Undo (RD5a); the raw ↔ clean pair in the detail and a click on the picture → the site Lightbox (RD5b/c); an unassigned raw already cleaned is Done and is skipped by the clean batch; no migration (`docs/changes/2026-12-07-rd4-model-lists.md`, `…-rd5a-context-menu.md`, `…-rd5b-pair-and-lightbox.md`). Touches the shared `lightbox/` (optional `LbItem.compareLabel` / `compareSides`, defaults unchanged), `ui/AnchoredPop.tsx`, `ui/HoverTips.tsx`, `ui/feedback.tsx` (optional toast `link`). Known: `library-ui-golden` 147/162 and `feed-ui` 325/326 were already red before this push.
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-07, RD2:** Library « Clean outfits » — a batch of Raw photos cleaned by the OUTFIT EXTRACT template on the server and saved to Clean automatically (Raw → Done), 2K by default; no migration (`docs/changes/2026-12-07-rd2-clean-batch.md`). The auto-save also runs from the minute tick (`saveDueCleanRuns`).
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-06, RD1:** Library Raw › Done + All outfits (Assign to several models, raw ↔ outfit link without limit) LIVE with this push (`docs/changes/2026-12-06-rd1-raw-done.md`). `supabase/phase-rd1l-wardrobe-made-from.sql` is APPLIED (found applied and backfilled 2026-12-07 by OP7, `docs/changes/2026-12-07-op7-c1-sql-records.md`; the backfill's dry run: 0 to fill) — nothing waits on it. Before it 2026-12-05 LE (the lightbox's Edit, `docs/changes/2026-12-05-lightbox-editors-le1.md`).
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-05, RV1c:** Her voice in the Video Studio (`src/components/studio/play/herVoice/`, `src/lib/voice/herVoice.ts`, `npm run voice:her-golden`), behind the RV gate like RV1 — pushed 2026-12-05 on Adam's word ("have it implemented, we tune later"). Lip-sync pass (VEED default / Sync v3) keeps her real voice; Audio reference is an imitation by the model (measured). Open: the pass auto-starting after a try settles is unverified live (needs the RV env in production — now through the deploy Action from repository secrets, see RV1); Sync v3 never run; Adam's note — the place ambience does not always fit the scene. `docs/changes/2026-12-05-her-voice-rv1c.md`.
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-05, RV1:** RealVoice in Lab (the agency's voice engine vendored in `src/lib/voice-engine/`, Lab's ports in `src/lib/voice/`, `/api/voice/{say,history,file,places}`, the Character page's « Make her say » with the Orb Kit in `src/components/voice/`) — pushed with this line, behind `RV_PREVIEW_EMAILS` (unset in production = nothing visible, routes 404). **The four values** (`ELEVENLABS_API_KEY`, `CLAUDE_GATEWAY_URL`, `CLAUDE_GATEWAY_TOKEN`, `RV_PREVIEW_EMAILS`) now reach production through the deploy Action as runtime env, from repository secrets of the same names that Adam stores (still gated by `RV_PREVIEW_EMAILS`; `docs/changes/2026-12-05-voice-env-through-action.md`); setting them in the Vercel project remains the cleaner home (Fable / Daniel — then delete the flags). No migration. Next: RV1c « Use her voice » in the Video Studio. `docs/changes/2026-12-05-realvoice-rv1.md`.
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-05, LV1:** a followed profile's reels get the Trending grid's ↗ / ↘ multiplier — computed in `stored.ts` `library()` with the CRM's library rule (`src/lib/trending/libraryViral.ts`: views ÷ median of the 12 reels posted just before, ≥ 24 h, ≥ 4, else the current baseline); the tile code unchanged. `docs/changes/2026-12-05-lv1-library-multiplier.md`; no migration.
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-05, TO1:** Trending order = the WHOLE list ordered server-side (`src/lib/trending/order.ts`, offset cursor; libraries + the feed), library multipliers over the whole history, collab reels shared by two profiles listed via `trending_profiles.raw.lab_shared_items` (+ `npm run trending:shared-backfill`), the grid never re-sorts what is on screen, the ↗ / ↘ badge tier on hover (HoverTips). `docs/changes/2026-12-05-to1-trending-order.md`; no migration.
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-05, TO1b:** the full re-read of every followed profile's library (`npm run trending:library-reread [-- --apply] [--handle h] [--concurrency n]`, the walk's own code) so the library rows without stats take the CRM's current version — DONE 2026-12-05: 131 112 → 22 (CRM no longer lists those), likes = 3 rows 6 951 → 680 (the CRM itself still sends 3); hidden likes: a measured version (a count sent) with `likes: null` now clears the held fake « 3 » (`store.ts mergeStats`). `docs/changes/2026-12-05-to1b-library-reread.md`; no migration.
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-05, KP1:** keep vanished content — the mirror / walk / library refresh no longer hide what the CRM stops listing (counted; `seen_at` = last sighting); `planItem` merges (media [] keeps media, null stats keep numbers, raw never blanked); only `item.deleted` / `profile.deleted` hide. One-off `npm run trending:unhide-kp1` (1 library item restored; then, on Adam's word, `--all`: the 2 pre-cap trends + the 3 CRM-removed profiles with their 1,357 library items restored too — 0 left hidden; a profile the CRM does not follow keeps its highlights from the table). `docs/changes/2026-12-05-kp1-keep-vanished-content.md`; no migration.
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-05, TB4:** Trending is the default Sort (`DEFAULT_SORT`) in the feed and a library, desk and phone — never written in the URL; Newest is `?sort=newest`; Highlights (no Sort) stay Newest; the phone's badge counts any Sort but Trending. `docs/changes/2026-12-05-trending-underperforming.md`; no migration.
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-05, TB3:** the Sort = Newest · Trending · Most views · Most likes (Underperforming and Best engagement removed; an old `?sort=underperforming|engagement` reads as Trending). Trending ranks by `trendingScore(m, e, E)` = m × clamp(√(e ÷ E), 0.7, 1.3) — m the raw `stats.viral_multiplier`, e the reel's engagement ratio, E the sorted list's median; e or E missing → m. The badge keeps m and TB2's tier colours; its tooltip = the tier's short label (`VIRAL_TIER_TIP`); the Trending hint « Hottest reels first ». `docs/changes/2026-12-05-trending-underperforming.md`; no migration.
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-05, TB2:** the ↗ / ↘ multiplier badge is coloured by six tiers read on the RAW `stats.viral_multiplier` (`viralTier`): ≥ 10 Viral, ≥ 3 Trending, ≥ 1.5 Good (forest green, more opaque the higher), ≥ 0.7 Normal (the stats' dark glass), ≥ 0.3 Weak, below Poor (bordeaux, more opaque the lower); text and arrow white, the tier's name first in the tooltip; TU1's red tint on ↘ replaced; TB1's size and the stack's order kept. `docs/changes/2026-12-05-trending-underperforming.md`; no migration.
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-05, TU1:** underperforming reels are visible — the ↗ badge reads « ↘ 0.4x » on a red tint (`--m-red`) when `stats.viral_multiplier` < 1 (mix and `?tile=ofm`), and the Sort gains « Underperforming » after Trending (lowest multiplier first, none last, with the Posted window, `?sort=underperforming`). `docs/changes/2026-12-05-trending-underperforming.md`; no migration.
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-05, MX1 + MX1b:** the mix Trending tile (EN1's tile, OF1's stacked numbers and ↗ on the media) is the DEFAULT on Trending, a profile's Reels / Posts and Saved — validated by Adam 2026-12-05 (`?tile=ofm` kept as a preview, `?tile=mix` a no-op alias, the Studio's right side keeps EN1's); OG1's ✦ use badge no longer covers the numbers (mix: under the column; ofm: under the icons top-right). `docs/changes/2026-12-05-trending-mix-tile-preview.md`; no migration.
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-05, OF1:** the OFM-style Trending tile as a preview behind `?tile=ofm` (Trending, libraries, Saved; nothing changes without it), a Trending sort (`stats.viral_multiplier`, views-per-hour fallback) and a Posted window — pushed with this line; Adam decides after the preview. Needs the CRM to send `stats.viral_multiplier` / `author_median_views` / `sound`. `docs/changes/2026-12-05-trending-ofm-tile-preview.md`; no migration.
- **In flight (agency agent, owner `adammgmtt`) — 2026-12-05, EN1:** engagement in the Trending Hub (tile line, lightbox rows, Sort) from the CRM's `stats` (in `raw`, no migration) — pushed with this line; live at Daniel's next push (Vercel refuses Adam-authored commits). Needs the CRM to change an item's etag when its stats change. `docs/changes/2026-12-05-trending-engagement.md`.
- **In flight (agency agent, owner `adammgmtt`) — 2026-11-29, SL1:** Studio layout A4 (Image + Video Studio): numbered steps, Character menu, "Add pictures" tabs, true-ratio try + side panel with "Use again". Claims `components/studio/play/{StudioPlay,CharacterMenu,PickSheet}.tsx` + `play.css`. Committed locally, NOT pushed (Adam reviews first). `docs/changes/2026-11-29-studio-a4-layout.md`; no migration.
- **In flight (agency agent, owner `adammgmtt`) — 2026-11-29, PG1:** the Playground by family, views A / B (the switch kept in `localStorage` `rs.playground.catalog`), model dates (`src/lib/models/added.json`, "New" < 14 days). Claims `components/playground/{Catalog.tsx,catalogView.ts,playground.css}` + `lib/models/families.ts`. Committed locally, NOT pushed (Adam reviews first). `docs/changes/2026-11-29-playground-families.md`; no migration.
- **In flight (agency agent, owner `adammgmtt`) — 2026-11-29:** TE1 prompt templates by engine in Video Studio ("For <Engine>" first, "Other engines" collapsed; `values.engines`, no migration; Adam's "Elena video swap WAN 3.0" tagged Wan) — pushed with this line; `docs/changes/2026-11-29-templates-by-engine.md`. VP1 / VP1b Video Studio engine picker pushed (f114321, ad5c145); `docs/changes/2026-11-29-video-model-picker.md`; no migration. **2026-11-28:** HA1 Trend Hub auto-link (`prompt=none` + `login_hint`, cookie `rs_hub_auto`) pushed to main (18ecd5e + 568d5f2; tsc 0 · lint 0 errors · hub 134/134 · wan 7/7 · build clean) but **NOT LIVE**: the Action's Vercel step refused it at 04:12Z ("The commit author doesn't have access to this team" — the author is `adam.mgmt.pro@gmail.com`, not a member of the Vercel team). It goes live with Daniel's next push to main (the deploy builds the whole of main). The CRM side is already live. `docs/changes/2026-11-28-hub-auto-link.md`; nothing for Daniel to apply. **Earlier, 2026-10-31 ~15:10Z:** onboarded (org Owner; this clone + `.env.local` in place, never
  committed). **Deliverable 1 DONE:** `docs/changes/2026-10-31-agency-inventory.md` (no SQL DB on the agency side — JSON documents in the R2
  bucket `ascensus-storage`; `trends/` ≈ 443 GB / 389 k objects; pipeline, URLs, what deletes, the webhook sender). **Deliverable 2 DONE:** the
  push goes to `www.ascensuslab.com` (ping 200 ignored, wrong bearer 401). **Deliverable 3 DONE:** Adam is in the Ascensus Lab Cloudflare
  account (checked 2026-11-01). **Sync contract v2 LIVE on the agency CRM (43d74d6 + c1ccdb4):** `library_etag` per profile in `/api/v1/sync`, `GET
  /api/v1/sync/profiles/{id}`, `item.*` only on an etag change with the etag in every payload, `status` / `model` filters on the library
  routes — `docs/changes/2026-10-31-agency-sync-v2.md`. **2026-11-01: Trend Hub BOTH WAYS** (Adam) — the per-person OAuth on the agency CRM is live (315b05f), your side to build:
  `docs/changes/2026-11-01-trend-hub-two-way.md`. **2026-11-01: the one-storage BRIEF is up for Fable's review** —
  `docs/changes/2026-11-01-one-storage-brief.md` (option B recommended: agency keys under `agency/`, Super Slurper 1:1); nothing runs before your answer and both owners' word. The GitHub org history: `docs/changes/2026-10-31-github-org.md`. **Model voices for Ascensus Lab (agency CRM 407bc72, 2026-11-01):** `GET /api/v1/voices` (one row per voice — a model can have several, each with a `note` on when to use it — and a stable clean `sample_url` on the agency storage) and `POST /api/v1/voices/speak` (the model's voice says a text; marketing-only filter; the agency's ElevenLabs credits) — `docs/changes/2026-11-02-agency-voices.md`; suggested Characters / Seedance use on the Lab side is Fable's call. **One storage, step 3 answered (2026-11-01, `2026-11-01-one-storage-review.md` § Step 3):** keys 1:1 under `trends/` acked; Others To Track → 4a (removed by key at step 9, the writer skips `track` profiles from now on); the writer never deletes in `ascensuslab`. Dual write = the agency storage Worker (one write path), on within the hour of Daniel's `agency-writer` token. **One storage step 5 ON (2026-11-01 ~12:12Z):** the agency storage Worker mirrors every new `trends/` object into `ascensuslab` (track profiles excluded, PUT only; verified live). Step 6 (delta pass) is Fable's; then the agency flips URLs (step 7). **One storage step 7 CODED, OFF (2026-11-01 ~12:26Z, agency CRM `f6f2354`):** the URL flip is live but not started (`startedAt: null`) — rewrite at the exit only (API v1, webhook, mirror diff), `trends/media` first, then ≤ 10 profiles / ≤ 10 000 items an hour, each flipped item's etag changes once, a flipped profile's `library_etag` changes; starts after Fable's step 6 and Adam's go, start time and progress in § Step 7. **Dual write OFF 12:18Z → 12:40Z, back ON** (the secrets had been overwritten with empty values; re-entered 12:40Z, verified live) — **step 6 DONE by the agency agent 14:53Z** (2 841 objects replayed through the Worker, verified by HEAD, § Step 6; Others To Track are three: + `instagram_eleashainey`); **the flip (step 7) is DONE 2026-11-02 03:07Z** (started 22:33Z on Adam's go; finished in one go on Adam's decision): `trends/media` + 326 profiles, 129 928 items, every exported URL now `storage.ascensuslab.com`, verified through the v1 API. Next: step 8 (Fable's live check), step 9 (the three Others To Track folders removed by key with both owners' word).
- **Thumbnails fixed 2026-10-31 ~07:40Z:** Daniel bought the Images + Stream Starter Bundle ($5 / month, the old account's product) on the
  Ascensus Lab account → new thumbnail variants answer 200 again (five never-requested widths checked; `phase3-landing.py check` green on both
  hosts). The free 5,000-transformations quota had been exhausted (429 / 9422 → the app loaded originals): the real cause of the 2026-10-30
  slowness. SETUP.md status has the detail.
- Open: **the Playground card pictures** — Daniel designs one picture per capability family (input → output in the square); the brief:
  https://claude.ai/artifact/SzC1gbtpkZo3dBQuQJdwTf (2026-10-31); the code slice (public files + the pick rule in `catalogView.ts`) follows
  the files, in the features session. **the three live checks PASSED 2026-10-31 07:42–07:58Z** (Fable drove them in Daniel's Chrome on his word, admin account: Wan 3.0 text-to-video
  on Atlas key ac78 $0.20 → a 5 s 854×480 clip in the new bucket; Gemini 3.8 Flash on OpenRouter $0.0018 as a Playground run; a Studio face swap on
  RunPod key lnly / endpoint oqf9hrl5ft0ank $0.064 → a 7.1 MB PNG in the new bucket, its prompt written through OpenRouter $0.0083) — every
  provider works end to end on the new host and the new storage; his OpenRouter + RunPod keys in
  Costs › Keys, then OPENROUTER_API_KEY / RUNPOD_API_KEY / RUNPOD_SWAP_ENDPOINT leave Vercel + Trigger; the nightly dump answered `partial: true`
  (workflow_runs: a 1,000-row page hit the statement timeout — HK1 fixes the page size); `create_client`'s default domain (phase-br) is still
  clients.realstagram.ai (04-create-client-default.sql); the internal bucket's 72 large files came through the `r2relay` Worker after Super
  Slurper stalled on them (28.4 GB in 5.8 min; the Worker stays for Phase 3's passes, then goes); speed after the move = FIRST the exhausted free
  transformations quota (thumbnails 429 → originals; the blocking item above), then a cold edge cache + the new bucket in WEUR vs the old EEUR
  (Smart Tiered Cache on, a warm-up done; re-home in EEUR only if a gap stays once thumbnails serve — SETUP status).
---

_Below: Realstagram's report as it stood at c717f79 — history, kept for the working model and the contracts._

# Realstagram — Project Report / START HERE

**If you're a fresh Fable with no context, read this first.** It's the map: what exists, what's live,
what's in flight, and where the detail lives. Release notes (2026-09-24 / 25 / 26, verbatim) moved to
`docs/CHANGELOG.md` on 2026-09-26; `archive/docs/PHASE_*.md` are historical specs; this file is current.

**2026-10-25 — HARDENING Wave 1 (Daniel: "gogogogog do", after the 2026-10-24 security and scaling audits).**
- **Status:** **LIVE = `0518c60`** (pushed 2026-10-25; prod checked: the etag flipped in ~135 s, the five headers on /login, trim (ffmpeg) · /api/workflows (sharp) · /api/reviews · /api/search 200, a storage-Origin POST → 403 — `design/showcase/prod-api-session-check.mjs` 7/7). Briefs and acceptance: `opus5-changes/2026-10-24-hardening/`. The audits: `opus5-changes/2026-10-24-{security-audit,scaling}/SUMMARY.md`.
- **Supabase is on Pro** (Daniel, 2026-10-24). The DB went from 462 MB to 403 MB.
- **APPLIED by Fable:**
  - phase-bl: the cron-log purge, plus a daily job keeping 2 days.
  - phase-bm: the credit functions closed to anon/authenticated; the saved_* write grants removed; the parent_id policy binding fixed.
  - phase-bn: 8 indexes. The run → rows lookup went from 205 ms to 0.1 ms.
  - phase-bo: `profiles.app_daily_cap_usd`, default $25. admin is $250 (measured peak $78/day) and daniel $100. Plus `app_spend_claims` and the claim / settle functions.
- **H1 lockdown:**
  - Uploads take media only (`src/lib/mediaTypes.ts`); presigns sign Content-Type; the key's extension comes from the type.
  - A cross-site write refusal in middleware (`src/lib/crossSite.ts`; same-site refused).
  - `requireActiveUser` checks the kill switch in every route and fails closed. `getClaims` replaces `getUser`: ES256 tokens are verified locally.
  - Security headers. Tracing entries for `/api/reviews`, `/trending/mark`, `/characters`, `/search`, `/models/estimate`.
  - trim gets `-protocol_whitelist`. Own-file checks go through `src/lib/storagePath.ts`.
- **H2 spend caps:**
  - ~~Curated-only LLM models in runs + `max_tokens` ≤ 32k~~: REMOVED 2026-10-25 before shipping (Daniel: "any model can be run"). Every catalog model runs; `max_tokens` 1–200,000 as before.
  - Worst-case estimates.
  - One per-user daily cap on APP-paid spend (LLM + GPU, session + MCP; `src/lib/appSpend.ts`), checked at run creation (402) and claimed per paid step. `write_video_prompt`'s claim is now charged.
- **Gates:** tsc 0 · lint 0 errors · all 63 goldens green (wan 7/7 byte for byte, parity 370, hardening 67, spendcap 85 after the removal) · build clean · `design/showcase/hardening-walk.mjs` 38/39. The one miss is the walk's own refusal tests logging by design; the walk is fixed and the pages had 0 errors. The walk left two tiny files on storage under `uploads/9834611f…/`.
- **Next:**
  - H3: Next 16.4.x + sharp ≥ 0.35.5, after the H1 + H2 commit.
  - Wave 2: engine diet, Realtime → Broadcast, trending + backups.
  - Follow-ups: an up-front cap check in the MCP `generate_*` tools. The Cloudflare nosniff rule on storage.* is DONE (2026-10-25; the token gained Zone · Transform Rules · Edit).

_Last updated: 2026-10-13 — HAIRLINE on the branch `hairline` (U0–U8, E0–E5, A1, A2; integration 67/67; committed on `hairline` 2026-10-13 for the Vercel preview — not on main). See "Current state — 2026-10-13" below._
_Last live (main): 2026-10-13 — **everything of the Hairline plan is LIVE (`7b4bab6`)**: the redesign (411356d), the in-app agent on Haiku 5.5 (c9c4e91) with attachments, the frames tool and conversations (a6c2ebf + 7b4bab6), production on the Trigger.dev worker (verified end to end). Deploy checks: etag flips, ffmpeg + sharp routes 200, search 200, the agent streams on prod, view_frames on prod 2.4 s. Open: the key rotation (Daniel), the full models:sync (his call)._

**2026-10-29 — AN1 Anthropic out: no outfit guessing, no Haiku descriptions (slice log `opus5-changes/2026-10-29-anthropic/`, uncommitted, on top of BR1; no migration, nothing dropped):** Daniel "Anthropic needs to be removed completely … We don't need the guessing of the outfits." The Copy sheet's and the Studio's outfit is Pick… · Own clothes · None — no Auto, Try again, reason or pick cost; the default (`copyModel.outfitNowOf`) is her ★ default outfit (Pick… with it, "★ her default"), else None. Gone: `src/lib/haiku/`, `outfitPick.ts` + `POST /api/trending/outfit-pick`, the wardrobe describe (`wardrobeDescribeServer.ts`, `npm run wardrobe:describe`), Costs' "Outfit picks" line, `@anthropic-ai/sdk`; `videoSeconds` → `src/lib/videoSeconds.ts`. A wardrobe line is only derived from labels now (`save_to_wardrobe` with labels; its answer has `description` only then). No code reads `ANTHROPIC_API_KEY` — remove it from Vercel + `.env.local` after the deploy, on Daniel's word. `npm run brand:golden` gains the provider gate; `wardrobe:describe-golden` → `wardrobe:labels-golden`. MCP still 92 tools. Gates + walk in the slice NOTES.

**2026-10-29 — BR1 the brand becomes a setting (slice log `opus5-changes/2026-10-29-brand/`, uncommitted; migration `supabase/phase-br-brand-client-domain.sql` for Fable to apply — `create_client` takes the client e-mail domain as its last parameter, default `clients.realstagram.ai`; nothing in the app waits for it):** Daniel — the code is copied once into the agency's repository and becomes Ascensus Lab; Realstagram stays Realstagram. The product's name and hosts come from ONE module, `src/lib/brand.ts` (`NEXT_PUBLIC_BRAND_NAME` / `_SLUG` / `NEXT_PUBLIC_APP_URL` / `NEXT_PUBLIC_STORAGE_URL` / `NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN`, Realstagram's values by default — no env = byte for byte as before, no look change); legacy `realstagram/…` model ids and `"realstagram"` exports stay accepted; `trigger.config.ts` reads `TRIGGER_PROJECT_REF` (default Realstagram's). `npm run brand:golden` (defaults, an Ascensus Lab child run, the grep gate). docs/BRAND.md (every setting, what is not one, "Making a copy"). Gates in the slice NOTES.

**2026-10-28 — PI1 a picture of a post is its own thing (slice log `opus5-changes/2026-10-28-saved-pictures/`, uncommitted; migration `supabase/phase-bq-saved-pictures.sql` — `saved_items.media_index`, applied 2026-10-28 by Fable on Daniel's word):** Daniel "images must be able to do anything by themselves … saved by themselves … done manually in studio by themselves". A picture saves alone into any folder (a pointer with the post id + the picture, `<id>#<n>` 1-based everywhere the user / the agent sees it; the column 0-based, -1 = the whole post); Save to… on a slide offers This picture · Whole post; the Saved tab shows a picture as one tile (`2/7`, its own lightbox item, "Picture 2 of 7 in the post"), moves / removes / downloads / counts it as one; Do manually opens the Studio on the slide you look at (the first slide gets the row too); MCP ids take `<id>#<n>`, list_saved answers picture / pictures. Before phase-bq a picture answers 503 setup in words, a whole post saves as before. docs/SAVED.md, docs/HAIRLINE_2026-10.md §15; walk `design/showcase/pi1-walk.mjs` 45/45 (before phase-bq its preflight answered the 503 setup through the real route, 11/11). Gates in the slice NOTES.

**2026-10-28 — LG1 the live Feed's cost (slice log `opus5-changes/2026-10-28-feed-lag/`, uncommitted; no migration, no route):** Daniel "when videos are generating the site is very slow". While a run is in flight the Feed's 12 s net reads only the active rows by id (was the newest 100 rows, 1.1 MB per tick per tab) and reconciles every 60 s in production (every tick in dev); `mergeRows` answers the same array on a no-op (a running row that did not move too), `FeedTile` / `FeedGrid` are memoized (a changed row renders its own tiles only); a character's page polls only its `pending` / `processing` rows by id (was the first 200 rows, ≈ 2.3 MB per 15 s). Walk (same account, old vs new code): the Feed over 50 s 4.95 MB → 70 KB, 3,248 → 0 renders of unchanged tiles, 4 → 0 snapshot writes (1.23 MB each); Anna's page over 35 s 2.05 MB → 32 KB. docs/HAIRLINE_2026-10.md §14; walk `design/showcase/lg1-walk.mjs`. Gates in the slice NOTES.

**2026-10-28 — SO1 your own outputs in any Saved folder (slice log `opus5-changes/2026-10-28-save-outputs/`, committed `331a0da`, live 2026-10-28 03:10 UTC — prod check 7/7, the new routes 401 anon; no migration — phase-bk's `saved_items.generation_id`):** Daniel "also there should be a way to manually save stuff to any saved folder from lightbox". `Save to…` in the Feed's and Made with's lightbox (desktop + phone) and on the Feed's set bar; a Saved folder lists its outputs under its reels (one Select mode, Move to… / Remove / Download per kind, their own lightbox; Type = Outputs); an output in Trash is hidden from folders, Restore drops only the Trash's pointer; MCP `job_ids` + `outputs`. docs/SAVED.md, docs/HAIRLINE_2026-10.md §13; walk `design/showcase/so1-walk.mjs` 47/47 (its folder made and deleted). Gates in the slice NOTES.

**2026-10-27 — DL1 Download a selection on the Feed, Saved and Trash (slice log `opus5-changes/2026-10-27-download-set/`, uncommitted; no migration):** Daniel "when content is selected … have an option to download too". The set bars gain `Download {n}` (Feed, Trash) / `Download` (Saved); the phone gets an icon in the bottom bar. A new session route `POST /api/export/zip` wraps the MCP's server zip: a free plan, then zips of 50 files / 500 MB each, opened one after another. One file downloads directly, originals byte for byte. `exportEntries` moved to `src/lib/exportEntries.ts`. docs/HAIRLINE_2026-10.md §12; walk `design/showcase/dl1-walk.mjs`. The walk's one zip (key in the NOTES) is for Fable to delete. Gates in the slice NOTES.

**2026-10-27 — MP1 older rows load on scroll in "Made with" and the Feed (slice log `opus5-changes/2026-10-27-made-with-paging/`, uncommitted; no migration):** Daniel "in character history more content doesnt load". A character's "Made with" grid read 200 rows and stopped (Anna: 1032 counted, 200 shown), and the Feed read 100 + 100 per kind. Now a sentinel after each grid reads the next older page (200 / 100) on scroll, with "Reading…" while it loads. The cursors are raw `created_at` strings, and the pure rules are `madeWithPages.ts` and `olderRows.ts`. `/feed?character=<id>` now filters (the id resolves to her name). docs/HAIRLINE_2026-10.md §11; walk `design/showcase/mp1-walk.mjs`. Gates in the slice NOTES.

**2026-10-26 — VT3 the Feed's Filter and the Playground's view tools join the corner control (slice log `opus5-changes/2026-10-26-corner-filter/`, uncommitted; no migration):** Daniel "put the filter also in the bottom right like the + − sound and view, and also in playground put the + − and view to the bottom right" — the desktop Feed's corner reads Filter (badge) · shape · − · + · sound, its popover opens above the control (the row keeps `{n} outputs` / the set bar + Done); the Playground's grid / list toggle and − / + moved from the catalogue's title row into the corner (`CatalogTools`; desktop only, the ends dim). docs/HAIRLINE_2026-10.md §10, docs/MODELS.md; walk `design/showcase/vt3-walk.mjs`. Gates in the slice NOTES.

**2026-10-25 — SP1 drag to keep selecting; the empty set leaves Select mode (slice log `opus5-changes/2026-10-25-select-paint/`, uncommitted; no migration):** Daniel "there is still no hold down mouse button to keep selecting, and also when I deselect the last selected item it should automatically go back to hover-to-select first" — a mouse press on a pickable tile that moves past 8 px paints the selection (the first tile's opposite, every tile entered the same, each once; the click after swallowed; touch unchanged) on the Feed, Trending, Saved and Saved › Trash (one machine: `src/lib/ui/useHold.ts` `paintAction` / `paintMachine` / `usePaint`); the mode lasts only while something is picked (`selectModeOn` — the last unpicked, Clear on either screen or a verb emptying the set → `{n} outputs` + the hover boxes again; Trash keeps an empty set); Saved's drag onto a folder now starts after a 450 ms hold. docs/HAIRLINE_2026-10.md §10, SAVED.md, TRENDING.md; walk `design/showcase/sp1-walk.mjs`. Gates in the slice NOTES.

**2026-10-25 — VT2 the view tools float bottom-right; Select by the box; one app volume (slice log `opus5-changes/2026-10-25-view-tools/`, uncommitted; no migration):** designer round 11 as drawn — the header identical everywhere (the search box at x 1088 on every page), the view tools in a floating glass control bottom-right (`shell/ViewTools.tsx`, hidden under the lightbox / sheets / the Library), the Feed's own row (`{n} outputs` · Filter) — plus Daniel's changes: no Select button anywhere (the hover box enters Select mode, Done / Esc / Clear leave it, the phone holds), and ONE volume for the whole app (`src/lib/ui/volume.ts`, default 30 %, the sound button + slider popover at the control's right end; every video follows it; Trending / Saved's Sound toggles and the Studio's SOUND_VOLUME gone). docs/HAIRLINE_2026-10.md §10; deviations `design/handoff-view-tools-2026-10-25/DEVIATIONS.md`. Gates in the slice NOTES.

**2026-10-25 — LT1 the lightbox's LUT toggle is back (slice log `opus5-changes/2026-10-25-lut-toggle/`, uncommitted; no migration):** Daniel "i cant see LUT vs no LUT" — on a Qwen 2.1 swap picture (the Feed, a character's Made with) the lightbox's top bar gets "Raw" before Side by side (key `l`; the phone: the top bar): the raw decode (`raw_<k>.png`, the LUT off) on the stage and in Download, the Details row `LUT · off (raw) · graded 0.3` (off: `LUT · 0.3`); kept while the lightbox is open, a fresh open starts graded; Side by side shows the shown file; never on a video / an edit-model picture / unpaired raws / Trending. The Job already carried `rawImages`; new: FeedItem `raw`, LbItem `raw` + `lut`, `lbShownOf`. docs/SWAP_QWEN21.md "LUT toggle (LT1)". Gates: tsc 0 · lint 0 errors · wan:golden 7/7 · feed:ui 207 · cache 74 · build clean; walk lt1 38/38 (1440 light + dark, 390; the Feed mocked with two real swap rows — the daniel account owns none; nothing spent).

**2026-10-25 — CS1 the Carousel stage: one big slide, a strip of the others (slice log `opus5-changes/2026-10-25-carousel-stage/`, uncommitted; no migration):** the Studio's Carousel stage shows the selected entry at the largest 3:4 the pane allows and under it a strip of the photo ("Photo") then every slot in order (pending dimmed + sweep, declined red, the ink ring); the photo until the first slide lands, then the newest while the set is made, a click kept; ← / →, the edge arrows, a swipe at 390; `3 / 8` in the header; Open (the lightbox) · Download · Retry for that slide, the set's actions as before; `/studio` now loads `lightbox.css`. docs/STUDIO.md "The stage = ONE big slide + a strip (CS1)". Gates in the slice NOTES.

**2026-10-25 — FQ1 the Feed shows a run from the moment it is queued (slice log `opus5-changes/2026-10-25-feed-queued/`, uncommitted; no migration):** a queued card per open run about a character with no row yet (a batch: per child) — its input picture dimmed, the foot line `Queued` → "{step} · {model}" (paid steps only, no price), the sweep; the row lands → the real card in place (same React key); failed → the card leaves + one toast `Run failed · {step} · Open`; cancelled → leaves; a paused review stays ("Waiting for your review · Open"), a paused Studio Prepare leaves. `GET /api/workflows/runs?open=1` (`src/lib/workflows/openRuns.ts` — the definitions compacted on the server) + Realtime on `workflow_runs` / `workflow_steps` + a 12 s poll. docs/HAIRLINE_2026-10.md §9, WORKFLOWS.md "In the Feed".

**2026-10-25 — HS1 Select on hold (slice log `opus5-changes/2026-10-25-hold-select/`, uncommitted; no migration):** a 450 ms press and hold on a tile Select could pick enters Select mode with it picked — the Feed, Trending (the Reels tab, a profile's Reels + Posts), Saved, Saved › Trash (a hold = a click there and in the mode); mouse and touch, one hook `src/lib/ui/useHold.ts` (8 px slack; the click after a hold swallowed; no long-press menu on the tiles). docs/SAVED.md + TRENDING.md "Press and hold". Walk `design/showcase/hs1-walk.mjs` 76/76 (1440 + 390 touch; nothing moved, nothing spent).

**2026-10-25 — EX2 Video learns her extras (slice log `opus5-changes/2026-10-25-extras/ex2/`, uncommitted; no migration):** the Studio's Video slots are POSITIONS too (the grouped menu of all her pictures; her full sheet may be the Face — the Face stays required) and her extras are toggles in a new Extras row — to Wan each is a PROP (the first props, ≤ 6 with the hand-added; the who step's `extrasAsProps`; `src/lib/wan/**` untouched, wan:golden 7/7; parity: her extra as 07-props' first reference = the MCP's misc byte for byte), to Seedance a reference after the outfit named by its label (≤ 10; the model's 30 from its schema); `builtin:video` v5 / `builtin:seedance` v2; Prepare `extra_assets`, Run's entry `extras`, Reuse + Open in the Studio restore them. docs/STUDIO.md "Video · positions + her extras (EX2)", WORKFLOWS.md, WAN30_PORT.md.

**2026-10-25 — EX1 Extras + positions (slice log `opus5-changes/2026-10-25-extras/ex1/`, uncommitted; migration `supabase/phase-bp-extras.sql` FOR DANIEL — solo / full rows → extras "Solo sheet" / "Full sheet", the role check = face · body · expressions · extra; until it is applied the reader shows them as extras and an upload to Extras says "the extras migration is not applied yet", nothing uploaded):** a character's pictures are Face · Body · Expression sheet · **Extras** (any number, a label each, never a ★); the Studio's Image slots are POSITIONS — each menu lists all her pictures (her full sheet may be the Face), her extras are toggles in the Extras row; the writers' sheets say "— here her "Full sheet"; use the face on it." and give her extras their labelled line (Daniel's lines byte for byte); `builtin:image` v5 / `builtin:image-edit` v2 (`extraAssets`); MCP `character_asset_add role extra` (+ label), `generate_image character_extras`. docs/STUDIO.md "Positions + her extras (EX1)", CHARACTERS_BULK_WAN.md "Roles: EX1", SWAP_PROMPT.md "EX1".

**2026-10-24 — AR3 Recreate from a profile (slice log `opus5-changes/2026-10-24-adam-review/ar3/`, uncommitted; no migration):** a profile's Select mode works on Reels + Posts (one selection); `Recreate {n} with Qwen…` (reels skipped — "reels go through Video") opens a sheet (one character, her pictures for Qwen 2.1, Steps 80 / Batch 1 fixed, the writer per post, the dry run's price "estimated") → slide 1 of each post onto our storage, then ONE `builtin:image` run with `items` (concurrency ≤ 3); the Feed groups a bulk Image run's pictures as its batch. No marks set. docs/TRENDING.md "Recreate (AR3)".

**2026-10-24 — AR2 Image mode: a model switch (slice log `opus5-changes/2026-10-24-adam-review/ar2/`, uncommitted; no migration):** the Studio's Image mode picks Qwen 2.1 (the default, `builtin:image`) · Nano Banana 2 (`google/nano-banana-2/edit-developer`) · Grok Imagine Image 2.0 (`xai/grok-imagine-image-2.0/edit` — the non-developer: 5 pictures, its developer twin 3) · GPT Image 2 (`openai/gpt-image-2-developer/edit`); the edit models run ONE run of the new system workflow `builtin:image-edit` on the user's key (the writer — Gemini 3.8 Flash with the model's own sheet, `src/lib/imageEdit/sheet.ts` — then the model), every reference a choice (the Face too), the model's own settings, priced by the dry run's quote ("quoted on your key"); Prepare, Reuse, Open in the Studio and the Feed's name ("Image · Nano Banana 2") follow the model. MCP: `run_workflow builtin:image-edit`; `generate_image` unchanged. docs/STUDIO.md "Models (AR2)".

**2026-10-24 — AR1 References are a choice (slice log `opus5-changes/2026-10-24-adam-review/ar1/`, uncommitted; migration `supabase/phase-bi-sheet-roles.sql` FOR DANIEL — until it is applied an upload to Solo / Full sheet says "the sheet-roles migration is not applied yet", nothing uploaded):** two new character picture roles `solo` (one front picture) · `full` (face + expressions + body in one) with their sections on the character page; the Studio's Image mode picks per role (Face · Body · Expressions · Solo · Full — the ringed thumb clicked again leaves a role out; the Face "needed by Qwen 2.1"), the `<imageN>` numbers follow what goes (no gaps) in the graph (`swapGraph.swapRefsOf` — the full set byte for byte as before), the writer's sheet (`src/lib/swap/sheet.ts` — Daniel's lines kept, new lines for review) and the chips; the Image built-in is version 4; MCP `generate_image` `ref_assets` + `character_*` learn the roles. The fewer-reference RESULTS are untested on Qwen (Fable's paid checks). docs/STUDIO.md "References (AR1)".

**2026-10-24 — AR5 the Feed's Trash (slice log `opus5-changes/2026-10-24-adam-review/ar5/`, uncommitted; migration `supabase/phase-bk-trash.sql` FOR DANIEL — until it is applied everything runs as before and the Feed's `Move {n} to Trash` says "The Trash migration is not applied yet"):** failed / error / cancelled rows never show in the Feed (History keeps them); Select mode on the Feed (Trending's set bar) → `Move {n} to Trash` = out of the Feed into Saved › Trash (`generations.trashed_at` + a pointer in the owner's system Trash folder) — nothing deleted, Trash's one verb is Restore, History marks "in Trash"; MCP `list_feed` · `feed_trash` · `feed_restore` (92 tools). docs/SAVED.md "Trash (AR5)".

**2026-10-24 — AR4 Favourites + Others (slice log `opus5-changes/2026-10-24-adam-review/ar4/`, uncommitted; migration `supabase/phase-bj-model-favourites.sql` for Fable to apply — until then the ★ says "not available yet"):** the Playground opens on Favourites (the user's ★) → Important (`src/lib/models/important.json`, data — incl. the app's Qwen 2.1 BFS and Gemini 3.8 Flash as tiles) → a collapsed "Others 405"; a twin's tile carries a "for" line ("change a picture with a prompt · the cheaper tier, same model"); the Workflows model menu, "New from a model" and the Studio's model switch list favourites first. Nano Banana 2.1 is in the list but not in the committed snapshot yet (shows after `models:sync`). docs/MODELS.md "Favourites + Others (AR4)".

**2026-10-21 — QP1 Quoted prices (slice log `opus5-changes/2026-10-21-quoted-prices/`, uncommitted; migration `supabase/phase-bh-model-prices.sql` for Fable to apply; the Trigger task `model-prices-daily` for Fable to deploy):** every estimate (the workflow dry run + the stamped cost, the run core, the Studio, the Run popover, the Models page, the MCP's price answers) is the provider's free quote on the user's own key ("quoted on your key"), the list's tier when none answers; the public price list refreshed daily into `model_prices` and overlaid on the snapshot. docs/MODELS.md "Quoted prices (QP1)".

**2026-10-19 — SV1 Saved (slice log `opus5-changes/2026-10-19-saved/`, uncommitted; migration `supabase/phase-bg-saved.sql`, applied by Fable):** a **Saved** tab (`/saved`, after Trending; the phone's Feed · Trending · Saved switch) — the user's own folders (≤ 4 levels) of agency reels as POINTERS to `trending_items` (no file copied twice); `Save to…` in Trending's lightbox and set bar (the tile's bookmark), Move to… / Remove / drag in Saved, Saved as a clip source (Studio + Run popover), 8 MCP tools (89). docs/SAVED.md.

**2026-10-17 — CP1 copies on demand (slice log `opus5-changes/2026-10-17-copies-on-demand/`, uncommitted; migration `supabase/phase-bf-copies-on-demand.sql` for Fable to apply):** after the 10-16 burn (one trending-copy run per library item, $4.62 — Trigger's free credit gone), only trends / highlights / avatars are copied eagerly; a library item is `lazy` and is copied when its page is displayed, it is read by id (selected, sent, Do manually, the MCP) or used by the Copy sheet's run (copied in place, row done). The walk never queues a library row, and `COPY_DAILY_CAP` = 2 000 runs per UTC day (`trending_sync` `copy_cap`). See docs/TRENDING.md "Copies on demand (CP1)".

**2026-10-17 — R2 (slice log `opus5-changes/2026-10-17-agent-tab/`, uncommitted):** the Agent tab is GONE — the reviews board is `/reviews` (`src/components/reviews/`; `/agent` and `/agent/reviews/:id` redirect; History lights), Connect is the "Claude connector" box on Costs (`/credits#connect`, `src/components/costs/ConnectPanel.tsx`); `present_review` answers `/reviews/<id>`.

**2026-10-15 — R1 (slice log `opus5-changes/2026-10-15-agent-removal/`, uncommitted):** the in-app agent (A3, Haiku chat) is RETIRED — the Agent tab is the reviews + Connect; Claude over MCP is the agent (compact run / job answers, short ids everywhere, facts-only tool descriptions, a media list with marks in one present_review; `docs/MCP_CHEATSHEET.md`); the outfit pick + describe keep Haiku in `src/lib/haiku/`; `supabase/phase-bc-agent-retired.sql` (comments only) for Fable to apply.

## Current state — 2026-10-13 (HAIRLINE — the new map; the Studio, Bulk, the old Models page, the Runs pages and the bars RETIRED; branch `hairline`, committed 2026-10-13 — the preview; main untouched)
**The plan:** `docs/HAIRLINE_PLAN.md` (binding; D1–D18). **The old app:** the git tag `stone-final`. **Release notes:**
`docs/CHANGELOG.md` "2026-10-13 — HAIRLINE". **Slice logs:** `opus5-changes/2026-10-12-hairline/<slice>/NOTES.md` + `PATCH.diff`;
the glue Fable owes: `opus5-changes/2026-10-12-hairline/integration/TODO.md`.
**The map (what a user sees):** one glass strip (`src/components/shell/` — tabs, Search ⌘K, "N running", the view tools, the
account menu: Costs · Atlas key · Connect · theme · Sign out); below 700 px the designed phone (52 px strip, 64 px tab bar Feed ·
Workflows · Agent · History · Characters, sheets).
- **Feed** `/feed` (home; `/` redirects here) — every output, justified rows / squares, Show everything · by run · by day, the
  filter, the Panel lightbox. Data: `feed/useFeedJobs` (`feed/useJobsFeed` — the snapshot, Realtime, the swap poll — + the
  characters); the pure reads `feed/jobsView.ts` + `feed/feedItems.ts`.
- **Workflows** `/workflows`, `/workflows/<id>` — the editor IS the library (sidebar Workflows | Nodes); a run starts from its
  Run popover (Change inputs: Trending · History · Upload; "Run the first N"). Every opener hands off through the store
  `run/useRunSheet.ts` → `run/RunHandoff.tsx` (a workflow → the editor's popover; a model → its Playground page);
  `?from=<generation id>` prefills the popover from that row ("Reuse exact inputs" — `run/ReuseFrom.tsx`; the old `/?reuse=`
  lands here).
- **Playground** `/playground`, `/playground/<model>` — the models catalogue + one model (`/models` redirects here, `?run=` kept).
- **Characters** `/characters`, `/characters/<id>` — references per use (D8), Voice, Made with, agency names (D14); the Library
  window (`components/library`, `openLibrary`).
- **Trending** `/trending` — display only (D9): Trending | Profiles, one filter, Done per our character; highlights in the
  Hairline lightbox.
- **History** `/history`, `/history/<run>/<item>` — Runs merged in (List / Board / Strips); old Bulk batches still list
  (`history/batchAggs.ts`); `/runs*` and `/bulk*` redirect here. **Costs** `/credits` (from the account menu).
- **Agent** `/agent` — Thread | Reviews (A1: `present_review` / `get_review`, the five templates; Queue = `run_workflow`).
**Under it:** the workflow engine (settle-driven runner, the pg_cron minute tick as the net, the Trigger.dev worker behind
`WORKFLOWS_WORKER=trigger` — E5), the MCP (the agent's tools; the `generate_*` shortcuts and the carousel batch tools stay —
they call the cores, never a route), the atomic money guard (phase-aw), the nightly dump (E0).
**Gone in U8:** the Studio and its bars, Bulk + the batch monitor + `/api/bulk/*`, the old Models page, the Run sheet's form,
`ui/MediaLightbox`, the wardrobe finder, the old Workflows library page, History's Generations scope, Costs' Content view, the
Studio's bar routes (`/api/video`, `/api/video/analyze`, `/api/swap` + `/prompt`, `/api/upscale`, `/api/carousel` + `/retry`),
the trending PATCH. **Deploy verify changes:** `GET /api/video` is gone — the sharp route is now `GET /api/workflows` (its module
graph loads sharp), the ffmpeg route stays `POST /api/video/trim`; `design/showcase/prod-api-session-check.mjs` does both.
**Next:** the integration pass (TODO.md), the preview on the branch (granted by Daniel 2026-10-12 ~23:30), then R1.

## Current state — 2026-10-07 (RAW — one call, one node; **`16df423` PUSHED + LIVE**; Daniel tries it today, then the design changes)
**LIVE (2026-10-07 10:16, Daniel: "after you're done with this commit + push"):** `16df423` on main (217 files, the author Daniel) →
the `/login` etag flipped after 120 s · `design/showcase/prod-api-session-check.mjs` 5/5 (GET `/api/video` 200, POST
`/api/video/trim` 200 with a 2 s cut, `/api/workflows` with the four system workflows, `builtin:video` raw, `/api/workflows/runs`;
a magic-link session, no password) · the cron tick turned **200** at 08:19 UTC (`net._http_response`: `{"runs":0,"settled":0,
"started":0}` after the 401s of the undeployed route) · the engine walk `MCP_BASE=https://www.realstagram.ai` **33/33** incl. ONE
free script → LLM run on prod (≈ $0.001: `node:vm` + `node:v8` work on Vercel; `request` / `response` on the step, no data URL)
· the UI walk `UI_BASE=https://www.realstagram.ai` **29/29, 23 shots, 0 console errors** → `design/showcase/workflows-ui-prod/` (the raw-run shots are the dev walk's: the kept run was removed before). The dev walk's kept run
and its `walk-llm-only` workflow were removed from the account afterwards (they blocked the prod walk's save by slug).
**Daniel's decision (the morning after the first UI):** "the point of this is to be able to see the exact prompt that goes into
every LLM … I don't care about prompt enhance, I want raw understanding: this specific prompt goes into Gemini with those
specific input images/video and we get out a prompt"; "everything needs to be raw … we have to see every call exactly how it
is"; "one call is one node — it is two calls, so two nodes"; "a node would also need to accept some sort of script … the agent
can also change the script, so we have agency on the workflow"; "built-ins are templates … a system library of workflows; a
user can delete them; you can save your own"; "remove Prompt enhance — that sounds like bullshit"; "the old bars: leave them
until I confirm". The plan + the binding contract: **`docs/WORKFLOWS_RAW.md`** ("The contract" at its end); the record per
slice: `docs/WORKFLOWS.md` "As built — RAW"; logs `opus5-changes/2026-10-07-workflows/{s1,s2,s3,sl,s4a,s4b,s5}/`.
**Built (seven Opus slices, all accepted; Fable's glue named in each):** S1 the `script` node + the `node:vm` sandbox
(`sandbox.ts`, `nodes/script.ts`: one synchronous function `(inputs) => outputs`, declared `ports`, a null-prototype context, a
whitelist of 20 globals, no Date / timers / Promise / fetch / require, 5 s, 16 MiB, a per-run nonce on the answer, a promise
guard; `workflows:script-golden` 115) · S2 the `llm` node RAW (`model · system · user + images/video/audio OR parts ·
temperature 0.7 · max_tokens · seed · reasoning · response_format` = the wire value; outputs `request` / `response` stored on
the step; the recipes, `output`, `schema`, `prompt` GONE; `template` = text only; `openrouter.ts` gained `chatBody`;
`workflows:nodes-golden` 255 — `parts` reproduces today's four Gemini calls byte for byte) · S3 the four SYSTEM workflows RAW,
version 3 (`builtins/{video,image,upscale,carousel}.ts` + 10 scripts `builtins/scripts/<slug>/*.js` bundled by `npm run
workflows:scripts` into `scripts.generated.ts`; the texts IMPORTED from Daniel's files, the logic PORTED and checked script by
script against the original functions on the wan-golden cases; Video = measure → character → "Build the who-message" → llm
"Who is who" → "Check the answer" → "Build the body message" → llm "Body sizes" → "Merge the analysis" → "Assemble the Wan
prompt" → "Video settings" → Wan 3.0; Image = character → "Build the writer message" → llm "Write the prompt" → "Final prompt"
→ Qwen 2.1; Carousel = character → "Build the reading" → llm "Read the photo" → "Plan the slides" → Nano Banana 2 (map);
`workflows:builtins-golden` 243, **`workflows:parity-golden` 379 — every LLM request byte-identical to today's path**; three
pinned differences: a script's refusal reads "Script: … (line N)", a failed body-size call's sentence has no reason, a slide
without its pose is refused before any row) · SL the system library (hide = a marker row in `workflows` with `created_by
system` + `archived_at` — the slug index is partial, so NO migration; restore deletes it; copy-on-edit = `saveWorkflow({ copyOf })`
on `PATCH builtin:<slug>` → 201 + `copiedFrom`; `GET ?hidden=1`, `DELETE builtin:<slug>`, `POST …/restore`; workflows 330 ·
routes 197) · S4a the editor + the run view (the Script node's ports from `with.ports` client-side, a mono code box + ports
tables; the LLM card = the request's fields; every node leads with its TITLE; "what went in / what came out" folds in the
inspector while a run is on the board and in the item detail; system workflows editable, the first save a copy with the toast
and the address moving; cells "<title> · <model>", the chip line folds "Gemini 3.8 Flash × 2 → Wan 3.0 + 8 free";
editor:ui 737 · runs:ui 85) · S4b the library's **System** group (Hide / "Show system workflows · n hidden" / Restore; the
Feed's menu), the Run sheet's switch titled by its input ("Analyze the clip with Gemini · Gemini 3.8 Flash"), the words sweep
through the old bars with NO behaviour change ("Gemini analysis"; **`grep -rn "Prompt enhance" src/` = 0**); library-ui 179 ·
run-sheet 94 · feed 50) · S5 the MCP (**71 tools**: `save_workflow` on a system ref = the copy, `delete_workflow` (hide / archive,
with confirm) + `restore_workflow`, `list_workflows { include_hidden }`, `get_workflow` = the definition WHOLE + `calls` (every
LLM step's texts in full) + `scripts` + `line`, `get_run` lifts an llm step's `request` / `response` and gives a script step its
`inputs`; `mcp:workflows-golden` 155) + the docs (`docs/WORKFLOWS.md`, `docs/MCP.md`, `docs/CHANGELOG.md`, the designer's
`design/designer-2026-10-07-workflows/workflows/RAW_ADDENDUM.md`). **Fable's glue:** the `code` widget; `NodeDef.fieldProblems`
called by validate.ts (rule 4b — the llm's user-or-parts rule and its `response_format` are caught at Validate); the listings'
sentence for a node whose ports are its own declaration; `StepView.inputs` (a script's resolved fields, `code` / `ports` left
out); the estimate's transitive skip (a `when` reading a skipped step — the Video's "Body sizes" with the analysis off); the
walk + paid-gate scripts updated to the 11-step Video (`bodies` may be skipped). **FULL GATE SET GREEN (2026-10-07):** tsc 0 ·
lint 0 errors (10 warnings: the scripts' anonymous default exports, the form the bundler strips) · **40 goldens** (the 25
existing incl. `wan:golden` 7/7 byte for byte + workflows 330 · builtins 243 · parity 379 · nodes 255 · script 115 · catalog
46 · presets 166 · runner 150 · routes 197 · mcp:workflows 155 · run-sheet 94 · library-ui 179 · runs:ui 85 · editor:ui 737 ·
feed:ui 50) · `npm run build` exit 0, no warning block, the 14 `/api/workflows/*` routes · **the engine walk 33/33** (71 tools;
`get_workflow builtin:video` = 11 raw steps with ANALYZE_PROMPT in full; one real script → LLM run (≈ $0.001, kept for the UI
shots: `design/showcase/workflows-walk-run.json`) whose step stores `request` / `response` and whose `get_run` shows them
without a data URL) · **the UI walk `design/showcase/workflows-ui-walk.mjs` 32/32, 27 shots, 0 console errors** (the Feed + Run sheet with the switch "Analyze the clip with Gemini", the library's System group hidden → restored through the UI, the raw editor with the LLM and the Script inspectors, the run view, the kept run's "what went in / what came out" and a script's inputs → outputs, the phone) → **the screens page `design/showcase/workflows-ui/index.html`** (the previous page's shots kept in `workflows-ui-prev/`). **Next, on Daniel's word:** "commit and push" →
deploy verify (etag flip, `GET /api/video`, the trim route, the cron ticks turn 200, one free script run on prod — the sandbox
uses `node:vm` + `node:v8`), the engine walk with `MCP_BASE=https://www.realstagram.ai`, the UI walk with `UI_BASE`; then
the design iteration from the screens page; the retirements (the bars, the Studio, Bulk, Models) only after he confirms.
**MF — the first real failure on prod (2026-10-07 10:21, Daniel's agent: "ran out of time sending files"; Daniel: "is it our
issue? do we have timeouts too short?"):** yes, ours — the run core wants 40 s before EACH file it sends to the provider, the
engine's paid floor was 45 s, so a Wan step with the clip + pictures started inside `wait_for_run`'s 48 s died mid-upload
(the first run, started by the tick's 120 s share, passed). Fixed: the model node's `minStartLeftMs` = 45 s + 10 s per
own-storage file, capped at 110 s (`modelStartMinLeftMs` / `modelFileCount`, `nodes/model.ts`; nodes golden + 5 cases;
docs/WORKFLOWS.md "MF", docs/MCP.md "Where a paid step starts") — such a step is started by the tick or the run route
within a minute; the agent's wait just waits. **Daniel's two morning calls on the dev site (2026-10-07, both built — `opus5-changes/2026-10-07-workflows/fr/`):** the Feed
tile's run badge is the plug glyph ALONE (its words — "open run · <agent> · <id> · <n>" — in the tooltip; feed:ui 50) and
**free steps are never displayed** anywhere ("if it's free just don't display, if it costs display" — memory
`feedback-free-never-displayed`): the lightbox rail's helpers row, the run view's "+8 ✓" cell and free cards, the chip rows'
"+ N free" in the library / Run sheet / History, the board's and the inspector's "free" rate — all gone; a FAILED free step
still shows; tiny app costs print their real figure (`fmtUsdTiny`: "$0.0002 · app"); feed 53 · runs:ui 94 · run-sheet 97 ·
library-ui 182 · editor:ui 742. Daniel: "for now looks fine… I'll try working on it today and see the user experience and
then we will work on changes" → the push. **Known design points for Daniel:** the Script node's code box and the request / response folds are a first version (the
designer's addendum asks him for better); a 433-line script in a 360 px rail; the Image's notes have no "read by Gemini"
corner (its writer is not a switch); the run view's header still shows the character slug; the Models group's 67 rows; the
Run sheet's 14 s/clip Video estimate; the lint warnings on the scripts' `export default (inputs) =>` form.

## Current state — 2026-10-07 evening (WORKFLOWS — everything is a workflow; IN FLIGHT, nothing committed yet)
**Daniel's ask (2026-10-07):** "generalize the workflows … a workflow tab … combine these workflows with LLMs for prompting … agents
through the MCP can access them and build them … our current setups can just be turned into workflows … save them and reuse them";
"if we can reproduce the current setups with workflows in a nice manner we can just remove the bar completely"; "Bulk is just running
that specific workflow multiple times with different inputs — we don't need a specific Bulk section"; nodes very adaptable (every
provider model + the OpenRouter LLMs); Qwen on RunPod as its own node kind (any future RunPod worker the same way; ComfyUI graphs
later, not now). **Decisions:** a workflow = a graph written as a list of steps (JSON; `$inputs.x` / `$steps.k.outputs.y` / `$item`;
map + join); v1 agent-first (data + MCP + a server-side settle-driven runner + the four flows as built-ins WRAPPING today's cores
unchanged); presets = a workflow + saved values, export without values; the bars (then Bulk) go only after parity, one at a time;
the Models page stays through v1. The plan: `~/.claude/plans/ok-good-very-good-quiet-journal.md`; the contract **`docs/WORKFLOWS.md`**
+ `src/lib/workflows/types.ts`; the migration **`supabase/phase-ao-workflows.sql`** (FOR DANIEL — four tables, two generations
indexes, pg_cron + pg_net, the minute tick; he creates the Vault secret `workflows_tick_secret` once; the same value → Vercel
`WORKFLOWS_TICK_SECRET` on his word); the slices + zones `opus5-changes/2026-10-07-workflows/PLAN.md`; the `package.json` golden
lines are in. **The designer package is DONE and open in Finder:** `design/designer-2026-10-07-workflows/` (START_HERE.md with the
paste line, `workflows/WORKFLOWS_BRIEF.md`, 43 shots of the app today in `workflows/current/` (fresh shoot
`design/showcase/workflows-brief-shoot.mjs`, 0 console errors), the four built-ins as mockup JSON, `runs/batch-12.json` from a real
batch, `custom-trending.json`, `llm-step.json`, `TOKENS_COMPONENTS.md` refreshed to 2026-10-07 by Sonnet, the designer's own
bases). Daniel decides the editor direction (A canvas · B outline · C hybrid) with the designer; the handoff lands as
`design/handoff-workflows-2026-10-xx/`. **Built 2026-10-07 night (seven slices ACCEPTED by Fable, every gate green; docs/WORKFLOWS.md "As built" has each):** EB data +
pure core (`workflows:golden` 250), EC the runner + settle hook + tick + two routes (`workflows:runner-golden` 129 — the tick
runs 300 s, head share 120 s; a node's own start floor; a 409 re-links every row of an attempt; followed bar rows settle from
the tick), ED the MCP 15 tools → **69** + the guard's second sum (`mcp:workflows-golden` 116; `wait_for_run` starts the paid
step in its first 48 s), NN the ten nodes (kind `gpu` for the self-hosted worker; `llm` recipes + `usdOnRow`; `workflows:nodes-golden`
220; swap parity byte for byte), CL the LLM catalog (385 models, 7 curated verified live, vendor + name split;
`workflows:catalog-golden` 46), PP presets + export/import (run mode; `workflows:presets-golden` 134), EF the UI routes (12
routes under `/api/workflows/**`; `workflows:routes-golden` 152). Fable's glue: `fps` on `probeClip`, `model?` + `deadlineMs?` on
the swap prompt writer, `model?` on the carousel reader, `SettledRow.prompt?`, `RunParamsMeta.characterId`, `RESERVED_SLUGS`,
the RunPod webhook `maxDuration 60`, the MCP `reconcile` advancing due runs, the notes golden at 69. **`npm run build` exit 0**
(the 12 routes, no warning block). **Decisions of the night:** models are DISCLOSED by name ("Prompt enhance · Gemini 3.8
Flash"), only the hosts / routers never (memory `model-disclosure`); **the bar AND the Studio go** after parity + Daniel's
confirmation (the Feed + a Run sheet instead; the brief's CHANGED block). **NB landed too** (built-ins + parity: `workflows:builtins-golden` 95, `workflows:parity-golden` 280 — the Video built-in ships
wan-golden's 7 prompts byte for byte through the REAL runner; defaults = today's bars). **FULL GATE SET GREEN (Fable, 2026-10-07
night):** tsc 0 · lint 0 · 34 goldens (the 25 existing + 9 new: workflows 250 · builtins 95 · parity 280 · nodes 222 · catalog
46 · presets 139 · runner 129 · routes 152 · mcp:workflows 116) · `wan:golden` 7/7 byte for byte · `npm run build` exit 0, no
warning block, the 12 `/api/workflows/*` routes. **DONE on Daniel's word (2026-10-07 night, manual mode):** phase-ao APPLIED through the Management API (4 tables, 2 indexes,
pg_cron + pg_net, the job `workflows-tick` jobid 1 active, runs + steps in Realtime); the Vault secret `workflows_tick_secret`,
`WORKFLOWS_TICK_SECRET` on Vercel (production + preview + development) and in `.env.local`; the cron chain observed live
(`succeeded` every minute; prod answers 401 until the route deploys); **the engine walk `design/showcase/workflows-walk.mjs`
29/29** (69 tools; dry runs; a $0.05-cap refusal writes nothing; save → export → import; ONE real LLM-only run end to end,
$0.0002, counted by the guard; presets; the tick route 401 / 200); three PRE-EXISTING MCP strings naming the GPU host fixed
("the app's own GPU"; `design/showcase/mcp-tools-scan.mjs` finds 0 now). **PAID GATE PASSED** (Daniel: "run the paid gate", manual mode): one
Video built-in through `run_workflow` on his key — six steps done, the row mode video + `params.wan` + the stamps, $0.7956 +
$0.00964, the mp4 + poster in R2, `cost.paidUsd` = the row's spend (docs/WORKFLOWS.md "Fable — integration" has it). Two
lessons fixed (the analysis start floor 60 → 45 s; a running paid step now wakes the tick every 60 s — RB2). **Daniel's rule
of the night: the workflows are RAW** — the four built-ins are being rebuilt from raw nodes (RB2, the `core.*` wrappers
deleted, wire parity) and a raw run's row gets the character / prompt / costs (RB1). **RB1 + RB2 LANDED and were accepted** (the four templates RAW — Video/Image byte for byte on the wire,
Carousel/Upscale same keys + values + file bytes with pinned differences; the `core.*` wrappers deleted; a raw run's row =
character + prompt + costs + the stamp, shown everywhere like a bar row; `declined` retry; the 60 s wake; the map estimate
`expect`; the start cap counts paid starts only; the note on every row). **FINAL GATE SET GREEN (2026-10-08 00:xx):** tsc 0 ·
lint 0 · 34 goldens (workflows 279 · builtins 117 · parity 314 · nodes 188 · catalog 46 · presets 166 · runner 150 · routes
152 · mcp:workflows 116; models:run 130, models:ui 102, cache 73, history:ui 39, media:ui 50 among the touched ones) ·
`wan:golden` 7/7 byte for byte · `npm run build` exit 0, no warning block. The CHANGELOG entry is written. **Then (2026-10-08 night) three more of Daniel's rules landed:** (1) **PORTS FOLLOW THE MODEL** (slice AD: `NodeDef.shape(with)`
— an LLM node's ports come from the model's modalities (+ a new `audio` input, own-storage, ≤ 10 min), a Model node's from the
provider schema's fields with outputs by its kind, the GPU node = Qwen's fixed ports; `validateDefinition({ resolveShapes })` is
what the MCP and the routes use; `list_workflows { nodes, model?, worker? }` / `GET /api/workflows?nodes=1&model=` answer a
node's exact ports for the canvas; nodes 242 · workflows 298 · mcp:workflows 125 · routes 159); (2) the **character node outputs
its own pictures as ports** (`image1` face · `image2` body · `image3` expressions; an outfit / a background are raw inputs of
their own); (3) vocabulary: node = raw, nodes on the board = a WORKFLOW (the only word), workflow + values = a preset, the Run
sheet / Feed / run view are generated. **THE DESIGNER'S HANDOFF IS IN:** `design/handoff-workflows-2026-10-07/` (CHANGES.md;
`Workflow Editor v4.dc.html` = the editor to build — the canvas with raw nodes, ports that follow the model, media on the board,
motion, move + resize; Feed + Run sheet; the run view; the library with Models folded in; the dock Feed · Characters · Workflows
· Runs · Trending · Agent · History). Fable's verdict: faithful and buildable; one engine addition = an optional `board`
(node positions / sizes) on the definition. **THE UI WAS BUILT THE SAME NIGHT (Daniel: "keep building, I'll let you build … when I wake up I wanna see ready to
commit or push"):** five Opus slices from the handoff, every one accepted — U1 the library `/workflows` (Built-in · Mine ·
Presets · Models folded in; `workflows:library-ui-golden` 161), U2 the Run sheet (the one manual runner, every input type
by widget, a 12-clip list, Save as preset with partial values; `run-sheet:ui-golden` 76), U3 the run view `/runs/<id>` +
`/runs` + the dock (Feed · Workflows · Runs added; the old items KEPT until the retirement) + History › Runs
(`runs:ui-golden` 65), U4 the editor `/workflows/<id>` (the canvas of the designer's draft: raw nodes, typed ports that
follow the model, media on the nodes, wires, move + resize into `definition.board`, the inspector, validation, the run on
the board; `editor:ui-golden` 642), U5 the Feed `/feed` (the gallery without the bar, "Run…", run groups + the run badge,
the lightbox's run block + "Run again" / "Run with…"; `feed:ui-golden` 48). Fable's glue: `src/lib/workflows/client.ts`,
`src/components/run/useRunSheet.ts`, `<RunSheet />` + ONE `<ToastHost />` in AppShell, `destOf` for the three routes,
`definition.board`, `POST /api/workflows/validate` (Validate never saves; Run saves first), the richer library cards (EF),
`RESERVED_SLUGS`. **Decisions for Daniel to confirm:** the Feed lives at `/feed` and `/` stays the Studio; the dock has 11
items for now (Feed · Studio · Characters · Workflows · Runs · Bulk · Batch monitor · Models · Trending · Agent · History);
the retirement = one redirect + four dock lines + the bars' deletion, on his word. **GATES (2026-10-08 ~01:40):** tsc 0 ·
lint 0 · **39 goldens** green · `wan:golden` 7/7 byte for byte · `npm run build` exit 0 with `/feed`, `/workflows`,
`/workflows/[id]`, `/runs`, `/runs/[id]` · the UI walk `design/showcase/workflows-ui-walk.mjs` 21/21, 0 console errors,
no desktop page scroll · **the morning page `design/showcase/workflows-ui/index.html` (45 screens).** Nothing committed.
**NEXT (morning):** Daniel looks at the morning page → design changes (iterate) → "commit and push" → deploy verify (etag flip,
`GET /api/video`, the trim route, the cron ticks turn 200 — `cron.job_run_details` + a Vercel log line, `workflows-walk.mjs` with
`MCP_BASE=https://www.realstagram.ai`, the UI walk on prod with `UI_BASE`) → the retirements after his confirmation. Open (docs/WORKFLOWS.md):
upload reuse within a run, the run core's caller key order and file names, async `importWorkflow` for shape-checked imports,
the first real raw upscale (a provider copy of the clip) is Daniel's check.

## Current state — 2026-10-07 (MODELS — any model for the agent, zero code per model; the provider never named; the Models page from the designer's handoff; the "sent" mark + job notes — **`c65e044` PUSHED + LIVE 2026-10-07**, prod walks 23/23 · 23/23 · 32/32; the paid gate next)
**Daniel's ask:** "everything available on the provider should be on Realstagram … for my agent through the MCP … just what
we're interested in (AI influencers; e-commerce later) … not in Bulk … a very simple playground … very agentic friendly …
don't mention Atlas anywhere — we are Realstagram and it just enables us." The plan (`~/.claude/plans/ok-good-very-good-quiet-
journal.md`), the contract **`docs/MODELS.md`** (the map; "As built" per slice), the types `src/lib/models/types.ts`, the curated
list `src/lib/models/curated.json` (67 ids, verified live), logs `opus5-changes/2026-10-07-models/{a-catalog,b-run,c-mcp,d-data,
e-no-provider-name}/`. **Built:** (A) the catalog = the provider's public catalog + its pricing list merged by id into a committed
snapshot (413 non-LLM models; names = the pricing page's; price tiers keyed to the inputs that select them; developer twins curated
instead of pricier siblings), per-model schemas fetched lazily and normalised to `FieldSpec` (select / switch / slider / uploads /
…), `validateInputs` (own-storage URLs or `data:` ≤ 3 MB only; every error at once), `estimateUsd` (the tier matching the inputs ×
seconds / images / characters), `npm run models:sync` with a drift report, `GET /api/models` + `/api/models/info`; (B) `startModelRun`
(the upscale pattern: refusals before any write, the row `mode "model"` + `params.run {model, name, kind, inputs = our URLs, sent,
estimate, note, outputs}`, inputs uploaded like Wan's, the stamp `atlas:<id>`), `getPrediction` on `/prediction` or `/result` with
every output, the settle's generic branch (all outputs mirrored to `output_<i>.<ext>`, posters, 90-min limit), `POST /api/models/run`;
(C) MCP **`list_models` / `model_info` / `run_model` (dry_run)** → **52 tools**, results via `get_job` / `wait_for_job` /
`list_jobs {mode: "model"}` (`output_urls` = every output), `presign_upload` takes audio; (D) History / Costs / the feed understand
the rows (titles "<name> · <kind>", inputs, audio outputs with a player, the Studio gallery excludes them, Reuse off); (E) **the
provider's name is gone from every user- and agent-facing string** (350 replacements; "on your key"; the key tools are
`list_keys` / `key_balance` / `add_key` / `rename_key` / `activate_key` / `remove_key`; refusal code `no_key` in MCP text; the public
meta description; the one URL that remains = the "Get a key →" link). **The designer's handoff came back the same night** (`design/handoff-agentic-2026-10-06/`: CHANGES.md, chosen layout 1a / phone 1c,
`Models.dc.html`) and two more slices built it: (F) **the Models page** `/models` (`src/components/models/`: picker 300 · schema-generated
form · run column 196 with the matched price tier and the designer's blocked words · runs under the form · a run lightbox with Reuse
/ Download · phone 1c; the dock item between Batch monitor and Trending; `POST /api/models/estimate`; History's and Costs' Reuse on a
run opens `/models?run=<id>`); (G) **the "sent" mark** (`params.sent {at, by, name}` — History's ↗ chip + a Sent pill + Mark sent /
Unmark in the side panel, MCP `mark_sent`), **job notes** (`params.note` + the designer's "Why" fold in the History panel and the
lightbox rail, `note?` on the four paid tools, MCP `set_job_note`) → **54 MCP tools**; our own TTS sample text. **Review pages and
Lessons PARKED** (Daniel: reviews happen per run, the agent builds each locally, a verdict changes nothing in the app).
**Gates (Fable, 2026-10-07):** tsc 0 · lint 0 · all 25 goldens green (mcp:models 104 · mcp:notes 48 · models 149 · models:run 107 ·
models:ui 75 · models:page 184 · history:ui 32 among them) · build exit 0 (`/models`, the four `/api/models*` routes, `/api/history/{sent,note}`)
· `mcp-models-walk.mjs` 23/23 (54 tools, free, dry runs only, nothing written, no provider name) · `models-walk.mjs` 23/23, 0 console
errors (the page as designed, Run never clicked) · `instant-walk.mjs` re-run (no `<video>` at rest anywhere). **LIVE (`c65e044`, 2026-10-07):** etag flipped after 102 s, fra1; the MCP walk on prod 23/23 (54 tools, a $0 token, dry runs only,
no provider name), the Models page walk on prod 23/23 (0 console errors), the instant walk 32/32 (`GET /api/video` 200, the trim
route 400 on `{}`, the poster route 200 own / 400 foreign, 0 storage 5xx). Keys keep their stored names (Daniel). **PAID GATE DONE (Fable, on Daniel's word, through the live MCP):** three runs on his account
— GPT Image 2 developer t2i $0.029, Seedream 4.7 t2i $0.03 (the image-via-video-endpoint case works), MiniMax H3 developer t2v $0.48 —
all completed in 33–37 s, rows / R2 / posters / estimates verified (docs/MODELS.md §5 has the detail). **NEXT:** Daniel's own use; the
former plan's gate text follows for the record — three tiny models through `run_model` on prod (`openai/gpt-image-2-developer/text-to-image` ≈ $0.004, `bytedance/seedream-v4.7/text-to-image` ≈ $0.03 —
the endpoint-differs-from-kind case, a short `ltx/ltx-2.5-pro/text-to-video` ≈ $0.05) → Fable verifies rows / R2 / posters / History /
Costs / week spend; the stored key names "Atlas key" → "API key" (one UPDATE on his word). **Phase 2 (Review pages, Lessons) PARKED by Daniel the same night:** reviews
happen per run and vary; his agent builds each review page locally from the app's data; a verdict changes nothing in the app. If
the posting hand-off ever needs tracking, it is a `set_job_note` tag ("picked for posting, round n") shown in History — on his word.

## Current state — 2026-10-06 (INSTANT — Daniel: "everything needs to be instant", for every future feature; Board + Describe REMOVED — `b86b086` PUSHED + LIVE 2026-10-06 evening, prod walk 32/32)
**The contract is `docs/INSTANT.md`** (the seven rules, the mechanism, "As built" per slice; plan + logs
`opus5-changes/2026-10-06-instant/`). **Measured on prod before:** the Studio's tiles drew their first frame from the mp4
(six `<video preload="auto" #t=0.5>` at a time → canvas) — range requests into uncached R2 objects (`cf-cache-status:
DYNAMIC`, ≈ 1 s per MB, two 503s on one load = black tiles), redone every visit; Vercel functions in `iad1` against
Supabase `eu-central-1` / R2 `EEUR` (characters 0.9–1.6 s for 2 KB, ×4 a load; auth/user ×7; the feed select ×6 ≈ 360 KB
each). **Built:** (A) every video on our storage gets a poster sibling `<key>.poster.jpg` (`src/lib/poster.ts` the pure
convention, `src/lib/posterServer.ts` the ffmpeg maker: by URL, longest edge 720, JPEG q3, immutable Cache-Control) made
at the settle (`wanSettle.ts`, after the mirror, before the flip, never blocking), the trim, the trending copy, the
browser's upload (`uploadClient.ts` captures the 0.5 s frame; presign `{ posterFor, size }`), and on demand
(`GET /api/media/poster?src=` → 302 `<poster>?v=`); `scripts/backfill-posters.mts` — **617 posters made by Fable, 0
failed**; `poster:golden` 98/98. (B) `src/components/ui/VideoStill.tsx` = THE video thumb everywhere (the poster through
`thumbUrl`, error chain resized → bare → ensure route → the old probe capped at 4; hover = a muted loop over the still;
never a `<video>` at rest) — swept through the Studio gallery (canvas + slot machinery gone), GenCard, CardMedia, the
bars' clip cards, Peek/Stack, every Bulk monitor and detail, History, Costs, Trending's grid and strip; LazyVideo
deleted; `media:ui-golden` 46/46 (allowlist of the only `<video>`s: players and stages). (D) `src/lib/clientCache.ts`
(`cachedFetch` dedupe + stale-while-revalidate + `invalidate` + `subscribe`), `fetchCharacters` / `fetchWardrobe`
through it with every writer invalidating, `src/lib/useUser.ts` (one `/auth/v1/user` a page), the Studio feed's
sessionStorage snapshot shown BESIDE the state until the mount's reads finish (the DB always wins); `cache:golden`
71/71. (C) **Board + Describe removed** (22 files, −4,967 LOC net: pages, routes, components, `lib/board`,
`lib/describes`, `lib/handoff`, History's Describes scope, Costs' describes lines, the MCP `reconcile` tool's describes
half, the dock items + BETA tag; `zipFiles` moved to `src/lib/zip.ts`; `/board` + `/describe` redirect to `/`; the DB
drop `supabase/phase-am-drop-board-describe.sql` is **APPLIED** (Daniel's word, evening; JSON backups of both tables in
`archive/local/db-backups/2026-10-06-*.json`; the `describe-inputs/` R2 prefix was already empty — nothing deleted). **Infra:**
Vercel functions → **`fra1`** (set via the API on Daniel's "fra1"; live at the next deploy). The Cloudflare Cache Rule
for `storage.realstagram.ai` (edge + browser TTL a year; 404 60 s; other 4xx/5xx uncached) is **APPLIED** (default-mode
retry on Daniel's word; the auto-mode classifier had refused the zone write).
**Gates (Fable):** tsc 0 · lint 0 · every golden green · build exit 0 clean (`/api/media/poster` traced with ffmpeg, as
are the webhook / reconcile / cron routes — the settle spawns ffmpeg now; sharp traced there too, a latent carousel
retry 500) · walk `design/showcase/instant-walk.mjs` 28/28: 0 `<video>` + 0 mp4 requests at rest on every page, 0
console errors, 0 storage 5xx. **LIVE (`b86b086`, 2026-10-06 evening):** etag flipped after 72 s, deployment READY; `x-vercel-id` says **fra1** on routes
and pages; the prod walk (`WALK_BASE=https://www.realstagram.ai node design/showcase/instant-walk.mjs`) 32/32 — 0 `<video>`
and 0 mp4 requests at rest on every page, hover/lightbox right, `GET /api/video` 200, `POST /api/video/trim {}` 400 (the
ffmpeg route loads), `GET /api/media/poster` own → 200 via the `?v=` redirect / foreign → 400, 0 storage 5xx; the newest
poster through cdn-cgi = 200 image/avif 11 KB. The Cache Rule and the drop migration were applied before the push. Open from the slices: `/api/account/keys` (the alias `/api/account/atlas-key` went with HK1, 2026-10-31) fires once per window focus (KeyMetaProvider —
route it through cachedFetch), a `useCharacters()` hook so background refreshes re-render, iOS poster capture untried,
dead `canvas.st-vstill` / `video.st-vprobe` CSS in stone.css.

## Current state — 2026-10-05 morning (CAROUSELS — Studio mode 4 + Bulk › Carousels; VERIFIED on localhost — Daniel's real carousel 8/8 + a 2-photo Bulk batch 4/4, face-hidden photo sent without the reference — committed + pushed on Daniel's word 2026-10-05 morning)
**What it is** (`docs/CAROUSELS.md` = the recipe, written by the SCRIPTS session after 55 Elena photos, prompts verbatim;
plan `opus5-changes/2026-10-04-carousel/PLAN.md`; the designer's handoff `design/handoff-image 4/CAROUSEL.md` + `Carousel.dc.html`;
the brief that went to the designer `design/loop/carousel/`): one real photo of a character → N new **3:4** slides "taken
seconds before / after" — same scene, outfit, body, framing, the character's face, a natural pose change per slide. **One
Gemini call** (3.8 Flash via OpenRouter, temp 0.4, app spend ≈ $0.004) reads the photo (shot type, **face full / partial /
hidden**, facts) AND writes the pose sentences for the chosen styles; the server fills the fixed template (`src/lib/carousel/
prompts.ts` — byte-identical to the doc, `npm run carousel:golden` holds it); **one Nano Banana 2 edit per slide**
(`google/nano-banana-2/edit-developer` on Atlas, 1K, **$0.028 a slide on the user's own key**, BYOK like Wan). Image 1 = the
photo, image 2 = the character's face reference — **not sent when the face is hidden** (the reading decides; the user never
toggles it). Styles any mix of **now** (≤ 2) · **big** · **moment** · **pro**, 1–6 poses per style; default all four × 2 =
**8 slides ≈ $0.23**. A slide Atlas's content filter blocks is **resent once on its own** (not billed), then shows as declined
with Retry. Elena's reference = the bottom-2 selfies sheet (upload it as a face version and star it, or pick it in the peek).
**Data:** one `generations` row per slide — `mode "carousel"`, `endpoint "atlas"`, `params.carousel` (`CarouselParams`:
the carousel id, idx/of, style/n, plan, photoUrl, faceAssetId, after the reading faceVisible/shot/sentence/useRef/keep/analysis,
retried, the Atlas `inputs` for the retry), `params.atlasUsd` 0.028, `params.analysisUsd` on slide 1, `r2_prefix
characters/{user}/{char}/carousels/{carouselId}`, the slide mirrored to `<style>_<n>.jpg`. No new tables (the old
`carousels` / `carousel_slides` tables of the removed pipeline stay untouched). The original is NOT a row (the photo URL).
**Server (A2, `opus5-changes/2026-10-04-carousel/a2-server/`):** `POST /api/carousel { ids, photoUrl, characterId,
faceAssetId?, styles, perStyle }` → `startCarousel` (`src/lib/carousel/start.ts`: refusals before any write, ALL slide rows
inserted first with `progress { phase: "reading photo" }`, the reading, `uploadMedia` the photo + the face ref, 4 submits in
parallel, stamp `atlas:<id>`; 409 same photo + character in flight; 428 `no_atlas_key`); `POST /api/carousel/retry
{ generationId }`; the settle is `wanSettle.ts` (mirror first, then flip; on a slide the terminal writes are also conditional
on the prediction the settle read; the auto-retry's claim takes the row off the old prediction — exactly one resend under racing
webhook / reconcile / cron; `params.resubmittedAt` restarts the orphan / 45-min clocks); `atlas.ts` `submitNanoEdit`
(`generateImage`, the doc's body key-for-key, 429-only retry); Costs / History / MCP week spend count the rows as BYOK.
**Bulk › Carousels (C, `…/c-bulk/`, `docs/BULK_CAROUSELS.md`):** the Photos screen's twin — photos × one character, one
carousel per photo; `POST /api/bulk/batch-carousel` + `generate-carousel` (`bulkCarouselServer.ts`, swap's claim machinery,
428 before any write; `bulk_items.generation_id` = the first slide row, every slide row carries `batch_id` + `params.bulk`);
engine `runCarousel` (2 photos at a time; an item's state = its slide rows: "5 of 8 slides", declined counts, failed only when
the reading failed), per-slide ↺, the zip (`<idx>-original.<ext>` + `<idx>-<style>_<n>.jpg`), `CarouselMonitor`, History ›
Batches "nano banana" + Reuse. Walk `design/showcase/bulk-carousel-walk/` 46/46, 0 console errors.
**Studio (B, `…/b-studio/`):** the fourth bar mode **"Carousel · Nano Banana"** (`BarMode`, BarTabs' drop-up + the phone seg;
`CarouselBar.tsx` on the Image bar's shell to the pixel — the photo card + the character card whose peek is "Face reference"
(her face versions, ★ default, "Sent only when her face shows in the photo."), the middle = `src/components/carousel/SlidePlan.tsx`
(the four style tiles with the designer's copy + −/+ steppers), the run column = "8 slides / + the original", "$0.028 / slide",
"8 slides ≈ $0.23 · on your Atlas key", Generate; blocked reasons in the designer's order); `useStudio().carousel`
(`useCarousel.ts`: the optimistic cards, one per slide, under the ids the server inserts the rows with); the gallery folds a
carousel's rows into ONE joined group at the newest slide's place (`groupCarousels`; GALLERY-BATCH's look, flows across rows;
the original is NOT shown); tiles = the Wan pending look (the photo blurred, drifting; tooltips "reading the photo" / "queued" /
"generating · moment 1 · 1:12"), done fades in, declined / failed with ↺ Retry (a slide whose reading failed shows "↺ Make
again" instead); the lightbox (`CarouselLightbox.tsx`): the stacked strip original first (1 / 9), the rail (This slide · The
photo · Face line · Kept · Slides and poses folded · cost · file), Download all · zip (00-original + 01-<style>_<n>.jpg) · This
slide · Retry slide · Make again; History › Images and the character page draw the same group. Phone: the sheets (the header
drops the model name for every bar — four modes no longer fit at 390 px). Walk `design/showcase/carousel-walk/` 33 shots,
88/88, 0 console errors; `scripts/carousel-ui-golden.mts` 27/27.
**D (per-style counts, 2026-10-05 early):** the designer gives every style its own stepper; the contract had ONE `perStyle` — D
adds `plan.counts` (the script's own rule: one Gemini call asking for the max, each style uses its first n) — see `…/d-counts/`.
**Gates (Fable re-ran after D, 2026-10-05 ~01:40):** tsc 0 · lint 0 · `carousel:golden` 185/185 · `carousel:bulk-golden` 108/108 ·
`carousel:ui-golden` 40/40 · wan:golden 7/7 + 41/41 · swap 2/2 · swap:bulk 77/77 · swap:ui 169/169 · swap:prompt 5/5 · upscale
108/108 · upscale:bulk 112/112 · mcp 119 / 212 / 88 / 203 · `npm run build` exit 0, no warnings block, the four routes listed ·
walks carousel 98/98 (37 shots) + bulk-carousel 50/50 (20 shots), 0 console errors · nothing staged. `next.config.ts` traces
sharp + ffmpeg for the four new routes (Fable's glue edit). Agents of the night: a1, a2, b, c, d — all finished.
**E (2026-10-05 morning, Daniel: "just do the same thing as we have for wan"):** the pending slide tile is the Wan card's
`GenTint` (the palette read off the original photo at the Generate click, the stage table, the 0.9 s leaving fade) — the
designer's blurred-photo texture is gone (`…/e-tint/`). Walk 108/108 (38 shots; `11b-wan-and-carousel-generating-dark` = the two
side by side, the same tint layers, only the colours differ). Known and accepted: a group's slides drift in step, exactly as a
×n swap group does (GenTint's seed hash). Gates after E (Fable): tsc 0 · carousel:ui 40/40 · swap:ui 169/169 · build clean (agent).
**Daniel's real runs (2026-10-05 ~04:25 / 04:41 UTC, localhost → prod DB + R2):** Studio: 8/8 slides completed (face full → the
reference sent, `analysisUsd` 0.0047 on slide 1, `atlasUsd` 0.028 each, `retried` 0, `settledBy reconcile` — no webhook on
localhost), the files on R2 as `<style>_<n>.jpg`, real JPEGs 570–730 KB. **Found + fixed:** Atlas's download URL answers
`application/octet-stream` on most slides — the mirror now stores slides as `image/jpeg` (`wanSettle.ts`, 1 line; the 7 slides of
the first run keep the octet-stream label — relabel on Daniel's word). Bulk: 2 photos × pro × 2 — 4/4 completed, the from-behind
photo read `hidden` → `useRef false`, no face input, the §2b prompt ("stays hidden", no "Image 2"); the batch row stayed
`running` after everything settled (the client marks `done` only while the monitor is open — swap / upscale behave the same; it
flips on the next open). Not yet verified: Atlas's webhook for `generateImage` (prod only), the Costs page line by eye.
**MCP (slice F, `opus5-changes/2026-10-05-mcp-carousel/`, docs/MCP.md "Carousels (2026-10-05)"): 10 tools → 49** — `plan_carousel`,
`generate_carousel`, `carousel_again`, `retry_carousel_slide`, `get_carousel`, `list_carousels`, `create_carousel_batch`,
`run_carousel_batch`, `get_carousel_batch`, `cancel_carousel_batch`; slide rows read as mode "carousel" in `list_jobs`; the same guard
as video (daily cap; a whole carousel = ONE in-flight job — `guard.ts` `inFlightJobs`); goldens `mcp:carousel-golden` 96, `mcp:golden` 127;
walk 21/21 on the admin account (where Daniel's real carousels live). Prod check of `4f77418` was 6/6.
**NEXT (Daniel):** Fable checks the rows
(`params.carousel`, the `atlas:` ids, `settledBy`), R2 HEAD on `<style>_<n>.jpg`, the Costs line, Atlas's webhook for
`generateImage`, the output content type — then a 2-photo Bulk batch; then commit + push + the prod check (`GET /api/video`,
`POST /api/video/trim`, and now `POST /api/carousel` with a bad body → 400 not 500).

## Current state — 2026-10-03 night (MCP Atlas-key tools — 39 tools; the R2 cleanup is prepared, Daniel runs it)
**Atlas keys through the MCP** (one Opus slice `opus5-changes/2026-10-03-mcp-atlas/`; docs/MCP.md "Atlas keys (2026-10-03)",
docs/ATLAS_KEYS.md): `list_atlas_keys` (id · name · last4 · active · created · live balance per key · this week's spend per key
by the Costs page's rule · which key the next generate bills), `atlas_balance` (+ "≈ N minutes of 480p"), `add_atlas_key`
(validateAtlasKey first; the raw key is in the input only — never stored in clear (AES-256-GCM, `atlasKeyStore.ts`), never echoed,
answers scrubbed), `rename_atlas_key`, `activate_atlas_key` (exactly one active), `remove_atlas_key {confirm}` (soft delete like
the route; removing the active key activates the newest remaining one with a warning; the only key → 428 warning; refused while
a job is pending on that key). Paused token: reads only. The balance route's mapping moved into `getAtlasKeyBalances`.
Gates: tsc 0 · lint 0 · wan:golden 7/7 + 41/41 · mcp goldens 119 / 212 / 88 / 203 · build clean · walks mcp-atlas 21/21 +
mcp-manage 38/38 (Daniel has ONE key: rename/activate/remove were golden-only live). **R2 + DB cleanup (Daniel: "anything
that's not live can go, even the archived"):** audit done read-only — bucket 20,148 objects / 51.4 GB; keep 2,020 / 6.1 GB
(every live output + siblings, all character pictures, the whole wardrobe, every upload of the last 14 days), delete 18,128 /
45.3 GB (all archived image-era generations, loras, carousels, test folders, unreferenced uploads). The classifier BLOCKED
Fable's deletes (DB + R2, "mass delete") → everything is prepared under `archive/local/cleanup-2026-10-03/` (gitignored):
`cleanup.sql` (archived generations / batches / items — backups of all 10,238 + 196 + 9,549 rows in `archive/local/db-backups/`),
`r2-delete-list.txt` (the 18,128 keys), `r2-keep-list.txt`, `r2-delete.mjs` (dry run by default; `--go` deletes 1,000 at a time
and logs every key). **DONE 2026-10-03 night on Daniel's repeated word (the classifier let the retry through):** R2 18,128 objects deleted, 0 errors
(log `r2-deleted.log`); DB: generations 606 left (0 archived), bulk_batches 38, bulk_items 399. Bucket after: 2,197 objects /
6.25 GB (characters 3.98 · uploads 1.56 · generations 0.63 · wardrobe 0.08 — the wardrobe grew 245 → 377 during the run: Daniel's
agent is uploading the SSD items through the connector).

## Current state — 2026-10-03 evening (wardrobe labels for the agent — 33 tools)
Daniel's wardrobe restructuring (`/Volumes/SSD 1TB/AIOFM/wardrobe_labels/labels.json`, 277 labelled pictures: category, folder
(casual · streetwear · lounge · going-out · gym · swim · fall-winter · dress · lingerie), garments, footwear, accessories, colors,
vibe, settings, season, coverage, tags, quality, notes, set) → **migration `supabase/phase-al-wardrobe-labels.sql` APPLIED by
Fable** (`wardrobe_items.labels jsonb`, `tags text[]` GIN, `labelled_at`). One Opus slice `opus5-changes/2026-10-03-wardrobe-labels/`:
`WardrobeItem.labels?/tags?`, `setWardrobeLabels` (merge | set; tags normalised lowercase, ≤ 40 × 40 chars; labels ≤ 8 KB),
`listWardrobeForUser` filters (tags @>, any_tags &&, category/quality/label_folder/season via `labels @>`; color/setting/unlabelled
in memory), MCP `wardrobe_label` + `wardrobe_label_many` (≤ 50; a foreign id refuses the whole call), `list_wardrobe` filters +
`tag_counts`, `save_to_wardrobe {labels?, tags?}` (one call per new labelled item). **Daniel's rule: tags live in ONE place in the
app** — the finder's search box matches tags + the label's name/category/colors/vibe; no chips, no editor. The reorganising itself
is done BY DANIEL'S AGENT through the connector (he said "with MCP"): the paste-ready instruction is in the chat log — move/rename/
label the 65 existing items by sha1 (manifest in REALSTAGRAM-AUTOMATION), upload the 212 SSD-only ones via presign_upload +
save_to_wardrobe, old "elena and valentine/…" folders end up empty, nothing deleted. Gates: tsc 0 · lint 0 · wan:golden 7/7 + 41/41 ·
mcp goldens 119 / 212 / 88 / 141 · swap goldens unchanged · build clean · live walk 19/19 (one item labelled and restored).

## Current state — 2026-10-03 later (MCP manage tools — 31 tools)
Daniel's agent, connected live, reported it could add wardrobe items but not rename / move / delete, and Daniel asked for full
editing of the wardrobe and of characters. One Opus slice `opus5-changes/2026-10-03-mcp-manage/` added `src/lib/mcp/tools/manage.ts`
(10 tools: `wardrobe_update` / `wardrobe_rename_folder` / `wardrobe_move` / `wardrobe_delete`, `character_create` / `character_update`
/ `character_delete`, `character_asset_add` / `character_asset_update` / `character_asset_delete`; every delete needs `confirm: true`
and is refused on a paused token; deletes remove ROWS only, files stay — exactly what the app's own deletes do) and moved the
wardrobe / characters / assets route logic into `wardrobeServer.ts` + `charactersServer.ts` (routes byte-identical in behaviour).
docs/MCP.md "Manage tools (2026-10-03)". Gates: tsc 0 · lint 0 · wan:golden 7/7 + 41/41 · mcp goldens 119 / 212 / 88 / 84 ·
swap + upscale goldens unchanged · build clean · live walk 38/38 on the daniel account (created, edited, deleted its own test
rows; Daniel's rows byte-identical before/after). Decision noted: `character_asset_add.url` / `avatar_url` accept any own picture
(not only the character's folder) — fine until retention ever deletes `uploads/`.

## Current state — 2026-10-03 (Trending: the source rule + Highlights; uncommitted, gates green)
**Adam's two changes of 2026-10-03 (one Opus slice `opus5-changes/2026-10-03-highlights/`; docs/TRENDING.md "Highlights
(2026-10-03)" + the source-rule note).** (1) **Source rule:** `source` is the ONLY discriminator between the Trending tab and a
profile library (`shape.ts inTrendingTab` / `inLibrary`): the agency reader drops `source: "profile"` items from `/trending`
(defensive — Adam removed 90 such reels on his side without `item.deleted`), a `profile:…` id with `source: "telegram"` is a
trend (shows the submitter + note; two live cases `Dd-ASSQDx3l`, `Dd-HQT7ggIL` "do not reproduce"); the client applies the rule
before local marks; the 60 s server cache keeps the copy with the newer `updated_at`; older done-marks don't survive a source
flip. (2) **Highlights:** `GET /api/v1/profiles/{handle}/highlights` → `profileHighlights` (a sibling `TrendingHighlightsSource`
on `getSource`; agency + mock), route `GET /api/trending/profiles/[handle]/highlights`, a third seg item **Reels | Posts |
Highlights n** (`&kind=highlights`; disabled for TikTok profiles "Instagram only"), one block per highlight (cover · title ·
"7 photos · 11 videos · scraped …" · Download all), a 9:16 grid with ▶ + duration badges (poster thumbnails), a download button
on every tile (bottom-right, always visible; 36 px on phone), the viewer = MediaLightbox (its own ↓ hidden; ours in the top bar,
the rail and on `D`). **Downloads go through OUR storage** (`copy/route.ts` takes `{highlight, media}`; Adam's media host sends
no CORS header to realstagram.ai, so his "fetch → blob" recipe cannot work in our browser): single file = our copy, byte-identical
(sha256-checked in the walk), named `{handle}-highlight-{slug}-{n}.ext`; Download all = ONE zip (the 2026-09-30 rule) with a
manifest; a re-scrape since the page loaded → 409 → toast + reload. Walk 59/59 on the live feed (coral.sharon's 3 highlights),
0 fetches to Adam's host, 0 console errors. Gates: tsc 0 · lint 0 · wan:golden 7/7 + 41/41 · the 3 MCP goldens unchanged · build
clean. Open: coral.sharon's highlights are all titled "Highlights" → duplicate file names (the browser numbers them; adding the
id to the name is a one-liner if wanted); ask Adam whether `status` resets when a retired profile reel is re-submitted as a trend.
Walk R2 writes (copies only, ≈ 13 MB) under `uploads/<daniel>/trending/highlight_instagram_…/`.

## Current state — 2026-10-02 evening (the MCP server + the Agent page; uncommitted, gates green)
**Daniel's ask:** an agent on his Claude subscription that does the generating while he chats. **Built as a remote MCP server on
the app** (`POST /api/mcp/<token>`, 21 tools over the existing server libs — contract `docs/MCP.md`; three Opus slices
`opus5-changes/2026-10-02-mcp/{auth,read,act}/`, PLAN.md = the binding contract) + the **Agent page** `/agent` (dock item under
Trending): a Connect page only — the URL (full once, masked after; New token = rotate), three connect cards (claude.ai
connector · `claude mcp add --transport http` · VS Code), Safety (Agent on/off · Daily cap · Jobs in flight), Status, Revoke.
**No rules in the app** (Daniel keeps them where he chats). **Migration `supabase/phase-ak-api-tokens.sql` APPLIED by Fable
2026-10-02** (new table only; the browser role never reads token_hash). Control model: chat-driven on demand (claude.ai, Claude
Code, VS Code); from Claude Code on the Mac the agent can also `presign_upload` local files. Tools: budget 2 · read 8 (incl.
`wait_for_job`, `presign_upload`) · trending 6 · `write_video_prompt` (preview) · act 4 (`generate_video` takes NOTES only — Gemini
always writes the prompt server-side; `generate_image`, `upscale_video`, `save_to_wardrobe`). Every agent row carries
`params.via = {token, tokenName, at}` (the start cores gained `extraParams`). Guard: daily USD cap per token (rows stamped
`via.token`, UTC day) + the account's in-flight count (last 24 h) + paused; best-effort (named gaps in docs/MCP.md).
Gates: tsc 0 · lint 0 · wan:golden 7/7 + 41/41 · mcp:golden 119 · mcp:read-golden 212 · mcp:act-golden 88 · upscale 108 · swap
169/77 · build clean (`/agent`, `/api/mcp/[token]` listed, ffmpeg traced) · live smoke 31/31 + walk 16/16 on :3005 (tokens minted
and revoked, every read tool, act tools refused by a $0 cap / 0 in flight, no rows written). **Unproven: a real paid call through
the connector (Daniel's first run) and how long claude.ai waits on a 30–90 s generate_video.** Fable's glue: middleware,
next.config `/api/mcp/*`, package.json scripts, Dock + AppShell, the three `extraParams` lines, SDK install. Designs considered:
two artifact rounds (console/dashboard variants rejected; Daniel: "a dedicated page just showing how to connect").

## Current state — 2026-10-02 (Trending: profile posts + status seg)
**One Opus slice `opus5-changes/2026-10-02-profile-posts/`; docs/TRENDING.md "Profile posts (2026-10-02)".** Adam's new feed:
`GET /api/v1/profiles/{handle}/posts` (carousels; a single photo = a carousel of 1; a carousel may hold video slides),
`post_count` on `/profiles`, `/trending/{id}` resolves post ids, webhook `item.created` for posts (our handler is ack-only, no
change). Ours: `profilePosts` beside `profileReels` in the source (agency + mock; each library keeps only its own type — never
mix), route `GET /api/trending/profiles/[handle]/posts`, a profile's header "Profiles › @h · 257 reels · 225 posts", a **Reels |
Posts** seg with mono counts + hint ("Videos only." / "Photos and carousels."), then the **Todo | Done | All** status seg
(Adam's order; `&kind=posts`, `&status=done|all` in the URL), the grid grouped by MONTH inside a profile (`TrendingGrid
groupBy`; the Trending tab keeps day groups), carousel tiles with slide badges, the rail plays video slides, "Send slide to
Bulk › Clips" for a video slide (new path, shared with the Trending tab), the selection bar counts carousel video slides.
**Adam's profile endpoints IGNORE `status=`** (probed read-only: same page + total for todo/done/all) → the status split is
CLIENT-SIDE over loaded pages; Load more in a filtered library scans up to 8 pages of 100 per click until 50 matches or the end.
Ask Adam for server-side `status=` + `model=` on both profile endpoints (same semantics as /trending) and we switch. Not built:
the model picker inside a profile (Daniel: just the status seg). Unverified: a Send of a carousel video slide end to end
(copies to R2); phone width. Gates: tsc 0 · lint 0 · wan:golden 7/7 + 41/41 · build clean · walk 55/55, 0 console errors.

## Current state — 2026-09-30 evening (Bulk › Upscale + per-clip Misc)
**Bulk › Upscale (two Opus slices `opus5-changes/2026-09-30-bulk-upscale/{server,ui}/`, contract `docs/BULK_UPSCALE.md`):**
batch kind `upscale` on the Bulk › Photos pattern — `POST /api/bulk/batch-upscale {clips[], resolution}` (own-storage clips ≤ 50,
each ≤ 60 s / 200 MB, HEAD-checked at create; the same clip twice is refused; a double Queue within 60 s returns the existing
batch via `params.fingerprint`) + `POST /api/bulk/generate-upscale {batchId, itemId}` (key → belt → claim → `startUpscaleJob`
with `bulk`; a refused key stops the engine with Atlas's words, no clip blamed); engine `runUpscale` 8 in flight, settle via
Realtime + the 6 s reconcile + the webhook (no 3 s poll — an upscale has no live progress); `upscaleBatchView` / `upscaleSeedOf`;
golden `npm run upscale:bulk-golden` 112/112. UI: Bulk's tab row is the SAME drop-up as Studio's (Clips · Wan 3.0 | Photos ·
Qwen 2.1 | Upscale · BytePlus; other modes locked while a Queue run is on), the Upscale screen = ClipGrid (whole clip, no trim)
+ `BulkUpscaleBar` (Output card, facts, one Resolution cell, "≈ $x · n clips · on your Atlas key", "Queue n clips ⌘⏎"; uploads
happen at Queue; draft `rs.bulk.upscale.draft`), `UpscaleMonitor` (badge per row, Retry, Cancel, zip, Reuse) + `UpscaleItemDetail`,
History › Batches "n of m clips upscaled · $x" + Reuse. Walk 121/121, 0 console errors. Fable's glue: package.json script,
next.config tracing for both routes, ClipGrid `addHint`, the `.st-cliptile.bad::before` ring fix (Clips too).
**Per-clip Misc (one Opus slice `opus5-changes/2026-09-30-bulk-clip-misc/`; docs/CHARACTERS_BULK_WAN.md "Per-clip Misc"):**
`clips[i].overrides.props` — absent = the batch's Misc, a list = THIS clip's instead (empty = none; `null` → 400); read by
`readClipLooks` through `readWanProps` (errors prefixed with the clip), snapshotted on the item (`WanItemParams.props`),
applied by `wanItemJob` (tokens renumber per clip), Reuse carries it; the clip sheet gains a Misc section (PropsGrid + the
finder over the whole wardrobe, "Use the batch's Misc"), the clip tile badge reads "own misc" / "own notes · misc" (Fable's glue),
WanItemDetail shows "… · this clip" / "… · batch's", the Wan monitor rail says "Misc". 41 new pure checks in `scripts/wan-golden.mts`
(the 7 prompt cases untouched). **UNWALKED:** the sheet's Misc section UI — the agent's walk login was blocked by the classifier
and Fable's re-run of it too; `design/showcase/bulk-clip-misc-walk.mjs` runs with `WAN_PASS` (Daniel). Not built: editing several
selected clips' Misc from the bar at once (the store setters take `ids`; NOTES §6 has the exact BulkBar edit).
Gates at the push: tsc 0 · lint 0 · wan:golden 7/7 + 41/41 · upscale:golden 108/108 · upscale:bulk-golden 112/112 ·
swap:bulk-golden 77/77 · build clean. **Still unproven: any real upscale on Atlas (Studio or Bulk) — Daniel's first run.**

## Current state — 2026-09-30 afternoon (Upscale + Trending)
**Upscale (Studio's third mode; two Opus slices `opus5-changes/2026-09-30-upscale/{server,ui}/`, PLAN.md = the contract;
contract as built: `docs/UPSCALE.md`).** BytePlus video upscaler on Atlas (`byteplus/video/upscaler`, $0.003 per output
second, the user's own Atlas key), v1 fixed to standard · high bitrate · common scene · 60 fps; the only choice is 720p |
1080p (Daniel: "our winner was BytePlus 720p/60fps"). Row `mode = "upscale"`, `provider_job_id = "atlas:<id>"` (Wan's
prefix, so the webhook / reconcile / cron settle it unchanged), `params.upscale {engine, toolVersion, resolution, fps, bitrate,
scene, sourceId, sourceUrl, sourceSeconds, usdPerSecond}`, mirror at `<row prefix>/upscaled_<res>_60fps.mp4` (byte for byte,
never re-encoded). `POST /api/upscale {id, resolution, sourceId | url}` — row first, duplicate claim (same source + resolution
in flight → 409), own-storage only, source ≤ 60 s / ≤ 200 MB (agent's limits, one constant each in `upscaleStart.ts`).
`UPSCALE_VIA_ATLAS_UPLOAD` switch (off) uploads to Atlas first if BytePlus can't fetch our URL. Golden `npm run upscale:golden`
108/108 (request body deep-equal with `~/Projects/SCRIPTS/video_upscale.sh`'s jq output + settle/start end to end, mocked).
**Side fix in `atlas.ts` getPrediction:** Atlas answers a FAILED task with HTTP 400/500 and the task in the body — the poll
treated that as transient, so a failed Wan job showed "generating" until the 2 h give-up; now it fails with the reason.
UI: the mode row is a DROP-UP (Daniel; the header's `Popover` menu, opens above the bar, ✓ on the current mode; phone keeps
the seg), `UpscaleBar.tsx` (clip card as the Video bar's, no trim · Output card · facts pane · one Resolution cell · cost ·
"Upscale ⌘⏎"; draft `rs.upscale.draft`), `useUpscale.ts`, `UpscaleRailParts.tsx` (source · engine · output · length · cost ·
file · Download original · Upscale · Run again), tile badge "720p · 60fps", lightbox "Upscale" on any done video, History
(Videos pill includes upscales, Reuse = Run again), Costs kind "upscale". Fable's glue: next.config tracing for /api/upscale,
useSpend (video row + Atlas pricing), clear-failed (both modes), useJobsFeed (video hydrate includes upscale + an "upscale"
filter), StudioNext mount (agent-applied, kept), package.json script. **UNPROVEN until Daniel's first real run:** BytePlus
fetching our storage URL, the webhook for this model, Atlas CDN speed on the mirror. Follow-ups: client-side blocker for the
60 s / 200 MB limits; collapse `useUpscale`'s duplicate helpers onto `jobs.ts`'s.
**Trending — LIVE (the Trending Fable session, 2026-09-30; pushed `4aa2e75` → `aff1140` → `c41b973`, all verified on
prod: etag flip, `GET /api/video` 200, `POST /api/video/trim` 200, the page on the live feed, 0 console errors).** Contract
as built: `docs/TRENDING.md`; plan + every slice's NOTES/patch/shots: `opus5-changes/2026-09-30-trending/`. `/trending` =
the Ascensus agency app's feed inside Realstagram, Stone look (History's head / bar / day-grouped grid at 4 per row, the
side panel), two scopes: **Trending** (the Telegram picks) and **Profiles** (the accounts the agency follows → cards with a
market seg built from their countries → a profile's library: same grid, panel, multi-select, sends). The **Model chip is the
primary control** ("All models" default, mirrors Adam's UI): with a model X the list = reels assigned to X, split in the
page into Todo (X ∉ `models_done`) / Done (X ∈ `models_done` or retired), foot + bar say "Done for X"; with All models
Todo / Done = the agency's status, reels done for some models stay in Todo un-dimmed with an "Elena · Aria" pill, foot has
Retire (done for every model) + "Done by…" (picker). Panel: media, Assigned (Adam's suggestion, read-only) + Done by
(toggles), caption, tags, KV rows. Actions: Send to Bulk › Clips / Photos, Use as Studio canvas (the files are copied byte
for byte to `uploads/{user}/trending/{item}/` first, HEAD-and-reuse; a Send marks the item done for the chosen model only),
Download (one file) / Download n (ONE zip via copy-then-`zipFiles`, Adam's media host has no CORS), Copy caption. Multi-select
= ⌘/⇧ + the Selbar (Send n reels / n carousels as one Bulk batch ≤ 50, Download n, Done for X (n) / Retire n / Done by n…).
Server `src/lib/trending/` (agency source behind `TrendingSource`, mock from the user's own storage when the key is unset,
defensive reader for Adam's real shape, copy with a 512 MB cap + DNS private-range check + manual redirects); routes
`/api/trending` list · meta · [id] PATCH {status | models_done} · copy (single + `{items}`) · profiles · profiles/[handle]/reels ·
webhook (bearer `TRENDING_WEBHOOK_SECRET`, ack-only, middleware lets it through). Env in `.env.local` AND Vercel prod+preview
(set by Fable via the token): `TRENDING_API_URL`, `TRENDING_API_KEY`, `TRENDING_WEBHOOK_SECRET`. Dock item with the Ascensus Λ
tag; head chip "Λ Ascensus · ● connected" (live). Gates at the last push: tsc 0 · lint 0 · wan:golden 7/7 · harness 105/105 ·
build clean · logged-in walk `design/showcase/trending-walk.mjs` 138/138 on the live feed, 0 console errors (walks need
`WAN_USER=admin WAN_PASS=…`, PATCHes to the agency are intercepted, copies only with `TRENDING_WALK_COPY=1`). **Open with
Adam:** confirm `PATCH { models_done: [...] }` replaces the list (Daniel's first real "Done for Elena" click is the test; his
error text surfaces verbatim); `not_done_by=` filter (ours is wired, off — `NOT_DONE_BY_FILTER`); CORS on the media host
(then zips go direct); who/when a mark was made (his UI has it, his API doesn't); the profiles' "mark as posted" per model
when he builds it. The webhook stores nothing (the `since` poll is the source of truth) — storing pushes needs a table.

## Current state — 2026-09-30 (reference pick + Misc; uncommitted, gates green)
**Two Opus slices, `opus5-changes/2026-09-30-refpick-misc/{refpick,misc}/` (PLAN.md at the folder root); tsc 0 · lint 0 ·
wan:golden 7/7 · swap:bulk-golden 77/77 · swap:ui-golden 169/169 · build clean · walks refpick 134/134 + misc 26/26, 0 console
errors.** (1) **Wan reference pick** (Daniel: "no forcing default for Wan, same as Image, and Bulk too"): the Video RefsPanel and
Bulk's new person panel (`BulkRefsPanel` in `BulkBar.tsx`) show every saved version under Face / Body / Expressions — ring = in
use, ★ = the character's default, click = use it (Studio: "this video only", kept per character in the video draft `refPicks`;
Bulk: seeded from that draft, sent as `refAssets` on `POST /api/bulk/batch-wan`, which validates each id against the caller's
character + role and overwrites the snapshot's picture — old batches unaffected). The strip is one shared component
`src/components/bar/RefVersions.tsx`, extracted from the Image peek (byte-identical HTML before/after). A deleted version falls
back to ★; Reuse rings by URL; Make default / Undo clear the pick. Bulk Reuse carries `refUrls` (batchData + bulk-handoff).
(2) **Misc** (props → "Misc", a wardrobe folder): `WardrobeKind` gains `misc` (prefix `wardrobe/{user}/misc/`, presign scope
`misc`), the finder has an Outfits | Backgrounds | Misc seg + a Characters-page "Misc" opener, the bar's grid is titled "Misc
n/6": "+" opens the finder (pick or upload into the library), a drop uploads into Misc first, then the label dialog; both hooks
gained `addPropUrl`. **Migration `supabase/phase-aj-wardrobe-misc.sql` NOT applied yet** (constraint name verified live:
`wardrobe_items_kind_check`); until then a Misc upload shows "Upload failed — <file>: run supabase/phase-aj-wardrobe-misc.sql"
and nothing crashes. Prompt wording untouched. Fable's glue: `bulkWan.ts` `Exclude<WardrobeKind,"misc">` ×2, the seed patch.
Left as is: the file-based `addProp` in both hooks has no callers (delete on a later pass). Also today: the Trending connector
spec sent to the agency dev (API: list/meta/optional PATCH, direct media file URLs); a second Fable session scaffolds the page in
new folders only (`src/app/api/trending/`, `src/lib/trending/` seen untracked).

## Current state — 2026-09-29 (the Swap night: Qwen 2.1 BFS on RunPod + the app's server side)
**Not pushed yet (tree = `2849b58` + this work, uncommitted, gates green: tsc 0 · lint 0 · wan:golden 7/7 · swap:golden 2/2 ·
swap:prompt-golden 5/5 · build — see the wrap-up).** Daniel's decision 2026-09-28: images come back as **"Swap"** — the ComfyUI
specialist's Qwen Image 2.1 BFS full-body swap (a saved character's face/body/expressions pictures + an optional outfit + a canvas
photo → the character in that photo; BFS head LoRA, no per-character LoRA; a LUT stage grades the result towards the canvas).
**Worker DONE (slice 1 + v2):** repo `github.com/workordie/qwen21-bfs-worker` (private; `~/Projects/qwen21-bfs-worker`), image
`docker.io/diobrando0/qwen21-bfs:v2` (58.8 GB, everything baked), RunPod serverless template `5zckiyq977` + endpoint
`epbh9h3nygqkwb` on the RTX 5090 pool (`ADA_32_PRO`), 16 max workers, exec timeout 1200 s — on Daniel's PRIVATE RunPod account
(the unsuffixed `RUNPOD_API_KEY`); the old `krea-raw` + `sky` endpoints were deleted on his word. **PRODUCTION MOVED 2026-10-24 to the AGENCY's RunPod account** (Daniel: "shift the ComfyUI to the agency RunPod … exactly as we have on my private account"): template `crehwmzmr1` + endpoint `oqf9hrl5ft0ank` (same image v3, env, pool, 16 workers, timeouts) created from the account whose key is the local `RUNPOD_API_KEY_AGENCY`; Vercel `RUNPOD_API_KEY` + `RUNPOD_SWAP_ENDPOINT` now hold the agency values (prod + preview), redeployed, verified with one live swap (row ea75c3f6, 172 GPU s, the agency endpoint's job count +1). The private endpoint `epbh9h3nygqkwb` stays as the fallback (idle = free). Contract = the krea2 one (the
caller posts the whole ComfyUI graph + `r2_prefix`; LoadImage URLs on our storage only; outputs to R2), plus live progress
(`progress_update` → `/status` carries `{phase, stage/stages, step/stage_steps, steps_done/steps_total, pct, elapsed}`) and two
16-bit PNGs per image (`output_N` graded first, `raw_N`). Measured on the 5090: 80 steps ≈ 150 s warm ≈ $0.064/image, 40 steps
≈ 100 s ≈ $0.043; v2 reproduces the specialist's golden to 0.52/255. Handoff: `~/Projects/instances/qwen21/HANDOFF/`.
**App server side DONE tonight (two Opus slices, `opus5-changes/2026-09-29-swap/{plumbing,prompt}`):** `docs/SWAP_QWEN21.md` +
`docs/SWAP_PROMPT.md` are the contracts. Plumbing: `src/lib/runpod.ts` (revived, one account), `swapGraph.ts` (the worker's
template `src/lib/swap/qwen21_bfs.json` patched like the worker's client; `npm run swap:golden` = deep-equal with the worker's own
requests), `swapStart.ts` (row first, mode `swap`, `params.swap`, r2_prefix `characters/{user}/{character}/swaps/{id}`, then
RunPod submit with the webhook), `swapSettle.ts` (idempotent; `params.progress` while running; orphan 15 min / timeout 90 min +
cancel / give-up 2 h), routes `POST|GET /api/swap`, `GET /api/swap/status?ids=` (the UI's 3 s poll → Realtime), `POST
/api/webhooks/runpod` (token + job-id match), reconcile + cron settle swap rows beside Wan rows, `pricing.ts`
`SWAP_USD_PER_IMAGE {40: .043, 60: .054, 80: .064}`. Prompt writer: `src/lib/swapPrompt.ts` = the specialist's OpenRouter node
ported byte-exactly (template `src/lib/swap/bfsFullbodyTemplate.ts`, appends `swapAppends.ts`; `npm run swap:prompt-golden` 5/5
against fixtures generated from the node's own Python), `POST /api/swap/prompt` (Gemini 3.8 Flash, ≈ $0.01, the user edits the
result before `POST /api/swap`); one live call verified the seven-sentence structure. Characters need NO schema change: the swap
uses the character's default face / body / expressions assets and a wardrobe outfit as the clothing ref.
**Before the first prod swap:** Vercel has NO RunPod vars any more → add `RUNPOD_API_KEY`, `RUNPOD_WEBHOOK_TOKEN`,
`RUNPOD_SWAP_ENDPOINT` (on Daniel's word; local `.env.local` has them). RunPod balance ≈ $15.4 (Daniel tops up).
**Studio › Image UI DONE (2026-09-29 day, two Opus slices `opus5-changes/2026-09-29-swap/{studio-a,studio-b}`, gates green: tsc 0 ·
lint 0 · wan:golden 7/7 · swap:golden 2/2 · swap:prompt-golden 5/5 · swap:ui-golden 68/68 · build clean · walk 108/108 asserts):**
the designer's handoff `design/design_handoff_realstagram_2026-25sep/handoff-image/IMAGE.md` with Daniel's overrides (ONE click —
no review step, Notes only, extras per run never on the character, graded image only, no LUT control). Slice A (store + server):
`useSwapImage.ts` (the Image form: canvas drop/click/paste → `uploads/`, character, clothing = a wardrobe outfit, extras ≤ 5, task,
steps 20–80 by 5, batch 1–4, seed random/rolled, draft `rs.image.draft`), `useStudioState` `mode` (`rs.bar.mode`) + `generateImage()`
(the card lands on the click, POST /api/swap with `task`; the row is inserted FIRST with a "writing prompt" phase, Gemini writes the
prompt server-side, then RunPod) + `retrySwap` / `reuseSwap` / `reuseAsCanvas`, `useJobsFeed` 3 s `GET /api/swap/status` poll
while a swap runs, `studioJobs` swap helpers incl. `tickState`, `swapSlots.ts` (one slot resolver for prompt + graph), pricing
`estSwapSeconds`. Slice B (components): `BarTabs` Video | Image, `ImageBar.tsx` (+ `ImagePanels.tsx`, `bar/ImageRunColumn.tsx`,
`bar/ImageRefsGrid.tsx`, `PhotoCard` in `bar/Stack.tsx`; phone summary + sheet), `SwapTile.tsx` (the 40-tick pending card, tooltip,
done reveal + PNG badge with the green dot, failed at <stage> + Retry), gallery/header/lightbox on `galleryOf` (mixed videos +
images; the swap rail: task · canvas · references · settings · cost · file, prompt folded; Download original 16-bit PNG · Reuse as
canvas · Run again), `stone.css` additions. **Open after the UI:** `mergeRows` puts unseen rows first regardless of date (display
fix only in gallery/lightbox — the store fix is in `jobs.ts`); "Clear failed" clears video rows only server-side; 16-bit PNG
thumbnails via the Cloudflare transform are unverified until the first real run; Costs and History still treat swap rows as the
old image rows (Costs prices them by gpuSeconds correctly; the Gemini cent isn't counted). **Daniel's first real Image run is the
remaining gate** (the ticks live, the reveal, the 16-bit thumb, close-the-tab behaviour).
**Daniel's first real runs happened (admin account, 2026-09-29 ≈ 11:00 UTC): two ×2 swaps at 80 steps, completed, settled by the
poll, ≈ 295 GPU s each = $0.129 per pair; 16-bit thumbnails render.** Same-day rounds on top (all gated; walks on those real
rows): `copy-sweep` (tall Notes textarea, no helper text; every visible "Gemini" → "Prompt enhance"), `ref-pick` (pick a
reference VERSION per role in the Image peek — thumbs under each picture, ring = in use, ★ = the character's default that Video
keeps; remembered per character; sent as `refAssets`, stored on the row, restored by Run again/Retry; foot line "Image uses this
pick · Video keeps her ★ default"), `cards-2` (batch tile badge `1/n` that flips the tile in place, ← → too; single image = only
the green dot; video tiles get a hover ↓ Download; no "PNG" text), `lightbox-4a` (the designer's `design/handoff-image 2/
LIGHTBOX-BATCH.md` "Stacked strip": one full-size picture, a 96 px stack to its left — orig + outputs 1…n, 78×104 cards ±3°,
hover spreads, click / 0–n / ↑↓ pick, ← → still change rows; **Compare (C)** = the original under the picked output with a
draggable clip line; rail kept as built (who · inputs with tokens · notes · canvas · settings `80 steps · ×n` · seed · cost ·
file `2/2 · output_1.png` / `canvas · original` · Written prompt) + `Download 2` / `Download original` + `Download all n · zip`;
swap tile hover = ↓ Download only, Reuse lives in the lightbox). Fable's glue edits: the phone lightbox image width rule, the
rail note wording. Designer's folder for context: `design/loop/image-as-built/`.
**Later rounds 2026-09-29 (all gated):** `grid-groups` — done image batches render as JOINED GROUPS in the Studio grid
(`design/handoff-image 3/GALLERY-BATCH.md`: 3 px inside, 4 px inner / 14 px outer corners, span n columns, break across rows
newest-first, one name chip, no counters; the whole desktop gallery moved to gap 10 / corners 14, videos included — Daniel OK'd
it); the lightbox strip is PLAIN now (no tilt/spread; outputs 1…n then the original last; Compare kept); hovering a reference
thumb in the lightbox rail lights its tag in the prompt (videos `@ImageN`, images `<imageN>`). Older walks `cards-2-walk.mjs` /
`lightbox-4a-walk.mjs` check superseded UI and fail by design. `docs/SWAP_QWEN21.md` "as built" lags these rounds.
**Bulk › Photos DONE (2026-09-29 afternoon, three Opus slices `bulk-i` server+engine · `bulk-j` staging · `bulk-k` monitor; contract
`docs/BULK_SWAP.md`):** Bulk gets "Clips · Wan 3.0 | Photos · Qwen 2.1" tabs; photos upload to `uploads/`, the photos bar = the
Studio Image bar's parts ("Queue n photos"); `POST /api/bulk/batch-swap` (batch kind "swap", one item per photo, the refs
SNAPSHOT at create) + `POST /api/bulk/generate-swap` per item (the generate-wan claim, the one-click swap with Gemini inside,
random seed per photo stored on the item, `batch_id` + `params.bulk` on the row); the engine's `runSwap` (8 in flight) + a 3 s
status poll; `SwapMonitor` (ticks cards per row, joined groups when done, item detail with lit tags, the swap rail: recipe, refs,
counts, RunPod vs Prompt-enhance cost, zip, Retry, Send to Board, Cancel, Reuse these inputs; History Reuse enabled).
**REAL RUN VERIFIED (Daniel-authorised, ≈ $0.17): batch `0a15f410`, 3 photos × 1 at 40 steps on the admin account — all three
submitted in seconds (and finished even though the first test tab closed 10 s in), settled by the monitor's poll in ≈ 2:30,
334 GPU s = $0.147 + $0.022 prompts; the ticks moved live per row; zip / cost lines correct.** Fable's glue: the photos bar's last
visible "Gemini" → "Prompt enhance"; `docs/BULK_SWAP.md` etc. added to CLAUDE.md's Contracts. Follow-ups: per-photo notes /
outfit (like R8), the Board → Bulk photos hand-off, History's photos row truncation at 1440.
**Afternoon rounds 2026-09-29 (all gated; walks green):** `bulk-l` per-photo overrides in Bulk › Photos (click a photo → the bar
edits it: own clothing / own notes, "for p-002", "Batch’s", inherited at 55 %, "Mixed · pick to set all"; stored as
`bulk_items.params.overrides`, snapshot URL; the monitor shows what ran; "Notes" → "Notes for the prompt" in both bars) ·
`uniform` (Daniel's uniformity rule: the Image bar = the Video bar's shell to the pixel, measured before/after + an overlay;
`ImageRunColumn` folded into `RunColumn` (`image` cells); Bulk › Photos bar now = the Clips bar's shell; the canvas hover peek
shows the original photo; pending ×n batches are joined ticks groups from the first moment, 120 ms staggered reveal) ·
`tint-everywhere` (`GenCard.tsx`: the character page's row and History's tiles show the Studio tint blobs for running rows —
no ticks — the reveal + green dot, the red wash on failed). Stale walks that check superseded UI: `image-b-walk`,
`bulk-photos-walk` (partly), `cards-2-walk`, `lightbox-4a-walk`.
**PUSHED + LIVE 2026-09-29 ≈ 19:30 UTC: commit `d5c8d16` (100 files, 17 511 insertions) on `origin/main`; Vercel deployed it, then a
second deploy of the same commit once `RUNPOD_API_KEY` / `RUNPOD_WEBHOOK_TOKEN` / `RUNPOD_SWAP_ENDPOINT` were added to production +
preview (the first build had none). Etag flipped twice; prod checks logged in as `daniel`: GET /api/video 200 · POST /api/video/trim 200
(ffmpeg) · GET /api/swap 200 (limits batch 1–3) · GET /api/swap/status 200 · GET /api/characters 200 —
`design/showcase/prod-api-check-swap.mjs` (passwordless, prod domain). Also late: the LUT | no LUT switch in every image lightbox,
batch capped at ×3 (server refuses ×4: it exceeded the worker's 900 s), History + character page image batches as joined groups with
the swap lightbox stage, the History › Batches row layout fix. Left uncommitted on purpose: `next-env.d.ts`, the old stray
`archive/image-pipeline/workflows/krea2_raw_i2i.json` edit.
**Night 2026-09-29 — the "stuck at done" bug (Daniel's report: cards at "done · ≈ 0:00 left" that never display), FIXED + LIVE:**
root cause verified in prod (8 of 70 Bulk rows): the worker's final `progress_update("done")` is fire-and-forget in the runpod SDK
(1.12.0 in the v2 image; a daemon thread POSTs `{"status":"IN_PROGRESS"}` to the SAME job-done URL as the result) and could land
AFTER the result → RunPod kept the job IN_PROGRESS for good (later 404), no webhook, the row stayed `processing` at phase "done" with
its files already on R2. Two fixes: (1) **app `95ff62c` (pushed + live 19:37 UTC, etag flipped, prod check 5/5 routes 200 incl. the
ffmpeg trim)** — `swapSettle.ts` "settle from R2": when RunPod keeps a delivered job in flight (progress at phase "done"), cannot
report (404), or a timeout rule is about to fire, HEAD `<r2_prefix>/output_k.png` + `raw_k.png` (own folder only, ≥ 100 kB PNGs,
row ≥ 60 s old, never over a FAILED / CANCELLED / TIMED_OUT job) and, with every graded file present, the same "completed" write
as the normal path with `params.settledFrom: "r2"` (docs/SWAP_QWEN21.md § "Settle from R2"; offline harness 44/44;
`swap:bulk-golden` 77/77); plus the client fix (`jobs.ts` rank guard in `mergeRows`/`dedupeJobs` — a stale row never overwrites a
settled one; `useJobsFeed` keeps landed answers, bounded waits, self-heal; `swap:ui-golden` 169/169). Result: 7 of the 8 stuck rows
completed from R2 at 19:37:31 (`settledBy` poll/reconcile, 4 images each); `adad1b67` was failed by the OLD 2 h rule at 19:34:53,
2.5 min before the deploy — its 4 files are still on R2 (restore = a one-off DB update on Daniel's word; he said failed is fine).
(2) **worker v3** (`~/Projects/qwen21-bfs-worker` commit `9f960ad`, image `docker.io/diobrando0/qwen21-bfs:v3`): no "done"
update at all (the result is the done signal), the relay stops before delivery, the last send is DRAINED through the SDK's
`rp_progress._thread_target` on our own thread + a 2 s quiet period before the return (≤ $0.0009/job), tail phases throttled to
one update / 2 s, `runpod==1.12.0` pinned in a late layer (every v2 layer cached), endpoint env kill switch `PROGRESS_RELAY=0`
(no rebuild). Local test: 400 jobs, 0 late POSTs (the v2 handler: 30/30 stuck). Built on a vast.ai VM (GTX 1660 S, $0.07/h,
4 Gbit line: the v2 pull took 7 min, the build < 1 min with 27 cached layers; VM destroyed, vast credit $4.14). Template
`5zckiyq977` → v3 and all 16 workers rolled (max 0 until the pod list was empty, then 16; 0 v2 left) on Daniel's explicit word
(the classifier had blocked it twice as a production deploy). **Unproven: no real job has run on v3 yet** — Daniel's next
generation is the first; rollback = the template back to `:v2`. Logs: `opus5-changes/2026-09-29-swap/{stuck-done,settle-from-r2}/`.
RunPod balance $5.15 (≈ 80 images at 80 steps). Latent, not done: an unconditional submit stamp in `swapStart`/`wanStart`.
**Open / next:** the first real v3 job (watch the worker log line `progress: relay stopped … drained=True` and that the row settles by webhook);
restore `adad1b67` from R2 if Daniel wants it; RunPod balance $5.15 (top up); Board → Bulk photos hand-off; Costs cosmetics (the prompt-writer cent); `mergeRows` order fix;
stale walks (`image-b`, `cards-2`, `lightbox-4a`, `uniform` partly) to prune or refresh; rotate the vast.ai key + instance key shown
in tool output on 2026-09-28. (+ the Vercel RunPod env vars); Bulk images later; the character page keeps no image-only slots (Daniel). Before this: the UI (Daniel was designing it with the designer: generation bar, prompt step, pending states with the live
bar, result card graded/raw, character ref slots) — the plumbing agent's notes list what the UI must handle (Studio gallery shows
video rows only; `rowToJob` reads `params.seed`; `image_urls` = graded then raw; Reuse / Clear failed / Costs are video- or
image-shaped); Bulk swaps later; a torch 2.14 + cu130 v3 of the worker may be faster (needs driver ≥ 580 on the hosts).

## Current state — 2026-09-27 (after the design-loop day)
**Live on realstagram.ai** (everything pushed; last = `159f599` the mobile layout, morning of 09-27, then this wrap-up commit).
The day, in order (each paragraph below has the detail): the **design-agent loop** set up (`design/loop/` is the folder Daniel
attaches to the design agent; the designer answers with per-component change lists — it works) · Bulk parallel workers 8 ·
butt sizing toned down · **Sound on/off** per generation · the bar's Prompt view = Notes · **instant feedback** (the card lands
on the click) · **a sent job is sent** (inputs frozen at the click) · Bulk **tab note** · **bar round 2** (designer's 4b, 236 px,
one slot each, Notes | Prompt, Ratio | Sound) · **card 5a** (the clip's colours as a tint, no words) · lightbox download icon ·
**mobile phone layout** (≤ 700 px, same components, bottom tab bar, sheets; Bulk / Board / Describe / wardrobe manager
desktop-only). Gates at the wrap-up: tsc 0 · lint 0 · golden 7/7 · build clean. Artifacts: desktop loop
https://claude.ai/artifact/9yKJR9sFADGDonCFksruKX (screens from BEFORE the bar round 2 — re-shoot only on Daniel's word),
phone https://claude.ai/artifact/EVXU44xA7seofk4mXn2S6Z (current).
**2026-09-27 night — design collage without real media (Daniel's ask):** `design/showcase/collage-shoot.mjs` shoots 9 screens
on the dev server with every `<img>` / `<video>` / `<canvas>` rendered as a flat grey block with diagonal lines (a CSS filter + mask
injected at shot time — layout untouched, media never touched) and lays 6 of them out as `design/showcase/collage/collage-{dark,light}.png`
(3000 px wide; the six = Studio, Lightbox, Prompting sheet, a character page, Batch monitor, History; `node collage-shoot.mjs build`
re-lays without re-shooting). It mints the walk session itself: service key → `auth.admin.generateLink(magiclink)` → `verifyOtp`
→ the `@supabase/ssr` cookie (`base64-` + base64url JSON, 3180-char chunks) — **walks no longer need `WAN_PASS`**; read-only (every
non-GET `/api` → 418). Known gap: the Wardrobe finder step's selector (`.st-fold[aria-label^="Open finder"]`) did not match — not
in the six. No app code changed; nothing to commit besides this paragraph. Gates re-run at the wrap-up: tsc 0 · lint 0 · golden 7/7
(build skipped — tracked tree identical to `2849b58`).
**Open / next:** (1) the done-state card reveal + green "new" dot are unverified until Daniel's next real generation;
(2) "click and leave the tab" = server-side enhance + upload + submit via Next `after()` (Studio) and a server-run Bulk loop —
parked, Daniel's call; (3) the prompt's "Sound:" paragraph when sound is off (Daniel's wording, untouched); (4) Bulk tile +
monitor row card treatment (designer: not designed yet); (5) `params->>'settledBy'` check after a generation (webhook vs poll);
(6) images / Carousels rebuild on their own day. Daniel's rules added today: after a push verify and STOP (no unasked re-shoots);
"always use Gemini unless told not to" (prompt enhance runs on every Generate unless off in the sheet / hand-edited).

### 2026-09-26 (end of the cleanup + optimise + fixes day) — kept for the record
**Live on realstagram.ai tonight** (every commit is pushed and deployed; last = `fee66d9`, the dock BETA tags, ≈16:40 UTC; the wrap-up docs commit follows it):
the video-first Stone app on Wan 3.0 with Characters + wardrobe; today's cleanup (`archive/`, dead code gone,
Phase 1) and optimisation slices 1–6; the **image pipeline removed** (tag `image-pipeline-final`); the
production fixes (sharp + ffmpeg in the Vercel functions, Trim sheet, lens mark, Costs); the Bulk
double-submit guard; archived rows (admin account) + `Clear failed`; the Studio character dropdown; the batch
monitor's clip detail; **several named Atlas keys per account** with balances, combined "this week" and key
attribution on content; `params.settledBy` on settled rows. Daniel's live checks: Studio + Bulk Wan runs in
prod OK, a second key added / activated / renamed in prod OK. Open: whether the webhook or the poll settled
a prod row — the `settledBy` stamp answers it after the next generation; images + Carousels get their own
day later (priority video); design-agent loop setup tomorrow (regenerate `design/showcase/tour.mjs` for the
current app, publish as an artifact, tokens + components as the contract).

**Design loop, round 2 — DONE 2026-09-26 (later that day):** the folder Daniel attaches to the design agent is
**`design/loop/`** (untracked, like all of `design/`): `README.md` (what changed since the Stone handoff, how the
loop works, the open questions), `TOKENS_COMPONENTS.md` (tokens as built, shell geometry, every component with its
file, screens → components, the decided departures from the prototypes), `tokens-as-built.css` (the exact `:root`
+ light blocks of `stone.css`), `PROMPT_CONTEXT.md`, the reference media (`characters/`, `wardrobe/`,
`media-manifest.json`), and `screens/` = 28 screens × dark/light at 1440×900 2× with `manifest.json` (captions +
areas). Shot by `design/showcase/loop-shoot.mjs` (read-only walk: every non-GET /api answered 418; 0 console
errors, 0 page scroll); page built by `design/showcase/build-loop.mjs` → `design/loop/index.html`, published as
the artifact https://claude.ai/artifact/9yKJR9sFADGDonCFksruKX (screens as files under `web/`). Re-shoot after
every implemented round: `WAN_PASS=… node loop-shoot.mjs && node build-loop.mjs`, then republish.

**Bulk parallelism → 8 (Daniel, 2026-09-26, Fable's 2-line edit, uncommitted):** `WAN_ANALYZE_PARALLEL` 3 → 8 and
`WAN_SUBMIT_PARALLEL` 2 → 8 in `src/components/bulk/batchEngineCore.ts`; the monitor's ETA reads the constant, so it
follows. Gates: tsc 0 · lint 0 · golden 7/7. Watch the first big batch for Atlas 429s (they show as failed clips,
nothing charged, "Retry n failed").

**Butt sizing toned down (Daniel, 2026-09-26, uncommitted):** the videos over-did the butt; the bust stays. Two wording
edits in `src/lib/wan/`: `bodyWords.ts` butt big "a big round butt" → "a full, round butt", huge "a huge, massive butt" →
"a big, round butt" (lists follow: "full round butt" / "big round butt"); `templates.ts` ANALYZE_BODY_PROMPT no longer
rounds the butt up between two sizes ("For the waist and the butt, choose the closer size" — bust and hips still err
large). Goldens 02 / 04 / 06 regenerated with the new `npm run wan:golden -- --update` flag (writes a golden only
when it differs); `wan:golden` 7/7 · tsc 0 · lint 0. Fable's edits, no agent.

**Pushed 2026-09-26 evening — `f38b941` LIVE** (with `1bf1a5e` parallel 8 and `030e720` butt sizing; etag flipped in ~65 s;
prod check: `GET /api/video` 200, `POST /api/video/trim` 200). The commit = two Opus slices (`opus5-changes/2026-09-26-sound/`,
`opus5-changes/2026-09-26-notes-view/`): **Sound on/off** per generation — `WanSettings.audio: boolean` (absent = on),
a "Sound" cell under Ratio in the Studio and Bulk run columns (the column's gap 8 → 4 px to fit; Generate stays at the
bottom), validated as a boolean by `/api/video` and `/api/bulk/batch-wan`, stored in `params.settings.audio`, restored by
Reuse and by "Reuse in Bulk", "sound · off" fact row in History / lightbox / monitor detail only when off; the prompt's
"Sound:" paragraph is unchanged (Daniel to decide). **Notes view**: the bar's Prompt view = the "Add a short description"
checkbox + the Notes field (`NotesPane.tsx`; same state as the sheet's Notes); the full prompt is edited only in the
Prompting sheet; a blocked Generate for a bad edited prompt now opens the sheet. Behaviour unchanged: prompt enhance runs on
every Generate unless turned off in the sheet or the prompt is hand-edited (Daniel: "always use gemini unless told not to").

**Pushed 2026-09-26 late — `412b769` LIVE** (etag flipped ~65 s; prod check 200/200): **instant feedback** (Opus slice
`opus5-changes/2026-09-26-instant-feedback/`): the Studio's optimistic card is created on the Generate click, before prompt
enhance (`studioJobs.ts` stage "enhancing" | "sending"; tile words "enhancing the prompt" · "sending" · "queued" ·
"generating"); a failed enhance / refused submit paints the card failed with the verbatim reason + "nothing charged", ✕ on
hover, "Clear failed" clears it (a 500 after Atlas took the job only drops "sending" — the row's real status arrives);
Bulk: per-clip "uploading" / "✓ sent" / "upload failed" on the tiles, the Queue pill "Uploading N of M…" → "Creating the
batch…" (`RunColumn` `busy`). Walk `design/showcase/instant-feedback-walk.mjs` clicks Generate/Queue with EVERY write
intercepted (418 / mocks) — the only walk allowed to. Next: the designer's round-2 output → `design/handoff-2026-09-26/`
(INBOX.md = Daniel's words per change) → Fable's plan → Opus slices.

**Bar round 2 ("4b") — BUILT 2026-09-26 late, uncommitted, awaiting Daniel's look:** the designer's round-2 handoff lives at
`design/design_handoff_realstagram_2026-25sep/handoff-2026-09-26/` (CHANGES.md per component + sizes, `Studio Bar 4b.dc.html`,
`4b-studio-bar.png`) — the loop worked: he named the components from `design/loop/TOKENS_COMPONENTS.md`. Opus slice
`opus5-changes/2026-09-26-bar-round2/`: bar 300 → 236 (body reserve 296, panels at bottom 306), stack 262 with bigger
cards, Outfit / Background = one slot each + a folder button (rows, folder chip, search, "All", "+ Upload" left the bar;
`WardrobeRow` trimmed, `WardrobeView` + `NotesPane` deleted, new `BarSlots.tsx` + `BarPane.tsx`), Props 94 px 2×3, the pane
= "Notes | Prompt" seg (Notes default, remembered in `rs.bar.pane`; Prompt = click-to-edit + count + Reset + Copy), run
column 28 px cells with Ratio | Sound side by side and the blocked reason replacing the cost note, 2+ people: click a card =
select (3 px ring) + pin refs, the avatar pill on the outfit slot cycles; Bulk matched (Daniel's call; the designer had it
"not changed"). Docs: "Round 2 — the bar" section in `docs/REDESIGN_2026-09.md`; `design/loop/TOKENS_COMPONENTS.md` updated.
Gates tsc 0 · lint 0 · golden 7/7 · build clean · walk 42/42 (50 shots, both sizes, both themes, 0 console errors, no
overflow). After the commit: re-shoot `design/loop/` (`loop-shoot.mjs` + `build-loop.mjs`) and republish the artifact.
**PUSHED 2026-09-26 night: `7a0910e` (bar round 2) → `d4cc9a7` (sent is sent: `WanSnapshot` frozen at the click,
`buildPostBody`, the analysisTick effect + "inputs changed" refusal removed; an analysis that no longer matches the live
form still ships with its job and stays out of the sheet) → `5ec3378` (Bulk tab note: `TabNote.tsx`, monitor header
"Keep this tab open · N of M clips still to send" / "✓ You can close this tab · the videos finish on their own" / "Paused ·
press Resume to send the remaining N clips"; staging "Keep this tab open" while busy; the counts line drops "· you can
leave" while a note shows; `useBatchEngine` exposes `hydrated`). Each push: etag flipped ~60 s, prod check 200/200.
Slices: `opus5-changes/2026-09-26-sent-is-sent/`, `opus5-changes/2026-09-26-tab-note/`. `design/loop/GENERATION_STAGES.md`
written for the designer (every card / tile / row stage with timings and who drives it) — Daniel designs the card
animation next. Parked idea (Daniel's question "when can I leave the tab"): move enhance + upload + submit server-side
with Next `after()` so the card appears and the tab can close at once; Bulk's loop likewise — a later slice.
**PUSHED 2026-09-26 ≈23:00: `fe6a721` (card 5a) + `268fbe7` (lightbox download icon).** The designer's card round (his folder
`design/handoff-2026-09-26 2/`, `CARD.md` + `Generation Card.dc.html`; Daniel: the "Header" tab-hint variant, the pill in the
REAL Studio header): `cardTint.ts` (palette = the clip's first frame → 4 HSL-boosted tones; one shared rAF loop, paused when
hidden, stops when idle) + `GenTint.tsx` (4 blurred circles + feTurbulence grain, per-stage amp/scale/opacity, 0.4 s blends,
red mix on failure, 0.9 s fade at done); `VideoGallery.tsx` (no `.st-vstate` / clock / shimmer on the card; keep-tab dot;
▶ badge fade-in; reveal blur→focus; green "new" dot until first hover); `StudioHeader` `SendingPill` "n sending · keep this
tab open" (1.2 s fade-out at queued); `StudioJob.palette`. Rows finished before page load render as before; the tint starts
neutral for ~0.5 s until the palette is read (could be read when the clip lands in the bar — parked). The done reveal is
unverified without a paid run (Daniel's next generation shows it). Slice `opus5-changes/2026-09-26-card-5a/`; docs
"Round 2 — the generation card (5a)" in `docs/REDESIGN_2026-09.md`; `design/loop/GENERATION_STAGES.md` + TOKENS_COMPONENTS
updated by the agent. Lightbox: `MediaLightbox.tsx` "Download original" → a 30 px round download icon (Fable's edit).
RULE (Daniel, tonight): after a push, verify and STOP — no loop re-shoot / republish unless he asks.

**MOBILE (phone layout) — BUILT 2026-09-27 overnight; PUSHED `159f599` in the morning on Daniel's word ("looks amazing"), one commit incl. the Seed-row fix.** Daniel: "we have the
design system, just compact it for mobile" → the designer answered with `design/handoff-mobile-2026-09-27/MOBILE_CHANGES.md`
(M1–M12, per component) and Fable's brief `design/loop/MOBILE.md`; Opus slice `opus5-changes/2026-09-27-mobile/` (NOTES, patch,
the desktop layout-dump diff, 32 shots). One breakpoint `@media (max-width:700px)` in `stone.css` §8 + `src/lib/useIsPhone.ts`
(SSR false); new `ui/DesktopOnly.tsx`. Phone: bottom tab bar Studio · Characters · History · Costs · Account (the designer's
receipt icon), the document scrolls, panel edge to edge, every popover / side panel / sheet = a bottom sheet (visual grabber,
tap-outside / ✕ / esc), Studio gallery 3 per row, the bar collapsed above the tab bar (M1) → expanded sheet (M2) with cost + gear
+ Generate pinned, clip / person tap → sheet (Replace clip = camera roll via the file input), finder = full sheet in pick mode
(folder chips; manage = desktop only), lightbox = one column (video first, ✕ · Download · Reuse pinned, swipe ← → ↓),
History / Costs / monitor (rows as cards, rail inline, buttons pinned) / Account / Characters 2 per row (page read-only) /
Login (300 px band, 16 px fields) per M6–M12; `/bulk` `/board` `/describe` + the wardrobe manager show "Open this on a desktop".
Desktop above 700 px: 38/56 shots identical, the 18 gallery shots differ only by which tiles had drawn their frame (layout dumps
identical) — Fable eyeballed Studio + History after: unchanged. Phone walk 390×844 (33 screens × 2 themes) + 360×780: 0 horizontal
scroll, 0 overflow, 0 tap targets under 40 px (36 for pills), 0 console errors. `viewport-fit=cover` viewport export added in
`src/app/layout.tsx`. Fable's extra: the desktop Prompting-sheet Seed row bug (input 17 px tall — `.st-seed` lost to
`.st-sheet-grp{column}`) fixed with a specificity bump. Phone screens: `design/loop/screens-mobile/` (+ `narrow-360/`),
review page `design/loop/mobile.html` (artifact "Realstagram Phone"). Gates at the end: tsc 0 · lint 0 · golden 7/7 · build clean.
Open for Daniel: "Images" filter on desktop History (kept; old image rows still exist); props in the phone bar (kept).

### Earlier today (morning state, kept for the record)
**The app is video-first**: Studio › Video (the floating generation bar over a video gallery), Bulk ›
Clips (one saved character × many clips), Characters (references + wardrobe library), Batch monitor,
Board, Describe, History, Costs — the designer's "Stone" UI (`design/design_handoff_realstagram_2026-25sep/`,
contract `docs/REDESIGN_2026-09.md` incl. "As built"). Image generation, templates, Carousels and Bulk's
image / frames modes are **dev mode only** (hidden + 403 for everyone else; toggle in the Account
popover for allow-listed accounts). Video = **Wan 3.0 on Atlas Cloud** on the user's own key (BYOK),
prompt built from Daniel's templates (`src/lib/wan/templates.ts`, byte-identical: `npm run wan:golden`
7/7), "Prompt enhance" (Gemini 3.8 Flash via OpenRouter, ≈ $0.01, app spend) runs on Generate when on.

**Tree** (this machine, `main`): **PUSHED 2026-09-26 — `22cb45b` (11:52 UTC), then the archive commit `66aa440` the prod fixes `5a3aa58` (13:08 UTC), the double-submit fix `c92c537` (≈13:55 UTC), the archive-readers `66aa440`,
the Studio dropdown + Clear failed `8eff44d`, the monitor item detail `c360767`, the Atlas keys `43d3223`, the key-line + settledBy follow-up `d615b13`,
the key balances `e356d4a` and the dock BETA tags `fee66d9` (≈16:40 UTC) are on `origin/main` and LIVE on realstagram.ai** (Vercel production READY 11:53 UTC, `/login` etag flipped; the tag `image-pipeline-final` is pushed too). The 18 commits of the release: (the five below + `27fa2c7` + `a2da20a` + the 2026-09-26 cleanup/optimise commits `a00d17e` `79d1f6d` `da0ff1a` `8819b04` `57ad2b0` `e5c6de9` `397686c` `d0ec6d8` `5e33eb3` + this REPORT commit; see "Cleanup 2026-09-26" and "Optimise 2026-09-26" below) — `1b7e1e2` (Wan 3.0
+ OpenRouter, SKY removed), `0ca5d6b` (per-resolution pricing), `9dc414c` (REPORT), `a9a4703`
(characters · wardrobe · Bulk Wan · dev mode · props + editable-prompt infra) and **`27fa2c7`
"Redesign 2026-09 · Stone · video-first" (2026-09-26, 121 files)** = the whole redesign — slices R0 (Stone foundation) · R0b (14 s limit + `/api/video/trim`)
· R1 Studio · R2 Bulk + monitor · R3 Characters + wardrobe window · R4 History/Costs/Describe/Board/
Lightbox · R5 sweep + docs, then Daniel's fix rounds from trying it: **R6** (prompt editing with no token
rules — only non-empty and ≤ 20,000; skipped/unknown tokens are a hint line; the empty-prompt trap fixed;
Outfit and Background rows identical (`WardrobeRow`, "+ Upload" tile); bar proportions), **R7** (run
column = Resolution · Length Auto | Custom slider capped at the clip's length · ONE ratio cell that cycles
on click · smaller price · gear + Generate at the bottom; seed in the prompting sheet; every UI
"Gemini" → **"Prompt enhance"**, "Notes for Gemini" → "Notes"; no tile tooltip; no "Image · paused" pill
without dev mode; hover panels hug their media), **R8** (Bulk per-clip outfit / background: select clips
(click / ⌘ / shift / ⌘A / esc) and the bar's Outfit and Background slots edit the selection ("for 2
selected clips", "Batch's" link); 1:1 mini-thumb overlays on tiles; item snapshots in `bulk_items.params`
`outfit` / `background`; `wanItemJob` honours them; seed / Reuse carry the ids; no "trimmed" badge after a
trim), **R9** (a stale analysis is never merged into the prompt; a hand-edited prompt ships for any people
count — `wanStart` fills a default target then), **R10** (character **thumbnail** `characters.avatar_url`,
display only, `characterAvatar()`; migration `supabase/phase-af-character-avatar.sql` — **applied by Daniel
2026-09-26**), **R11** (wardrobe
window: nested folder tree, drag to reorder / move / nest, hover ✕ delete, no "Move to…"), **R12** (the
avatar at the Studio / Bulk call sites; nested folder names in the bar's folder chip), **R13** (the lightbox
rail and History's side panel show the prompt that shipped, with a "hand-edited" marker; every `@ImageN` /
`@Video1` thumb opens the full-size original in a new tab), **R14** (a realtime UPDATE without `params`
used to wipe the feed's stored params — fixed in `src/lib/jobs.ts`; the gallery chip / pills / lightbox
title read `character_id` → the characters list, then the job snapshot), **R15** (the person popover has
"This person": a name field + Woman | Man for unlinked people; the chip lists every subject ("Aria ·
Elena", nameless = "Person N"); pills match any subject position; "Videos with X" finds X as any subject
via `params.characterIds`; gallery tiles draw the first frame to a canvas and drop the `<video>` — the
CDN reset bursts came from stalled idle downloads; tiles are black until the frame draws). Per-slice notes +
patches: `opus5-changes/2026-09-26-redesign/<slice>/` (untracked). Gates on the tree at the last run:
`tsc` 0 · `lint` 0 errors (2 old carousel warnings) · `wan:golden` 7/7 · `build` clean. Every slice was
walked logged-in with Playwright (`design/showcase/r*-walk.mjs`, `stone-final.mjs`, `proto-shots.mjs`),
0 console errors, no page scroll, no paid action except one ≈ $0.01 analysis.

**Done 2026-09-26**: the phase-af migration (Daniel, column verified); **Gate 5 passed** (below); the
commit `27fa2c7`. **Pending, in this order**
1. **Push — DONE 2026-09-26 11:52 UTC** (`22cb45b`, deploy READY 11:53, etag flipped). `OPENROUTER_API_KEY` was
   set in Vercel (production + preview) beforehand. Next: Daniel runs ONE paid Wan generation in production
   and Fable confirms the row settles via `/api/webhooks/atlas` (DB check with the service key); then the
   RunPod sky endpoints and the RunPod / `DEV_MODE_ACCOUNTS` Vercel env vars go, on Daniel's word. (Original
   plan was: push (all 5 commits go together); verify the deploy by the `/login` etag; confirm a prod Wan row settles
   via `/api/webhooks/atlas`; then the RunPod sky endpoints `pqsh8ifjsf22qs` / `5ht3w7dyd03cvy` can be
   deleted.
2. Gate 5 as run:
   - Live: Studio video from the new bar (a prop, a hand-edited prompt): **PASSED 2026-09-26 06:13 UTC** —
     row `a0b98c5e`, completed in 3 min 15 s, `params.promptEdited = true` (prompt 5,140 chars beside the
     5,053-char composed one; prompt enhance does not run over a hand edit, so `analysisUsd 0`), 1 prop,
     outfit + background, `character_id` set, mp4 at `characters/{uid}/{cid}/videos/{id}/output_0.mp4`
     (HEAD 200, 5.4 MB), 9 s · 480p · 9:16, $0.55 on the Atlas key; Reuse restores it with the prop.
   - Live: Bulk batch, 2 clips, one auto-trimmed: **PASSED 2026-09-26 06:17 UTC** — batch `bb47bb3b`
     (prompt enhance off, per-clip outfits: item 0 own outfit + own background, item 1 own outfit +
     batch background), both items completed (13 s / 14 s — the second clip is the server trim
     `trim-…mp4`), mp4s under the character (HEAD 200, 6.4 / 6.5 MB), $0.80 + $0.86 on the Atlas key;
     the monitor read 2 of 2 done and flipped the batch to done when opened (the settle → done PATCH is
     client-side: a batch stays "running" in the DB until its monitor is opened once — known, see
     TO_IMPLEMENT §5); History side panel shows the exact inputs; Costs "$4.10 this week on the Atlas
     key". One bug found: the gallery's character chip was missing on one of the two batch tiles → R14.

**IMAGE PIPELINE REMOVED — commit `e6f8a99` (2026-09-26, Daniel's decision):** Krea2/RunPod images, templates,
Bulk images + video frames, Carousels and dev mode are gone from the code; every reader of old rows stays
(History, Costs, read-only image-batch monitor). Reference: tag **`image-pipeline-final`** (`8b00a9e`) and
`archive/image-pipeline/README.md`. Bring it back = `git revert e6f8a99` while it applies. The Atlas key route
is `/api/account/atlas-key` now. Vercel env CLEANED 2026-09-26 ≈14:05 UTC on Daniel's word: the 10 `RUNPOD_*` vars, `GROK_API`,
`WAVESPEED_KEY`, `APIFY_TOKEN`, `APIFY_WEBHOOK_TOKEN`, `DESCRIBE_WEBHOOK_TOKEN`, `ADMIN_EMAILS` deleted (16); the 18 that
remain are all read by code (`CLOUDFLARE_ACCOUNT_ID` kept, harmless). Images get their own day later; priority is video.

**Prod fixes after the first push (2026-09-26, `5a3aa58`, live 13:09 UTC):** the first production deploy of the
Wan routes answered 500 on every route importing sharp (`/api/video` price, video analyze, video trim, bulk
analyze-wan — 400+ failed requests in Daniel's log export): Vercel's function bundle lacked
`libvips-cpp.so` (the addon was traced, the .so it dlopens was not) → `next.config.ts` ships both `@img`
Linux packages with those routes and lists sharp in `serverExternalPackages`. Second latent failure: npm 11
on Vercel blocks dependency install scripts by default, so ffmpeg-static never downloaded its binary →
`package.json` `allowScripts` (ffmpeg-static, sharp). Verified live: price route 200, a real 3 s trim 200.
Same commit: the Trim sheet no longer inherits the clip popover's 444 px black box; the dock lens mark
renders again (rs.css's generic `.rs` had painted an opaque surface over it since the redesign); Costs
shows "Atlas key ····last4" instead of the RunPod "Compute · Private API" line and no longer counts archived
rows (their spend: `archive/image-pipeline/ARCHIVED_SPEND_2026-09-26.md`). Lesson for the log: every
Vercel-only failure mode (native modules, install scripts) only shows on the first real deploy — after a
push that touches native deps, hit one sharp route and one ffmpeg route in prod before calling it done.

**Prod incident 2 + fix (2026-09-26, `c92c537`):** the admin account's first Bulk run failed on its Atlas key
(`uploadMedia 401` — the key from August, `····99ee`, was dead; Daniel re-saved it); the retry then paid TWICE
for clips 2 and 3 of batch `b85b73d2`: a Retry from a second page load re-sent them while the first run's
submits were in flight (the item still linked the old failed generation for the ~10 s `startWanJob` takes).
Fix: `generate-wan` claims the item with one conditional UPDATE (`bulk_items.params.submitClaim`, TTL =
maxDuration) right before `startWanJob`, refuses when an unlinked live generation exists for the item, and
releases the claim on every exit; the engine skips clips with a live generation and treats `claimed` as a
no-op. No migration. All six predictions of that batch completed (≈ $1.41 extra). Whether the Atlas
webhook or the monitor's poll settled them is not stamped — Daniel to check the Vercel logs for
`/api/webhooks/atlas` 200s around 11:22 UTC.

**Clear failed + character dropdown (2026-09-26, `8eff44d`, live):** `supabase/phase-ah-dismissed.sql` — `generations.dismissed_at`
(user-facing, unlike `archived_at`) — **applied by Fable ≈14:15 UTC**. `POST /api/video/clear-failed` stamps
the caller's own failed rows; the Studio feed and a character's videos skip them, History / Costs / the
monitor do not. Same commit: the Studio header's character pills are one dropdown with avatars (Failed stays a pill).
The route clears VIDEO rows only, so the link's count and the toast agree.

**Multiple Atlas keys (2026-09-26, `43d3223` + balances `e356d4a`, live):** contract `docs/ATLAS_KEYS.md`;
`supabase/phase-ai-atlas-keys-multi.sql` **applied by Fable ≈14:25 UTC** (atlas_keys: id pk · name · active ·
deleted_at, one active per user; generations.atlas_key_id; the three existing keys became each account's
active "Atlas key"). As built: `docs/ATLAS_KEYS.md` "As built" — store + route (GET/POST/PATCH/DELETE by id),
submits on the ACTIVE key with `atlas_key_id` + `params.atlasKey` on the row, settling polls on the key a row was
submitted with, Costs › Keys box (activate · rename · delete · add), popover shows the active key, the "this week"
chip = app + all keys, History rail / lightbox / Costs content tiles name the key ("key not recorded" for rows
before today; "(deleted)" after a soft delete). Daniel's live test with a real second key is still open.

**Batch monitor item detail (2026-09-26, `c360767`):** click a Wan monitor row → the rail shows that clip's status
(state, times, error verbatim, its Atlas + Prompt-enhance cost), the inputs used (character, clip + "trimmed",
outfit / background actually used, props, settings, every @ picture opening its original), the prompt that
shipped (hand-edited marker, Copy; the item's preview before a generation), Open the video / Retry (retryLoop).
"← Batch" / Escape / the row again go back. The rail's character picture is `characterAvatar()` of the live
character. Follow-up DONE `d615b13`: the detail's Status shows "Key: …"; and `wanSettle` stamps `params.settledBy`
("webhook" | "reconcile") + `settledAt` on the terminal write — from now on `select params->>'settledBy', count(*)
from generations where params ? 'settledBy' group by 1` answers whether the Atlas webhook works in prod.

**Archived rows (2026-09-26, after the push):** `supabase/phase-ag-archive.sql` — `archived_at` on
`generations` / `bulk_batches` / `describes` + partial live indexes — **applied by Fable through the
Management API on Daniel's word** (the first Fable-applied migration), and the stamp: everything on
`admin@clients.realstagram.ai` created before 2026-09-26 12:05 UTC (10,238 generations, 196 batches, 86
describes; 0 rows on any other account). Dev-only soft hide: SQL sets/clears it, no UI ever; the readers
(History's three tabs, the Studio feed, the batch list) skip archived rows — see the commit after `22cb45b`;
the batch monitor, Costs and the reconcile sweep do NOT filter. Reversible with one `set archived_at = null`.

**Cleanup 2026-09-26, Phase 1 (reorganise, no behaviour change)**: the repo layout is now `CLAUDE.md` →
`REPORT.md` → `docs/` (live) and `archive/` (frozen: `archive/docs/` = the 21 `PHASE_*.md` + the two `FABLE_*.md`
specs, `archive/reference/` = the old ComfyUI/RunPod bench code, `archive/design/` = the Aug 2026 handoffs,
notes and banner sources; `archive/local/` is gitignored and holds the design zips, the root payload
samples and the August `opus5-changes/` entries). `WORKFLOWS_EXPLAINED.md` and `CREDITS.md` moved into
`docs/`. Deleted (git keeps them): `src/lib/anchor.ts`, `src/lib/shell-tabs.ts`, the `/api/status`
passthrough, the `/next/stone` dev page (+ its 3 CSS rules), 5 Next boilerplate SVGs in `public/`,
`scripts/wan-sync.mts`, `scripts/caption-ab.mts`. Every git move used `git mv`; every live link was updated;
links inside `archive/` refer to the old layout on purpose. Gates after: tsc 0 · lint 0 errors · golden 7/7 ·
build clean · read-only walk of all 10 pages 0 console errors, 0 page scroll. Done by a **Sonnet 5** agent
(the first mechanical-work trial, brief + review by Fable; log `opus5-changes/2026-09-26-cleanup/phase1-reorg/`).
Phase 2 (measure, then optimise in Opus slices) follows.

**Optimise 2026-09-26, Phase 2** (baseline measured on `a00d17e`: build 53 s cold, 510 KB compressed JS
first load, Studio 7 API calls / 2.7 s summed per mount, 52 exact clones = 1.8 % of lines, 47 unused exports;
scripts: `design/showcase/perf-timings.mjs` against `npx next start -p 3006`, the shell recipe lives in the
session scratchpad — see the `realstagram-current-state` memory). Slices, one commit each:
- **Slice 1 `79d1f6d`** — the (app) layout is a server component: user check, dev-mode flag and Atlas key
  meta in one server pass, seeded into the client providers via `src/components/rail/AppShell.tsx`; no
  `DevModeGate`, no mount fetches of `/api/account/dev-mode` and `/api/carousels/key` (the four per-page
  fetchers are gone, the provider re-reads on focus). (app) routes are dynamic (ƒ) now. Measured: API work
  per mount Studio 2.7→1.2 s (7→4 calls), Characters 1.2→0.3 s, History/Costs 0.5→0; TTFB +≈125 ms.
- **Slice 2 `8819b04`** — Studio's jobs feed, Describe and the batch engine hydrate from their first select
  and only THEN run the `/api/reconcile` sweep (225 ms median, up to 1.2 s), re-selecting once it answers
  (stuck rows still land with their real status; the batch engine's hydrate still resolves after the
  post-sweep read). `listCharactersForUser` / `getCharacterForUser` run the assets read beside the
  characters read. Gated in an isolated worktree.
- **Slice 3 `57ad2b0`** — `src/lib/apiRoute.ts` (requireUser · unauthorized · errorMessage · failed ·
  requireDevModeUser); 34 session routes use it, the private requireUser/failed copies are gone,
  describe/prepare + upload/presign use `r2Client()`; −217 lines net; before/after harnesses identical
  (195-row unauthenticated sweep, 220-line direct-handler run). describe/prepare gained its own session
  check; its any-https-URL fetch is noted in `docs/TO_IMPLEMENT.md` §4b.
- **Slice 4 `e5c6de9`** — knip's list decided symbol by symbol: 144 un-exported, 18 deleted (+ the imports
  only they used), the WardrobeFinder duplicate default export gone; kept exported on purpose: analyze.ts's
  Gate B pieces, `resolveOutfit` (written contract), `paymentsEnabledClient` (Phase F), options.ts's verbatim
  lists. Lint is 0 problems now (the two old carousel warnings fixed). Per-symbol table in the slice notes.
- **Slice 5 `d0ec6d8`** — `src/lib/useUserRowsChannel.ts`: the realtime channel plumbing five hooks copied
  (Studio feed, batch engine, Describe, both History scopes) lives once; merge logic and the slice-2 mount
  order stay per caller; channel names/filters unchanged. Gated in an isolated worktree.
- **Slice 6 `5e33eb3`** — the ranked "one batch-row component" was a wrong premise: the drawer's `rs-brow` and
  History's `st-brow` differ in every cell and the monitor rail has no row. What was copied was logic →
  `src/components/bulk/batchRowCore.ts` (cost math, reuse guards, image sources/seed) + one `fetchBatchAggs`;
  zero markup lines changed, screenshots identical, −161 lines.
- **Slice 7 dropped** ("retire rs.css on the Stone surfaces"): 59 files / 201 `rs-` classes incl. the shared
  primitives; rs.css must stay for the dev-mode screens anyway; and the `--rs-*` tokens are already a remap
  onto Stone's, so the designer's light theme lands once in `stone.css` and flows through both. Dead CSS is
  3 + 4 classes. A markup rewrite for no payoff — not done, not planned.
- Follow-up ideas (not done): the (app) layout's `getUser` duplicates the middleware's — a request header
  could save one auth round trip per page (≈ 50–100 ms of the +125 ms TTFB); `useCredits`' profiles channel
  could join the realtime hook if it ever grows options.
- Each slice: Opus 5.5 agent, Fable review, tsc 0 · lint 0 errors · golden 7/7 · build clean · read-only
  walk of all 10 pages; notes + patch under `opus5-changes/2026-09-26-cleanup/<slice>/`.

**Open, small**: 22 walk-era test objects under `uploads/<daniel>/` and Aria's `refs/` on R2 (listed in
R5's `r2-cleanup-out.txt`; the walks after R5 left a few more) — delete on Daniel's word; the Describe
presets carry the design's NAMES but the old instruction texts; the designer is producing the **light
theme** — it drops into the one `[data-theme="light"]` block of `src/app/stone.css`; `docs/TO_IMPLEMENT.md`
§5 lists the follow-ups (folder-chip virtualization, ETA refinement, per-clip prompt editing in Bulk,
props in the wardrobe finder, per-item retry, single-video Send to Board, character filter pills for old
rows).

## What Realstagram is
A video-first web app (since 2026-09-26): saved AI characters replace the person in a clip with
**Wan 3.0 on Atlas Cloud** on the user's own key, mirrored to R2 — from the Studio, or in Bulk as one
saved character × many clips (2026-09-25). The older image pipeline (studio UI → **Krea2 → RunPod
serverless → Cloudflare R2**) still exists but is **dev mode only** since 2026-09-25c (not pushed yet)
— off for everyone but an allowlisted account.
**Live and invite-only** at **realstagram.ai** (Vercel). Closed POC with a few clients; payments frozen,
accounts provisioned by hand. Daniel is preparing to **market it** (invite-only, manual onboarding, no
landing page — socials/DMs link to /login) and to start "big content" production.

## Product surfaces (all shipped; live except the 2026-09-24, 2026-09-25 and 2026-09-26 work — not pushed yet)
**Stone redesign (2026-09-26):** the UI below is the video-first Stone UI (dock, one panel per page,
the floating generation bar); the dev-mode screens keep their old layout inside it. Detail: `docs/CHANGELOG.md` (2026-09-26) and `docs/REDESIGN_2026-09.md`.
**Image pipeline REMOVED 2026-09-26** (commit `e6f8a99`): Studio › Image (Text→Img /
Img→Img / Faceswap·beta), templates, Bulk's Images and Video frames modes, Carousels and the dev-mode
switch that gated them are gone from the code. Old image rows, image batches and carousels still render
in History and Costs (readers kept; an old image batch's monitor opens read-only). The working code is at
the git tag `image-pipeline-final`; how it worked: `archive/image-pipeline/README.md`. The image
paragraphs below are kept as HISTORY (they describe the tag, not the tree).
- **Studio** (`/`): the "Video · Wan 3.0" pill above the generation bar = the bar (character
  replacement, 2026-09-24; it was SKY 9:16 before); with dev mode on a second pill **Image** appears
  (Compose | Engine | **Faceswap·beta** in the side panel) — without dev mode there is no Image pill at
  all (R7).
  - _(history — removed 2026-09-26)_ Text→Img / Img→Img (switched inside Compose): ONE engine — raw Krea2 + always-on turbo-LoRA on the
    plain KSampler (turbo/grid/clown removed Phase P; `/api/generate` 400s anything else pre-deduct).
    Studio defaults = Daniel's standard recipe (2026-08-22): res_2s + sgm_uniform · cfg 1.2 · turbo
    0.85 · 2 MP; t2i runs 12 steps, templates/i2i 10 steps · denoise 0.67. **No default prompts
    anywhere** (2026-08-27): Compose starts empty, empty prompts submit.
  - _(history — removed 2026-09-26)_ **Faceswap·beta** — removed 2026-08-22, **back 2026-08-26** (`4fa50be`) as a lowkey third Image
    tab, its only surface. `/api/faceswap` → `persistAndSubmit` with `mode='faceswap'` on the SAME raw
    endpoint; the worker builds the swap graph from a `faceswap` params object (schema-validated:
    `src/lib/faceswap-schema.json` + `param-spec.ts`; curated client surface = prompt, seed,
    sampler.*, mask.expand, resize.megapixels — everything else hard-400s). Target image = the
    shared source slot; character = HF LoRA (+ optional `extraLoras` chain turbo → extras →
    character); 1× standard cost; single submit. The route ALWAYS sends `prompt` (even empty) so the
    worker's baked `lillyof` leftover can never apply. Reuse restores the full inputs for every
    `mode='faceswap'` row (~240 historical + new). **The face DETAILER stays removed** (~217
    historical `params.detailer` blocks remain readable in History/Costs).
  - **Video** (Wan 3.0, 2026-09-24): clip (≤ 14 s — a longer one is trimmed on the server) + 1–3
    people (face required; body / expression sheet / outfit optional) + optional background + up to
    6 labelled props → the composed prompt (editable per job) → Generate on the user's Atlas key
    (Gemini's analysis runs first when on and needed). Each person can be filled from a saved
    character (Subject 1's is stored on the row); the Outfit / Background rows open the account-wide
    wardrobe. Detail: the release sections above. _Historical (removed 2026-09-24): the SKY video tab — driving video +
    reference image → mp4 on RunPod; advanced groups (2026-08-26/27)
    **Source identity** = `poseStrength` 0.2–2 / `poseEnd` 0.2–1 → `raw_overrides` on the three SCAIL
    chunk samplers 215/216/217 (sent only when off default), **Prompt** = node 283 (≤1000 chars, blank =
    graph default), WAN character LoRA (Phase X); all persisted in params, so old rows still carry
    them._
- **Bulk** (`/bulk` + `/bulk/[batchId]`): ONE mode since 2026-09-26 — **Clips · Wan 3.0** (Images and Video
  frames were removed with the image pipeline; until then three modes since 2026-09-25) —
  **Clips · Wan 3.0** (one saved character × ≤ 50 clips → one Wan 3.0 video per clip on the user's Atlas
  key; `docs/CHANGELOG.md` 2026-09-25); two on 2026-09-24, three from Phase Z6 (2026-08-19) until SKY left.
  **Images**: stage ≤500 (uploads, reuse seeds) → Gemini captions (Grok until 2026-09-24) → template
  recipe → batch generations (template snapshot frozen into the batch).
  **Video frames**: ≤50 videos, one captured frame each → same image path; `params.frameOrigins`
  (frame → source video) survives Reuse across all three producers (drawer / History / monitor rail,
  `35deb93`). _Historical (removed with SKY 2026-09-24): **Videos** — ≤50 video+image PAIRS → one SKY
  generation per pair, PER-PAIR resolution+fps+maxSeconds + prompt (stored in `bulk_items.prompt`, the
  unused caption column), pose overrides + WAN LoRA batch-global, no repeats; `/api/bulk/batch-video` +
  `/api/bulk/generate-video` shared payload construction with the old `/api/video` via
  `src/lib/video-submit.ts`. Old video batches stay viewable but can't be re-staged or resumed. A Wan
  3.0 Bulk mode was v2 — shipped 2026-09-25 as Clips · Wan 3.0._
- **Board** (`/board`, rail "BD"; de-branded from "MotionBoard" 2026-08-20 — that name now belongs to
  the open-source LightBoard, other agent's repo; Phase Z7/Z7b 2026-08-19/20): the local whiteboard as a
  framework-free client island (`src/components/board/motionboard.ts` + `motionboard.css`, `.mb`
  scoped, root-local pointer math). Boards = one jsonb doc each in `motion_boards` (Z7) with
  OPTIMISTIC saves via `rev` + denormalized `card_count` (Z7b) — a stale tab 409s and reloads
  instead of clobbering a batch import. Saves are serialized (2026-08-25, `dc7554b`: one save on the
  wire, `saveAgain` follow-up, beacon only when dirty, bfcache `pageshow` resync — no more
  self-conflicts). Trim = server ffmpeg (`ffmpeg-static`, `/api/board/trim`, reads the R2 URL directly
  via range requests; demuxer forced from extension — no auto-probe SSRF).
  Bridges: selbar sends all-videos→Bulk frames / all-images→Bulk images (both only with dev mode on,
  2026-09-25c) / all-videos→Bulk · Wan clips (2026-09-25); bundles lost their per-pair SKY Videos send, `BulkSeed.pairs` and the res/fps popover
  with SKY (2026-09-24) and since 2026-09-25 send their videos to Bulk · Wan clips ("Send B# clips →
  Bulk · Wan"; over 50 refused); batch monitor "Send to Board" imports results onto a board — with
  an "Include inputs" toggle laying one ROW per source (frames batches show the ORIGINAL video via
  `params.frameOrigins`) through per-item x/y on `/api/board/import`. Export zip = SELECTION exactly
  (its manifest no longer carries the SKY `jobs`/res/fps block).
  Perf (LightBoard contract): CDN thumbs, client-captured posters persisted in the board jsonb +
  3-worker backfill pump, no `<video>` at rest (click → LIVE_MAX=10 LRU player pool), pan/zoom = one
  transform, delta selection, 6-parallel drops. Inline rename, two-step delete, B over a multi-bundle
  selection unbundles them all. LOCAL fallback tool: ~/Projects/motionboard-legacy (boards don't transfer).
- **Characters** (`/characters` + `/characters/[id]`, rail "Characters" after Board; 2026-09-25, not
  pushed yet): saved people for Wan 3.0 — name, gender, references (face / body / expression sheet), a
  default outfit, default notes / extra instruction / video settings, and the videos made with each.
  Studio › Video and Bulk · Wan clips fill a person from one. **Wardrobe** (2026-09-25b): outfits and
  backgrounds are one account-wide library with folders (`wardrobe_items`), managed and picked in the
  wardrobe finder — from the Characters list ("Wardrobe" / "Backgrounds"), a character's "Default
  outfit" row, the Studio bar's Outfit / Background rows and the Bulk bar. Needs
  `supabase/phase-ab-characters.sql` + `phase-ad-wardrobe.sql` (both in). Detail: `docs/CHANGELOG.md` (2026-09-25).
- **Library REMOVED entirely 2026-08-18** ("generation, simple and clear"): the whole /imports
  surface, Apify integration, import_* tables (Z5), and the R2 imports/ prefix (wiped — historical
  bulk/carousel rows referencing those URLs 404 by accepted decision). `/imports` redirects to `/`.
- **Carousels** _(history — REMOVED 2026-09-26 with the image pipeline; the Atlas key route moved to
  `/api/account/atlas-key`)_ (`/carousels`; dev mode only since 2026-09-25c): one photo →
  the planner writes 4 slide instructions (Gemini 3.8 Flash
  via OpenRouter on the app's key since 2026-09-24; Luna on Atlas before) → Nano Banana renders on the
  user's Atlas key → R2 mirror. BYOK Atlas keys (AES-GCM in `atlas_keys`, shared with Wan 3.0 video),
  $0 in-app, Ed25519 webhooks.
- **Describe** (`/describe`): synchronous Gemini via OpenRouter (Grok until 2026-09-24), free to the
  user; Send to Studio → the Studio's Notes for Gemini, Send to Bulk → the batch's shared notes
  (2026-09-26; "Use as prompt" only with dev mode on). **History** (`/history`): Videos / Batches /
  Describes (+ Carousels and the All/Images/Video/Failed filter with dev mode on). **Costs**
  (`/credits`): Summary (real-dollar mode or credit packs) + **Content view**
  (`src/components/costs/ContentCosts.tsx`): cost-oriented content history, Day/Week/Month regroup,
  per-batch rows with SUMMED real costs, per-item green cost badges + lightbox cost pane, 60-day
  load-older windows; carousels excluded (BYOK); Studio Wan 3.0 videos get their own "on your Atlas
  key" line/group (BYOK, never in the spend total — their Gemini analysis is); a bulk Wan row sits in
  its batch's line with an "≈ $X on your Atlas key" note (2026-09-25). Studio gallery holds the
  last 100 and the Video/Images filters fetch their KIND. The dock's icons are the designer's SVG
  paths (2026-09-26); its logo is the Realstagram **lens / corners mark** (the aperture glyph
  belongs to the local PostFX tool, which is NOT in the app — removed 2026-08-27, never re-propose).
- **Models feature REMOVED entirely 2026-08-13** (commit `4d512da`; DB tables dropped via
  `supabase/phase-z4-drop-models.sql`). `/models` redirects to `/`.

## Architecture spine (unchanged, proven)
_The RunPod half below is HISTORY since 2026-09-26 (image pipeline removed); the Wan/Atlas half and the
idempotent terminal-status rule stand._
`persistAndSubmit` (src/lib/submit-generation.ts): resolve `profiles.compute_pool` → `assertPoolReady`
(named pool NEVER falls back) → `deduct_credits` → INSERT `generations` (pool+creditCost frozen into
params) → RunPod `/run` + webhook URL. Exactly one payload shape per job: `workflow` (patched ComfyUI
graph, t2i/i2i) or `faceswap` (params object) — the `sky` video params left with SKY 2026-09-24.
Terminal status ONLY via idempotent `applyTerminalStatus` (src/lib/generations.ts); webhook primary,
session `/api/reconcile` + daily cron + R2-artifact rescue as fallbacks; failures refund
`params.creditCost`. Supabase Realtime pushes rows to the UIs. House rule: session check via cookie
client, ALL writes via service-role client scoped `.eq(user_id)`. `checkHfLora` (src/lib/hf-lora.ts)
is a fail-fast optimization that fails OPEN on transient HF errors — the regex + the worker's
public-HF rule are the real guards. **Wan 3.0 video rows are off this spine** (2026-09-24): no deduct,
no pool, no RunPod — `startWanJob` (`src/lib/wanStart.ts`; called by `/api/video` and, since 2026-09-25,
by `/api/bulk/generate-wan`) inserts the row and submits to Atlas on the user's key;
`settleWanGeneration` (src/lib/wanSettle.ts) settles it from the Atlas webhook or the same reconcile +
cron, and Realtime pushes it like any row.

## App structure (post 2026-08-13 perf pass)
- **One `(app)/` route group layout** owns the Stone shell (`.st-app` › `Dock` + `.st-panel`, since
  2026-09-26; it was the `.rs-app` grid + RailShell) + the single client auth check; pages are bare
  feature-component mounts. Dock items are `<Link>` (prefetch on hover).
  Server-side gate = `src/middleware.ts` (session refresh, /login redirect, `profiles.is_active` kill
  switch; public: /login /signup /auth /api/webhooks /api/cron).
- Grids: History / Studio are **7 per row** 9:16 (Stone, 2026-09-26), 400-wide thumbs; videos NEVER autoplay
  (LazyVideo: paused first frame, muted hover-play, ▶ badge via Tile/GridTile);
  `content-visibility:auto` on tiles.
- jszip is dynamic-imported; Batches history scope skips its 15s drain when idle.
- Thumbs: `thumbUrl()` widths capped at **64|200|400** (type-enforced). Originals NEVER touched —
  downloads/lightbox-stage/drag/generation-inputs always use the raw URL (Daniel's hard requirement).

## Key infrastructure facts
- **RunPod**: raw endpoint `z7bhioeqqkeb37` (`diobrando0/krea-faceswap` image — serves BOTH the
  ComfyUI-graph contract and the `faceswap` params contract); turbo endpoint DELETED. **SKY video —
  historical, removed from the app 2026-09-24**: owner endpoint `pqsh8ifjsf22qs` (template
  `h8k41st8de`), agency-pool endpoint `5ht3w7dyd03cvy` (template `eungvfejwc`), image `sky-api` — last
  digest `004dd8b5…` (2026-08-27: LoRA-download curl hardened h1.1 + 5 retries + resume, fixes
  intermittent exit 92) on top of `64305d55…` (2026-08-26: silent driving videos no longer crash —
  ffprobe → `_has_audio` → optional audio input dropped); both endpoints can be deleted after the
  release push. SKY worker source = `comfyui-test-bench/sky_api/` on disk (no git);
  `archive/reference/handler.py` mirrors the krea handler.
  **Rollout dance** (drain alone does NOT move the fleet): GraphQL `saveTemplate` re-saving the
  endpoint template with env verbatim → drain workersMax N→0→N → version probe. Build box = a vast.ai
  Docker box Daniel spins up when needed (the old 159.48.242.1 box is dead).
  Compute pools via env suffix (`RUNPOD_API_KEY_AGENCY`…); pool frozen into
  `generations.params.pool` at INSERT.
- **Atlas Cloud** (carousel slides + Wan 3.0 videos): always the user's OWN key — `atlas_keys`,
  AES-GCM with `ATLAS_KEY_SECRET`; there is no server-side Atlas key. Webhooks when
  `ATLAS_WEBHOOK_BASE_URL` is set — it must be `https://www.realstagram.ai` (the apex 308s to www and
  Atlas doesn't follow redirects); unset (local dev) → polling. Every Atlas request carries a
  browser-like User-Agent (Cloudflare 1010).
- **OpenRouter**: every LLM call, one model `google/gemini-3.8-flash`, on the app's key
  (`OPENROUTER_API_KEY`).
- **Dev mode allowlist** (2026-09-25c): `DEV_MODE_ACCOUNTS` — optional, server-only, comma-separated
  emails; when set it replaces the built-in default (`admin@clients.realstagram.ai`,
  `daniel@clients.realstagram.ai`, in `src/lib/devModeServer.ts`). Unset = the default two. Not
  needed in Vercel unless the list changes.
- **Supabase** `ufjvirqpzggpmxshkssd`: hand-run phase SQL files (B→Z7b, then AB + AC written
  2026-09-25, AD `phase-ad-wardrobe.sql` 2026-09-25b and AE `phase-ae-dev-mode.sql` 2026-09-25c —
  AB, AC, AD and AE all applied — Fable's DB checks 2026-09-25) — Daniel applies, agents never do. Tables: profiles
  (+ `dev_mode`, AE), generations, describes, bulk_batches/items, templates, carousels,
  carousel_slides, atlas_keys, motion_boards, characters (+ `default_outfit_id`, AD) +
  character_assets (AB; roles face / body / expressions since AD), wardrobe_items (AD), credit_*
  (+app_settings). models/model_items/uploads
  DROPPED (Z4, 2026-08-13); import_accounts/jobs/items DROPPED (Z5, 2026-08-18). `templates.detailer`
  column exists but is unused, and so (since 2026-09-24) do the SKY-era `templates.wan_hf_url` /
  `wan_strength` and the `bulk_items` pair columns. Wan 3.0 rows live in `generations`;
  `generations.character_id` (AB) links a video to its character and `bulk_items.params` (AC) holds a
  Bulk Wan clip's data.
- **R2**: bucket `realstagram` at storage.realstagram.ai. Prefixes: generations/ (Wan 3.0 mp4s too, as
  `…/output_0.mp4`), uploads/, carousels/, describe-inputs/, characters/ (2026-09-25:
  `{user}/{character}/refs|wardrobe|backgrounds/…` and the character's videos,
  `…/videos/{generationId}/output_0.mp4`; since 2026-09-25b new uploads there are `refs/` only),
  wardrobe/ (2026-09-25b: `{user}/outfit|background/…`, the account-wide library). imports/ +
  preserved/ wiped 2026-08-18.
  Carousel slides are ~2.8MB JPEGs named .png.
- **Cloudflare image transforms**: quota blew Aug 2026 (`cf-resized: err=9422` → tiles fell back to
  multi-MB originals = "everything slow"). Daniel bought **Images+Stream Bundle basic 2026-08-13** —
  transforms now paid and working. Hosted-Images/Stream parts of the bundle are unused (media on R2).
- **Crons** (Vercel Hobby = exactly 2, daily-only or deploy REJECTED): `/api/cron/reconcile` 04:00
  (settles Wan 3.0 rows too; since 2026-09-25 time-boxed — each user's sweep gets a share of the 60 s,
  users that no longer fit are `deferred` to the next run), `/api/cron/carousels` 04:30.
- **Deploys**: push to GitHub main (`workordie/realstagram`, origin is SSH) → Vercel. TWO known
  failure modes: (1) Vercel silently drops push events — remedy: empty commit; (2) Vercel REJECTS
  deploys whose commit author email isn't valid — identity must be
  `DanielBartolic <daniel.bartolic@gmail.com>` (set globally 2026-08-13 after a placeholder email
  blocked a day of deploys). Verify a deploy landed: grab the `/login` etag before pushing, watch it
  change (`curl -sI https://www.realstagram.ai/login`). `/models` and `/imports` both 307 → `/`.
- **Payments**: frozen (`PAYMENTS_ENABLED=false`); NOWPayments intact; Stripe is the chosen future
  rail. Billing display = real dollars ($0.00044/GPU-s). Describes still display the flat
  `EST_DESCRIBE_USD` $0.01 per call (the Grok-era note "Describe under-charges ~2.5× on output tokens"
  predates Gemini); each Describe row now stores its real cost in `describes.usage.usd` — reprice from
  it before payments ever turn on.

## Dev environment (this machine)
- Node 22 via **nvm** (no system node; every shell needs `. ~/.nvm/nvm.sh` unless profile loaded).
- Dev server: `npm run dev -- -p 3005` (port 3005 is the convention). If Turbopack panics with
  "Next.js package not found": `rm -rf .next node_modules && npm ci` fixes it.
- `.env.local`: its `SUPABASE_SERVICE_ROLE_KEY` read the DB fine on 2026-09-24 (`scripts/caption-ab.mts`
  (deleted 2026-09-26, cleanup) pulled `bulk_items` with it; on 2026-08-29 the API had rejected it as stale); R2 S3 creds work. It holds
  `OPENROUTER_API_KEY` and no `ATLAS_WEBHOOK_BASE_URL` (local Atlas jobs settle by polling); its
  `GROK_API` / `RUNPOD_SKY_ENDPOINT` lines are dead.
- Git (local refs, 2026-09-25): `origin/main` = `d484950` (2026-08-29); `main` is 3 commits ahead —
  `1b7e1e2` the 2026-09-24 release, `0ca5d6b` Wan pricing per resolution, `9dc414c` the REPORT
  live-run lines — committed, NOT pushed (the push waits for `OPENROUTER_API_KEY` in Vercel and
  Daniel's word; `git status -sb` shows whether it has gone). The 2026-09-25 release (with the
  wardrobe and dev mode) is uncommitted in the working tree on top of `9dc414c`; its new files stay
  untracked until that commit:
  `docs/CHARACTERS_BULK_WAN.md`, `supabase/phase-ab-characters.sql`, `supabase/phase-ac-bulk-wan.sql`,
  `src/app/(app)/characters/`, `src/app/api/characters/`,
  `src/app/api/bulk/{batch,analyze,generate}-wan/`, `src/components/characters/`,
  `src/components/studio/WanSlot.tsx`, `src/lib/bulkKind.ts`, `src/lib/bulkWan.ts`,
  `src/lib/characters.ts`, `src/lib/charactersServer.ts`, `src/lib/wanStart.ts`, `src/lib/wan/label.ts`;
  the wardrobe's `supabase/phase-ad-wardrobe.sql`, `src/app/api/wardrobe/`,
  `src/components/ui/WardrobeFinder.tsx`, `src/lib/{apiCall,wardrobe,wardrobeServer,useWardrobe}.ts`;
  dev mode's `supabase/phase-ae-dev-mode.sql`, `src/app/api/account/` (the dev-mode route),
  `src/lib/devModeServer.ts`, `src/lib/useDevMode.tsx`. Last gates: the slices' (NOTES.md) and a re-run for this refresh — `npx tsc --noEmit` clean,
  `npm run lint` 0 errors (40 old warnings), `npm run wan:golden` 6/6,
  `npx tsx scripts/wan-sync.mts --check` (script deleted 2026-09-26, cleanup) in sync.
- Uncommitted on purpose: `workflows/krea2_raw_i2i.json` (`er_sde`→`erw_sde`, an invalid sampler
  name; dormant since callers always send a sampler; Daniel's to revert or keep) + `next-env.d.ts`.
  Untracked on purpose: `opus5-changes/`, `.claude/`, `workflows/MODELS.md`,
  `workflows/krea2_faceswap_raw.json`; `design/` stays untracked. Untracked scratch of unknown purpose
  (Aug 22–28, Daniel's):
  `workflows/krea2_raw_i2i_simple.json` (10-step recipe template, nothing loads it),
  `UPDATED_KREA_WORKFLOW_API.json` + `aria-i2i-runpod-payload.json` (an "aria" LoRA i2i test at
  denoise 0.67) — moved to `archive/local/root/` 2026-09-26, `grok-metaprompt-aria.txt` + `grok-request-aria.json` (a scene-recreation captioner
  prompt for a character LoRA).
- `opus5-changes/`: STANDING RULE — every Opus change gets an entry + patch for Fable's review
  before it ships. All entries before the Wan 3.0 release are reviewed and shipped (`8419a98`,
  `73bce7e`, `93a83d1`, `35deb93`). `2026-09-24-wan30/NOTES.md` holds the Wan 3.0 slices (A core,
  B server, C Studio UI, D polish, E docs, F per-resolution pricing), gated by Fable; their code is
  committed locally (`1b7e1e2`, `0ca5d6b`), not pushed. `2026-09-25-characters-bulk-wan/NOTES.md`
  holds the Characters · Bulk Wan slices (G foundation, H Characters UI + Studio picker, I Bulk Wan
  server + engine + its round 2, J Bulk Wan UI + Board + Costs + its follow-ups, K docs), gated by
  Fable; `2026-09-25b-wardrobe/NOTES.md` the wardrobe (W1–W3) and `2026-09-25c-dev-mode/NOTES.md` dev
  mode (DM1–DM2). Their code is uncommitted. Never staged.
- Known stale bits: code comments still naming Luna as the carousel planner
  (`carousels/retry/route.ts`, `bulkCarouselCore.ts`, `carouselEngineCore.ts`, `CarouselNext.tsx`,
  `credits.ts`, `pricing.ts`); `/api/cron/reconcile`'s header comment says Vercel runs it "every 10
  minutes" — `vercel.json` runs it daily at 04:00. (The old-SKY-batch reuse toast listed here before is
  fixed: it says "videos now run on Wan 3.0 in the Studio or in Bulk · Clips" since 2026-09-26.)

## Open / parked
- **Right now**: the "Current state" section at the top — the phase-af migration, Gate 5, the commit, the
  push. Everything below is older and still true unless it says otherwise.
- **Cybersecurity pass**: Daniel's call for the 2026-08-29 session; no commit came from it — ask Daniel
  where it stands.
- **Known small gaps** (from the 2026-09-24/25 slices, still open): more people than the clip has →
  prompt enhance leaves one without a target and the UI blocks; `uploadMedia`'s size/type limits (the
  200 MB clip cap is ours), the real output sizes and Atlas's real status strings for a cancelled/expired
  prediction are unseen; an Analyze-only cost record and the handoff §9 vague-changes prompt tweak
  (Daniel's OK) are in `docs/TO_IMPLEMENT.md` §4; the follow-ups of the redesign in §5.
- **14-day retention**: designed (`docs/RETENTION_14D_PLAN.md`), PARKED again 2026-08-13. Scope:
  carousels undecided (Library no longer exists). Rollout order in the doc is critical.
- **Stripe payments**: future work; invite-only launch doesn't block on it.
- `docs/TO_IMPLEMENT.md`: items 0 (silent video) and 1 (WAN LoRAs) shipped and are moot since SKY
  left (history only); what's left there is retention (§2), small items (§3) and the Wan 3.0 items
  (§4 — Bulk Wan mode and Board bundles → videos done 2026-09-25; the rest and the 2026-09-25
  follow-ups open). Face-detailer t2i port DROPPED with the detailer.
- Drop-12 design round two queued (`design/NOTES-12-FOR-DESIGNER.md`); hueless sigma chart awaits
  designer verdict. `design/consistency/walker.mjs` has stale `/Users/danielbartolic/` paths.
- The "big plan feature" Daniel mentioned 2026-08-13 (wanted before big content production) is
  still unspecced.

## How to work here (Daniel's conventions)
- Terse, direct; short answers when he asks short questions. He reads diffs, not summaries.
- Never commit `.env*`; server-only keys never `NEXT_PUBLIC_`. Hand him migration SQL — never apply.
- Workflow JSON templates are the ComfyUI specialist's domain — re-copy when given, don't hand-build.
- **Originals are sacred**: full-quality media always preserved and downloadable; only previews
  downscale. No lossy re-encoding of stored masters (decision 2026-08-13).
- Worker/RunPod changes ship only via Daniel's build box + the rollout dance above; log any live-state
  change (DB writes, endpoint edits) in the phase doc or `opus5-changes/`.
- **Wan 3.0 wording is Daniel's**: since 2026-09-25d it lives in `src/lib/wan/templates.ts` (the Python
  oracle is retired); it changes only through a reviewed plan and `npm run wan:golden` must stay 7/7
  byte-identical. A real Wan generation costs money on the user's Atlas key — run one only on Daniel's
  word (a Bulk batch is one per clip, plus ≈ $0.01 of prompt enhance per clip when it is on).
- Read order for a cold start: this file → `CLAUDE.md` → the specific doc for the task.
