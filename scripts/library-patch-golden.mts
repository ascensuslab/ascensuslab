// OP10 (2026-12-08, LIB-10): Rename, Move to and Tag as patch their answered rows into the Library on screen instead of
// reading the whole Library again. Pins patchItemsOf (src/components/library/libraryPatchModel.ts) and the wiring.
// Run: npm run library-patch:golden
import { readFileSync } from "node:fs";
import type { WardrobeItem } from "@/lib/wardrobe";
import * as P from "@/components/library/libraryPatchModel";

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
const it = (id: string, over: Partial<WardrobeItem> = {}): WardrobeItem => ({
  id, user_id: "u", kind: "outfit", folder: "outfits", url: `https://x/${id}.jpg`, name: id, width: 900, height: 1600, sort: 1, created_at: "2026-12-01T00:00:00Z",
  characters: ["c1"], paths: { c1: "clean" }, uploaded_by: "p1", ...over,
} as WardrobeItem);
const A = it("a"), B = it("b", { sort: 2 }), C = it("c", { sort: 3 });
const list = [A, B, C];
// the PATCH answer: the row's own columns, without the Library read's additions
const row = (base: WardrobeItem, over: Partial<WardrobeItem>) => {
  const r: Record<string, unknown> = { ...base, ...over };
  delete r.characters;
  delete r.paths;
  delete r.uploaded_by;
  return r as WardrobeItem;
};

check("(a) nothing answered → the same array", P.patchItemsOf(list, []) === list, true);
check("(a) an answer for a picture not on screen → the same array", P.patchItemsOf(list, [row(it("z"), { name: "z2" })]) === list, true);
{
  const out = P.patchItemsOf(list, [row(B, { name: "renamed" })]);
  check("(b) rename: b's name, the others the same objects, order kept", [out.map((x) => x.id), out[1].name, out[0] === A, out[2] === C, out !== list, list[1].name], [["a", "b", "c"], "renamed", true, true, true, "b"]);
  check("(b) rename keeps what the read adds: characters, paths, uploaded_by", [out[1].characters, out[1].paths, out[1].uploaded_by], [["c1"], { c1: "clean" }, "p1"]);
}
{
  const out = P.patchItemsOf(list, [row(A, { folder: "backgrounds", kind: "background", sort: 9 }), row(C, { folder: "backgrounds", kind: "background", sort: 10 })]);
  check("(c) Tag as / Move to: folder, kind and sort from the answer, both pictures", out.map((x) => [x.id, x.folder, x.kind, x.sort]), [["a", "backgrounds", "background", 9], ["b", "outfits", "outfit", 2], ["c", "backgrounds", "background", 10]]);
}
check("(d) the patched keys", P.PATCHED_KEYS, ["name", "folder", "kind", "sort", "url", "width", "height", "labels", "tags", "description", "made_by"]);
check("(d) a key the answer does not carry is kept (no undefined written over it)", (() => { const r = row(A, { name: "n" }) as unknown as Record<string, unknown>; delete r.width; return P.patchItemsOf(list, [r as unknown as WardrobeItem])[0].width; })(), 900);

const body = readFileSync(new URL("../src/components/library/LibraryBody.tsx", import.meta.url), "utf8");
check("(e) wiring: rename and Move to / Tag as patch, no awaited read of the whole Library; a failed move still reads; a read in flight is dropped", [
  /lib\.patchItems\(\[await moveWardrobeItem\(it\.id, \{ name \}\)\]\);\s*o\.onChange\?\.\(\);/.test(body),
  /moved\.push\(await moveWardrobeItem\(id, \{ folder: path \}\)\);/.test(body) && /lib\.patchItems\(moved\);\s*if \(failed\.length\) await refresh\(true\);\s*o\.onChange\?\.\(\);/.test(body),
  /const patchItems = useCallback\(\(rows: readonly WardrobeItem\[\]\) => \{\s*if \(!rows\.length\) return;\s*seq\.current\+\+;/.test(body),
  // the audit's read (12-08): patchItems keeps patchLinks' rule — ONE read after the last patch (the shared timer: a second
  // patch inside the window moves it), so a dropped in-flight read, a moved picture's order and the emptied cache all heal
  /const items = patchItemsOf\(d\.items, rows\);\s*return items === d\.items \? d : \{ \.\.\.d, items \};\s*\}\);\s*readAfter\(\);\s*\}, \[readAfter\]\);/.test(body),
  /const readAfter = useCallback\(\(\) => \{\s*if \(trailing\.current\) clearTimeout\(trailing\.current\);\s*trailing\.current = setTimeout\(\(\) => \{\s*trailing\.current = null;\s*void refresh\(true\);\s*\}, TRAILING_READ_MS\);/.test(body),
  /\s*readAfter\(\);\s*\}, \[readAfter\]\);\s*\/\*\* OP10 \(LIB-10\)/.test(body), // patchLinks ends in the same readAfter
  (body.match(/trailing\.current = setTimeout/g) ?? []).length === 1, // one timer for both patches
  /async function renameItem[\s\S]*?\n  \}\n/.exec(body)?.[0].includes("changed()") ?? true,
], [true, true, true, true, true, true, true, false]);

console.log(`${ok}/${ok + bad} OK`);
if (bad) process.exit(1);
