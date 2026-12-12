# 2026-12-12 · OP9 · The Studio's early open read no longer waits for the page's stylesheets

**What.** The root layout's Studio boot script (`STUDIO_EARLY_BOOT`, 284) is an async inline **module** and the first
element in `<body>`. Nothing else changes: the same hint, the same read, the same take.

**Why.** The helper's www proofs on 120b04e (audit-1207/wave3/walks/proofs-1212.md) showed the boot read leaving 2 to 5 ms
after the last of the page's 17 stylesheets arrived, 200 to 290 ms after the first JS chunk started. A plain inline
script waits for every stylesheet ahead of it in the document, and it holds the parser there, so a script after it
waits too. Next renders every stylesheet link in `<head>` before anything the layout renders, so the script cannot be
placed ahead of the links (React writes `<head>`'s own children after its stylesheets and scripts). An async inline
module does not wait for stylesheets: it runs as soon as it is parsed. It must come before the theme script, which is a
plain inline script and waits.

**Proof (Chromium 1243, headless).**
- A test page with 17 stylesheets held 800 ms: a plain inline script's fetch left at 2,430 ms (the last stylesheet at
  2,428). An async module after the theme script left at 2,424 ms. An async module before it left at 12 to 19 ms.
- The built page (`next build`, `.next/server/app/login.html`, the same root layout every page has) served as the
  /studio document, its stylesheets held 600 ms, a hint in storage: before (the boot script put back where main has it)
  the open read left at 621 and 644 ms, after the last stylesheet at 615 and 631. After: 21 and 24 ms.
- The built page's `<body>` starts `<div hidden>…</div><script type="module" async="">(function(){…`, the theme and
  Library scripts after it. /login with the same chunks: 0 console errors or warnings, before and after.
- Safari and Firefox follow the same rule in the HTML spec (an async inline module runs "as soon as possible", and only
  parser-blocking classic scripts wait for script-blocking stylesheets). Not run here: only Chromium is installed.

**Expected on www.** About 200 to 290 ms sooner on a document load of /studio with a cold cache (every deploy changes the
stylesheet names). With the stylesheets in the browser's cache the gain is small.

**Pins.** `studio-open` golden 69 (68 with no build newer than the layout): the boot script reads the same in strict
code (a module's) and uses no top-level `this`; React renders it in place with `type="module"` and `async`; the layout
renders it first in the body; a build newer than the layout carries it once, as the async module, ahead of every plain
inline script. Plants red: the plain script back, a sloppy-only assignment, a top-level `this`.

The Library's boot script (`LIBRARY_EARLY_BOOT`, thread B's) waits for the stylesheets the same way; the same change
would apply to it.
