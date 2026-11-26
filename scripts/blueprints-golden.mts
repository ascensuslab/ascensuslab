// npm run blueprints:golden — the blueprint page's pure logic (src/lib/blueprints/model.ts): her pictures in order, a
// reference → its file, a step → the model's inputs (Seedream's images[], Wan's refers[{url,type}]), the next button.

import { BLUEPRINTS, blueprintById } from "@/lib/blueprints";
import {
  buildInputs, characterPictures, nextOf, newRun, readRun, resolveRef, settingValue, withCharacter, type ResolveCtx, type RunState,
} from "@/lib/blueprints/model";
import type { FieldSpec } from "@/lib/models/types";
import { fillLook, lookOf, promptSent } from "@/lib/blueprints/look";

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

const S = "https://storage.example.com";
const bp = blueprintById("anna-walking")!;
check("the Anna blueprint is listed, with Swap · Outfit · Video", [BLUEPRINTS.length >= 1, bp.steps.map((s) => s.key)], [true, ["swap", "outfit", "video"]]);
check("every step's default model is a catalog-shaped id, and its pictures are known references", bp.steps.every((s) => /^[a-z0-9-]+\/[a-z0-9.-]+(\/[a-z0-9.-]+)?$/.test(s.model) && s.pictures.every((p) => p.split("|").every((q) => /^(frame|reel|outfit|latest|step:\w+|slot:\d+|template:[\w-]+|label:[\w ,]+)$/.test(q)))), true);

const asset = (slot: number | null, url: string, sort = 0) => ({ id: url, character_id: "c", role: "extra", url, name: null, width: null, height: null, is_default: false, sort, created_at: "", slot, label: slot ? null : "Extra" });
const anna = {
  assets: { face: [asset(1, `${S}/f1.jpg`)], body: [asset(8, `${S}/b8.jpg`)], expressions: [], extra: [asset(3, `${S}/r3.jpg`), asset(12, `${S}/r12.jpg`), asset(null, `${S}/x.jpg`, 2), asset(14, `${S}/e14.jpg`)] },
  templates: { faces: `${S}/t-faces.jpg`, bodies: `${S}/t-bodies.jpg` },
} as never;
check("her pictures: face, face sheet, face turned, body, body sheet, expressions, then the rest", characterPictures(anna).map((p) => p.ref), [
  "slot:1", "template:faces", "slot:3", "slot:8", "template:bodies", "slot:12", "slot:14", `url:${S}/x.jpg`,
]);

const run: RunState = { ...newRun(bp, "c"), reel: { id: "r", url: `${S}/trending/a/b/reel.mp4`, seconds: 22, poster: null, handle: "x", folder: null }, frame: `${S}/uploads/u/frame.png`, tab: "video" };
const chosen: Record<string, string> = { swap: `${S}/swap.jpg` };
const ctx = (stepKey: string, r = run): ResolveCtx => ({ bp, run: r, stepKey, character: anna, chosenUrl: (k) => chosen[k] ?? null });
check("the Swap's pictures resolve: frame, face, body (slot 12 while she has no labelled ones), face sheet", bp.steps[0].pictures.map((p) => resolveRef(p, ctx("swap")).url), [
  `${S}/uploads/u/frame.png`, `${S}/f1.jpg`, `${S}/r12.jpg`, `${S}/t-faces.jpg`,
]);
check("Outfit without an outfit picked: its reason", resolveRef("outfit", ctx("outfit")), { ref: "outfit", label: "Outfit", url: null, missing: "Pick an outfit below." });
check("Video's 'latest' = the Swap result while the Outfit has none", resolveRef("latest", ctx("video")), { ref: "latest", label: "Swap result", url: `${S}/swap.jpg`, kind: "image" });
chosen.outfit = `${S}/outfit-out.jpg`;
check("… and the Outfit result once there is one", resolveRef("latest", ctx("video")).url, `${S}/outfit-out.jpg`);
const skipped = { ...run, steps: { ...run.steps, outfit: { ...run.steps.outfit, skipped: true } } };
check("… unless the Outfit step was skipped", resolveRef("latest", ctx("video", skipped)).url, `${S}/swap.jpg`);
check("the reel is a video", resolveRef("reel", ctx("video")), { ref: "reel", label: "Reel", url: `${S}/trending/a/b/reel.mp4`, kind: "video" });

