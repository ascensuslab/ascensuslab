# 2026-11-01 · OS1: one storage, our side (the poster rule, the goldens, the docs)

**Claim (2026-11-01, an Opus agent for Fable — BACKEND).** CHANGED `src/lib/trending/storeCopy.ts`, `src/lib/trending/mediaHosts.ts`
(comments only), `scripts/trending-store-golden.mts`, `docs/TRENDING.md` (one section), `docs/AGENT_ONBOARDING.md` (§4, the first
bullet); NEW this file. `copy.ts` untouched: its pass-through (`copyOne`, an own-storage URL) returns before any still is made.

**Ask.** `docs/changes/2026-11-01-one-storage-review.md` "Our slice": the agency's back-catalogue sits 1:1 under `trends/` in
`ascensuslab` (copied and verified 2026-11-01); soon the agency API and webhook send `media[].url` / `poster_url` =
`https://storage.ascensuslab.com/trends/<…>`. Make our side right for that moment — no UI, no migration.

**Decision.**
- **The poster rule** (`storeCopy.ts`): a new pure `posterForStored(m, fileUrl)` → `{ use }` | `{ make }`. A video whose file IS its
  media's URL on our storage (a pass-through) and whose `poster_url` is on our storage too records **the agency's poster** — `d.poster`
  (`ensurePoster`) is not called, so nothing is written into the agency's `trends/` namespace. A pass-through with a Worker-host or no
  poster, and every video copied from another host, get the still as today (`make`); a picture has none. `copyAll` (items and
  highlights) records `use` or awaits `d.poster(make)`.
- **`mediaHosts.ts`**: the Worker host STAYS in `AGENCY_MEDIA_HOSTS` (the transition's fallback); two header lines say our host's
  `trends/…` is own storage by `media.ts`'s host rule, never an entry there.
- **Golden (k)** (`trending:store-golden`, offline: fetch stubbed and counted, the storage base set to production's for the section
  and restored): (a) a pass-through video with an own-host poster → the agency's poster recorded, the poster maker NOT called, nothing
  copied — through `copyStored` with copy.ts's REAL pass-through (0 fetches, store key and per-user); (b) a Worker-host / no poster →
  the maker called on the file, as today; (c) a Worker-host video → still copied to `trending/…` + its poster made; (d)
  `isDisplayableSourceUrl` true for `storage.ascensuslab.com/trends/x.mp4` and the Worker host, false for another host / plain http;
  our host is never an agency media host; (e) `chooseMedia` / `itemOut` with no recorded file → the agency's own-host url + poster.
  Plus: the pure rule's edge cases, a carousel half flipped, and an item copied before under `trending/…` → the flip makes it pending,
  displayed from our host at once, the next run re-points `files` to the `trends/` key (new index; nothing copied, nothing made).
  A mutant with the old rule fails 4 checks.
- **Docs**: `docs/TRENDING.md` "One storage (OS1, 2026-11-01)" (after CP1) — the key rule, the URL rule, the store at the flip, the
  poster rule, the old `trending/…` copies, the Worker fallback, the writer's contract (`trends/` only, never deletes, the token).
  `docs/AGENT_ONBOARDING.md` §4: the first bullet now names the agency's own keys (not our `copy.ts` scheme), the URL rule, the
  bucket-scoped `agency-writer` token minted by Daniel, the no-delete rule.

**Gates.** `npx tsc --noEmit` 0 · `npm run lint` 0 errors (27 warnings, none in these files) · `npm run trending:store-golden`
208/208 (189 → 208: section (k) +19; no repin) · `npm run wan:golden` 7/7 · untouched neighbours green (`trending:mirror-golden`
102/102, `trending:ui-golden` 275/275, `trending:copy-golden` 94/94, `reviews:golden` 71/71). The build: Fable's. No UI → no walk.

**Migration?** None.
