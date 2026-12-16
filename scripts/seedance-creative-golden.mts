// SC1 (2026-12-12, docs/changes/2026-12-12-seedance-creative-sc1.md): the Seedance creative engine's rules.
//   P  the owner's own package tests (his tests/engine.test.ts, 7 of them), run against his four files as copied into
//      src/lib/seedance/creativeEngine (his dry-run helper = his manifest + Neon request + payload builders, called here)
//   W  the write run: the system workflow valid against the real node registry, its recipe found for a new run, the
//      request read (and refused before anything is paid), the llm node's fields from his Neon request, the recipe on a
//      fake runtime (repair only when the check fails), Neon's clip exemption for this workflow only
//   S  the Studio side: the engine id, the bar's settings round-trip, her references follow her, the Generate try's
//      pictures in his manifest's order, and the clip NEVER among them
//   L  LS1 (2026-12-12, docs/changes/2026-12-12-seedance-creative-ls1.md): the Length slider = Seedance's duration (Auto =
//      the clip's length, at most 30 s), a shorter Length → Neon is told to condense, clips up to 120 s watched; LS2 its tag
//   V  ET2 (2026-12-13, docs/changes/2026-12-13-engine-inputs-et2.md): ONE press — the system workflow "Seedance creative"
//      (the write steps, then Seedance 2.5), its recipe on a fake runtime (stopped before Seedance on a bad prompt), the
//      bar's settings read, and the bar with no prompt box, no Write, no Template button
// `npm run seedance-creative:golden`.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { buildAssetManifest, inferSeedanceRatio, resolveDurationSeconds } from "@/lib/seedance/creativeEngine/manifest";
import { buildOutfitEditPayload, buildPreparedLlmRequest, buildSeedancePayload } from "@/lib/seedance/creativeEngine/prompt-builder";
import { buildRepairUserMessage, normalizeSeedancePrompt, validateSeedancePrompt } from "@/lib/seedance/creativeEngine/validator";
import type { EngineRequest } from "@/lib/seedance/creativeEngine/types";
import {
  SC_CLIP_MAX_S, SC_MAX_IMAGES, SC_NEON, SC_SLUG, SC_STEP, SC_VIDEO_MODEL, SC_VIDEO_SLUG, neonFields, readScRequest, readScVideoParams, scCheckOf, scDefinition, scLengthLine, scPlanOf, scRepairOf,
  SC_VIDEO_OWN, scVideoDefinition, scVideoStop, scWriteUsd, withLengthLine,
} from "@/lib/seedanceCreative/model";
import { seedanceCreative, seedanceCreativeVideo } from "@/lib/recipes/seedanceCreative";
import { RECIPES, recipeForNewRun } from "@/lib/recipes";
import { NEON_VIDEO_ALLOWED, NEON_VIDEO_OFF } from "@/lib/reels/definition";
import { systemWorkflow } from "@/lib/workflows/system";
import { providersOfRun } from "@/lib/providers";
import { studioKindOf } from "@/lib/studio/play";
import { normalizeTags } from "@/lib/studio/tags";
import {
  SC_DEFAULTS, SC_ENGINE, herOf, isScEngine, itemsFor, readScSettings, scBindingOf, scBlocked, scCondenseOf, scLengthOf, scManifestOf, scRequestOf, scSettingsValue, scForHer, scTagRefs, sentMedia, setHerPick, tagOfUrl,
  type ScHer, type ScItem,
} from "@/lib/studio/seedanceCreative";

// the worker's own-storage check reads this (lib/brand.ts storageBase) at call time
process.env.CLOUDFLARE_R2_PUBLIC_URL ??= "https://storage.ascensuslab.com";

let n = 0;
const ok = (name: string, f: () => void | Promise<void>) =>
  Promise.resolve(f()).then(() => {
    n++;
    console.log(`  ✓ ${name}`);
  });
const fixture = (f: string) => JSON.parse(readFileSync(`scripts/fixtures/seedance-creative/${f}`, "utf8")) as EngineRequest;

