# 2026-12-12 · OP9 · A Studio boot read that would run after the Studio's first read asks nothing

**What.** `takeStudioEarly` (the Studio's first read, through `takeStarted`) sets `__rsStudioEarlyTaken` on window
before anything else, whether or not there is a read to take. The boot script (`STUDIO_EARLY_BOOT`) returns at once
when that mark is there.

**Why (the audit's follow-up to 327).** The boot script is an async inline module since 327. If a browser ran it late,
after the Studio had already read, it would ask an open read that nobody takes. A wasted read, never a wrong strip,
but it costs the server one read for nothing. Every new document starts without the mark, and the boot runs only on a
document load, so a later visit is not affected.

**Pins.** `studio-open` 71 (70 without a fresh build):
- the first read with nothing to take returns null and leaves the mark;
- a boot in a window with the mark asks 0 reads and writes no key;
- `takeStarted` leaves the mark too;
- the take still clears its four keys and leaves the mark.

Plants red: the boot ignoring the mark, the take setting no mark, the mark set only when there is something to take.

The History boot (thread C) uses the same shape: one `taken` key, set first in the take, read first in the boot.
