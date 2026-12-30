// PB1 price breakdown golden (docs/changes/2026-12-16-price-breakdown-pb1.md) — offline, free, no network. What one
// Generate press pays, step by step, and the price on the button = the lines' total, for every engine that prices a
// press from its own figures. The figures it pins are Atlas's free quotes on the team key of 2026-12-16.
//   npx tsx scripts/price-lines-golden.mts        exit 0 = all passed; otherwise the failure, exit 1
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { joinLines, lineMoney, linesApprox, linesTotal, timesLine, type PriceLine } from "@/lib/studio/priceLines";
import { SWAP_PRICES, seedreamEditUsd, swapPriceLines, swapSizedUsd, swapTakeUsd } from "@/lib/studio/characterSwap";
import { carouselPriceLines, carouselPriceOf } from "@/lib/studio/carouselEngine";
import { krea2PressUsd, krea2PriceLines } from "@/lib/studio/krea2Engine";
import { qwen21PressUsd, qwen21PriceLines } from "@/lib/studio/qwen21Engine";
import { voiceBulkPrice, voicePriceLines, voicePriceOf } from "@/lib/studio/voiceEngine";
import { lipUsdOf } from "@/lib/voiceEngine/model";

let n = 0;
const ok = (name: string, f: () => void) => {
  f();
  n++;
  console.log(`  ✓ ${name}`);
};
const near = (a: number | null, b: number, msg?: string) => assert.ok(a !== null && Math.abs(a - b) < 1e-4, `${msg ?? ""} ${a} ≠ ${b}`);

ok("the lines: a total only when every line is read, ≈ when one is an estimate, × n, one line per step in bulk", () => {
  const a: PriceLine = { name: "Video", usd: 0.45, payer: "atlas" };
  const b: PriceLine = { name: "Prompt", usd: 0.003, approx: true, payer: "openrouter" };
  assert.equal(linesTotal([a, b]), 0.453);
  assert.equal(linesTotal([a, { ...b, usd: null }]), null);
  assert.equal(linesApprox([a]), false);
  assert.equal(linesApprox([a, b]), true);
  assert.deepEqual(timesLine(a, 3), { ...a, usd: 1.35, times: 3 });
  assert.equal(timesLine(a, 1), a);
  assert.deepEqual(joinLines([a, b, a]), [{ ...a, usd: 0.9, times: 2, approx: undefined }, b]);
  assert.deepEqual([lineMoney(0.0055), lineMoney(0.045), lineMoney(0.95), lineMoney(1.3)], ["$0.0055", "$0.045", "$0.95", "$1.30"]);
});

ok("Seedream 5.5 Edit at the account's share of its list price = Atlas's quotes (team key, 12-16)", () => {
  near(seedreamEditUsd("1776*2368", 1, 0.7), 0.0301, "2K, 1 picture");
  near(seedreamEditUsd("1776*2368", 4, 0.7), 0.0469, "2K, 4 pictures");
  near(seedreamEditUsd("864*1152", 4, 0.7), 0.0364, "1K, 4 pictures");
  near(seedreamEditUsd("1344*1792", 5, 0.7), 0.042, "1.5K, 5 pictures");
  near(seedreamEditUsd("2448*3264", 5, 0.7), 0.0833, "4K, 5 pictures");
  assert.equal(seedreamEditUsd("1776*2368", 4), 0.067, "no share read: the list price, as before");
  assert.equal(swapTakeUsd(null, "1776*2368", 4, {}, 0.7), seedreamEditUsd("1776*2368", 4, 0.7));
});