// ── P · his package's tests ──
await ok("P1 cooking reel with 3 products: exact manifest, Neon request and Seedance payload", () => {
  const req = fixture("cooking-pasta-request.json");
  const manifest = buildAssetManifest(req);
  const built = buildPreparedLlmRequest(req, manifest, req.sourceMeta!);
  const payload = buildSeedancePayload({ prompt: "<GENERATED_BY_GEMINI_4_NEON>", manifest, durationSeconds: built.durationSeconds, ratio: built.ratio, options: req.options });
  assert.deepEqual(manifest.images.map((i) => `${i.tag}:${i.role}:${i.label}`), [
    "@Image1:face:Model Face & Hair",
    "@Image2:expressions:Model Expressions Sheet",
    "@Image3:body:Model Body Turnaround",
    "@Image4:outfit:Model Outfit",
    "@Image5:product:De Cecco Rigatoni Pasta Box",
    "@Image6:product:Grated Parmesan Cheese Bag",
    "@Image7:product:Marinara Pasta Sauce Jar",
  ]);
  assert.equal(manifest.audios.length, 1);
  assert.equal(manifest.audios[0].tag, "@Audio1");
  assert.equal(manifest.videos.length, 0, "Source video must NOT be sent to Seedance by default");
  assert.match(built.llmRequest.system, /FLIRTY \/ ATTRACTIVE/i);
  assert.match(built.llmRequest.system, /PRONOUNCED/i);
  assert.match(built.llmRequest.system, /PRODUCT & PROP BINDINGS/i);
  assert.match(built.llmRequest.system, /Shot 1 \[0\.0s/);
  assert.match(built.llmRequest.system, /NOT receive the source video/i);
  for (let i = 1; i <= 7; i++) assert.ok(built.llmRequest.userTextPreamble.includes(`@Image${i}`), `@Image${i} in the preamble`);
  assert.ok(built.llmRequest.userTextPreamble.includes("@Audio1"));
  assert.equal(built.llmRequest.attachments.length, 9);
  assert.equal(built.llmRequest.attachments[0].tag, "SOURCE_VIDEO");
  assert.equal(payload.model, SC_VIDEO_MODEL);
  assert.equal(payload.reference_images.length, 7);
  assert.deepEqual(payload.reference_audios, [req.model.voice]);
  assert.equal(payload.reference_videos, undefined);
  assert.equal(payload.duration, 12);
  assert.equal(payload.ratio, "9:16");
  assert.equal(payload.watermark, false);
});
await ok("P2 the 3-image setup shifts slot numbers cleanly (@Image1 face, @Image2 body, @Image3 outfit)", () => {
  const req = fixture("backyard-aerial-request.json");
  const manifest = buildAssetManifest(req);
  assert.deepEqual(manifest.images.map((i) => `${i.tag}:${i.role}`), ["@Image1:face", "@Image2:body", "@Image3:outfit"]);
  assert.equal(manifest.audios.length, 0);
  assert.equal(manifest.videos.length, 0);
  const built = buildPreparedLlmRequest(req, manifest, req.sourceMeta!);
  assert.equal(built.durationSeconds, 11);
  assert.equal(built.ratio, "9:16");
  assert.match(built.llmRequest.system, /CANDID \/ ACTION-FIRST/i);
  assert.match(built.llmRequest.system, /PRONOUNCED/i);
});
await ok("P3 the normalizer fixes spaced tags, imgN shorthand and markdown fences", () => {
  const clean = normalizeSeedancePrompt("```text\nREFERENCE LOCK, SUBJECT & ASSET BINDINGS:\nUse `@Image 1`, img2, `@image 3`, and @Audio 1.\n```");
  assert.ok(!clean.includes("```"));
  for (const t of ["@Image1", "@Image2", "@Image3", "@Audio1"]) assert.ok(clean.includes(t), t);
});
const BROKEN = `REFERENCE LOCK, SUBJECT & ASSET BINDINGS:
Ignore white studio backgrounds. Woman from @Image1, @Image2, @Image3 wearing @Image4 with @Image5 pasta and @Image6 parmesan. Copy @Video1.

SETTING, PROPS & LIGHTING:
Bright kitchen.

TIMELINE, PERFORMANCE & SOFT-TISSUE PHYSICS:
• Shot 1 [0.0s – 12.0s]: She smiles and pours @Image5 and @Image6 with natural bust bounce.

CAMERA, LENS, REALISM & AUDIO:
Raw smartphone video with @Audio1 voice and sizzling foley, no background music.`;
await ok("P4 the validator catches a missing product slot and a made-up @Video1, and builds the repair prompt", () => {
  const manifest = buildAssetManifest(fixture("cooking-pasta-request.json"));
  const report = validateSeedancePrompt(BROKEN, manifest);
  assert.equal(report.ok, false);
  assert.ok(report.missingSlots.includes("@Image7"));
  assert.ok(report.unknownSlots.includes("@Video1"));
  const repair = buildRepairUserMessage(BROKEN, report, manifest);
  assert.ok(repair.includes("@Image7") && repair.includes("@Video1"));
  const fixed = BROKEN.replace("Copy @Video1.", "Also bind @Image7 marinara sauce jar.").replace("and @Image6 with", ", @Image6, and @Image7 with");
  const good = validateSeedancePrompt(fixed, manifest);
  assert.equal(good.ok, true, JSON.stringify(good.errors));
});
await ok("P5 ratio inference and duration clamping obey Seedance 2.5's 4–30 s", () => {
  assert.equal(inferSeedanceRatio({ durationSeconds: 8, width: 1080, height: 1920 }), "9:16");
  assert.equal(inferSeedanceRatio({ durationSeconds: 8, width: 1920, height: 1080 }), "16:9");
  assert.equal(inferSeedanceRatio({ durationSeconds: 8, width: 1080, height: 1080 }), "1:1");
  assert.equal(resolveDurationSeconds("auto", { durationSeconds: 2.1 }), 4);
  assert.equal(resolveDurationSeconds("auto", { durationSeconds: 45 }), 30);
  assert.equal(resolveDurationSeconds(15, { durationSeconds: 9 }), 15);
});
await ok("P6 the outfit edit payload keeps Atlas's edit rules (duration −1, ratio adaptive) — kept for the follow-up", () => {
  const edit = buildOutfitEditPayload({
    video: "https://storage.example.com/gen/aerial-out.mp4",
    outfitImage: "https://storage.example.com/outfits/lavender-shorts-set.jpg",
    outfitDescription: "the muted dusty-lavender zip-up jacket and tight mini-shorts",
    scope: "full_outfit",
    lightingNote: "bright afternoon outdoor sunlight",
  });
  assert.equal(edit.seedancePayload.duration, -1);
  assert.equal(edit.seedancePayload.ratio, "adaptive");
  assert.deepEqual(edit.seedancePayload.reference_videos, ["https://storage.example.com/gen/aerial-out.mp4"]);
  assert.deepEqual(edit.seedancePayload.reference_images, ["https://storage.example.com/outfits/lavender-shorts-set.jpg"]);
  assert.match(edit.prompt, /Edit @Video1/);
  assert.match(edit.prompt, /@Image1/);
  assert.match(edit.prompt, /elastic jiggle/i);
});
await ok("P7 the manifest warns above 8 pictures and throws above 30; the payload keeps draft and resolution", () => {
  const products = (k: number) => Array.from({ length: k }, (_, i) => ({ uri: `https://storage.example.com/p${i + 1}.jpg`, label: `Product ${i + 1}`, role: "product" as const }));
  const warn = buildAssetManifest({ sourceVideo: "https://storage.example.com/clip.mp4", model: { face: "https://storage.example.com/face.jpg", body: "https://storage.example.com/body.jpg" }, assets: products(8) });
  assert.equal(warn.images.length, 10);
  assert.ok(warn.preflightWarnings.some((w) => w.includes("10 reference images")));
  assert.throws(() => buildAssetManifest({ sourceVideo: "https://storage.example.com/clip.mp4", model: { face: "https://storage.example.com/face.jpg" }, assets: products(30) }));
  const payload = buildSeedancePayload({ prompt: "test", manifest: warn, durationSeconds: 10, ratio: "9:16", options: { draft: true, resolution: "480p" } });
  assert.equal(payload.draft, true);
  assert.equal(payload.resolution, "480p");
});

// ── W · the write run ──
const S = (p: string) => `https://storage.ascensuslab.com/${p}`;
const own = (u: unknown) => typeof u === "string" && u.startsWith("https://storage.ascensuslab.com/");
/** his cooking example on our storage, without the voice (the bar sends none yet) */
const ours = (): EngineRequest => {
  const r = fixture("cooking-pasta-request.json");
  const swap = (u: string) => u.replace("https://storage.example.com/", "https://storage.ascensuslab.com/");
  const { voice: _v, ...model } = r.model;
  void _v;
  return {
    ...r,
    sourceVideo: swap(r.sourceVideo),
    model: { ...model, face: swap(model.face), expressions: swap(model.expressions!), body: swap(model.body!), outfit: swap(model.outfit!) },
    assets: (r.assets ?? []).map((a) => ({ ...a, uri: swap(a.uri) })),
  };
};
await ok("W1 the system workflow is valid, its slug maps to the recipe, and only OpenRouter is billed", () => {
  const wf = systemWorkflow(scDefinition);
  assert.equal(wf.slug, SC_SLUG);
  assert.equal(recipeForNewRun({ id: null, slug: wf.slug, version: wf.version, definition: wf.definition })?.slug, SC_SLUG);
  assert.equal(RECIPES[SC_SLUG], seedanceCreative);
  assert.deepEqual(wf.definition.steps.map((s) => s.key), [SC_STEP.plan, SC_STEP.write, SC_STEP.check, SC_STEP.repair, SC_STEP.final]);
  assert.ok(wf.definition.steps.filter((s) => s.kind === "llm").every((s) => (s.with as Record<string, unknown>).model === SC_NEON && SC_NEON === "google/gemini-4-neon"));
  assert.ok(!wf.definition.steps.some((s) => s.kind === "model"), "the write run makes no video");
  assert.deepEqual(providersOfRun(wf.definition.steps, { request: ours() }), ["openrouter"]);
});
await ok("W2 the request read: his options defaulted, the clip never to Seedance, foreign files and long clips refused", () => {
  const r = readScRequest(ours(), own);
  assert.ok(!("error" in r));
  const req = r as EngineRequest;
  assert.equal(req.options?.includeSourceVideoRef, false);
  assert.equal(req.options?.llmModel, SC_NEON);
  assert.equal(req.options?.reasoningEffort, "medium");
  assert.equal(req.options?.physics, "pronounced");
  assert.equal(req.options?.appeal, "flirty");
  assert.equal(req.options?.duration, "auto");
  assert.equal(req.assets?.[0].usage, "Hold up briefly to camera then pour dry pasta into the boiling pot.");
  assert.ok("error" in readScRequest({ ...ours(), sourceVideo: "https://evil.example/x.mp4" }, own));
  assert.ok(!("error" in readScRequest({ ...ours(), sourceMeta: { durationSeconds: 90 } }, own)), "LS1: a 90 s reel is watched (and condensed)");
  assert.ok("error" in readScRequest({ ...ours(), sourceMeta: { durationSeconds: SC_CLIP_MAX_S + 10 } }, own));
  assert.ok("error" in readScRequest({ ...ours(), model: { ...ours().model, face: "" } }, own));
  assert.ok("error" in readScRequest({ ...ours(), assets: [{ uri: "https://evil.example/p.jpg", label: "x", role: "product" }] }, own));
  const many = { ...ours(), assets: Array.from({ length: 7 }, (_, i) => ({ uri: S(`p${i}.jpg`), label: `P${i}`, role: "product" as const })) };
  assert.match((readScRequest(many, own) as { error: string }).error, new RegExp(`at most ${SC_MAX_IMAGES}`));
  assert.equal((readScRequest({ ...ours(), options: { ...ours().options, includeSourceVideoRef: true } }, own) as EngineRequest).options?.includeSourceVideoRef, false, "a request cannot turn the clip on");
});
await ok("W3 Neon's fields: his system prompt, the manifest, then each attachment's line + file (the clip first, pictures at 1536)", () => {
  const plan = scPlanOf({ request: ours() }, own);
  const w = plan.write as { model: string; system: string; parts: Record<string, unknown>[]; reasoning: string; temperature: number; max_tokens: number; maxSeconds: number };
  assert.equal(w.model, SC_NEON);
  assert.equal(w.reasoning, "medium");
  assert.equal(w.temperature, 0.45);
  assert.equal(w.max_tokens, 8192);
  assert.equal(w.maxSeconds, SC_CLIP_MAX_S);
  assert.equal(SC_CLIP_MAX_S, 120);
  assert.match(w.system, /NOT receive the source video/i);
  assert.ok(typeof w.parts[0].text === "string" && (w.parts[0].text as string).includes("@Image7"));
  // his providers.ts buildOpenRouterUserParts line, word for word
  const att = buildPreparedLlmRequest(readScRequest(ours(), own) as EngineRequest, plan.manifest, { durationSeconds: 12, width: 1080, height: 1920 }).llmRequest.attachments;
  assert.deepEqual(w.parts.filter((p) => typeof p.text === "string" && (p.text as string).startsWith("[ATTACHMENT")).map((p) => p.text), att.map((a) => `[ATTACHMENT ${a.tag} — ${a.label}]`));
  assert.match(String(w.parts[1].text), /^\[ATTACHMENT SOURCE_VIDEO — .*NEVER sent to Seedance\)\]$/);
  assert.deepEqual({ file: w.parts[2].file, kind: w.parts[2].kind }, { file: S("clips/cooking-pasta-reel.mp4"), kind: "video" });
  const files = w.parts.filter((p) => "file" in p);
  assert.equal(files.length, 8, "the clip + @Image1..7");
  assert.ok(files.slice(1).every((p) => p.kind === "image" && (p.image as { edge: number }).edge === 1536));
  assert.deepEqual(plan.manifest.videos, [], "Seedance's manifest has no video");
});
await ok("W4 the recipe: one Neon call when the check passes; one repair (his message last) when it fails", async () => {
  const wf = systemWorkflow(scDefinition);
  const run = async (answers: string[]) => {
    const calls: { kind: string; key: string; fields?: Record<string, unknown> }[] = [];
    let i = 0;
    const out = await seedanceCreative.run({
      runId: "r",
      outline: wf.definition,
      input: (k) => (k === "request" ? ours() : undefined),
      node: async (key, fields) => (calls.push({ kind: "node", key, fields }), { text: answers[i++] ?? "" }),
      code: async (key, fn, fields) => (calls.push({ kind: "code", key }), fn(fields)),
      map: async () => ({}),
      skip: async (key) => void calls.push({ kind: "skip", key }),
    });
    return { calls, out, seq: calls.map((c) => `${c.kind}:${c.key}`).join(" ") };
  };
  const manifest = buildAssetManifest(readScRequest(ours(), own) as EngineRequest);
  // his fixed prompt, less @Audio1 (the bar sends no voice yet, so the manifest has none)
  const good = BROKEN.replace("Copy @Video1.", "Also bind @Image7 marinara sauce jar.").replace("and @Image6 with", ", @Image6, and @Image7 with").replace("with @Audio1 voice and sizzling foley", "with sizzling foley");
  const plan = scPlanOf({ request: ours() }, own);
  assert.ok(scCheckOf({ text: good, manifest, wordRange: plan.wordRange }).ok, "the fixed prompt passes (short = a warning only)");
  assert.ok(!scCheckOf({ text: BROKEN, manifest, wordRange: plan.wordRange }).ok, "his broken prompt (and @Audio1 with no voice) fails");
  const a = await run([good]);
  assert.equal(a.seq, "code:plan node:write code:check skip:repair code:final");
  assert.equal(a.out.ok, true);
  const b = await run([BROKEN, good]);
  assert.equal(b.seq, "code:plan node:write code:check node:repair code:final");
  const rep = b.calls.find((c) => c.key === "repair")!.fields!.parts as Record<string, unknown>[];
  assert.ok(String(rep[rep.length - 1].text).includes("@Image7"), "the repair message names the missing slot");
  assert.equal(String(b.out.prompt).includes("@Image7"), true);
  assert.ok(!JSON.stringify(scRepairOf(plan.write, scCheckOf({ text: BROKEN, manifest }), manifest)).includes('"kind":"model"'));
});
await ok("W5 Neon may watch a clip in THIS workflow only (the reels and Character swap stay off)", () => {
  assert.ok(NEON_VIDEO_ALLOWED.has(SC_SLUG));
  // ET2: and its one-press run
  assert.deepEqual([...NEON_VIDEO_ALLOWED].sort(), [SC_SLUG, SC_VIDEO_SLUG].sort());
  assert.ok(NEON_VIDEO_OFF === null || typeof NEON_VIDEO_OFF === "string");
  const src = readFileSync("src/lib/workflows/nodes/llm.ts", "utf8");
  assert.ok(src.includes("!NEON_VIDEO_ALLOWED.has(ctx.workflowSlug ?? \"\")"), "the exemption reads the run's own workflow slug");
});
await ok("W6 the Write price: one Neon call on his list price (≈ 10 cents for a 12 s clip and 7 pictures)", () => {
  const usd = scWriteUsd({ seconds: 12, images: 7, pricing: null });
  assert.ok(usd > 0.05 && usd < 0.15, String(usd));
  assert.ok(scWriteUsd({ seconds: 30, images: 10 }) > usd);
});

