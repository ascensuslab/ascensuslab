# SP-W5 10 · The Library's links read goes out with its other reads (2026-12-12)

**Why.** SP-W5 9's Server-Timing on www (12 reads): the three reads (items 85-151 ms, folders, uploaders) go out
together and their wall is the items read; the links read (28-102 ms, median ~47; 402 rows, 0.5 ms in the database)
started only after that wall, though it needs none of them.

**What.** GET /api/wardrobe?library=1 starts readListLinks (the account's links + the asked character,
lib/wardrobeLinks.ts) beside the three reads, kept settled (lib/settled.ts), and reads its answer after them, so an
items failure still answers first. linkedOf (pure) applies the links to the items; linkedList = readListLinks +
linkedOf, unchanged for ?kind=. The `reads` timing part is now the wall of the four. Same answers.
Expected: the wall = max(items, links) = items, ~47 ms off the median.

**Pins (wardrobe-links-golden I, 6 checks; the two overlap checks red on main):** the links read starts before the items
read answers; her folder's character read too; another account's character → 404; items + links both failing → the
items' words; links alone failing → 500 with its words; no unhandled rejection. Plants: the links answer read before
the three (red), the early read not settled (red).
