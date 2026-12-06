# CT11 · The apply page shows the card's file name in the Content Tracker (2026-12-05)

After « Apply Native Export » the CT replaces the card's file in place and renames it `IMG_XXXX.jpeg`, but the page
`/o/<labId>?ne=1` still titled it with the Lab's own name (`lab-20261204-….jpg`).

**Contract read from the CT** (`model.ts` `statusResultsOf`): a status item may carry `name` — the card's current file
name in the CT. Kept trimmed, ≤ 180 chars; absent, empty or not a string → dropped. It flows like the other status
fields (server, route, client); `mergeCtState` keeps the newer answer's `name` (an older one stays while the newer
answer has none and the state is unchanged).

**The page** (`CtApplyNative`, `ui.ts` `ctApplyNameOf`): the title (`h1.ct-apply-name`, its `title` attribute) and the
image's `alt` show the CT's `name` when it gave one, else the Lab's name as before. Nothing else on the page changes.

Golden: `npm run ct:golden` section (t) — 197 → 200 checks. No schema change, no env.

Not verified in a browser, against the real CT (which must send `name` for the title to change), or on production.
