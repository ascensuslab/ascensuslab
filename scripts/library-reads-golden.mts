// OP7 C3 (2026-12-07 — docs/changes/2026-12-07-op7-library-screens.md): the Library's screens show the reads that land and
// never an older one. LIB-5 a link write drops a read already in flight and one read follows the last write · LIB-6 a read
// landing behind the page (the cache's background re-read) is shown, the pairs too · LIB-8 an open menu owns its Esc
// (the selection stays) · LIB-9 the Studio's Library reads the Library once (no second whole-Library read) · LIB-10
// « Used in » kept per picture for the page's life. Nothing here reaches a network. Run: npm run library:reads-golden
import { readFileSync } from "node:fs";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`}`);
}
const src = (p: string) => readFileSync(p, "utf8");

// ── the client cache, as the screens now rely on it (a browser: a window with addEventListener) ──
{
  (globalThis as unknown as { window: unknown }).window = { addEventListener() {} };
  const C = await import("@/lib/clientCache");
  const heard: string[] = [];
  const off = C.subscribe("wardrobe:library", (k) => heard.push(k));
  let n = 0;
  const fetcher = () => Promise.resolve({ n: ++n });
  await C.cachedFetch("wardrobe:library", fetcher, { ttlMs: 0 });
  const stale = await C.cachedFetch("wardrobe:library", fetcher, { ttlMs: 0 }); // answers the old value, reads again behind
  await new Promise((r) => setTimeout(r, 0));
  check("LIB-6 a stale value answers at once AND the read behind it is heard by a subscriber (the page shows it)", [stale, heard.length, C.peek("wardrobe:library")], [{ n: 1 }, 2, { n: 2 }]);
  // LIB-5: a write's invalidate drops the read in flight — it lands nowhere and nobody hears it
  let release: (v: { n: number }) => void = () => {};
  const slow = C.cachedFetch("wardrobe:library", () => new Promise<{ n: number }>((r) => (release = r)), { ttlMs: 0 });
  void slow;
  C.invalidate("wardrobe:");
  release({ n: 99 });
  await new Promise((r) => setTimeout(r, 0));
  check("LIB-5 a read in flight when a write invalidates lands nowhere (no subscriber hears it, the cache keeps nothing)", [heard.length, C.peek("wardrobe:library")], [2, undefined]);
  off();
}

// ── LIB-8 the Esc rule, one function for the page ──
{
  const { layerAboveDetail } = await import("@/components/library/escLayers");
  type El = { closest: (s: string) => unknown; querySelector: (s: string) => unknown };
  const el = (o: { inDetail?: boolean; hidden?: boolean } = {}): El => ({ closest: (s) => (s === "[data-detail]" ? o.inDetail || null : s.includes("hidden") ? o.hidden || null : null), querySelector: () => null });
  const doc = (above: boolean, layers: El[]) => ({ querySelector: () => (above ? {} : null), querySelectorAll: () => layers });
  check("LIB-8 layerAboveDetail: an open menu → true; none → false; the detail's own menu or a hidden one → false; the Lightbox → true", [
    layerAboveDetail(doc(false, [el()]) as unknown as Document),
    layerAboveDetail(doc(false, []) as unknown as Document),
    layerAboveDetail(doc(false, [el({ inDetail: true }), el({ hidden: true })]) as unknown as Document),
    layerAboveDetail(doc(true, []) as unknown as Document),
  ], [true, false, false, true]);
  const body = src("src/components/library/LibraryBody.tsx");
  const ao = src("src/components/library/AllOutfits.tsx");
  const pm = src("src/components/library/PictureMenu.tsx");
  const det = src("src/components/library/LibraryDetail.tsx");
  check("LIB-8 the wiring: Select mode's Esc waits for an open layer; All outfits' selection too; « Remove from ▾ » closes on Esc first (capture, handled); the detail re-exports the one rule", [
    /const selEsc = s\.selOn && !document\.querySelector\("\.lib-root, \[data-lightbox\]"\) && !layerAboveDetail\(\);/.test(body),
    /else if \(sel\.size && !layerAboveDetail\(\)\) setSel\(new Set\(\)\);/.test(ao),
    /export function RemoveFromButton[\s\S]{0,900}if \(!open\) return;[\s\S]{0,200}e\.preventDefault\(\);\s*e\.stopPropagation\(\);\s*setOpen\(false\);[\s\S]{0,120}addEventListener\("keydown", onKey, true\)/.test(pm),
    /export \{ layerAboveDetail \} from "\.\/escLayers";/.test(det) && !/const TOP_LAYERS/.test(det),
  ], [true, true, true, true]);
}

// ── LIB-5 / LIB-6 the page's data hook ──
{
  const body = src("src/components/library/LibraryBody.tsx");
  const hook = body.slice(body.indexOf("export function useLibraryData("), body.indexOf("export type LibraryData = ReturnType"));
  check("LIB-6 useLibraryData subscribes to the Library's cache key and shows a value that lands (once: a read it already showed is not set twice)", [
    /subscribe\(LIBRARY_KEY, \(\) => \{\s*const v = peek<LibraryRead>\(LIBRARY_KEY\);\s*if \(!v \|\| v === shown\.current\) return;/.test(hook),
    /if \(v !== undefined && v === shown\.current\) return;/.test(hook),
  ], [true, true]);
  check("LIB-5 patchLinks drops a read in flight (seq) and schedules ONE read after the last write; the timer is cleared on unmount", [
    /const patchLinks = useCallback\(\(links: readonly WardrobeItemLinks\[\]\) => \{\s*seq\.current\+\+;/.test(hook),
    /if \(trailing\.current\) clearTimeout\(trailing\.current\);\s*trailing\.current = setTimeout\(\(\) => \{\s*trailing\.current = null;\s*void refresh\(true\);\s*\}, TRAILING_READ_MS\);/.test(hook),
    /\(\) => \(\) => \{\s*if \(trailing\.current\) clearTimeout\(trailing\.current\);/.test(hook),
  ], [true, true, true]);
  const ao = src("src/components/library/AllOutfits.tsx");
  check("LIB-6 All outfits hears the pairs read again behind it", /subscribe\(OUTFIT_PAIRS_KEY, \(\) => setPairsTick\(\(t\) => t \+ 1\)\)/.test(ao), true);
}

// ── LIB-9 one Library read for the Studio ──
{
  const picks = src("src/components/library/useLibraryPicks.ts");
  check("LIB-9 useLibraryPicks and useLibraryFolders share ONE read (fetchLibrary, subscribed) — no fetchWardrobe; the interface kept", [
    /fetchWardrobe/.test(picks), (picks.match(/= useLibraryRead\(\)/g) ?? []).length, /subscribe\(LIBRARY_KEY/.test(picks),
    /export function useLibraryPicks\(characters: readonly CharacterWithAssets\[\] \| null, characterId: string \| null\)/.test(picks), /export function useLibraryFolders\(characters: readonly CharacterWithAssets\[\] \| null\)/.test(picks),
  ], [false, 2, true, true, true]);
}

// ── LIB-10 « Used in » kept ──
{
  const det = src("src/components/library/LibraryDetail.tsx");
  check("LIB-10 « Used in » is kept per picture for a minute (a run started from the page shows after it; a failed read is not kept)", [
    /const USES_KEEP_MS = 60_000;/.test(det), /kept && Date\.now\(\) - kept\.at < USES_KEEP_MS/.test(det),
    /fetchWardrobeUses\(openId\)\.then\(\(list\) => \{\s*usesKept\.current\.set\(openId, \{ list, at: Date\.now\(\) \}\);/.test(det),
  ], [true, true, true]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
