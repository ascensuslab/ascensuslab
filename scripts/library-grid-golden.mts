// OP10 (2026-12-08, LIB-2): the Library page's grid draws only the tiles near the screen. Pins the pure rule
// (src/components/library/libraryGridModel.ts) and the wiring that keeps the WHOLE view for everything but the drawing
// (Select all, the paint, the counts, the Lightbox's order), the memoised tile and the hidden views not built.
// Run: npm run library:grid-golden
import { readFileSync } from "node:fs";
import * as G from "@/components/library/libraryGridModel";

let ok = 0;
let bad = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) ok++;
  else {
    bad++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// (a) the constants
check("(a) first 120, a step 180, a margin 60, 1200 px ahead", [G.GRID_FIRST, G.GRID_STEP, G.GRID_MARGIN, G.GRID_AHEAD_PX], [120, 180, 60, 1200]);

// (b) the view's key: folder · kind · search (trimmed, any case); each part changes it
const k0 = G.gridKeyOf(null, null, "");
check("(b) the key — a folder, a kind, a search each start again; spaces and case of the search do not", [
  G.gridKeyOf(null, null, "") === k0, G.gridKeyOf("char:a/raw", null, "") === k0, G.gridKeyOf(null, "outfits", "") === k0, G.gridKeyOf(null, null, "x") === k0,
  G.gridKeyOf(null, null, "  Gym ") === G.gridKeyOf(null, null, "gym"), G.gridKeyOf("a", null, "") === G.gridKeyOf(null, "a", ""),
], [true, false, false, false, true, false]);

// (c) gridKeptOf: a new view → 120; the kept count for the same view; the open picture / the rename drawn with 60 after
const K = (n: number, key = k0): G.GridDrawn => ({ key, n });
check("(c) nothing kept → 120", G.gridKeptOf(null, k0, []), K(120));
check("(c) kept for this view → kept (the same object: no state change)", (() => { const k = K(300); return G.gridKeptOf(k, k0, []) === k; })(), true);
check("(c) kept for another view → 120 for this one", G.gridKeptOf(K(480, "other"), k0, []), K(120));
check("(c) a must-show inside the drawn ones changes nothing", (() => { const k = K(300); return G.gridKeptOf(k, k0, [0, 119, 299]) === k; })(), true);
check("(c) a must-show at the edge (index = n) → n + 1 + 60", G.gridKeptOf(K(120), k0, [120]), K(181));
check("(c) a must-show far down (index 700) → 761", G.gridKeptOf(K(120), k0, [700]), K(761));
check("(c) two must-shows → the further one", G.gridKeptOf(K(120), k0, [700, 300]), K(761));
check("(c) -1 (not in the view), a fraction or NaN → ignored", G.gridKeptOf(K(120), k0, [-1, 150.5, Number.NaN]), K(120));
check("(c) a new view with a must-show past 120 → it, at once", G.gridKeptOf(K(900, "other"), k0, [200]), K(261));
// audit 12-08: an upload running is a must-show for the END of the view (shown.length - 1) — the previews, the Upload tile's
// progress and then the new pictures are its only feedback; the kept count then holds the whole view, also after the re-read
check("(c) an upload into 907 (must-show 906) → every tile drawn; still all after the re-read adds 5", [G.gridDrawnOf(907, G.gridKeptOf(K(120), k0, [906])), G.gridDrawnOf(912, G.gridKeptOf(G.gridKeptOf(K(120), k0, [906]), k0, [-1]))], [907, 912]);

// (d) drawn = kept, never past the view, never below 0
check("(d) drawn — 120 of 907; 50 of 50; 0 of 0; kept past the list", [G.gridDrawnOf(907, K(120)), G.gridDrawnOf(50, K(120)), G.gridDrawnOf(0, K(120)), G.gridDrawnOf(907, K(2000))], [120, 50, 0, 907]);

// (e) more: +180; a full list stays (the same object)
check("(e) more — 120 → 300 → 480; at the end the same object", [G.gridMoreOf(907, K(120)).n, G.gridMoreOf(907, K(300)).n, (() => { const k = K(907); return G.gridMoreOf(907, k) === k; })(), G.gridMoreOf(907, K(120)).key === k0], [300, 480, true, true]);
// a scroll to the end of 907 in steps from 120: 6 steps, every tile drawn, never more asked after
{
  let k = G.gridKeptOf(null, k0, []);
  let steps = 0;
  while (G.gridDrawnOf(907, k) < 907 && steps < 50) {
    k = G.gridMoreOf(907, k);
    steps++;
  }
  check("(e) 907 tiles: 5 steps to draw them all", [steps, G.gridDrawnOf(907, k)], [5, 907]);
}

// (f) the wiring (source): the whole view for Select all, the paint and the counts; only the tiles are a prefix
const body = src("src/components/library/LibraryBody.tsx");
const page = src("src/components/library/LibraryPage.tsx");
const ao = src("src/components/library/AllOutfits.tsx");
const menu = src("src/components/library/PictureMenu.tsx");
check("(f) the whole view stays the source of Select all, the paint's set, the count and the Lightbox's order", [
  /const selectAll = \(\) => setSel\(\(s\) => selectAllOf\(s, shown\)\);/.test(body),
  /const shownIds = useMemo\(\(\) => new Set\(shown\.map\(\(x\) => x\.id\)\), \[shown\]\);/.test(body),
  /LIB_COPY\.count\(shown\.length\)/.test(body),
  /const gridPics = useMemo\(\(\) => \(allView \? aoShown\.map\(\(e\) => e\.item\) : body\.shown\)/.test(page),
], [true, true, true, true]);
check("(f) the drawn prefix: only on the page's grid (`select`), the open picture and the rename always drawn, the end observed, Upload after the last tile only", [
  /const drawn = select \? gridDrawnOf\(shown\.length, drawnNow\) : shown\.length;/.test(body),
  /const mustShow = select && data \? \[current \? shown\.findIndex\(\(x\) => isCurrent\(x, current\)\) : -1, renaming \? shown\.findIndex\(\(x\) => x\.id === renaming\.id\) : -1, up \? shown\.length - 1 : -1\] : \[\];/.test(body),
  /drawn < shown\.length \? shown\.slice\(0, drawn\) : shown/.test(body),
  /\{data && !pendingChar && !allDrawn && <DrawMore n=\{drawn\} onMore=\{drawMore\} \/>\}/.test(body),
  /\{allDrawn && pending\}\s*\{allDrawn && uploadTile\}/.test(body),
  /while \(root && !\/\(auto\|scroll\)\/\.test\(getComputedStyle\(root\)\.overflowY\)\) root = root\.parentElement;/.test(body),
  /\}, \[n, onMore\]\);/.test(body),
], [true, true, true, true, true, true, true]);
check("(f) the tile: memo of primitives, one stable callbacks object read at the event; All outfits' cards only while shown; the menu's map only while open", [
  /const LibTile = memo\(function LibTile\(/.test(body),
  /const \[tileActs\] = useState<TileWire>\(\(\) => \(\{/.test(body) && /acts=\{tileActs\}/.test(body),
  /<LibTile[\s\S]{0,120}key=\{it\.id\}[\s\S]{0,60}src=\{thumbUrl\(it\.url, 200\)\}/.test(body),
  /select && page && inAllOutfits \? \[\] :/.test(body),
  /const cards = \(active \? shown : \[\]\)\.map\(/.test(ao),
  /const its = req \? \(\(\) => \{\s*const byId = new Map/.test(menu),
], [true, true, true, true, true, true]);
// the tile takes no element and no closure made per render (a JSX or an arrow prop would redraw every tile on every render)
{
  const call = body.split("<LibTile")[1]?.split("/>")[0] ?? "";
  check("(f) <LibTile …/> — no arrow function, no JSX among its props", [call.length > 0, /=>/.test(call), /<\w/.test(call)], [true, false, false]);
}

console.log(`${ok}/${ok + bad} OK`);
if (bad) process.exit(1);
