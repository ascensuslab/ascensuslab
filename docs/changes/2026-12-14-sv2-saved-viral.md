# SV2 · Saved: the ↗ of the followed profiles' reels, as in the Trending Hub; Posted newest by the posting day (2026-12-14)

**Why.** Of the first 1,825 saved reels, 1,748 carried no multiplier (1,743 from 87 followed profiles): no ↗ on their tiles, last under both
Trending sorts. The mirror sends that number for the Trending tab's trends only; the Hub computes a followed profile's itself.

**The number.** The Hub's: views ÷ the median of the 12 reels that profile posted just before, over its whole library
(`stored.ts readLibraryRows`, lifted out of the stored source so both use the one read; `libraryViral.ts`). One the mirror sent is kept; no
views → none; a profile no longer followed → none (no library in the Hub). A reel deleted from the Hub but still saved follows the same rule.
The Hub ranks a library on the unrounded number; Saved ranks on the 0.1-rounded one it shows (ranking is in the browser). Two reels
closer than 0.1 may swap.

**The reads** (`lib/trending/libraryHistory.ts`, beside the list's items). The Hub's All content has no history read to reuse: its order and
numbers come from the CRM. So: the ids' light rows (100 a read), then for each profile not kept yet its library (id, dates, views;
1,000 rows a read, 16 at once) and one read of the profiles. A library is kept 10 min per server instance, pages asked together share it.

| | Reads |
| --- | --- |
| First page (60 saves), nothing kept | 1 + 1 + one per profile on the page (+1 per extra 1,000 reels, or per 100 shared ids) |
| First page, libraries kept | 1, beside the items' |
| 2,600 saves over 90 profiles | 26-27 + one per profile (~90) + one of the profiles per page that meets new ones |

**The first page waits for it.** A badge arriving later would need a second answer, and that page's reels would rank last until it came. A library that
fails, or takes over 8 s, leaves its own reels without the number, never an error, and is read again the next time.
The cold cost is not measured on production: `Server-Timing` on `/api/saved/items` has a `viral` part.

**Every reader** takes it: the page, its early read (`savedEarly`), the pick windows: one route, one `listSaved`.

**Posted newest.** A reel by `stats.posted_at`, else the day it was added (the Hub's Latest, `orderIds`); an output by the day it was made;
the hover is the Hub's "Newest posted on the network first".

**Gates.** `saved:golden` (sv2), `scripts/saved-filters-walk.mts` (14). **Migration?** No.
