// PR3 golden (2026-11-30, Adam: "every version of every engine in both menus must show a price idea") —
// src/lib/models/pickerPrice.ts, offline and free:
//   A  EVERY version the Image Studio and Video Studio engine pickers can list (listCatalog({ all, kind }) → the kit's
//      `listed` → `build`, as /api/models?all=1&kind=… and EnginePicker do, on the committed snapshot) has a non-empty
//      price chip. A version without one is printed with its price tiers (label, unit, $) and the list's headline, so the
//      cause is visible. NO_PRICE is the explicit allow-list of versions whose list truly has no price tier at all.
//   B  the PR3 readings, exact text: the list's headline in its own unit (FLUX.2 Flex "from $0.05/MP"), a range in an
//      odd unit, "priced at run" when the list gives no figure, and rows-only callers unchanged (null).
//   C  PR3b (2026-11-30): the 10 run-quoted videos read the figures published outside their tiers (pricingList.ts
//      publishedRows, on the committed snapshot): exact chip per version, and the reader itself on hand-made records
//      (raw per-second block; catalog base price; a priced record untouched; the raw block wins over the catalog).
//   npm run price:golden    exit 0 = all passed; otherwise the failures, exit 1
import { listCatalog } from "@/lib/models/catalog";
import { ENGINE_KITS } from "@/lib/models/enginePicker";
import { pickerPriceOf, priceChipOf } from "@/lib/models/pickerPrice";
import { priceFromRecord } from "@/lib/models/pricingList";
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
 *  Empty on 2026-11-30: every listed version has at least one tier (PR3b: the 10 run-quoted videos now show a figure). */
const NO_PRICE = new Set<string>([]);

// ── A · every listed version ──
const byName = new Map<string, string>();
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
    // SA1: a name's first version (References before Picture / Text), the one PR3b read
    if (kind === "video" && !byName.has(v.name)) byName.set(v.name, chip?.label ?? "");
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

// ── C · PR3b: the published figures ──
const TEN: [string, string][] = [
  ["Vega Video 1.5 pro", "from $0.093/s"],
  ["Vega Video 1.5 lite", "from $0.045/s"],
  ["Vega Video 1.0 pro", "from $0.064/s"],
  ["Vega Video 1.0 lite", "from $0.046/s"],
  ["Vega Video 1.0 pro fast", "from $0.052/s"],
  ["Vega Video 1.0 pro mini", "from $0.032/s"],
  ["MiniMax H3 Max", "from $0.048/s"],
  ["MiniMax H3 Fast", "from $0.044/s"],
  ["MiniMax H3 Developer", "≈$0.045–0.061/s"],
  ["Bach 1.0 Pro", "≈$0.12–0.24/s"],
];
check("C the 10 run-quoted versions show a figure", TEN.map(([n]) => [n, byName.get(n)]), TEN);
// SA1 (2026-12-02): every video model is listed now; these five publish no figure anywhere, so they read "priced at run"
check("C \"priced at run\" only on the five with no published figure (SA1)", quoted, ["Gemini Omni 1.1 Flash Video Edit", "Ray 3.2", "Ray 3.2", "Ray 3.2", "Video Extend"]);
const RUNTIME = { row_id: "runtime", model_label: "Calculated from inputs", billing_unit: "/s", discount_text: "-5%", estimated: true, requires_quote: true };
const rawRec = { id: "x/raw", discount: "0.95", price_rows: [RUNTIME], pricing: { video: "0.12", unit: "second", resolutions: [{ resolution: "1080p", video: "0.12", unit: "second", description: "Per second (1080p)" }, { resolution: "4k", video: "0.24", unit: "second", description: "Per second (4k)" }] } };
const catRec = { model: "x/raw", price: { discount: "95", actual: { base_price: "0.044", unit: "second" }, origin: { base_price: "0.046", unit: "second" } } };
const brief = (rows: PriceRow[]) => rows.map((r) => `${r.label} ${r.unit} $${r.usd} (official $${r.officialUsd}) ${JSON.stringify(r.quoteDefaults)}${r.estimated ? " est" : ""}`);
check("C the reader: raw block → tiers after the $0 one; catalog base price; raw wins; a priced record untouched", [
  brief(priceFromRecord(rawRec).rows),
  brief(priceFromRecord({ ...rawRec, pricing: null }, catRec).rows),
  brief(priceFromRecord(rawRec, catRec).rows).length,
  brief(priceFromRecord({ id: "x/p", price_rows: [{ model_label: "720p", billing_unit: "/s", our_price: "0.1", official_price: "0.1" }] }, catRec).rows),
  brief(priceFromRecord({ ...rawRec, pricing: null }).rows),
], [
  ["Calculated from inputs /s $0 (official $0) null est", "Per second (1080p) /s $0.12 (official $0.126316) {\"resolution\":\"1080p\"} est", "Per second (4k) /s $0.24 (official $0.252632) {\"resolution\":\"4k\"} est"],
  ["Calculated from inputs /s $0 (official $0) null est", "Starting price (per second) /s $0.044 (official $0.046) null est"],
  3,
  ["720p /s $0.1 (official $0.1) null"],
  ["Calculated from inputs /s $0 (official $0) null est"],
]);
check("C a floor tier reads \"from\"", chip({ rows: [tier("Minimum price (480P output per second)", 0.0475, "/s", { estimated: true })] }, "video")?.title,
  "From about $0.048 per second, more at higher settings · list price, estimated: the exact price is shown before it runs");

console.log(`picker-price golden: ${listed} versions listed (${quoted.length} "priced at run": ${quoted.join(", ") || "none"}); ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
