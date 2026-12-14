# MI1 · One id per picture or video in the Lightbox — the row that stores it (2026-12-14)

**Ask (Bartolic, 12-14):** "the copy id thing is not really working, everytime theres a thing in lightbox it must have a
unique id" · "this all goes back to where its stored in database right so theres no duplicated and same img must not
have multiple ids".

**What was wrong.** The Lightbox's top bar and Copy id used `LbItem.id`, which each page filled with its own words:
the Studio "Try 4", "Depth map", "Her picture", "Slide 3/12 · Pro 2", "Input 1", "Reference 2"; All generations and
History a 4-hex run id ("fde5/c-008", not unique and not stored anywhere); Trending's whole-post walk the post id on
every slide; highlights "3 / 12"; candids "Candid 3". So Copy id handed over a label, two pictures could share one, and
the same picture had a different "id" on each page. "Copied" also showed when the browser had refused the clipboard.

**The rule** (`lib/mediaIds.ts`): an item's id is the id of the database row that stores its file.

| The file | Its id |
| --- | --- |
| a generation's output (or a raw / final next to it) | `generations.id`; `<id>#<n>` when the row holds several files (n = 1-based place in `image_urls`: a Qwen swap's takes, Krea 2's raw + final) |
| a Trending reel / post, our copy of it, the agency's file | `trending_items.id`; `<id>#<n>` for one picture of a carousel (Saved's `pictureRef`) |
| a highlight's story | `trending_highlights.id`, the same way |
| her reference (and its no-background copy) | `character_assets.id` (as before) |
| a Library picture | `wardrobe_items.id` |
| a step's own file (a frame, a clip cut, a depth video, a grid's cut) | `workflow_steps.id`; `#<n>` among its urls |
| a file no row stores (an upload dropped from disk) | its key without the root and the account (`1790457200795-e3b258df.png`) |

Checked on the live database (read-only, 12-14): no file URL is stored by two rows (generations × references × Library ×
generations), so one file has exactly one id. One step-own file is named by two steps: the earlier step's wins. The
lookups were run on ≈ 650 real files (Trending copies, the agency's files, highlights, step files): every one found its row.

**How.** `POST /api/media/ids { urls }` (`lib/mediaIdsServer.ts`, service role scoped by the account, not logged) reads
each table once for the files still unknown, by primary key where the key names the row (a generation's folder, a
Trending item's segment, a step's run token or id), else by the file (generations' `image_urls`, references, Library).
The browser's store (`components/lightbox/mediaIdStore.ts`) asks for the item on show and 12 on each side in one request,
keeps every answer for the page's life; `useLightboxId` gives the top bar its id ("…" for the blink it is read) and
Copy id its press. A page that knows the row sets `LbItem.dbId` (Trending, Saved's Trending entries, highlights) and
nothing is asked. Copy id goes through `lib/clipboard.ts writeClipboard` (Safari: a ClipboardItem started in the press
while the id is read; the old execCommand way last) and says "Copied" only when it got there, else "Not copied".

**What the person sees.** The top bar's mono id (desktop and phone) and the Side by side output tag = the stored id;
`title` shows it whole, it can be selected in one click. The details' second line keeps the page's words (`sub`) and
otherwise shows the id. `LbItem.id` is only the page's words now (aria fallback, a picture made in the browser).

**Not changed.** The 4-hex ids outside the Lightbox (All generations tiles, History cards, a run's page, their Copy id)
still follow `lib/displayIds.ts`. A re-upload of the same file is a second stored file with its own key (its key holds a
content hash since AM1).

Goldens: `npm run media-ids:golden` (new, 21/21); repins named "MI1 REPIN" in slots-lightbox (7), media-ui (3),
feed-ui (2), pair-view (1).
