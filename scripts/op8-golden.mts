// OP8 golden (2026-12-07, the Studio and the Feed load less): the baked ambient (src/components/shell/ambientBake.ts)
// and the redirects that answer before any render (next.config.ts). Offline, pure.   npm run op8:golden (exit 0 = passed)
import { readFileSync } from "node:fs";
import type { NextConfig } from "next";
import { bakeScale, bakedFilter, coverRect } from "@/components/shell/ambientBake";
import { HOME_HREF } from "@/components/shell/dest";
import * as cfgMod from "../next.config";
const nextConfig = ((cfgMod as { default: unknown }).default as { default?: NextConfig }).default ?? ((cfgMod as { default: unknown }).default as NextConfig);

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) console.log(`ok   ${name}`);
  else {
    fail++;
    console.log(`FAIL ${name}\n     got  ${g}\n     want ${w}`);
  }
};

// D0 · the ambient: the canvas's scale from the blur, the blur scaled, the rest kept
eq("scale: desktop 80 px → 4, phone 60 px → 3, none → 1", [bakeScale("blur(80px) saturate(1.5) brightness(1.05)"), bakeScale("blur(60px) saturate(1.6) brightness(.9)"), bakeScale("none"), bakeScale("blur(10px)")], [4, 3, 1, 1]);
eq("filter at the scale", [bakedFilter("blur(80px) saturate(1.5) brightness(1.05)", 4), bakedFilter(" blur(60px) saturate(1.6) brightness(.9)", 3), bakedFilter("", 4)], ["blur(20px) saturate(1.5) brightness(1.05)", "blur(20px) saturate(1.6) brightness(.9)", "none"]);
eq("cover: a portrait still on a wide layer fills the width, centred", coverRect(1000, 2000, 430, 290), { x: 0, y: -285, w: 430, h: 860 });
eq("cover: a wide still on a tall layer fills the height", coverRect(2000, 1000, 100, 300), { x: -250, y: 0, w: 600, h: 300 });
const amb = readFileSync("src/components/shell/Ambient.tsx", "utf8");
const css = readFileSync("src/app/hairline.css", "utf8");
eq("the layer keeps the CSS filter until baked; baked = no filter", [
  /data-baked=\{on \? "" : undefined\}/.test(amb),
  /if \(ctx\.filter !== "blur\(1px\)"\) return;/.test(amb),
  /\.hl-amb\{[^}]*filter:var\(--m-amb-f\)/.test(css),
  /\.hl-amb\[data-baked\]\{filter:none\}/.test(css),
], [true, true, true, true]);
eq("phone search draws the same baked layer", /<AmbientLayer src=\{ambient\} \/>/.test(readFileSync("src/components/shell/PhoneSearch.tsx", "utf8")), true);

// D0 · redirect-only pages answer before the render (one document, not two)
const rules = await nextConfig.redirects!();
const rule = (source: string) => rules.find((r) => r.source === source);
eq("/ → the home, unless ?reuse=", [rule("/")?.destination, JSON.stringify(rule("/")?.missing)], [HOME_HREF, '[{"type":"query","key":"reuse"}]']);
eq("/studio/images and /studio/videos → /studio?kind=, unless a kind is given", [rule("/studio/images")?.destination, rule("/studio/videos")?.destination, rule("/studio/images")?.missing?.[0]?.key], ["/studio?kind=image", "/studio?kind=video", "kind"]);
// TU3 REPIN (2026-12-15): /tutorials is a page again (the Tutorials tab), so no rule sends it to the Video Studio
eq("/runs → History; /tutorials has no rule (TU3: the Tutorials page)", [rule("/runs")?.destination, rule("/tutorials")?.destination ?? null], ["/history", null]);
eq("DB4: /dubbing (the page removed 2026-12-14) → the Video Studio, not for good (307)", [rule("/dubbing")?.destination, rule("/dubbing")?.permanent], ["/studio?kind=video", false]);

console.log(fail ? `${fail} FAILED` : "all passed");
process.exit(fail ? 1 : 0);
