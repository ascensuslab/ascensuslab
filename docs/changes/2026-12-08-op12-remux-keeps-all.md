# 2026-12-08 · OP12 D2 · Fast start without a remux: the stored video is the provider's file, byte for byte

**Decision (Bartolic, 12-08 02:08Z: "Save the originals" → "yeah go" on the audit's proposal).** A provider's video is
stored with a fast start (the index first, so a browser plays from the first range request), and that stored file IS
the original. Recorded in `docs/WORKING_TOGETHER.md` (the contract's originals rule).

**Plainly: the stored file is the provider's file byte for byte, except where the moov sits and the chunk offsets in
it.** Same length, same boxes, same bytes in every other box.

**Why not ffmpeg** (the audit's read, `/mnt/project-files/audit-1207/wave3/d2-read/result.txt`): yesterday's
`-c copy -movflags +faststart` dropped a second sound track, subtitles and free-form tags; even the widest remux
(`-map 0:v? -map 0:a? -map 0:s? -map_metadata 0 -map_chapters 0 +use_metadata_tags`, a first version of this slice) drops
uuid boxes (XMP, provenance manifests), rewrites ftyp and the writer tag and moves the tags, and `ffmpeg -i` cannot see
any of it — a check built on it passed a file that had lost all three.

**Now** (`moveMoovFirst`, pure TypeScript on the buffer, no process, no temp file): the moov moves to just after `ftyp`
and every `stco` / `co64` entry in its tracks (moov › trak › mdia › minf › stbl) grows by the moov's size. The
provider's bytes are stored as sent, with the reason logged by the mirror (never a silent change), when: ftyp is not
the first box, not exactly one moov, a fragmented file (moof), no mdat, a **C2PA provenance manifest** (a top-level uuid
box d8fec3d6-1b0e-483c-9297-5828877ec481: it signs the file's bytes and holds an absolute offset, so moving the moov
would leave a signature that no longer verifies — a silent loss; other uuid boxes move with the file), a cmov / saio / iloc box (named anywhere in the moov or in a top-level
box but the media — absolute offsets this move does not rewrite), a chunk offset outside the span that moves, a 32-bit
offset that would overflow, a box past its parent or bytes left over, no chunk offset found.

Kept from the first version: `readBounded` — the buffered read never passes 60 MB whatever the Content-Length said
(past it the read is cancelled and the existing fallback streams the provider's file) — and the `why` log.
The move works on a copy of the moov: a refusal found late (a second track's bad offset) leaves the provider's buffer
untouched. `mirrorVideoToR2`'s gate drops the old remux's 15 s reserve (with it a download that left under 20 s was
stored without fast start and without a reason): the move runs whenever a put still fits (5 s), and a file skipped for
time is logged as such. The rest of its clocks are unchanged.

**Measured** (`npm run faststart:golden`, 48; ffmpeg only as the judge): a provider-like file (brand mp42, a foreign
writer tag, a uuid box after the moov) and seven kinds (two sound tracks + timecode + tags, a free-form tag, rotation
90, HEVC hvc1, a subtitle track, chapters, bt709), each moved: moov after ftyp, the same length, every other box
byte-identical, streamhash identical, ffmetadata identical (brand and writer tag included), ffmpeg's whole report
identical. Hand-built: co64 and stco offsets moved, 64-bit box headers; each refusal; ftyp not first; a late refusal
leaving the buffer untouched; a chunk in a second mdat after the moov; a C2PA manifest kept, another uuid moved; the
word "iloc" inside the media still moves. The audit's independent read: 20,000 damaged files, 10,017 moved, 0 wrong. Planted faults (offsets not grown, no span check, the
moov not searched for refused boxes, insertion at byte 0, co64 ignored, moof allowed, the moov edited in place, no upper
bound, ftyp not required, C2PA allowed) each turn it red. 60 MB moves in about 78 ms. Whole golden
about 1.2 s; the move itself is a copy of the file.

**Files**: `src/lib/faststart.ts`; `scripts/faststart-golden.mts` (new); `docs/WORKING_TOGETHER.md`.
`video-mirror:golden` 28/28. **Migration?** None. **Cost?** None.