// ── S · the Studio side ──
const HER = "11111111-2222-3333-4444-555555555555";
const OTHER = "99999999-2222-3333-4444-555555555555";
const own4: ScHer = { face: S("c/face.png"), expressions: S("c/exp.png"), body: S("c/bodies.png"), outfit: null };
const items: ScItem[] = [
  { role: "reference", url: S("p/box.jpg"), kind: "image" },
  { role: "reference", url: S("p/kitchen.jpg"), kind: "image" },
  { role: "reference", url: S("p/pan.jpg"), kind: "image" },
];
await ok("S1 the engine is a Video Studio engine", () => {
  assert.equal(studioKindOf(SC_ENGINE), "video");
  assert.ok(isScEngine(SC_ENGINE) && !isScEngine("custom:voice-video"));
});
await ok("S2 the bar's settings round-trip (presets, note, her picks, labelled pictures, Seedance's own)", () => {
  const s = { ...SC_DEFAULTS, physics: "subtle" as const, appeal: "candid" as const, note: "Fun pasta reel", her: { outfit: S("o.png"), body: "" }, herFor: HER, items, params: { duration: 12, resolution: "720p", generate_audio: true } };
  const back = readScSettings(scSettingsValue(s));
  assert.deepEqual(back, { ...s, items: items.map((i) => ({ ...i })) });
  assert.deepEqual(readScSettings(undefined), SC_DEFAULTS);
  assert.equal(readScSettings({ physics: "wild", appeal: "x" }).physics, "pronounced");
  assert.equal(readScSettings({ physics: "wild", appeal: "x" }).appeal, "flirty");
  // ET2: an older draft's prompt / template / write in flight is not read (nothing unseen is sent)
  const old = readScSettings({ prompt: "@Image1 old words", tpl: "t9", tplName: "Creative pasta", writing: "r1" });
  assert.deepEqual(old, SC_DEFAULTS);
  assert.ok(!("prompt" in scSettingsValue(old)) && !("tpl" in scSettingsValue(old)) && !("writing" in scSettingsValue(old)));
});
await ok("S3 her references: hers by default, the bar's picks for HER only, ↶ puts hers back, a switch brings the new one's", () => {
  let s = setHerPick(SC_DEFAULTS, HER, "outfit", S("o.png"));
  s = setHerPick(s, HER, "body", null);
  assert.deepEqual(herOf(s, HER, own4), { ...own4, outfit: S("o.png"), body: null });
  assert.deepEqual(herOf(s, OTHER, own4), own4, "another character: hers again");
  assert.deepEqual(herOf(setHerPick(s, HER, "body", undefined), HER, own4).body, own4.body);
  const withExtra = { ...s, items: [...items, { role: "extra" as const, url: S("c/tattoo.png"), kind: "image" as const }] };
  assert.equal(itemsFor(withExtra, HER).length, 4);
  assert.equal(itemsFor(withExtra, OTHER).length, 3, "her extras leave with her");
});
await ok("S3b HFD8: a character switch starts her from her own references — her picks and extras for the character before go (picked again too); products, props, the scene stay", () => {
  const s = { ...setHerPick(setHerPick(SC_DEFAULTS, HER, "face", null), HER, "body", null), items: [...items, { role: "extra" as const, url: S("c/tattoo.png"), kind: "image" as const }] };
  assert.deepEqual(herOf(s, HER, own4), { ...own4, face: null, body: null }, "taken out for her: gaps");
  const back = scForHer(scForHer(s, OTHER), HER);
  assert.deepEqual(herOf(back, HER, own4), own4, "switched away and back: hers again");
  assert.deepEqual(back.items, items, "her extra goes; the rest stay");
  assert.equal(scForHer(s, HER), s, "the same character: untouched");
  assert.equal(scForHer(SC_DEFAULTS, OTHER), SC_DEFAULTS, "nothing picked: untouched");
});
await ok("S4 Generate's pictures: his manifest's order, tags on the tiles, and the clip never among them", () => {
  const her = { ...own4, outfit: S("o.png") };
  const m = scManifestOf(scBindingOf({ her, items }))!;
  const sent = sentMedia(m);
  assert.deepEqual(sent.map((x) => x.url), [her.face, her.expressions, her.body, her.outfit, S("p/box.jpg"), S("p/kitchen.jpg"), S("p/pan.jpg")], "SC-1L: the references in the order they were added");
  assert.equal(tagOfUrl(m, S("p/pan.jpg")), "@Image7");
  assert.equal(tagOfUrl(m, S("nope.png")), "");
  const clip = { url: S("clips/reel.mp4"), seconds: 12, width: 1080, height: 1920 };
  const req = scRequestOf({ clip, her, items, s: { ...SC_DEFAULTS, note: "N" }, look: "Her look", duration: 12, ratio: "9:16" })!;
  assert.equal(req.sourceVideo, clip.url);
  assert.ok(!JSON.stringify(sent).includes("reel.mp4"), "the clip is Neon's alone");
  assert.equal(req.options?.duration, 12);
  assert.equal(req.options?.ratio, "9:16");
  assert.equal(scRequestOf({ clip, her, items, s: SC_DEFAULTS, duration: -1, ratio: "adaptive" })!.options?.duration, "auto");
  assert.ok(!("error" in readScRequest(req, own)), "what the bar sends, the worker reads");
  // HFD2 (the owner 12-13: her places are suggestions): no face → her first other picture is @Image1, else her
  // expressions, else her body; nothing of her → no manifest
  const tattoo = { role: "extra" as const, url: S("c/tattoo.png"), kind: "image" as const };
  const noFace = scManifestOf(scBindingOf({ her: { ...her, face: null }, items: [...items, tattoo] }))!;
  assert.deepEqual(sentMedia(noFace).slice(0, 3).map((x) => x.url), [tattoo.url, her.expressions, her.body], "an extra stands for her face");
  assert.ok(!sentMedia(noFace).slice(1).some((x) => x.url === tattoo.url), "once");
  const exprFace = scManifestOf(scBindingOf({ her: { ...her, face: null }, items }))!;
  assert.deepEqual(sentMedia(exprFace).slice(0, 2).map((x) => x.url), [her.expressions, her.body], "no extra: her expressions");
  assert.equal(sentMedia(scManifestOf(scBindingOf({ her: { face: null, expressions: null, body: her.body, outfit: null }, items }))!)[0].url, her.body);
  assert.equal(scManifestOf(scBindingOf({ her: { face: null, expressions: null, body: null, outfit: her.outfit }, items })), null, "nothing of her, no manifest");
});
await ok("S5 Generate says why it can't go (ET2: the one press — the clip, a picture of her, Neon's 10 pictures)", () => {
  const her = own4;
  const clip = { url: S("c.mp4"), seconds: 12 };
  assert.equal(scBlocked({ clip, her, images: 6 }), null);
  assert.match(scBlocked({ clip: null, her, images: 6 })!, /clip/);
  assert.match(scBlocked({ clip: { url: S("c.mp4"), seconds: null }, reading: true, her, images: 6 })!, /Reading/);
  assert.equal(scBlocked({ clip: { url: S("c.mp4"), seconds: 90 }, her, images: 6 }), null, "LS1: a 90 s clip");
  assert.match(scBlocked({ clip: { url: S("c.mp4"), seconds: 130 }, her, images: 6 })!, /120 s/);
  assert.equal(scBlocked({ clip, her: { ...her, face: null }, images: 6 }), null, "HFD2: her face is a suggestion");
  const none = { face: null, expressions: null, body: null, outfit: S("o.png") };
  assert.match(scBlocked({ clip, her: none, images: 6 })!, /Add a picture of her/);
  assert.equal(scBlocked({ clip, her: none, images: 6, extras: 1 }), null, "one other picture of her is enough");
  assert.match(scBlocked({ clip, her, images: 11 })!, /at most 10/);
});

