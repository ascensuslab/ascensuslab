// The old studio-ui-golden's PURE checks on code that stays after the old Studio is deleted (OP8 D5, 2026-12-07):
//   A   — the legacy links' readers in studioView.ts (readStudioParams, legacyStudioHref, STUDIO_PATHS, isStudioPath,
//         modeOfPath, modeHref), still run by app/(app)/studio/page.tsx and studio/[mode]/page.tsx for old links;
//   AR2 — lib/imageEdit/models.ts EDIT_MODELS held to the catalog's schemas (scripts/fixtures/models/schemas);
//   Q   — next.config.ts: the Studio routes' tracing keys (the old check read one "/api/studio" key: repinned per route).
// Offline, no design/ read: runs in the cloud. Run: npx tsx scripts/studio-legacy-golden.mts
// Drafted by the audit thread from scripts/studio-ui-golden.mts @ d311ef7 (lines 131-180, 1740-1762); the two href
// checks are repinned to D5's address (/studio?…&kind=video).
import { readFileSync } from "node:fs";
globalThis.fetch = (async () => { throw new Error("offline"); }) as typeof fetch;
const SV = await import("@/components/studio/studioView");
let pass = 0; let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got); const w = JSON.stringify(want);
  if (g === w) pass++; else { fail++; console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`); }
}
const section = (s: string) => console.log(`· ${s}`);
const ELENA = "b990f6fe-fa50-4ce7-a401-861e0102e6e4";
const REEL = "-1004285810078:3517";
// ── A ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("A the URL");
check("A ?mode=video&reel=&for= → the hand-off; junk dropped; no mode + photo → carousel", [
  SV.readStudioParams(`?mode=video&reel=${encodeURIComponent(REEL)}&for=${ELENA}`),
  SV.readStudioParams("?mode=video&reel=../x&for=elena"),
  SV.readStudioParams("?photo=history:3c90aa00"),
  SV.readStudioParams("?mode=carousel&photo=trending:-100:77"),
  SV.readStudioParams("?photo=elsewhere:1"),
], [
  { mode: "video", reel: REEL, for: ELENA, photo: null },
  { mode: "video", reel: null, for: null, photo: null },
  { mode: "carousel", reel: null, for: null, photo: { source: "history", id: "3c90aa00" } },
  { mode: "carousel", reel: null, for: null, photo: { source: "trending", id: "-100:77" } },
  { mode: "video", reel: null, for: null, photo: null },
]);
// round 11 (SR1, 2026-10-31) REPIN: the hrefs are the mode's path (/studio/wan · /studio/carousel), the query kept
check("A the hrefs: Do manually's, a carousel post's, a mode's (round 11: the paths)", [SV.studioVideoHref(REEL, ELENA), SV.studioVideoHref(REEL), SV.studioCarouselHref("trending", "-100:77"), SV.modeHref("carousel")], [
  // OS2 REPIN (2026-12-03): Do manually = the reel in the Video Studio's Character swap (the old /studio/wan screen is gone)
  `/studio?engine=character-swap&reels=${encodeURIComponent(REEL)}&for=${ELENA}&kind=video`, `/studio?engine=character-swap&reels=${encodeURIComponent(REEL)}&kind=video`, `/studio/carousel?photo=${encodeURIComponent("trending:-100:77")}`, "/studio/carousel",
]);
const nextCfg = readFileSync("next.config.ts", "utf8");
// round 11 (SR1) REPIN: the Playground's old hand-off lands on /studio/wan
check("A M1's /playground/<model>?clip=&character= → /studio/wan?reel=&for= (next.config.ts)", /destination: "\/studio\/wan\?reel=:clip&for=:character"/.test(nextCfg), true);
// round 11 (SR1, 2026-10-31 — BRIEF decisions 1–2): the paths, the legacy query read and redirected, the bulk's address
check("A SR1 the paths: wan | seedance | image | carousel (nothing else); each → its panes; a legacy mode → its path (video → wan)", [
  SV.STUDIO_PATHS, ["wan", "seedance", "image", "carousel", "video", "", "WAN"].map((p) => SV.isStudioPath(p)), SV.STUDIO_PATHS.map((p) => SV.modeOfPath(p)),
  (["video", "image", "carousel", "seedance"] as const).map((m) => SV.modeHref(m)),
], [["wan", "seedance", "image", "carousel"], [true, true, true, true, false, false, false], ["video", "video", "image", "carousel"], ["/studio/wan", "/studio/image", "/studio/carousel", "/studio/seedance"]]);
check("A SR1 a path's query: the path wins over a stray mode=; ?reels= (in order, junk and repeats dropped) → reel = the first until the bulk lands; ?src=", [
  SV.readStudioParams(`?reel=${encodeURIComponent(REEL)}&for=${ELENA}&mode=image`, "seedance"),
  SV.readStudioParams(`?reels=${encodeURIComponent(REEL)},../x,-100:2,${encodeURIComponent(REEL)}&for=${ELENA}&src=saved`, "wan"),
  SV.readStudioParams("?photo=history:abc&src=elsewhere", "image"),
  SV.readStudioParams(`?mode=video&reel=${encodeURIComponent(REEL)}`).path,
], [
  { mode: "video", reel: REEL, for: ELENA, photo: null, path: "seedance" },
  { mode: "video", reel: REEL, for: ELENA, photo: null, path: "wan", reels: [REEL, "-100:2"], src: "saved" },
  { mode: "image", reel: null, for: null, photo: { source: "history", id: "abc" }, path: "image" },
  undefined,
]);
check("A SR1 the bulk's address: /studio/wan?reels=<id,id>&for=&src= (the ids each encoded, a plain comma) — and it reads back", [
  SV.studioReelsHref([REEL, "-100:2"], ELENA), SV.studioReelsHref([REEL]), SV.readStudioParams(SV.studioReelsHref([REEL, "-100:2"], ELENA).split("?")[1], "wan").reels,
], [`/studio?engine=character-swap&reels=${encodeURIComponent(`${REEL},-100:2`)}&for=${ELENA}&kind=video`, `/studio?engine=character-swap&reels=${encodeURIComponent(REEL)}&kind=video`, [REEL, "-100:2"]]); // OS2 REPIN: Character swap's hand-off; D5 REPIN: /studio?…&kind=
check("A SR1 a legacy address → its path, the other params kept (the old reader's rule: a photo with no mode → Carousel); the bare door → null", [
  SV.legacyStudioHref(`?mode=video&reel=${encodeURIComponent(REEL)}&for=${ELENA}`), SV.legacyStudioHref("?mode=carousel&photo=trending%3A-100%3A77%231"), SV.legacyStudioHref("?mode=image&from=e3040213-de1e-4eeb-900f-f599672da154"),
  SV.legacyStudioHref("?photo=history:abc"), SV.legacyStudioHref(`?for=${ELENA}`), SV.legacyStudioHref("?mode=seedance"), SV.legacyStudioHref(""), SV.legacyStudioHref("?utm=x"),
], [
  `/studio/wan?reel=${encodeURIComponent(REEL)}&for=${ELENA}`, "/studio/carousel?photo=trending%3A-100%3A77%231", "/studio/image?from=e3040213-de1e-4eeb-900f-f599672da154",
  "/studio/carousel?photo=history%3Aabc", `/studio/wan?for=${ELENA}`, "/studio/seedance", null, null,
]);

section("AR2 the edit models' table = the catalog");
{
  const EM = await import("@/lib/imageEdit/models");
  const { normalizeSchema } = await import("@/lib/models/schema");
  const { getCatalogEntry } = await import("@/lib/models/catalog");
  const GROK = EM.editModelOf("grok")!;
  // the table = the schemas (scripts/fixtures/models/schemas — the catalog's own) and the price list
  const facts = EM.EDIT_MODELS.map((m) => {
    const raw = JSON.parse(readFileSync(`scripts/fixtures/models/schemas/${m.id.replaceAll("/", "-")}.json`, "utf8"));
    const n = normalizeSchema({ id: m.id, kind: "image" } as never, raw);
    const field = (k: string) => n.fields.find((f) => f.name === k);
    const list = field(m.list);
    const settingsOk = m.settings.every((sp) => {
      const f = field(sp.key);
      const vals = (f?.options ?? []).map((o) => String(typeof o === "object" ? (o as { value: unknown }).value : o));
      return !!f && JSON.stringify(vals) === JSON.stringify(sp.options.map((o) => o.value)) && (f.default === undefined ? sp.default === null : String(f.default) === sp.default);
    });
    const promptDoc = String(raw.components.schemas.Input.properties.prompt?.description ?? "");
    const entry = getCatalogEntry(m.id);
    return [m.key, list?.kind, list?.accept, list?.maxItems === m.max, settingsOk, /<IMAGE_0>/.test(promptDoc) === (m.naming === "grok"), entry?.kind, !!entry && entry.price.rows.some((r) => r.usd === m.listUsd && r.estimated === m.listEstimated)];
  });
  check("AR2 the table = the catalog's schemas: the picture list field (uploads of images, its maxItems = the cap), every setting's options and default (none → Auto), the prompt's citations (only Grok's schema documents <IMAGE_0>), the default tier's list price", facts, [
    ["nano", "uploads", "image", true, true, true, "image", true], ["grok", "uploads", "image", true, true, true, "image", true], ["gpt", "uploads", "image", true, true, true, "image", true],
  ]);
  const grokRaw = JSON.parse(readFileSync("scripts/fixtures/models/schemas/xai-grok-imagine-image-2.0-edit.json", "utf8"));
  check("AR2 Grok: the non-developer variant (5 pictures; its developer twin takes 3) and its per-picture charge as the schema states it", [
    grokRaw.components.schemas.Input.properties.image_urls.maxItems, JSON.parse(readFileSync("scripts/fixtures/models/schemas/xai-grok-imagine-image-2.0-developer-edit.json", "utf8")).components.schemas.Input.properties.image_urls.maxItems,
    /billed at \$0\.01/.test(grokRaw.components.schemas.Input.properties.image_urls.description), GROK.perPictureUsd,
  ], [5, 3, true, 0.01]);
}

// Q (the old check read ONE key "/api/studio"; next.config.ts has a key per route since — REPIN to that shape): every
// Studio route that runs ffmpeg / sharp carries both in its Vercel trace; nothing for the long-gone /api/playground
section("Q next.config.ts: the Studio routes' tracing");
{
  const routes = ["clip", "cutout", "describe", "krea2", "prepare", "swap"];
  check("Q the tracing keys /api/studio/<route> (ffmpeg + sharp), one per route; none for /api/playground", [
    routes.filter((r) => !new RegExp(`"/api/studio/${r}": \\["\\./node_modules/ffmpeg-static/ffmpeg", \\.\\.\\.SHARP_LINUX\\]`).test(nextCfg)), /"\/api\/playground"/.test(nextCfg),
  ], [[], false]);
}

console.log(`${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