ok("Pose control: the map, the prompt, the picture per try; bulk joins each step; the total = the old sum at the list price", () => {
  const take = (size: string | null, refs: number) => seedreamEditUsd(size, refs);
  const one = swapPriceLines({ places: [{ size: "1776*2368", refs: 4 }], tries: 2, match: "pose", makerName: "Seedream 5.5 Edit", take, sizeName: () => "2K" });
  assert.deepEqual(one.map((l) => [l.name, l.model, l.payer]), [["Depth map", "Depth Anything V2", "atlas"], ["Prompt", "Gemini 3.8 Flash", "openrouter"], ["Picture", "Seedream 5.5 Edit · 2K", "atlas"]]);
  assert.equal(one[2].times, 2);
  near(linesTotal(one), swapSizedUsd(["1776*2368"], 2, "pose", 4));
  const bulk = swapPriceLines({ places: [{ size: "1776*2368", refs: 4 }, { size: "1776*2368", refs: 4 }, { size: "1776*2368", refs: 5 }], tries: 1, match: "skeleton", makerName: "Seedream 5.5 Edit", take, sizeName: () => "2K" });
  assert.deepEqual(bulk.map((l) => [l.name, l.times ?? 1]), [["Depth map", 3], ["Her outline", 3], ["Prompt", 3], ["Picture", 3]]);
  near(linesTotal(bulk), swapSizedUsd(["1776*2368", "1776*2368"], 1, "skeleton", 4) + swapSizedUsd(["1776*2368"], 1, "skeleton", 5));
  // the Previs map is one Seedream call at 1K: at the account's share too
  const pv = swapPriceLines({ places: [{ size: "1776*2368", refs: 4 }], tries: 1, match: "previs", makerName: "Seedream 5.5 Edit", take: (s, r) => seedreamEditUsd(s, r, 0.7), share: 0.7 });
  near(pv[0].usd, SWAP_PRICES.previs * 0.7);
  near(linesTotal(pv), 0.0196 + SWAP_PRICES.writer + 0.0469, "the default press on the team key");
});

ok("Carousel: the read and the slides, the Grid's read and its grids; several pictures × their count; total = carouselPriceOf", () => {
  const names = { reader: "Gemini 3.8 Flash", slides: "Nano Banana 2 Dev", slideQuality: "1K", grid: "Nano Banana 2 Dev", gridQuality: "4K" };
  const l = carouselPriceLines({ n: 8, rate: 0.028, grids: 1, gridRate: 0.056, names });
  assert.deepEqual(l.map((x) => [x.name, x.times ?? 1]), [["Slide prompts", 1], ["Slides", 8], ["Grid prompts", 1], ["Grid", 1]]);
  near(linesTotal(l), carouselPriceOf({ n: 8, rate: 0.028, grids: 1, gridRate: 0.056 }).usd);
  const four = carouselPriceLines({ n: 8, rate: 0.028, names, pictures: 4 });
  near(linesTotal(four), 4 * carouselPriceOf({ n: 8, rate: 0.028 }).usd);
  assert.equal(four[1].times, 32);
});

ok("Krea 2 and Qwen 2.1: the prompt per picture, the GPU job per try on RunPod; total = the press's price", () => {
  near(linesTotal(krea2PriceLines({ pictures: 3, tries: 2, steps: 20 })), 3 * krea2PressUsd(2, 20));
  near(linesTotal(krea2PriceLines({ pictures: 1, tries: 2, steps: 20, autoPrompt: false })), krea2PressUsd(2, 20, false));
  assert.equal(krea2PriceLines({ pictures: 2, tries: 2 }).at(-1)!.payer, "runpod");
  near(linesTotal(qwen21PriceLines({ pictures: 2, tries: 3, steps: 60 })), 2 * qwen21PressUsd(3, 60));
});

