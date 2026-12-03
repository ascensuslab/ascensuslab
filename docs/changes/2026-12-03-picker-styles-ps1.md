# PS1 · The Save to picker is styled on every page that opens it (2026-12-03)

**Reported (the owner, 12-03 01:46Z, with a screenshot of the Studio's "Save to" drawn as bare text — "Anna413",
"GenerationsNew", "CancelSave" — over the page):** "theres so big issues going around like, its also happening in many
different section of the app".

**The cause** — the picker's look is `components/saved/saved.css`, and this app loads a stylesheet per page (each
`app/(app)/**/page.tsx` imports what its parts need). saved.css was imported by the pages that had a picker before SS3:
Feed, Trending, Saved, a character, the old Studio modes. SS3 put Save (→ the picker) in the Image and Video Studio,
whose pages do not import it; the Lightbox's Save to… row had the same gap on History (its three pages) and on the
Templates page. A page keeps the stylesheets of the pages visited before it in the same tab, so the picker looked right
after a visit to the Feed or Trending, and bare on a fresh load or a refresh of the Studio — which is how it passed the
SS3 preview (the harness loaded saved.css itself).

**The fix** — `import "@/components/saved/saved.css"` on the six pages that reach the picker without it:
`studio/images`, `studio/videos`, `studio/templates`, `history`, `history/[run]`, `history/[run]/[item]`. saved.css is
scoped to its own parts (`.svd-…`, plus `.hw-svfold`), so it changes nothing else on those pages.

**The guard** — `scripts/saved-golden.mts` (p): every page whose static imports reach `SavePicker.tsx` imports saved.css
somewhere in them (it failed on the six before the fix). 215/215.

**Checked across the app** — every route's stylesheets against the class names its code uses (the build's manifests),
and every page's imports against the shared parts: the Lightbox has lightbox.css on every page that opens it, the
Trending hub its trending.css, History its history.css; the Library window loads its own (`openLibrary`). The other gap
found is older and not in this fix: the Studio's Trending tab can open the lightbox's Copy sheet, whose look
(`trending/copy/copySheet.css`) only Trending and Saved load — and copySheet.css's unscoped `.cs-in` / `.cs-foot` would
also hit the Character swap's boxes, which use the same names, so it needs scoping first (done the same day: PS2,
`2026-12-03-copy-sheet-styles-ps2.md`).
