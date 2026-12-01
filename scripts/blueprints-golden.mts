// npm run blueprints:golden — the model-input helpers the Studio shares (src/lib/blueprints/model.ts, born on the old
// Blueprints test page; the page gave way to Blueprint mode on 2026-12-01, whose golden is blueprint-mode:golden): her
// pictures in order, a try → the model's inputs (Seedream's images[], Wan's refers[{url,type}]), the prompt's @ tags.

import { buildInputs, characterPictureGroups, characterPictures, settingValue } from "@/lib/blueprints/model";
import type { FieldSpec } from "@/lib/models/types";
import { isTemplateLabel, templateLabel } from "@/lib/characters";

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
const asset = (slot: number | null, url: string, sort = 0, label = "Extra") => ({ id: url, character_id: "c", role: "extra", url, name: null, width: null, height: null, is_default: false, sort, created_at: "", slot, label: slot ? null : label });
const anna = {
  assets: { face: [asset(1, `${S}/f1.jpg`)], body: [asset(8, `${S}/b8.jpg`)], expressions: [], extra: [asset(3, `${S}/r3.jpg`), asset(12, `${S}/r12.jpg`), asset(null, `${S}/x.jpg`, 2), asset(null, `${S}/sheet.jpg`, 1, "Bust-up sheet"), asset(14, `${S}/e14.jpg`)] },
  templates: { faces: `${S}/t-faces.jpg`, bodies: `${S}/t-bodies.jpg` },
} as never;
check("her pictures: face, face turned, body, expressions, the rest; then her templates: made ones, then her sheets", characterPictures(anna).map((p) => [p.ref, p.group]), [
  ["slot:1", "picture"], ["slot:3", "picture"], ["slot:8", "picture"], ["slot:12", "picture"], ["slot:14", "picture"], [`url:${S}/x.jpg`, "picture"],
  ["template:faces", "template"], ["template:bodies", "template"], [`url:${S}/sheet.jpg`, "template"],
]);
check("the two groups", Object.values(characterPictureGroups(anna)).map((g) => g.length), [6, 3]);
check("an extra is a template when its label says sheet or template", ["Solo sheet", "Faces Sheets", "bust-up template", "28 Sep sheet", "Sheetal", "No face body", null].map(isTemplateLabel), [true, true, true, true, false, false, false]);
check("a label added among her templates", ["Bust-up", "Faces sheet", " "].map(templateLabel), ["Bust-up sheet", "Faces sheet", "Her sheet"]);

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
{
  // BP8 (2026-11-26, Bartolic: "it should have @ and show which image u can reference"): the tags = the numbers sent
  const { promptRefs } = await import("@/components/blueprints/PromptBox");
  const pics = [{ url: "a", kind: "image" as const, label: "Frame" }, { url: "b", kind: "image" as const, label: "Face front" }, { url: "r", kind: "video" as const, label: "Reel" }, { url: "c", kind: "image" as const, label: "Faces sheet" }];
  check("@ tags: a video step reads @Image1 … @Video1 (counted apart); an image step 'image 1' …", [promptRefs(pics, "video").map((r) => r.tag), promptRefs(pics.filter((p) => p.kind === "image"), "image").map((r) => r.tag)], [["@Image1", "@Image2", "@Video1", "@Image3"], ["image 1", "image 2", "image 3"]]);
}

console.log(`blueprints golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
