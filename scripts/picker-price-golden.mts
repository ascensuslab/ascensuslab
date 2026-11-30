// PR3 golden (2026-11-30, Adam: "every version of every engine in both menus must show a price idea") —
// src/lib/models/pickerPrice.ts, offline and free:
//   A  EVERY version the Image Studio and Video Studio engine pickers can list (listCatalog({ all, kind }) → the kit's
//      `listed` → `build`, as /api/models?all=1&kind=… and EnginePicker do, on the committed snapshot) has a non-empty
//      price chip. A version without one is printed with its price tiers (label, unit, $) and the list's headline, so the
//      cause is visible. NO_PRICE is the explicit allow-list of versions whose list truly has no price tier at all.
//   B  the PR3 readings, exact text: the list's headline in its own unit (FLUX.2 Flex "from $0.05/MP"), a range in an
//      odd unit, "priced at run" when the list gives no figure, and rows-only callers unchanged (null).
//   npm run price:golden    exit 0 = all passed; otherwise the failures, exit 1
import { listCatalog } from "@/lib/models/catalog";
import { ENGINE_KITS } from "@/lib/models/enginePicker";
import { pickerPriceOf, priceChipOf } from "@/lib/models/pickerPrice";
import type { ModelPrice, PriceRow } from "@/lib/models/types";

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

/** Versions whose price list holds no tier at all — nothing can be shown honestly. One id per line, with why.
 *  Empty on 2026-11-30: every listed version has at least one tier (the 10 run-quoted videos read "priced at run"). */
const NO_PRICE = new Set<string>([]);

// ── A · every listed version ──
const missing: string[] = [];
const quoted: string[] = [];
let listed = 0;
const everyEntry = [...listCatalog({ all: true, kind: "image" }), ...listCatalog({ all: true, kind: "video" })];
for (const kind of ["image", "video"] as const) {
  const kit = ENGINE_KITS[kind];
  const { versions } = kit.build(listCatalog({ all: true, kind }).filter((m) => kit.listed(m)));
  for (const v of versions) {
    listed++;
    const chip = kit.price(v.entry);
    if (chip?.label === "priced at run") quoted.push(v.name);
    if (chip?.label.trim() || NO_PRICE.has(v.id)) continue;
    const rows = (v.entry.price?.rows ?? []).map((r) => `${r.label} ${r.unit} $${r.usd}`).join(" | ") || "no tier";
    missing.push(`${kind} ${v.name} (${v.id}): ${rows} · headline "${v.entry.price?.lowestText ?? ""}"`);
  }
}
check("A every version of both pickers has a price chip", missing, []);
check(
  "A the allow-list only names listed versions with no tier at all",
  [...NO_PRICE].filter((id) => (everyEntry.find((x) => x.id === id)?.price?.rows ?? [null]).length > 0),
  [],
);

// ── B · the PR3 readings ──
const tier = (label: string, usd: number, unit: string, extra: Partial<PriceRow> = {}): PriceRow => ({ label, unit, usd, officialUsd: usd, discountText: "", estimated: false, quoteDefaults: null, ...extra });
const rec = (rows: PriceRow[], lowestText: string, label = "Composite pricing"): Pick<ModelPrice, "rows" | "label" | "lowestText"> => ({ rows, lowestText, label });
const chip = (p: Parameters<typeof pickerPriceOf>[0], kind: "video" | "image") => priceChipOf(pickerPriceOf(p, kind));
const FLEX = [tier("Generated image", 0.05, "/MP"), tier("One reference image", 0.05, "/MP"), tier("Multiple reference images · each image", 0.05, "/reference image")];
const QUOTE = [tier("Calculated from inputs", 0, "/s", { estimated: true })];
check("B labels: /MP headline + reference extras, /MP tiers (range), odd unit, quote, quote (requiresQuote), rows-only unchanged, no tier", [
  chip(rec(FLEX, "Generated image as low as $0.05 /MP"), "image")?.label,
  chip(rec([tier("1K", 0.03, "/MP"), tier("4K", 0.06, "/MP")], "1K as low as $0.03 /MP"), "image")?.label,
  chip(rec([tier("Output", 30, "/1M tokens", { estimated: true })], "Output as low as $30 /1M tokens"), "image")?.label,
  chip(rec(QUOTE, "Calculated from request parameters", "Billed by output duration"), "video")?.label,
  chip({ rows: [tier("Calculated from inputs", 0, "/pic", { estimated: true, requiresQuote: true })], label: "Composite pricing" }, "video")?.label,
  chip({ rows: QUOTE }, "video"),
  chip({ rows: [FLEX[0]] }, "image"),
  chip(rec([], "Calculated from request parameters"), "video"),
], ["from $0.05/MP", "$0.03–0.06/MP", "≈$30.00/1M tokens", "priced at run", "priced at run", null, null, null]);
check("B tooltips: the /MP extras; the run-time quote names the billing", [
  chip(rec(FLEX, "Generated image as low as $0.05 /MP"), "image")?.title,
  chip(rec(QUOTE, "Calculated from request parameters", "Billed by output duration"), "video")?.title,
], [
  "From $0.05 per megapixel, plus extras billed on top · list price",
  "No fixed rate on the list: Billed by output duration, calculated from the settings picked · the exact price is shown before it runs",
]);
check("B a figure the rows already give wins over the headline (PR2 chips unchanged)", [
  chip(rec([tier("480P", 0.04, "/s"), tier("4K", 0.16, "/s")], "480P as low as $0.04 /s", "Billed by output duration"), "video")?.label,
  chip(rec([tier("Standard", 0.0344, "/pic")], "Standard as low as $0.0344 /pic"), "image")?.label,
], ["$0.04–0.16/s", "$0.034/image"]);

console.log(`picker-price golden: ${listed} versions listed (${quoted.length} "priced at run": ${quoted.join(", ") || "none"}); ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