// ── L · the Length (LS1) ──
await ok("L1 the Length: Auto = the clip's length (Seedance's 4–30 s), a picked length kept under it, Seedance's span without a clip", () => {
  assert.deepEqual(scLengthOf(undefined, 12.4, 5), { min: 4, max: 12, auto: { on: true, seconds: 12 }, seconds: 12, waiting: false });
  assert.deepEqual(scLengthOf(undefined, 90, 5), { min: 4, max: 30, auto: { on: true, seconds: 30 }, seconds: 30, waiting: false }, "a 90 s reel starts at Seedance's 30");
  assert.deepEqual(scLengthOf(15, 90, 5), { min: 4, max: 30, auto: { on: false, seconds: 30 }, seconds: 15, waiting: false }, "slid down to 15");
  assert.equal(scLengthOf("like-video", 90, 5).auto?.on, true, "the Auto button");
  assert.equal(scLengthOf(-1, 20, 5).seconds, 20, "an old Smart (−1) is Auto");
  assert.equal(scLengthOf(25, 10, 5).seconds, 10, "never above the clip's length");
  assert.deepEqual(scLengthOf(undefined, undefined, 5), { min: 4, max: 30, auto: { on: true, seconds: null }, seconds: null, waiting: true }, "the clip's length is being read: Generate waits");
  assert.deepEqual(scLengthOf(undefined, false, 5), { min: 4, max: 30, auto: null, seconds: 5, waiting: false }, "no clip: Seedance's 4–30, no Auto");
  assert.equal(scLengthOf(12, false, 5).seconds, 12);
  assert.equal(scLengthOf(undefined, 3, 5).max, 5, "a clip under 4 s still has a slider");
});
await ok("L2 a Length shorter than the clip: Neon is told to condense it (before the owner's note), nothing when it is the clip's", () => {
  assert.equal(scLengthLine(12.4, 12), null);
  assert.equal(scLengthLine(31, 30), null, "a second of rounding is no condensing");
  assert.match(scLengthLine(90, 15)!, /^LENGTH: the source clip runs 90\.0s, but the Seedance video is 15s\. Condense the whole clip into a compact 15-second version/);
  const long = { ...ours(), sourceMeta: { durationSeconds: 90, width: 1080, height: 1920 }, options: { ...ours().options, duration: 15, note: "Fun, flirty" } };
  const plan = scPlanOf({ request: long }, own);
  const pre = String((plan.write as { parts: { text?: string }[] }).parts[0].text);
  assert.match(pre, /=== USER CREATIVE DIRECTION ===\nLENGTH: the source clip runs 90\.0s, but the Seedance video is 15s\.[^\n]*\n\nFun, flirty/);
  assert.match(pre, /target Seedance duration: 15s/);
  assert.match(String((plan.write as { system: string }).system), /Target output duration: 15 seconds/);
  // Auto on a 90 s reel = 30 s: condensed too
  assert.match(String(withLengthLine(readScRequest({ ...long, options: { ...long.options, duration: "auto" } }, own) as EngineRequest).options?.note), /^LENGTH: .* 30s\./);
  // the clip's own length: his note alone, as before
  const same = scPlanOf({ request: ours() }, own);
  assert.ok(!String((same.write as { parts: { text?: string }[] }).parts[0].text).includes("LENGTH:"));
  assert.equal(withLengthLine(readScRequest(ours(), own) as EngineRequest).options?.note, (readScRequest(ours(), own) as EngineRequest).options?.note);
});
await ok("L3 what the bar sends with a Length, the worker reads as that duration", () => {
  const clip = { url: S("clips/reel.mp4"), seconds: 90, width: 1080, height: 1920 };
  const req = scRequestOf({ clip, her: own4, items, s: SC_DEFAULTS, duration: scLengthOf(15, 90, 5).seconds, ratio: "9:16" })!;
  assert.equal((readScRequest(req, own) as EngineRequest).options?.duration, 15);
});

