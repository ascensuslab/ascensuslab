# CL2 · Old Trending files in Cloudflare's cheaper storage class (2026-12-31)

**Why.** Bartolic wants Cloudflare near $10 a month (December's bill was $40.02) and never a swap made from a low-quality
video. The first plan, CL1 (PR 552's first commit), replaced reels older than 30 days with their 360p version; a swap on one
would have used the 360p file. It was never merged or run. Bartolic picked "Keep them sharp, cheaper storage" instead.

**What.** One lifecycle rule on the bucket `ascensuslab`, set at 04:03Z through the Cloudflare API:
`trends-cheaper-after-30d` = prefix `trends/`, 30 days after upload → Infrequent Access. The two rules that were there
(`abort-multipart-1d`, `basic-tier-7d`) are unchanged. Setting rules through the API replaces the whole list: read it first
and send every rule back.

**Money.** Infrequent Access is $0.01 per GB a month; Standard is $0.015, and $0.0185 from 2027-03-15. On the listing of
December 30, 670 GB under `trends/` (586,000 files) was already older than 30 days, and all of it is 1,014 GB. Reading costs
$0.01 per GB (about 19 GB was read in the last month). A file deleted or replaced within 30 days of its move is billed for
the 30 days. The move itself is billed per file, about $3 to $5 for the first batch.

**Checked before.** A copy of one real reel (10 MB) in each class: the same bytes, 0.3 s to the first byte in both, a
seek (Range) answers 206, and a copy back to Standard works. The test copies were removed.

**Undo.** Delete the rule; files already moved go back with a `CopyObject` to `STANDARD`.

**Still to do.** The second copies under `trending/` (209 GB) and the hover previews `_p.mp4` (131 GB). Removing them needs a
key list and both owners' word.
