// npm run blueprints:golden — the blueprint page's pure logic (src/lib/blueprints/model.ts): her pictures in order, a
// reference → its file, a step → the model's inputs (Seedream's images[], Wan's refers[{url,type}]), the next button.

import { BLUEPRINTS, blueprintById } from "@/lib/blueprints";
import {
  buildInputs, characterPictures, nextOf, newRun, readRun, resolveRef, settingValue, withCharacter, type ResolveCtx, type RunState,
} from "@/lib/blueprints/model";
import type { FieldSpec } from "@/lib/models/types";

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
  // BP7 (2026-11-26, Bartolic: "we should have a 'general' blueprint"): General leads (the default, Trending's reels go
  // there); nothing of Anna in it; the box is sent exactly as it stands (Bartolic: "the prompt ... should always be sent exactly the way we type it")
  const g = BLUEPRINTS[0];
  const all = g.steps.map((s) => s.prompt).join("\n");
  check("General: first; same steps and models as Anna walking reels", [g.id, g.steps.map((s) => `${s.key}:${s.model}`).join(" ")], ["general", bp.steps.map((s) => `${s.key}:${s.model}`).join(" ")]);
  check("General: nothing of Anna (hair, sleeve, script); her tattoos from her body picture; plain text, sent as it stands", [/dark-brown|sleeve|right thigh|script|\{\{|</.test(all), all.includes("only the tattoos visible in image 3, same designs and places;"), all.includes("shown in @Image4, in the same designs and places.")], [false, true, true]);
}
{
  // BP8 (2026-11-26, Bartolic: "it should have @ and show which image u can reference"): the tags = the numbers sent
  const { promptRefs } = await import("@/components/blueprints/PromptBox");
  const pics = [{ url: "a", kind: "image" as const, label: "Frame" }, { url: "b", kind: "image" as const, label: "Face front" }, { url: "r", kind: "video" as const, label: "Reel" }, { url: "c", kind: "image" as const, label: "Faces sheet" }];
  check("@ tags: a video step reads @Image1 … @Video1 (counted apart); an image step 'image 1' …", [promptRefs(pics, "video").map((r) => r.tag), promptRefs(pics.filter((p) => p.kind === "image"), "image").map((r) => r.tag)], [["@Image1", "@Image2", "@Video1", "@Image3"], ["image 1", "image 2", "image 3"]]);
}
check("a stored run reads back; another blueprint's or junk → null", [readRun(JSON.parse(JSON.stringify(run)), bp)?.tab, readRun({ v: 1, blueprint: "x", steps: {} }, bp), readRun("junk", bp)], ["video", null, null]);

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
