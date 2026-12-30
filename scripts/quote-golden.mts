// Quoted prices golden (slice QP1, 2026-10-21 — docs/MODELS.md "Quoted prices (QP1)"; opus5-changes/2026-10-21-quoted-
// prices/BRIEF.md §5). Offline: fetch is blocked (the provider is never called — every quote comes from a fake transport
// or the saved answers under scripts/fixtures/models/quotes/, measured on 2026-10-21 with the app's key, free).
//   A  readQuote on the measured answers (Wan 720P / 1080P 10 s, Nano Banana 2 edit 1K, Seedance 2.5 720p 7 s without and
//      with a reference video, 480p 7 s with one) — strings → numbers, the discount as a fraction, estimated / partial /
//      tokens; a 400 "not found", junk, a $-less body → null
//   B  quotedEstimate's words: exact ("… · quoted on your key $1.26"), estimated ("≈ $2.12"), partial (≈, partial: true),
//      no quote / a $0 one → the list's tier (quoted: false); quoteBodyOf (our callback out, a data: URI as a stand-in)
//   C  quoteEstimate + the cache: one call per key · body in 60 s, a miss kept 15 s, a throwing transport → the tier
//   D  quoteSteps on dry runs of the system workflows (Seedance: the model step replaced, the LLM steps untouched, the
//      sums, `quoted`, the line; Wan with analyze off: exact → not "≈"; the Carousel's map × 8; at most 4 quotes; no
//      model step → nothing asked; a step's video from an earlier step → partial)
//   E  the catalog's overlay: a row newer than the snapshot → its price; older / absent / unreadable → the snapshot's;
//      "prices as of" = the newest; the pricing list's records → the snapshot's own prices (+ the list's new fields);
//      priceDrift's lines
//   F  the readers' words: the Studio's breakdown (Wan exact, Seedance ≈ + "estimated from the clip"), the Carousel's
//      count line, the Run popover's line label, the run sheet's parse, the Models page's note — never the provider's name
//   npm run quote:golden        exit 0 = N/N OK; otherwise the failures, exit 1
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`quote golden is offline: fetch ${url}`);
}) as typeof fetch;
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
type Obj = Record<string, unknown>;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FIX = join(ROOT, "scripts/fixtures/models/quotes");
const fixture = (name: string): { body: Obj; answer: unknown; status?: number } => JSON.parse(readFileSync(join(FIX, `${name}.json`), "utf8"));

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, got?: unknown) {
  if (ok) pass++;
  else fails.push(`${name}${got === undefined ? "" : ` — got ${JSON.stringify(got)?.slice(0, 600)}`}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const PROVIDER = /atlas/i;

const { readQuote } = await import("@/lib/atlas");
const Q = await import("@/lib/models/quote");
const { estimateUsd } = await import("@/lib/models/validate");
const catalog = await import("@/lib/models/catalog");
const { getCatalogEntry } = catalog;
const { priceFromRecord, priceDrift } = await import("@/lib/models/pricingList");
const { estimateRun } = await import("@/lib/workflows/estimate");
const { registry } = await import("@/lib/workflows/nodes");
const { BUILTINS } = await import("@/lib/workflows/builtins");
const WQ = await import("@/lib/workflows/quote");
const SV = { ...(await import("@/components/studio/studioView")), ...(await import("@/components/studio/prepareView")) };
const PV = await import("@/components/run/popoverView");
const RS = await import("@/components/run/runSheetView");
const MV = await import("@/components/models/modelsView");
type CatalogModel = import("@/lib/models/types").CatalogModel;
type AtlasQuote = import("@/lib/atlas").AtlasQuote;

const WAN = "alibaba/wan-3.0-prime/reference-to-video";
const SD = "bytedance/seedance-2.5/reference-to-video";
const NANO = "google/nano-banana-2/edit-developer";
const pseudo = (id: string): CatalogModel => ({ ...getCatalogEntry(id)!, endpoint: "generateVideo", resultPath: "prediction", fields: [], exampleInputs: null }) as CatalogModel;

// ── A. readQuote on the measured answers ─────────────────────────────────────────────────────────────────────────
const FIGURES: [string, number, number | null, number | null, boolean, boolean, number | null][] = [
  // name, usd, listUsd, discount, estimated, partial, tokens
  ["wan-720p-10s", 1.26, 1.4, 0.9, false, false, null],
  ["wan-1080p-10s", 2.52, 2.8, 0.9, false, false, null],
  ["nano-edit-1k", 0.028, 0.08, 0.35, false, false, null],
  ["seedance-720p-7s", 2.115711, 2.644639, 0.8, true, false, 152100],
  ["seedance-720p-7s-video", 1.265472, 1.58184, 0.8, true, true, 152100],
  ["seedance-480p-7s-video", 0.58844, 0.73555, 0.8, true, true, 70726],
];
const QUOTES: Record<string, AtlasQuote> = {};
for (const [name, usd, list, disc, est, part, tok] of FIGURES) {
  const q = readQuote(fixture(name).answer);
  if (q) QUOTES[name] = q;
  check(`A ${name} → $${usd}`, !!q && q.usd === usd && q.listUsd === list && q.discount === disc && q.estimated === est && q.partial === part && q.tokens === tok, q);
}
check("A the measured Wan 720P 10 s = pricing.ts's table ($0.126 × 10)", QUOTES["wan-720p-10s"]?.usd === Math.round(0.126 * 10 * 1e6) / 1e6);
check("A the measured slide = CAROUSEL_USD_PER_SLIDE ($0.028)", QUOTES["nano-edit-1k"]?.usd === 0.028);
check("A a 400 \"not found\" → null", readQuote(fixture("not-found").answer) === null);
check("A junk → null", [null, 1, "x", [], {}, { code: 200 }, { code: 200, data: {} }, { code: 200, data: { price: "" } }, { code: 200, data: { price: "-1" } }, { code: 500, data: { price: "1" } }].every((j) => readQuote(j) === null));
check("A numbers (not strings) read too; a discount already a fraction kept", eq(readQuote({ code: 200, data: { price: 0.5, origin_price: 1, discount: 0.5 } }), { usd: 0.5, listUsd: 1, discount: 0.5, estimated: false, partial: false, tokens: null }));
check("A every fixture file is pinned here", readdirSync(FIX).filter((f) => f.endsWith(".json") && f !== "pricing-list.json").length === FIGURES.length + 1);

// ── B. the words ─────────────────────────────────────────────────────────────────────────────────────────────────
const wanBase = estimateUsd(pseudo(WAN), { resolution: "720P", duration: 10 });
const sdBase = estimateUsd(pseudo(SD), { resolution: "720p", duration: 7 });
const nanoBase = estimateUsd(pseudo(NANO), { resolution: "1k" });
// VG1 (2026-12-30): the provider rewords its tiers ("720P" → "720p", …) — a tier is found by the settings it lists; the
// words around its name are what these checks prove
const tier720 = (id: string) => getCatalogEntry(id)!.price.rows.find((r) => String(r.quoteDefaults?.resolution).toLowerCase() === "720p")!;
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wanTier = tier720(WAN).label;
const sdTier = tier720(SD).label;
const sdUnit = tier720(SD).unit;
check("B the 720p tiers are the ones the estimate picks", wanBase.row === wanTier && sdBase.row === sdTier && /720p/i.test(wanTier) && /720p/i.test(sdTier), { wanBase, sdBase });
check("B the list's Wan tier: 720P · $0.126 /s × 10 s ≈ $1.26", wanBase.text === `${wanTier} · $0.126 /s × 10 s ≈ $1.26` && wanBase.usd === 1.26, wanBase);
const wanQ = Q.quotedEstimate(wanBase, QUOTES["wan-720p-10s"]);
check("B exact: 720P · $0.126 /s × 10 s · quoted on your key $1.26", wanQ.text === `${wanTier} · $0.126 /s × 10 s · quoted on your key $1.26`, wanQ.text);
check("B exact: usd 1.26, estimated false, quoted, discount 0.9, list $1.40", wanQ.usd === 1.26 && wanQ.estimated === false && wanQ.quoted === true && wanQ.discount === 0.9 && wanQ.listUsd === 1.4 && wanQ.partial === undefined, wanQ);
const sdQ = Q.quotedEstimate(sdBase, QUOTES["seedance-720p-7s"]);
check("B estimated: … · quoted on your key ≈ $2.12 (Seedance 720p 7 s, no reference video)", sdQ.text === `${sdTier} · $0.3022 ${sdUnit} × 7 s · quoted on your key ≈ $2.12` && sdQ.estimated && !sdQ.partial, sdQ.text);
const sdV = Q.quotedEstimate(sdBase, QUOTES["seedance-720p-7s-video"]);
check("B partial: ≈ $1.27, partial: true, estimated", sdV.text.endsWith("quoted on your key ≈ $1.27") && sdV.partial === true && sdV.estimated === true && sdV.usd === 1.265472, sdV);
check("B partial asked by the caller (the clip not on our storage) marks an exact quote ≈", (() => {
  const e = Q.quotedEstimate(wanBase, QUOTES["wan-720p-10s"], { partial: true });
  return e.partial === true && e.estimated === true && e.text.endsWith("quoted on your key ≈ $1.26");
})());
check("B no quote → the tier, quoted: false", eq(Q.quotedEstimate(wanBase, null), { ...wanBase, quoted: false }));
check("B a $0 quote is no quote (never \"$0\", never \"free\")", Q.quotedEstimate(wanBase, { ...QUOTES["wan-720p-10s"], usd: 0 }).quoted === false);
const nanoQ = Q.quotedEstimate(nanoBase, QUOTES["nano-edit-1k"]);
check("B a slide: … $0.028 … · quoted on your key $0.028", nanoQ.quoted === true && nanoQ.text.endsWith("· quoted on your key $0.028") && nanoQ.usd === 0.028, nanoQ.text);
check("B a tier-less model: just the quote", Q.quotedText({ usd: 0, row: "", unit: "", units: 1, estimated: true, text: "x" }, { usd: 0.5, estimated: false, partial: false }) === "quoted on your key $0.50");
check("B quoteBodyOf: model first, our callback out, a data: URI → its kind's stand-in",
  eq(Q.quoteBodyOf(WAN, { model: "x", prompt: "p", webhook_url: "https://w", refers: [{ url: "data:image/png;base64,AAAA", type: "image" }] }),
    { model: WAN, prompt: "p", refers: [{ url: "https://storage.realstagram.ai/estimate/stand-in.jpg", type: "image" }] }));
check("B no word of B names the provider", ![wanQ.text, sdQ.text, sdV.text, nanoQ.text].some((t) => PROVIDER.test(t)));

// ── C. quoteEstimate + the cache ─────────────────────────────────────────────────────────────────────────────────
Q.clearQuoteCache();
let calls = 0;
const fake = (q: AtlasQuote | null) => async () => {
  calls++;
  return q;
};
const e1 = await Q.quoteEstimate({ key: "k1", keyId: "id-1", model: pseudo(WAN), body: { resolution: "720P", duration: 10 }, quote: fake(QUOTES["wan-720p-10s"]) });
const e2 = await Q.quoteEstimate({ key: "k1", keyId: "id-1", model: pseudo(WAN), body: { duration: 10, resolution: "720P" }, quote: fake(QUOTES["wan-720p-10s"]) });
check("C the quote answers; the same body (any key order) within 60 s → one call", e1.quoted === true && e2.quoted === true && calls === 1, { calls, e1 });
await Q.quoteEstimate({ key: "k1", keyId: "id-2", model: pseudo(WAN), body: { resolution: "720P", duration: 10 }, quote: fake(QUOTES["wan-720p-10s"]) });
check("C another key → its own call", calls === 2);
const miss = await Q.quoteEstimate({ key: "k1", keyId: "id-3", model: pseudo(WAN), body: { resolution: "720P", duration: 10 }, quote: fake(null) });
await Q.quoteEstimate({ key: "k1", keyId: "id-3", model: pseudo(WAN), body: { resolution: "720P", duration: 10 }, quote: fake(QUOTES["wan-720p-10s"]) });
check("C no answer → the tier (quoted: false); the miss is kept (15 s), not asked again at once", miss.quoted === false && miss.usd === 1.26 && calls === 3, { calls, miss });
const thrown = await Q.quoteEstimate({ key: "k1", keyId: "id-4", model: pseudo(WAN), body: { resolution: "720P", duration: 10 }, quote: async () => { throw new Error("boom"); } });
check("C a throwing transport → the tier, never a throw", thrown.quoted === false && thrown.usd === 1.26);
const realOffline = await Q.quoteEstimate({ key: "k1", keyId: "id-5", model: pseudo(WAN), body: { resolution: "720P", duration: 10 } });
check("C the real transport offline (fetch throws) → the tier", realOffline.quoted === false && realOffline.usd === 1.26);

// ── D. quoteSteps on the system workflows' dry runs ──────────────────────────────────────────────────────────────
Q.clearQuoteCache();
const CHAR = "11111111-1111-4111-8111-111111111111";
const STAND_IN = "https://storage.realstagram.ai/estimate/stand-in.mp4";
const asked: Obj[] = [];
/** the fake provider: answers the measured figures by model / resolution / duration (the body as quoteSteps sends it) */
const provider = async (_key: string, body: Obj): Promise<AtlasQuote | null> => {
  asked.push(body);
  if (body.model === SD) {
    const secs = Number(body.duration);
    return { usd: Math.round(0.302244 * secs * 1e6) / 1e6, listUsd: null, discount: 0.8, estimated: true, partial: Array.isArray(body.reference_videos), tokens: 21729 * secs };
  }
  if (body.model === WAN) return { usd: Math.round(0.126 * Number(body.duration) * 1e6) / 1e6, listUsd: null, discount: 0.9, estimated: false, partial: false, tokens: null };
  if (body.model === NANO) return QUOTES["nano-edit-1k"];
  return null;
};
const sdDef = BUILTINS.seedance;
const sdInputs = { clip: STAND_IN, characters: [{ characterId: CHAR }], resolution: "720p" };
const sdEst = estimateRun(sdDef, sdInputs, [], registry);
const sdQuoted = await WQ.quoteSteps(sdEst, { key: "k", keyId: "kid", def: sdDef, inputs: sdInputs, items: [], quote: provider });
const sdStep = sdQuoted.steps.find((s) => s.kind === "model")!;
const sdBefore = sdEst.steps.find((s) => s.kind === "model")!;
check("D Seedance: one quote, on { model, duration 30 (the budget's stand-in), resolution 720p } — no prompt, no reference video (the reel is never sent)",
  asked.length === 1 && asked[0].model === SD && asked[0].duration === 30 && asked[0].resolution === "720p" && !("reference_videos" in asked[0]) && !("prompt" in asked[0]), asked);
check("D Seedance: the model step's usd = the quote (30 s × $0.302244 = $9.06732), quoted, discount 0.8, not partial",
  sdStep.usd === 9.06732 && sdStep.quoted === true && sdStep.discount === 0.8 && !sdStep.partial, sdStep);
check("D Seedance: the words keep the rate — … $0.3022 /s … × 30 s · quoted on your key ≈ $9.07", new RegExp(`\\$0\\.3022 ${esc(sdUnit)} × 30 s · quoted on your key ≈ \\$9\\.07$`).test(sdStep.text), sdStep.text);
// MU1 (2026-12-11): the list's rate is the snapshot's (the provider moved it — $0.300456 → $0.2516 on 12-11, the sync went red)
const sdListRate = tier720(SD).usd;
const sdListFixed = tier720(SD).fixedUsd ?? 0; // VG1: the list's fixed fee a generation, once
check(`D Seedance: the list's figure differed (the snapshot's 720p rate $${sdListRate} × 30)`,
  sdBefore.usd === Math.round((sdListRate * 30 + sdListFixed) * 1e6) / 1e6 && sdBefore.usd !== sdStep.usd && !sdBefore.quoted, sdBefore);
const llmBefore = sdEst.steps.filter((s) => s.kind === "llm");
const llmAfter = sdQuoted.steps.filter((s) => s.kind === "llm");
check("D Seedance: every LLM step untouched", llmBefore.length >= 5 && eq(llmBefore, llmAfter), { llmBefore: llmBefore.length });
// PK1 (2026-10-30): the LLM steps run on the user's own key too — they are in paidUsd (the app pays nothing: llmUsd 0)
const llmSum = llmAfter.reduce((n, s) => n + s.usd, 0);
check("D Seedance: the sums — paidUsd = the quote + the LLM steps (all on the user's key — PK1), llmUsd 0, usd = paidUsd",
  Math.abs(sdQuoted.paidUsd - (9.06732 + llmSum)) < 1e-6 && sdQuoted.llmUsd === 0 && sdEst.llmUsd === 0 && Math.abs(sdQuoted.usd - sdQuoted.paidUsd) < 1e-6 &&
  llmAfter.every((s) => s.paidBy === "key"), { paid: sdQuoted.paidUsd, llm: sdQuoted.llmUsd, usd: sdQuoted.usd, llmSum });
check("D Seedance: quoted (every paid model step), estimated (the provider estimates it), the line says so (one sum on the key)",
  sdQuoted.quoted === true && sdQuoted.estimated === true && sdQuoted.text === `≈ $${sdQuoted.usd.toFixed(2)} · quoted on your key $${sdQuoted.paidUsd.toFixed(2)}`, sdQuoted.text);
// PV1 (2026-10-30): the model step's own words name the key it runs on ("· your Atlas Cloud key"; the routes clean it)
check("D the pure estimate is left as it was (estimateRun unchanged)", sdBefore.text.endsWith("· your Atlas Cloud key") && sdEst.quoted === undefined);

asked.length = 0;
const wanDef = BUILTINS.video;
const wanInputs = { clip: STAND_IN, characters: [{ characterId: CHAR }], resolution: "720p", analyze: false };
const wanEst = estimateRun(wanDef, wanInputs, [], registry);
const wanQuoted = await WQ.quoteSteps(wanEst, { key: "k", keyId: "kid", def: wanDef, inputs: wanInputs, items: [], quote: provider });
const wanStep = wanQuoted.steps.find((s) => s.kind === "model")!;
check("D Wan (analyze off): asked { duration 14, resolution 720p } once; 14 × $0.126 = $1.764", asked.length === 1 && asked[0].duration === 14 && asked[0].resolution === "720p" && wanStep.usd === 1.764, { asked, wanStep });
check("D Wan: exact — … $0.126 /s × 14 s · quoted on your key $1.76 (no ≈)", wanStep.text.endsWith("$0.126 /s × 14 s · quoted on your key $1.76"), wanStep.text);
check("D Wan with analyze off: nothing else costs → not estimated, \"$1.76 · quoted on your key $1.76\"", wanQuoted.estimated === false && wanQuoted.quoted === true && wanQuoted.text === "$1.76 · quoted on your key $1.76", wanQuoted.text);

asked.length = 0;
const carDef = BUILTINS.carousel;
const plan = { styles: ["now", "big", "moment", "pro"], perStyle: 2 };
const carInputs = { photo: "https://storage.realstagram.ai/uploads/u/photo.jpg", characterId: CHAR, plan };
const carEst = estimateRun(carDef, carInputs, [], registry);
const carQuoted = await WQ.quoteSteps(carEst, { key: "k", keyId: "kid", def: carDef, inputs: carInputs, items: [], quote: provider });
const edit = carQuoted.steps.find((s) => s.key === "edit")!;
check("D Carousel: one quote for the slide (its priced fields), × 8 slides = $0.224", asked.length === 1 && asked[0].model === NANO && edit.usd === 0.224 && edit.quoted === true, { asked, edit });
check("D Carousel: the words end \"· quoted on your key $0.028 × 8\"", edit.text.endsWith("· quoted on your key $0.028 × 8"), edit.text);
// CB1 (2026-12-01): "the Studio reads $0.028 a slide" went with the Carousel page (removed; the MCP's quote above stays)

asked.length = 0;
const noModel = { ...sdEst, steps: sdEst.steps.filter((s) => s.kind !== "model") };
const same = await WQ.quoteSteps(noModel, { key: "k", def: sdDef, inputs: sdInputs, quote: provider });
check("D no model step → nothing asked, the estimate as it was", asked.length === 0 && same === noModel);
const noAnswer = await WQ.quoteSteps(sdEst, { key: "k2", def: sdDef, inputs: sdInputs, quote: async () => null });
check("D no answer → the estimate as it was (quoted absent)", eq(noAnswer, sdEst));

// a user's workflow: five model steps (at most 4 quotes), one whose video comes from an earlier step (partial)
asked.length = 0;
const five = {
  name: "five", inputs: [{ key: "clip", type: "video" }],
  steps: [
    ...[1, 2, 3, 4, 5].map((i) => ({ key: `m${i}`, kind: "model", with: { model: WAN, resolution: "480p", duration: i + 2 } })),
  ],
} as Any;
const fiveEst = estimateRun(five, {}, [], registry);
const fiveQ = await WQ.quoteSteps(fiveEst, { key: "k", def: five, inputs: {}, quote: provider });
check("D at most 4 quotes per dry run; the 5th keeps the list's figure → quoted: false, estimated", asked.length === 4 && fiveQ.steps.filter((s) => s.quoted).length === 4 && fiveQ.quoted === false && fiveQ.estimated === true, { asked: asked.length });
const vid = { name: "v", inputs: [], steps: [{ key: "up", kind: "measure", with: { video: "$inputs.clip" } }, { key: "m", kind: "model", with: { model: SD, reference_videos: "$steps.up.outputs.video", resolution: "720p", duration: 7 } }] } as Any;
const jobs = WQ.quoteJobs(estimateRun(vid, {}, [], registry), { def: vid, inputs: {} });
check("D a video field from an earlier step → quoted without it, partial", jobs.length === 1 && jobs[0].partial === true && !("reference_videos" in jobs[0].body), jobs);
// AR2 (2026-10-24): Image · Edit — its model step's model and settings are INPUTS: the quote asks on exactly them (the
// pictures come from the character step: not on the body), the writer untouched
asked.length = 0;
const editDef = BUILTINS["image-edit"];
const editInputs = { photo: "https://storage.realstagram.ai/uploads/u/photo.jpg", characterId: CHAR, model: NANO, settings: { resolution: "1k" } };
const editEst = estimateRun(editDef, editInputs, [], registry);
const editQ = await WQ.quoteSteps(editEst, { key: "k", keyId: "kid", def: editDef, inputs: editInputs, items: [], quote: provider });
const eStep = editQ.steps.find((s) => s.key === "edit")!;
check("D Image · Edit (AR2): one quote on { model: the `model` input, its `settings` } — no picture, no prompt; $0.028 quoted; the writer (the app's) untouched",
  asked.length === 1 && asked[0].model === NANO && asked[0].resolution === "1k" && !("images" in asked[0]) && !("prompt" in asked[0]) && eStep.usd === 0.028 && eStep.quoted === true &&
    eq(editQ.steps.find((s) => s.key === "write"), editEst.steps.find((s) => s.key === "write")), { asked, eStep });
const ejobs = WQ.quoteJobs(estimateRun(editDef, { ...editInputs, model: "openai/gpt-image-2-developer/edit", settings: { size: "1024x1536", quality: "high" } }, [], registry), { def: editDef, inputs: { ...editInputs, model: "openai/gpt-image-2-developer/edit", settings: { size: "1024x1536", quality: "high" } } });
// VG1 (2026-12-30): the list no longer prices GPT Image 2 by size and quality, only one sample (its base row): that figure,
// always marked estimated — the exact tier whenever the list has it
const gptRows = getCatalogEntry("openai/gpt-image-2-developer/edit")!.price.rows;
const gptTier = gptRows.find((r) => r.quoteDefaults?.quality === "high" && r.quoteDefaults?.size === "1024x1536") ?? gptRows.find((r) => r.base)!;
check("D Image · Edit: another model → its own body (GPT Image 2: size + quality — the High · 1024×1536 tier), not partial",
  ejobs.length === 1 && ejobs[0].model.id === "openai/gpt-image-2-developer/edit" && eq(ejobs[0].body, { size: "1024x1536", quality: "high" }) && ejobs[0].base.usd === gptTier.usd && ejobs[0].base.usd > 0 && ejobs[0].base.estimated && !ejobs[0].partial, ejobs.map((j) => [j.model.id, j.body, j.base.usd, j.partial]));

// ── E. the catalog's overlay ─────────────────────────────────────────────────────────────────────────────────────
const snapAt = catalog.snapshotSyncedAt();
const wanEntry = getCatalogEntry(WAN)!;
const newer = new Date(Date.parse(snapAt) + 86_400_000).toISOString();
const older = new Date(Date.parse(snapAt) - 86_400_000).toISOString();
const moved = { ...wanEntry.price, rows: wanEntry.price.rows.map((r) => (r === tier720(WAN) ? { ...r, usd: 0.111 } : r)), priceVersion: "sha256:new" };
check("E overlayPrice: a row newer than the snapshot → its price", catalog.overlayPrice(wanEntry, { price: moved, synced_at: newer }, snapAt) === moved);
check("E overlayPrice: an older row → the snapshot's", catalog.overlayPrice(wanEntry, { price: moved, synced_at: older }, snapAt) === wanEntry.price);
check("E overlayPrice: no row / a row that is not a price → the snapshot's",
  catalog.overlayPrice(wanEntry, null, snapAt) === wanEntry.price && catalog.overlayPrice(wanEntry, { price: { x: 1 } as Any, synced_at: newer }, snapAt) === wanEntry.price);
// the older row is told apart by its own priceVersion (the snapshot's record carries one since the 2026-11-27 sync)
const sdSnapPrice = getCatalogEntry(SD)!.price;
const sdOlder = { ...sdSnapPrice, priceVersion: "sha256:older-row" };
await catalog.refreshPrices({ force: true, read: async () => [{ model_id: WAN, price: moved, synced_at: newer }, { model_id: SD, price: sdOlder, synced_at: older }] });
check("E refreshPrices: the newer row overlays the entry (getCatalogEntry, listCatalog)", getCatalogEntry(WAN)!.price === moved && catalog.listCatalog({ all: true }).find((e) => e.id === WAN)!.price === moved);
check("E the older row is ignored (the snapshot's own price stays, not the row's)", getCatalogEntry(SD)!.price === sdSnapPrice && getCatalogEntry(SD)!.price.rows.length > 0 && getCatalogEntry(SD)!.price.priceVersion !== sdOlder.priceVersion);
check("E \"prices as of\" = the newest (the row's)", catalog.snapshotSyncedAt() === newer, catalog.snapshotSyncedAt());
check("E the estimate reads the overlaid tier (the workflow node's figure: 720p 10 s × $0.111)", estimateUsd(pseudo(WAN), { resolution: "720P", duration: 10 }).usd === 1.11);
await catalog.refreshPrices({ force: true, read: async () => { throw new Error("relation \"model_prices\" does not exist"); } });
check("E the table missing → the snapshot's prices, \"prices as of\" the snapshot's, no throw", getCatalogEntry(WAN)!.price === wanEntry.price && catalog.snapshotSyncedAt() === snapAt);
await catalog.refreshPrices({ force: true, read: async () => [] });
check("E the table empty → the snapshot", getCatalogEntry(WAN)!.price === wanEntry.price);
await catalog.refreshPrices({ force: true }); // the default reader with no database configured → quietly the snapshot
check("E no database configured → the snapshot", getCatalogEntry(WAN)!.price === wanEntry.price);
catalog.clearPriceOverlay();

const list = JSON.parse(readFileSync(join(FIX, "pricing-list.json"), "utf8")) as { data: Obj[] };
for (const id of [WAN, SD, NANO]) {
  const p = priceFromRecord(list.data.find((x) => x.id === id));
  // the list (measured 2026-10-21) against a snapshot of its time: each record is the frozen one
  // (scripts/fixtures/models/frozen/records/, README there) — Seedance's price moved in the 2026-11-27 sync, Wan Prime's
  // in the 2026-12-19 one (MS2: Nano's frozen with them, so no later sync turns this red); the check tests
  // priceFromRecord, not the provider's prices of the day
  const frozen = join(ROOT, "scripts/fixtures/models/frozen/records", `${id.replaceAll("/", "-")}.json`);
  const snap = (JSON.parse(readFileSync(frozen, "utf8")) as { price: Any }).price;
  // the snapshot (synced 2026-10-06) predates E3's explanation lines: everything else is the same
  const core = (x: Any) => ({ category: x.category, label: x.label, lowestText: x.lowestText, discount: x.discount, rows: x.rows.map((r: Any) => ({ label: r.label, unit: r.unit, usd: r.usd, officialUsd: r.officialUsd, discountText: r.discountText, estimated: r.estimated, quoteDefaults: r.quoteDefaults })) });
  check(`E the list's record → the snapshot's own price for ${id.split("/")[1]} (+ the explanation lines)`, eq(core(p), core(snap)) && (p.explanation?.length ?? 0) > 0, { p: core(p), snap: core(snap) });
}
const sdP = priceFromRecord(list.data.find((x) => x.id === SD));
check("E the list's new fields: pricingMode, requiresQuote, pricingParams, priceVersion, a row's requiresQuote",
  sdP.pricingMode === "runtime_estimate" && sdP.requiresQuote === true && eq(sdP.pricingParams, ["duration", "resolution"]) && /^sha256:/.test(sdP.priceVersion ?? "") && sdP.rows[0].requiresQuote === true, sdP);
check("E no word of a built price names the provider", !PROVIDER.test(JSON.stringify([sdP, priceFromRecord(list.data.find((x) => x.id === WAN))])));
const wanP = priceFromRecord(list.data.find((x) => x.id === WAN));
check("E priceDrift: none for the same price", priceDrift(WAN, wanP, wanP).length === 0);
check("E priceDrift: a version and a tier's price", eq(priceDrift(WAN, wanP, { ...wanP, priceVersion: "sha256:x", rows: wanP.rows.map((r) => (r.label === "720P" ? { ...r, usd: 0.111 } : r)) }),
  [`${WAN}: price_version changed`, `${WAN} · 720P: $0.126 /s → $0.111 /s`]));
check("E priceDrift: a tier gone, a new tier, a new model", eq(priceDrift(WAN, wanP, { ...wanP, rows: wanP.rows.slice(1) }), [`${WAN} · ${wanP.rows[0].label}: tier gone`]) &&
  priceDrift(WAN, { ...wanP, rows: wanP.rows.slice(1) }, wanP)[0].endsWith("new tier $0.0612 /s") && eq(priceDrift(WAN, null, wanP), [`${WAN}: new`]));

// ── F. the readers' words ────────────────────────────────────────────────────────────────────────────────────────
const wanModel = SV.STUDIO_MODELS.find((m) => m.key === "wan")!;
const sdModel = SV.STUDIO_MODELS.find((m) => m.key === "seedance")!;
const st = (m: typeof wanModel, res: string) => ({ ...SV.DEFAULT_SETTINGS[m.key], resolution: res });
const wanRate = SV.rateFromEstimate(wanQuoted.steps);
const wanQuote = SV.quoteFromEstimate(wanQuoted.steps);
check("F the Studio reads the quoted rate ($0.126 /s) and the quote (exact)", wanRate === 0.126 && eq(wanQuote, { estimated: false, partial: false }), { wanRate, wanQuote });
const wp = SV.priceOf(wanModel, { clipSeconds: 10, settings: { ...st(wanModel, "720p"), duration: "auto" }, rate: wanRate, hasPrompt: true, quote: wanQuote });
check("F Studio · Wan: 720p · $0.126 /s × 10 s · quoted on your key $1.26 (Run $1.26)", wp.breakdown === "720p · $0.126 /s × 10 s · quoted on your key $1.26" && wp.runPrice === "$1.26" && wp.quoted === true, wp);
const sdPartialSteps = [{ key: "video", kind: "model", usd: 1.265472, paidBy: "key", text: "720p · without reference video · $0.1808 /s (estimated) × 7 s · quoted on your key ≈ $1.27", quoted: true, partial: true }];
const sp = SV.priceOf(sdModel, { clipSeconds: 7, settings: { ...st(sdModel, "720p"), duration: "auto" }, rate: SV.rateFromEstimate(sdPartialSteps), hasPrompt: true, quote: SV.quoteFromEstimate(sdPartialSteps) });
check("F Studio · Seedance (partial): 720p · quoted on your key ≈ $1.27 · 7 s, the tooltip \"estimated from the clip\"",
  sp.breakdown === "720p · quoted on your key ≈ $1.27 · 7 s" && sp.runPrice === "≈ $1.27" && /estimated from the clip/.test(sp.tip ?? ""), sp);
const fp = SV.priceOf(wanModel, { clipSeconds: 10, settings: { ...st(wanModel, "720p"), duration: "auto" }, rate: null, hasPrompt: true, quote: wanQuote });
check("F Studio first paint (no dry run yet): the fallback rate, the old words (never \"quoted\")", fp.breakdown === "720p · 10 s × $0.126 · on your key" && !fp.quoted, fp.breakdown);
check("F Studio · a prompt missing still says so", SV.priceOf(wanModel, { clipSeconds: 10, settings: { ...st(wanModel, "720p"), duration: "auto" }, rate: 0.126, hasPrompt: false, quote: wanQuote }).breakdown.endsWith("· Run needs a prompt"));
// CB1 (2026-12-01): the Carousel page's price row (carouselPriceOf) went with the page
const lines = PV.estimateLines(wanQuoted.steps as Any, [{ key: "video", kind: "model", name: "Wan 3.0 Prime", bySeconds: true }], 2, [10, 12]);
check("F Run popover: \"Wan 3.0 Prime · 22 s × $0.126 · quoted on your key\" $2.77", lines.lines[0]?.label === "Wan 3.0 Prime · 22 s × $0.126 · quoted on your key" && lines.lines[0].amount === "$2.77" && lines.lines[0].quoted === true, lines.lines);
const unq = PV.estimateLines(wanEst.steps as Any, [{ key: "video", kind: "model", name: "Wan 3.0 Prime", bySeconds: true }], 1, [10]);
check("F Run popover unquoted: the old label", unq.lines[0]?.label === "Wan 3.0 Prime · 10 s × $0.126", unq.lines);
const parsed = RS.parseRateText(wanStep.text);
check("F run sheet: the quoted words parse (tier 720p, $0.126, /s, 14 s, quoted)", !!parsed && parsed.tier === "720p" && parsed.rate === "$0.126" && parsed.unit === "/s" && parsed.qty === "14 s" && parsed.quoted === true, parsed);
const cv = RS.costView(wanQuoted as Any);
check("F run sheet: the note says \"quoted on your key\"", cv.note === "720p · 14 s × $0.126 / s · quoted on your key" || cv.note.endsWith("· quoted on your key"), cv);
const mModel = { ...pseudo(WAN), fields: [{ name: "duration", kind: "select", default: 5 }] } as Any;
const mv = MV.costView(mModel, wanQ, { duration: 10 } as Any);
check("F Models page: the note ends \"· quoted on your key\", the big figure exact", mv.big === "$1.26" && mv.note.endsWith("· quoted on your key"), mv);
const words = [wp.breakdown, wp.tip, sp.breakdown, sp.tip, lines.lines[0]?.label, cv.note, mv.note, sdQuoted.text, wanQuoted.text, edit.text];
check("F no word of F names the provider", !words.some((w) => PROVIDER.test(String(w ?? ""))), words);

console.log(`${pass}/${pass + fails.length} quote checks OK`);
console.log(`the fixtures: ${FIGURES.map(([n, u]) => `${n} $${u}`).join(" · ")}`);
if (fails.length) {
  for (const f of fails) console.log(`FAIL ${f}`);
  process.exit(1);
}