const labelled = { ...(anna as object), assets: { ...(anna as { assets: object }).assets, extra: [...(anna as { assets: { extra: unknown[] } }).assets.extra, { ...asset(null, `${S}/fs.png`, 3), label: "Face shot" }, { ...asset(null, `${S}/bb.png`, 4), label: " body,  FACE blanked " }] } } as never;
check("label:… = her picture with that label (case and spaces ignored), before the fallback", bp.steps[0].pictures.map((p) => resolveRef(p, { ...ctx("swap"), character: labelled }).url), [
  `${S}/uploads/u/frame.png`, `${S}/fs.png`, `${S}/bb.png`, `${S}/t-faces.jpg`,
]);
check("a label she lacks with no fallback: its reason", resolveRef("label:Nope", ctx("swap")), { ref: "label:Nope", label: "Nope", url: null, missing: "She has no picture labelled “Nope” (her page in Characters)." });
check("a|b with neither: a's reason, under the whole ref", (resolveRef("label:Nope|slot:17", ctx("swap")) as { missing?: string }).missing, "She has no picture labelled “Nope” (her page in Characters).");

const seedream: FieldSpec[] = [
  { name: "prompt", label: "Prompt", description: "", kind: "textarea", required: true },
  { name: "images", label: "Images", description: "", kind: "uploads", required: true, accept: "image", maxItems: 10 },
  { name: "size", label: "Size", description: "", kind: "select", required: false, options: [{ value: "2048*2048", label: "2048*2048" }, { value: "1584*2816", label: "1584*2816" }] },
];
const wan: FieldSpec[] = [
  { name: "prompt", label: "Prompt", description: "", kind: "textarea", required: true },
  { name: "refers", label: "Refers", description: "", kind: "uploads", required: false, accept: "any", itemObject: { urlKey: "url", typeKey: "type" } },
  { name: "resolution", label: "Resolution", description: "", kind: "select", required: false, options: ["1080p", "720p", "480p"].map((v) => ({ value: v, label: v })) },
  { name: "duration", label: "Duration", description: "", kind: "select", required: false, options: [-1, 2, 5, 9, 10, 15].map((v) => ({ value: v, label: String(v) })) },
];
const pics = [{ url: `${S}/a.jpg`, kind: "image" as const }, { url: `${S}/b.jpg`, kind: "image" as const }];
check("Seedream: images[] in order, the prompt, the size it has; a setting it lacks is not sent", buildInputs(seedream, { prompt: "P", settings: { size: "1584*2816", resolution: "720p" } }, pics, null), {
  ok: true, inputs: { prompt: "P", images: [`${S}/a.jpg`, `${S}/b.jpg`], size: "1584*2816" },
});
check("Seedream refuses the reel", buildInputs(seedream, { prompt: "P", settings: {} }, [...pics, { url: `${S}/r.mp4`, kind: "video" }], null), { ok: false, error: "This model takes pictures only: untick the reel." });
check("an empty prompt is refused", buildInputs(seedream, { prompt: "  ", settings: {} }, pics, null), { ok: false, error: "Write a prompt first." });
check("Wan: refers[{url, type}], 720p, duration 'reel' = the reel's seconds (nearest option)", buildInputs(wan, { prompt: "P", settings: { resolution: "720p", duration: "reel" } }, [...pics, { url: `${S}/r.mp4`, kind: "video" }], 9.4), {
  ok: true, inputs: { prompt: "P", refers: [{ url: `${S}/a.jpg`, type: "image" }, { url: `${S}/b.jpg`, type: "image" }, { url: `${S}/r.mp4`, type: "video" }], resolution: "720p", duration: 9 },
});
check("a select's number from the page's string", settingValue(wan[3], "10", null), 10);
check("duration 'reel' caps at 15 s", settingValue(wan[3], "reel", 22), 15);

