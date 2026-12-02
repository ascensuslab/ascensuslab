// Wardrobe labels golden (slice H4 addendum, 2026-10-14 — src/lib/wardrobeDescribe.ts; renamed from
// wardrobe-describe-golden by AN1, 2026-10-29: the model-written describe is gone, the line is only ever derived from an
// outfit's labels). Offline — no network (fetch throws), no database, no model.
//   A  the line derived from labels (garments → vibe → settings, the 120 cap at a separator, the name fallback)
//   B  the sheet's name (≤ 60 …)
//   D  the derived columns an outfit saved with labels gets (derivedColumnsOf) and the answer's rule (withLineOnly:
//      `description` only when there is a line)
//   F  the describe is gone: its server module, the outfit pick, its route, the backfill script and its npm script (the
//      old app-model helpers and the SDK: brand:golden's provider gate)
//                                                                     npm run wardrobe:labels-golden   (exit 0 = N/N OK)
import { existsSync, readFileSync } from "node:fs";

const fetched: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  fetched.push(url);
  throw new Error(`golden: no network (${url})`);
}) as typeof fetch;

const W = await import("@/lib/wardrobeDescribe");

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}

// ── A ──
const LAB = { name: "white-crop-sweat-biker", garments: ["white cropped crewneck sweatshirt with small logo", "black high-waisted seamless biker shorts"], vibe: "cozy loungewear", settings: ["home", "street day", "gym"] };
check("A garments, then the vibe, then the settings — a part that does not fit is left out whole", [
  W.descriptionOfLabels({ garments: ["white ribbed tee", "light denim shorts"], vibe: "casual", settings: ["street day", "park"] }),
  W.descriptionOfLabels(LAB),
], ["white ribbed tee, light denim shorts · casual · street day, park", "white cropped crewneck sweatshirt with small logo, black high-waisted seamless biker shorts · cozy loungewear"]);
const longG = Array.from({ length: 8 }, (_, i) => `piece number ${i} in a long colour name`);
const cut = W.descriptionOfLabels({ garments: longG, vibe: "x" })!;
check("A garments alone over 120 → cut at a comma, never mid-word", [cut.length <= 120, cut.endsWith("long colour name"), cut.includes("·")], [true, true, false]);
check("A no garments → labels.name humanized; nothing → null", [W.descriptionOfLabels({ name: "red-slip_dress", vibe: "going out" }), W.descriptionOfLabels({}), W.descriptionOfLabels(null), W.descriptionOfLabels({ vibe: "x" })], [
  "red slip dress · going out", null, null, null,
]);

// ── B ──
check("B the sheet's name: the description ≤ 60 (…), else labels.name humanized, else the file name", [
  W.displayNameOf({ description: "white ribbed tee", name: "a.jpg" }), W.displayNameOf({ description: "b".repeat(61) }).length, W.displayNameOf({ labels: { name: "grey-hoodie" }, name: "a.jpg" }), W.displayNameOf({ name: "a.jpg" }),
], ["white ribbed tee", 60, "grey hoodie", "a.jpg"]);

// ── D ──
const NOW = "2026-10-29T10:00:00.000Z";
check("D derivedColumnsOf: an outfit whose labels give a line → the four columns (the line, \"labels\", now, $0); no line / not an outfit → none", [
  W.derivedColumnsOf("outfit", LAB, NOW), W.derivedColumnsOf("outfit", {}, NOW), W.derivedColumnsOf("outfit", { quality: "good" }, NOW), W.derivedColumnsOf("background", LAB, NOW), W.DERIVED_MODEL,
], [
  { description: W.descriptionOfLabels(LAB), description_model: "labels", described_at: NOW, description_cost_usd: 0 }, {}, {}, {}, "labels",
]);
check("D withLineOnly: description / description_model kept only when there is a line (a line written before AN1 is kept as it is)", [
  W.withLineOnly({ id: "a", description: null, description_model: null }), W.withLineOnly({ id: "b", description: "  " }), W.withLineOnly({ id: "c", description: "white tee", description_model: "labels" }),
  W.withLineOnly({ id: "d", description: "black slip dress", description_model: "an old model id" }),
], [{ id: "a" }, { id: "b" }, { id: "c", description: "white tee", description_model: "labels" }, { id: "d", description: "black slip dress", description_model: "an old model id" }]);

// ── F ──
const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { scripts: Record<string, string>; dependencies: Record<string, string> };
check("F the describe is gone: its server module, the outfit pick + its route, the backfill script + its npm script; the upload route describes nothing", [
  ["src/lib/wardrobeDescribeServer.ts", "src/lib/trending/outfitPick.ts", "src/app/api/trending/outfit-pick/route.ts", "scripts/wardrobe-describe.mts"].filter((f) => existsSync(f)),
  Object.keys(pkg.scripts).filter((k) => k.startsWith("wardrobe:")),
  /describe(Soon|Quietly|Later|Outfit)|after\(/.test(readFileSync("src/app/api/wardrobe/route.ts", "utf8")),
  // LB2 (2026-11-04) repin: wardrobe:uses-golden joined (the Library's "Used in"); no describe script came back
  // LB3 (2026-11-05) repin: wardrobe:links-golden joined (the Library's character folders); still no describe script
], [[], ["wardrobe:labels-golden", "wardrobe:uses-golden", "wardrobe:links-golden"], false]);

console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