ok("Dubbing + Lip-sync: the dub on the agency's plan + the lip-sync; her line is lip-synced on ITS seconds, not the reel's", () => {
  const dub = voicePriceLines("dub", "latentsync", [17.5]);
  assert.deepEqual(dub.map((l) => [l.name, l.payer]), [["Dub", "agency"], ["Lip-sync", "app"]]);
  near(linesTotal(dub), voicePriceOf("dub", "latentsync", 17.5).usd!);
  // VX1 (2026-12-17): VEED removed, LatentSync (the app's WaveSpeed key) is the one lip-sync
  const two = voicePriceLines("dub", "latentsync", [10, 20]);
  assert.equal(two[1].payer, "app");
  near(linesTotal(two), voiceBulkPrice("dub", "latentsync", [10, 20]).usd!);
  // a 15 s reel, a 5 s line: the lip-sync bills 5 s (WaveSpeed's page)
  assert.equal(voicePriceOf("sayOn", "latentsync", 15, undefined, 5).usd, lipUsdOf("latentsync", 5));
  assert.equal(voicePriceOf("sayOn", "latentsync", 15).usd, lipUsdOf("latentsync", 15), "no line length: as before");
  const say = voicePriceLines("sayOn", "latentsync", [15, 15], 5);
  assert.deepEqual(say.map((l) => [l.name, l.times, l.model]), [["Lip-sync", 2, "LatentSync · 10 s"]]);
  near(linesTotal(say), voiceBulkPrice("sayOn", "latentsync", [15, 15], undefined, 5).usd!);
  // ELS1 (2026-12-22): Eleven Lipsync on the agency's ElevenLabs plan, on the reel's seconds whatever the line's
  const el = voicePriceLines("dub", "eleven", [10, 20]);
  assert.deepEqual(el.map((l) => [l.name, l.payer, l.model]), [["Dub", "agency", "ElevenLabs Dubbing · 6,750 credits"], ["Lip-sync", "agency", "ElevenLabs Lip Sync V1 · 30 s · 9,075 credits"]]);
  near(linesTotal(el), voiceBulkPrice("dub", "eleven", [10, 20]).usd!);
  near(linesTotal(voicePriceLines("sayOn", "eleven", [15, 15], 5)), voiceBulkPrice("sayOn", "eleven", [15, 15], undefined, 5).usd!);
  assert.equal(linesTotal(voicePriceLines("dub", "latentsync", [null])), null, "a reel's length not read: no total");
});

ok("every Generate that prices a press shows its lines on hover (PriceTip), the button's price = their total", () => {
  const foot = readFileSync("src/components/studio/play/composer/PromptFoot.tsx", "utf8");
  assert.match(foot, /<PriceTip lines=\{gen\.disabled \|\| phone \? null : gen\.lines\} price=\{gen\.price\}>/, "the card's total = the button's words");
  for (const f of ["describe/DescribeBar.tsx", "krea2/Krea2Bar.tsx", "qwen21/Qwen21Bar.tsx", "voice/VoiceBar.tsx"]) {
    assert.match(readFileSync(`src/components/studio/play/${f}`, "utf8"), /<PriceTip lines=\{/, f);
  }
  for (const [f, re] of [
    ["StudioPlay.tsx", /lines: priceLines,/],
    ["happywan/HappyWanBar.tsx", /lines: c\.priceLines,/],
    ["seedanceCreative/SeedanceCreativeBar.tsx", /lines: c\.priceLines,/],
    ["swap/SwapBar.tsx", /lines: s\.priceLines,/],
    ["carousel/CarouselBar.tsx", /lines: c\.n > 0 \? c\.price\.lines : null/],
  ] as const) assert.match(readFileSync(`src/components/studio/play/${f}`, "utf8"), re, f);
  assert.match(readFileSync("src/components/studio/play/happywan/useHappyWan.ts", "utf8"), /const usd = priceLines \? linesTotal\(priceLines\) : null;/);
  assert.match(readFileSync("src/components/studio/play/swap/useSwapPress.ts", "utf8"), /price: linesTotal\(priceLines\) \?\? 0,/);
  assert.match(readFileSync("src/components/studio/play/describe/useDescribePress.ts", "utf8"), /price: linesTotal\(priceLines\) \?\? 0,/);
});

console.log(`price-lines golden: ${n}/${n}`);