check("next on the Reel tab: blocked until a frame", nextOf(bp, { ...run, tab: "reel", frame: null }, () => null), { label: "Next: Swap", to: "swap", enabled: false, why: "Take a frame." });
check("next on Swap without a choice: blocked", nextOf(bp, { ...run, tab: "swap" }, () => null).enabled, false);
check("next on the optional Outfit without a choice: Skip", nextOf(bp, { ...run, tab: "outfit" }, () => null), { label: "Skip to Video", to: "video", enabled: true, skip: true });
check("the last step, chosen: New reel", nextOf(bp, { ...run, tab: "video" }, () => `${S}/v.mp4`), { label: "New reel", to: "reel", enabled: true });
{
  const made: RunState = { ...run, steps: { ...run.steps, swap: { ...run.steps.swap, tries: [{ id: "t", at: 1, model: "m" }], chosen: "t" } } };
  const other = withCharacter(made, "aria");
  check("another character: the reel and frame stay, the tries and the result in use go (a later step would take her picture)", [other.characterId, other.reel?.id, other.frame, other.steps.swap.tries.length, other.steps.swap.chosen, withCharacter(made, made.characterId!) === made], ["aria", "r", run.frame, 0, null, true]);
}
{
  const sw = bp.steps.find((x) => x.key === "swap")!;
  const vd = bp.steps.find((x) => x.key === "video")!;
  const anna = lookOf({ name: "Anna Lush", settings: {} });
  const aria = lookOf({ name: "Aria", settings: {} });
  const ariaHair = lookOf({ name: "Aria", settings: { hair: "long straight black hair", tattoos: "a small rose on her left wrist" } });
  const a0 = promptSent(bp, sw, sw.prompt, aria);
  const a1 = promptSent(bp, sw, sw.prompt, ariaHair);
  const v0 = promptSent(bp, vd, vd.prompt, aria);
  const v1 = promptSent(bp, vd, vd.prompt, ariaHair);
  check("per character: Anna gets the blueprint's prompts word for word", [promptSent(bp, sw, sw.prompt, anna) === sw.prompt, promptSent(bp, vd, vd.prompt, anna) === vd.prompt], [true, true]);
  check("another girl without lines: no Anna hair or tattoos; the reel girl's tattoos still go", [
    /dark-brown|sleeve|thigh|script/.test(a0), a0.includes("using the face of images 2 and 4, and the body shape"), a0.includes("Every tattoo of the woman in image 1 is removed."),
    /sleeve|thigh|script/.test(v0), v0.includes("Every tattoo of the woman in @Video1 is removed. @Image4 is only a reference for her body shape;"), /\{\{|<hair>|<tattoos>/.test(a0 + v0),
  ], [false, true, true, false, true, false]);
  check("another girl with her lines: her hair and tattoos go in", [a1.includes("images 2 and 4, her long straight black hair, and the body"), a1.includes("same designs and places (a small rose on her left wrist);"), v1.includes("shown in @Image4: a small rose on her left wrist. Every tattoo")], [true, true, true]);
  check("an edited prompt is kept as written (its {{…}} parts still filled)", [promptSent(bp, sw, "my own words", aria), fillLook("x{{hair: her <hair>}}y{{tattoos:T||N}}", ariaHair)], ["my own words", "x her long straight black hairyT"]);
}
{
  // BP7 (2026-11-26, Bartolic: "we should have a 'general' blueprint"): General leads (the default, Trending's reels go
  // there); nothing of Anna in it, even for Anna; her lines when she has them
  const g = BLUEPRINTS[0];
  const anna = lookOf({ name: "Anna Lush", settings: {} });
  const isa = lookOf({ name: "Isa", settings: { hair: "short blonde bob", tattoos: "a star behind her right ear" } });
  const sent = (look: ReturnType<typeof lookOf>) => g.steps.map((s) => promptSent(g, s, s.prompt, look)).join("\n");
  check("General: first, no own character; same steps and models as Anna walking reels", [g.id, g.own ?? null, g.steps.map((s) => `${s.key}:${s.model}`).join(" ")], ["general", null, bp.steps.map((s) => `${s.key}:${s.model}`).join(" ")]);
  check("General: no Anna hair or tattoos, for Anna too; Isa's lines go in", [/dark-brown|sleeve|right thigh|script|\{\{/.test(sent(anna)), sent(isa).includes("her short blonde bob"), sent(isa).includes("(a star behind her right ear)")], [false, true, true]);
}
check("a stored run reads back; another blueprint's or junk → null", [readRun(JSON.parse(JSON.stringify(run)), bp)?.tab, readRun({ v: 1, blueprint: "x", steps: {} }, bp), readRun("junk", bp)], ["video", null, null]);

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
