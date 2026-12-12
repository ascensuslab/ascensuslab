# SP-W5 9 · The Library's list read says where its server time goes (Server-Timing, measure only) (2026-12-12)

**Why.** After SP-W5 7 the Library's list read (GET /api/wardrobe?library=1) leaves with the document; the read itself
is now the page's long pole on www: 0.56-1.17 s start to end, server wait 0.34-0.67 s. The answer is 958 kB raw (144 kB
gzipped) for 913 pictures. Before changing it, the audit asked to see where the server time goes.

**What.** The ?library=1 answer carries a Server-Timing header (LIBRARY_TIMING_PARTS in lib/wardrobeServer.ts):
`gate` (requireActiveUser) · `items` (listWardrobeForUser) · `folders` (listWardrobeFolders) · `uploaders`
(readUploaders) — these three go out together — · `reads` (their wall) · `links` (linkedList: the account's links,
read after them) · `json` (the body's shaping + JSON.stringify) · `bytes` and `n` (the body's size and its items, in
the dur field). The body is the same JSON NextResponse.json sent. The helpers are generic (lib/serverTiming.ts:
timingOf, timedPart); the Trending view keeps its own copy (SP-W5 4). Other GETs (?kind=…) are unchanged.

**Pins.** wardrobe-links-golden H (7 checks; the two route checks and the helper import red on main): the parts in
order; bytes = the body's size, n = its items, each time finite, the wall ≥ each read; the same JSON as before;
?kind= unchanged (no header); a failed read still 500 with words; timingOf / timedPart. hardening I REPIN (SP-W5 9): a
`const t0 = performance.now();` line may open the GET ahead of requireActiveUser (it reads no parameter).