await ok("L4 the tag under the Length (LS2): only while Neon condenses; below Auto = the owner's pick, only to lower the cost", () => {
  assert.equal(scCondenseOf(12.4, scLengthOf(undefined, 12.4, 5)), null, "Auto on a short clip: its own length");
  assert.equal(scCondenseOf(null, scLengthOf(15, false, 5)), null, "no clip");
  const pick = scCondenseOf(90, scLengthOf(15, 90, 5))!;
  assert.equal(pick.text, "Neon summarizes 90 s → 15 s");
  assert.match(pick.say, /^Your clip is 90 s\. Neon summarizes it into 15 s and Seedance makes a 15 s video\. Only recommended to lower the cost\.$/);
  const cap = scCondenseOf(90, scLengthOf(undefined, 90, 5))!;
  assert.equal(cap.text, "Neon summarizes 90 s → 30 s");
  assert.match(cap.say, /makes 30 s at most/);
  assert.ok(!cap.say.includes("cost"), "Auto on a long clip is Seedance's cap, not a cost pick");
  assert.equal(scCondenseOf(20, scLengthOf(10, 20, 5))?.text, "Neon summarizes 20 s → 10 s");
});

// ── E · EP1: the Studio's own foot (composer/PromptFoot) ──
await ok("E1 EP1: the tiles wear the app's tags (img1 … in his manifest's order; the clip none)", () => {
  const her = { ...own4, outfit: S("o.png") };
  const m = scManifestOf(scBindingOf({ her, items }))!;
  const refs = scTagRefs(m);
  assert.deepEqual(refs.map((r) => r.tag), ["img1", "img2", "img3", "img4", "img5", "img6", "img7"]);
  assert.deepEqual(refs.map((r) => r.url), sentMedia(m).map((x) => x.url));
  assert.ok(!refs.some((r) => r.url.includes(".mp4")), "the clip has no tag");
  assert.deepEqual(scTagRefs(null), []);
  // Neon's words as the finished try shows them (the app's tags)
  assert.equal(normalizeTags("@Image1 cooks with @Image5, face @Image2."), "@img1 cooks with @img5, face @img2.");
});
await ok("E2 ET2 (the owner 12-13 10:19Z: \"theres just no need to see the prompt … same goes for seedance\"): the foot has no prompt box, no Template button, no Write", () => {
  const bar = readFileSync("src/components/studio/play/seedanceCreative/SeedanceCreativeBar.tsx", "utf8");
  assert.match(bar, /<PromptFoot\n\s+\{\.\.\.shared\}/);
  const foot = bar.slice(bar.indexOf("export function ScFoot"));
  assert.ok(!/template=\{|prompt=\{|side=\{|c\.write\b/.test(foot), "no Template button, no box, no Write");
  assert.ok(!/sc-prompt/.test(bar), "no prompt box of its own");
  const hook = readFileSync("src/components/studio/play/seedanceCreative/useSeedanceCreative.ts", "utf8");
  assert.ok(!/templateStampOf|getRunViews|runDefinition|scBoxPrompt/.test(hook), "no template stamp, no write poll, no plain Seedance try");
  assert.match(hook, /"\/api\/studio\/seedance-creative\/video"/, "Generate = the one-press run");
  // PB1: the price = the total of its lines, Neon's write and Seedance's video
  assert.match(hook, /\{ name: "Prompt", model: "Gemini 4 Neon watches the clip", usd: Math\.round\(writeUsd \* 10000\) \/ 10000,/, "the price covers Neon");
  assert.match(hook, /\{ name: "Video", model: .*usd: videoUsd,/, "and Seedance");
  assert.match(hook, /const usd = linesTotal\(priceLines\);/, "the price is their total");
  const foot2 = readFileSync("src/components/studio/play/composer/PromptFoot.tsx", "utf8");
  assert.match(foot2, /template\?: \{/);
  assert.match(foot2, /prompt\?: \{/);
});
await ok("E3 EP2: the Inputs popup reads Seedance's call — the pictures in @Image order with their labels, Neon's prompt written during the run, never the clip", () => {
  const hook = readFileSync("src/components/studio/play/seedanceCreative/useSeedanceCreative.ts", "utf8");
  assert.match(hook, /buildStudioInputs\(model\.fields, "-", sent\.settings, sentMedia, sentSounds\)/, "the very settings Generate sends (SC-1L: with every reference, for the price)");
  assert.match(hook, /inputs: \{ \.\.\.built\.inputs, prompt: "" \}/);
  assert.match(hook, /later: \[\{ token: "", says: `Gemini 4 Neon watches the clip and writes it during the run/);
  assert.match(hook, /The clip goes to Neon only, never to Seedance\./);
  const bar = readFileSync("src/components/studio/play/seedanceCreative/SeedanceCreativeBar.tsx", "utf8");
  assert.match(bar, /sent=\{c\.sentView\}/);
  const pop = readFileSync("src/components/studio/play/composer/SentPop.tsx", "utf8");
  assert.match(pop, /: !v\.later\.length \? \(\n\s+<div className="sp-none">No prompt<\/div>/, "no \"No prompt\" while one is written in the run");
  // LS2: the finished try shows Neon's prompt as its "Full prompt" step (lib/studio/runSteps.ts scLiveSteps)
  const page = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  assert.match(page, /\{stepsOn \? stepsList : \(/, "an engine try shows its steps in place of the prompt");
  const steps = readFileSync("src/lib/studio/runSteps.ts", "utf8");
  assert.match(steps, /key: SC_STEP\.final, name: "Full prompt"/, "Neon's prompt (its final step's) is one of them");
});
await ok("E4 ET2: the ? beside Appeal and Physics says what each option asks of Neon, a line for every option", async () => {
  const { APPEAL_SAYS, PHYSICS_SAYS, APPEAL_NAMES, PHYSICS_NAMES } = await import("@/lib/studio/seedanceCreative");
  assert.deepEqual(Object.keys(APPEAL_SAYS).sort(), Object.keys(APPEAL_NAMES).sort());
  assert.deepEqual(Object.keys(PHYSICS_SAYS).sort(), Object.keys(PHYSICS_NAMES).sort());
  for (const v of [...Object.values(APPEAL_SAYS), ...Object.values(PHYSICS_SAYS)]) assert.ok(v.length > 20 && v.length < 220);
  const bar = readFileSync("src/components/studio/play/seedanceCreative/SeedanceCreativeBar.tsx", "utf8");
  assert.match(bar, /<PresetsTip head="Appeal" names=\{APPEAL_NAMES\} says=\{APPEAL_SAYS\} \/>/);
  assert.match(bar, /<PresetsTip head="Physics" names=\{PHYSICS_NAMES\} says=\{PHYSICS_SAYS\} \/>/);
});

// ── V · ET2: the one press ──
await ok("V1 the one-press workflow is valid: the write steps, then Seedance 2.5 (never retried); Neon's clip exemption covers it; OpenRouter + Atlas", () => {
  const wf = systemWorkflow(scVideoDefinition);
  assert.equal(wf.slug, SC_VIDEO_SLUG);
  assert.equal(recipeForNewRun({ id: null, slug: wf.slug, version: wf.version, definition: wf.definition })?.slug, SC_VIDEO_SLUG);
  assert.equal(RECIPES[SC_VIDEO_SLUG], seedanceCreativeVideo);
  assert.deepEqual(wf.definition.steps.map((s) => s.key), [SC_STEP.plan, SC_STEP.write, SC_STEP.check, SC_STEP.repair, SC_STEP.final, SC_STEP.video]);
  const v = wf.definition.steps.find((s) => s.key === SC_STEP.video)!;
  assert.equal(v.kind, "model");
  assert.equal((v.with as Record<string, unknown>).model, SC_VIDEO_MODEL);
  assert.equal(v.retry, undefined, "the paid step is not retried");
  assert.deepEqual(seedanceCreativeVideo.finals, [SC_STEP.video]);
  assert.ok(NEON_VIDEO_ALLOWED.has(SC_VIDEO_SLUG));
  assert.deepEqual(providersOfRun(wf.definition.steps, { request: ours(), params: { duration: 12 } }).sort(), ["atlas", "openrouter"]);
  assert.deepEqual(wf.definition.outputs.map((o) => o.key), ["video", "prompt"]);
});
await ok("V2 Seedance's settings from the bar: plain values only, never the prompt or a file", () => {
  assert.deepEqual(readScVideoParams({ duration: 12, resolution: "720p", ratio: "9:16", generate_audio: true, seed: -1, prompt: "x", reference_images: [S("a.png")], model: "y", empty: "" }), { params: { duration: 12, resolution: "720p", ratio: "9:16", generate_audio: true, seed: -1 } });
  assert.deepEqual(readScVideoParams(undefined), { params: {} });
  assert.ok("error" in readScVideoParams([1]));
  assert.ok("error" in readScVideoParams({ last_frame: S("a.png") }), "a file is not a setting");
  assert.ok("error" in readScVideoParams({ x: { y: 1 } }));
  assert.ok("error" in readScVideoParams({ "a b": 1 }));
});
await ok("V3 the recipe: Neon writes, the check (one repair), then ONE Seedance call with his prompt and @Image1..N in his order; a bad prompt stops before Seedance", async () => {
  const wf = systemWorkflow(scVideoDefinition);
  const manifest = buildAssetManifest(readScRequest(ours(), own) as EngineRequest);
  const good = BROKEN.replace("Copy @Video1.", "Also bind @Image7 marinara sauce jar.").replace("and @Image6 with", ", @Image6, and @Image7 with").replace("with @Audio1 voice and sizzling foley", "with sizzling foley");
  const run = async (answers: string[], params: unknown = { duration: 12, resolution: "480p", prompt: "ignored" }) => {
    const calls: { kind: string; key: string; fields?: Record<string, unknown> }[] = [];
    let i = 0;
    const go = seedanceCreativeVideo.run({
      runId: "r",
      outline: wf.definition,
      input: (k) => (k === "request" ? ours() : k === "params" ? params : undefined),
      node: async (key, fields) => (calls.push({ kind: "node", key, fields }), key === SC_STEP.video ? { video: S("out.mp4") } : { text: answers[i++] ?? "" }),
      code: async (key, fn, fields) => (calls.push({ kind: "code", key }), fn(fields)),
      map: async () => ({}),
      skip: async (key) => void calls.push({ kind: "skip", key }),
    });
    const out = await go.catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }));
    return { calls, out, seq: calls.map((c) => `${c.kind}:${c.key}`).join(" ") };
  };
  const a = await run([good]);
  assert.equal(a.seq, "code:plan node:write code:check skip:repair code:final node:video");
  const sent = a.calls.find((c) => c.key === SC_STEP.video)!.fields!;
  assert.equal(sent.model, SC_VIDEO_MODEL);
  assert.equal(sent.prompt, scCheckOf({ text: good, manifest, wordRange: scPlanOf({ request: ours() }, own).wordRange }).prompt, "Neon's prompt as his checker left it");
  assert.deepEqual(sent.reference_images, manifest.images.map((im) => im.uri), "his manifest's order");
  assert.ok(!(sent.reference_images as string[]).some((u) => u.includes(".mp4")), "never the clip");
  assert.equal(sent.duration, 12);
  assert.equal(sent.resolution, "480p");
  assert.deepEqual(a.out, { video: S("out.mp4"), prompt: sent.prompt });
  // a prompt that names a picture the bar has not: Neon was paid, Seedance never called
  const b = await run([`${good} @Image9`, `${good} @Image9`]);
  assert.ok(!b.calls.some((c) => c.key === SC_STEP.video), "no Seedance call");
  assert.match((b.out as { error: string }).error, /@Image9.*Nothing was sent to Seedance/);
  // a bad setting: nothing runs at all
  const c = await run([good], { cover: S("x.png") });
  assert.equal(c.calls.length, 0);
  assert.ok("error" in c.out);
});
await ok("V4 why Neon's prompt does not go on: empty, or a tag the bar has no picture for", () => {
  assert.match(scVideoStop({ prompt: "  ", report: null })!, /no prompt/);
  assert.equal(scVideoStop({ prompt: "@Image1 dances", report: { unknownSlots: [] } as never }), null);
  assert.match(scVideoStop({ prompt: "@Image1 @Image9", report: { unknownSlots: ["@Image9"] } as never })!, /@Image9, which is not in the bar/);
});
await ok("V5 the route posts the one-press workflow on the engine's id", () => {
  const route = readFileSync("src/app/api/studio/seedance-creative/video/route.ts", "utf8");
  assert.match(route, /runSystemRoute\(req, systemWorkflow\(scVideoDefinition\), SC_ENGINE\)/);
});

// ── R · SC-1L (2026-12-14): one References list — Neon works out what each file is; videos and sounds go to Seedance ──
const refReq = (assets: NonNullable<EngineRequest["assets"]>, voice?: string): EngineRequest => ({
  sourceVideo: S("clips/reel.mp4"),
  sourceMeta: { durationSeconds: 12, width: 1080, height: 1920 },
  model: { face: S("c/face.png"), body: S("c/bodies.png"), ...(voice ? { voice } : {}) },
  assets,
  options: { includeSourceVideoRef: false },
});
const refs3 = [
  { uri: S("r/bag.jpg"), label: "", role: "reference" as const },
  { uri: S("r/dance.mp4"), label: "", role: "reference" as const, kind: "video" as const },
  { uri: S("r/voice.mp3"), label: "", role: "reference" as const, kind: "audio" as const },
];
await ok("R1 the manifest: a reference picture after hers (@Image3), a reference video @Video1, a reference sound @Audio1 — each with Neon's work-it-out rule", () => {
  const m = buildAssetManifest(refReq(refs3));
  assert.deepEqual(m.images.map((i) => `${i.tag}:${i.role}`), ["@Image1:face", "@Image2:body", "@Image3:reference"]);
  assert.match(m.images[2].bindingRule, /work out by yourself what it shows/);
  assert.equal(m.images[2].label, "Added Reference 1");
  assert.deepEqual(m.videos.map((v) => `${v.tag}:${v.role}:${v.uri}`), [`@Video1:reference:${S("r/dance.mp4")}`]);
  assert.match(m.videos[0].bindingRule ?? "", /never take another person's face, body or identity/);
  assert.deepEqual(m.audios.map((a) => `${a.tag}:${a.role}`), ["@Audio1:reference"]);
  // her voice (his voice slot) stays @Audio1; a reference sound follows it
  assert.deepEqual(buildAssetManifest(refReq(refs3, S("v/her.mp3"))).audios.map((a) => `${a.tag}:${a.role}`), ["@Audio1:voice", "@Audio2:reference"]);
  // the source video, when it goes (never in the app), stays @Video1; a reference video follows it
  assert.deepEqual(buildAssetManifest({ ...refReq(refs3), options: { includeSourceVideoRef: true } }).videos.map((v) => `${v.tag}:${v.role}`), ["@Video1:source", "@Video2:reference"]);
  assert.throws(() => buildAssetManifest(refReq(Array.from({ length: 11 }, (_, i) => ({ uri: S(`r/v${i}.mp4`), label: "", role: "reference" as const, kind: "video" as const })))), /at most 10/);
});
await ok("R2 Neon's request: the reference bindings only with references (no reference: not a word of it), every tag to cite, the files attached after the clip", () => {
  const req = refReq(refs3);
  const m = buildAssetManifest(req);
  const b = buildPreparedLlmRequest(req, m, req.sourceMeta!);
  assert.match(b.llmRequest.system, /ADDED REFERENCE BINDINGS \(CRITICAL\)/);
  assert.match(b.llmRequest.system, /wire tags WITHOUT spaces: @Image1, @Image2, \.\.\., @Audio1, @Video1\./);
  assert.match(b.llmRequest.system, /\(@ImageN \/ @Audio1 \/ @Video1\)/);
  assert.match(b.llmRequest.system, /reference images\/videos\/audio listed below/);
  assert.match(b.llmRequest.userTextPreamble, /- @Video1 \[REFERENCE VIDEO — Added Reference Video 1\]: Added reference video/);
  assert.match(b.llmRequest.userTextPreamble, /- @Audio1 \[REFERENCE AUDIO — Added Reference Audio 1\]: Added reference audio/);
  assert.deepEqual(b.llmRequest.attachments.map((a) => `${a.tag}:${a.kind}`), ["SOURCE_VIDEO:video", "@Image1:image", "@Image2:image", "@Image3:image", "@Audio1:audio", "@Video1:video"]);
  // nothing added: none of the new words (her pictures alone read as before)
  const plain = refReq([]);
  const pb = buildPreparedLlmRequest(plain, buildAssetManifest(plain), plain.sourceMeta!);
  assert.ok(!/ADDED REFERENCE|added reference/i.test(pb.llmRequest.system), "no reference, no reference words");
  assert.match(pb.llmRequest.system, /wire tags WITHOUT spaces: @Image1, @Image2, \.\.\.\./);
  assert.match(pb.llmRequest.system, /reference images\/audio listed below/);
  // his checker: a reference video must be cited (else the repair); a sound left uncited is a warning only
  const rep = validateSeedancePrompt("1. REFERENCE LOCK @Image1 @Image2 @Image3", m);
  assert.ok(rep.missingSlots.includes("@Video1"));
  assert.ok(!rep.missingSlots.includes("@Audio1") && rep.warnings.some((w) => w.code === "UNUSED_AUDIO_SLOT"));
});
await ok("R3 Seedance gets them: the payload and the recipe's one call carry reference_videos and reference_audios in his order, never the clip", () => {
  const m = buildAssetManifest(refReq(refs3));
  const p = buildSeedancePayload({ prompt: "x", manifest: m, durationSeconds: 12, ratio: "9:16" });
  assert.deepEqual(p.reference_videos, [S("r/dance.mp4")]);
  assert.deepEqual(p.reference_audios, [S("r/voice.mp3")]);
  const recipe = readFileSync("src/lib/recipes/seedanceCreative.ts", "utf8");
  assert.match(recipe, /reference_videos: out\.manifest\.videos\.map\(\(v\) => v\.uri\)/);
  assert.match(recipe, /reference_audios: out\.manifest\.audios\.map\(\(a\) => a\.uri\)/);
  assert.ok(SC_VIDEO_OWN.includes("reference_videos") && SC_VIDEO_OWN.includes("reference_audios"), "the bar's settings never carry a file");
});
await ok("R4 the request read: references of every kind, their own files only, sounds WAV / MP3 only; an older request's product / scene still read", () => {
  const base = { ...ours(), assets: refs3 };
  const r = readScRequest(base, own) as EngineRequest;
  assert.deepEqual(r.assets?.map((a) => `${a.role}:${a.kind ?? "image"}`), ["reference:image", "reference:video", "reference:audio"]);
  assert.match((readScRequest({ ...ours(), assets: [{ uri: S("r/voice.m4a"), label: "", role: "reference", kind: "audio" }] }, own) as { error: string }).error, /WAV or MP3/);
  assert.ok("error" in readScRequest({ ...ours(), assets: [{ uri: "https://evil.example/v.mp4", label: "", role: "reference", kind: "video" }] }, own));
  assert.equal((readScRequest({ ...ours(), assets: [{ uri: S("p.jpg"), label: "", role: "product", kind: "video" }] }, own) as EngineRequest).assets?.[0].kind, undefined, "a video kind only on a reference");
  assert.equal((readScRequest({ ...ours(), assets: [{ uri: S("p.jpg"), label: "Box" }] }, own) as EngineRequest).assets?.[0].role, "reference", "no role: a reference");
});
await ok("R5 the bar: an older draft's products / props / scene come back as plain references; a video kept as a video; the sounds go as references", () => {
  const old = readScSettings({ items: `product\t${S("p/box.jpg")}\tDe Cecco box\nscene\t${S("p/kitchen.jpg")}\tKitchen\nextra\t${S("c/t.png")}\tTattoo` });
  assert.deepEqual(old.items, [
    { role: "reference", url: S("p/box.jpg"), kind: "image" },
    { role: "reference", url: S("p/kitchen.jpg"), kind: "image" },
    { role: "extra", url: S("c/t.png"), kind: "image" },
  ]);
  const s = { ...SC_DEFAULTS, items: [{ role: "reference" as const, url: S("r/dance.mp4"), kind: "video" as const }] };
  assert.deepEqual(readScSettings(scSettingsValue(s)).items, s.items);
  const bound = scBindingOf({ her: own4, items: s.items, sounds: [{ url: S("r/voice.mp3") }] })!;
  assert.deepEqual(bound.assets?.map((a) => `${a.role}:${a.kind ?? "image"}:${a.label}`), ["reference:video:", "reference:audio:"]);
  const m = scManifestOf(bound)!;
  assert.deepEqual(scTagRefs(m).map((r) => `${r.tag}:${r.kind}`), ["img1:image", "img2:image", "img3:image", "vid1:video", "aud1:audio"]);
  assert.equal(tagOfUrl(m, S("r/voice.mp3")), "@Audio1");
  assert.deepEqual(sentMedia(m).map((x) => x.kind), ["image", "image", "image", "video", "audio"]);
});
await ok("R6 Generate says why it can't go: Seedance's rule for reference videos and sounds (10 each, 2–30 s each, 30 s in all; WAV / MP3)", () => {
  const go = { clip: { url: S("c.mp4"), seconds: 12 }, her: own4, images: 3 };
  assert.equal(scBlocked({ ...go, videos: [{ url: S("a.mp4"), seconds: 10 }], sounds: [{ url: S("a.mp3"), seconds: 20 }] }), null);
  assert.match(scBlocked({ ...go, videos: [{ url: S("a.mp4"), seconds: undefined }] })!, /Reading the reference videos/);
  assert.match(scBlocked({ ...go, videos: [{ url: S("a.mp4"), seconds: null }] })!, /could not be read/);
  assert.match(scBlocked({ ...go, videos: [{ url: S("a.mp4"), seconds: 1.2 }] })!, /2–30 s each/);
  assert.match(scBlocked({ ...go, videos: [{ url: S("a.mp4"), seconds: 45 }] })!, /45 s: Seedance takes 2–30 s each/);
  assert.match(scBlocked({ ...go, videos: [{ url: S("a.mp4"), seconds: 20 }, { url: S("b.mp4"), seconds: 15 }] })!, /35 s together/);
  assert.match(scBlocked({ ...go, sounds: [{ url: S("a.m4a"), seconds: 10 }] })!, /WAV or MP3/);
  assert.match(scBlocked({ ...go, sounds: Array.from({ length: 11 }, (_, i) => ({ url: S(`s${i}.mp3`), seconds: 2 })) })!, /at most 10/);
});
await ok("R7 the bar's References: no Products, props, scene, no name boxes; videos and sounds land there; the Neon price counts them", () => {
  const bar = readFileSync("src/components/studio/play/seedanceCreative/SeedanceCreativeBar.tsx", "utf8");
  assert.ok(!/title: "Products|NAME_HINT|nameItem|name: \{ value/.test(bar), "no category group, no names");
  assert.match(bar, /\{ key: "her", title: "References", note: null, slots: \[\.\.\.hers, \.\.\.extras\.map\(itemSlot\), \.\.\.refs\.map\(itemSlot\), herAdd\], sounds \}/);
  const page = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  assert.match(page, /id: SC_PICS_PLACE, order: 1, aimed: true, accepts: mediaAccepts\(\)/);
  assert.match(page, /on: \(!!modelId && kind === "video"\) \|\| scOn/, "the Studio's sounds take Seedance creative too");
  assert.ok(scWriteUsd({ seconds: 12, images: 3, videoSeconds: 20, soundSeconds: 20 }) > scWriteUsd({ seconds: 12, images: 3 }));
});

console.log(`seedance-creative golden: ${n} passed`);
