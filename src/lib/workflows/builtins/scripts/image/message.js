// Image · Qwen 2.1 — script step `message` ("Build the writer message"): the pictures + the notes → the prompt
// writer's user message — each picture after its <imageN> tag (the numbering Qwen uses too, so both read <image2> as
// the same picture), then "Images, in order: <image1>, …." and the notes. The order: the photo (the canvas, 1.4 MP),
// the head, the body, the expression sheet, the clothing when on, the extras (1.0 MP each) — PNG, as the Qwen graph
// resizes them. A hand-written prompt skips the writer (`needWriter` false). `prefix` = the template's fixed opening
// (the head-swap trigger), glued in front of the writer's answer by the "Final prompt" step. A port of
// src/lib/swapPrompt.ts buildMessages() + writeSwapPrompt()'s checks and sizes; the prefix is composeSystem()'s, copied
// verbatim (the builtins golden pins it). Bundled into ../../scripts.generated.ts by `npm run workflows:scripts`.
export default (inputs) => {
  // the bfs_fullbody template's @prefix block (src/lib/swap/bfsFullbodyTemplate.ts), verbatim
  const PREFIX = "head_swap: start with <image1> as the base image, keeping its lighting, environment, and background. remove the head from <image1> completely and replace it with the head from <image2>, strictly preserving the hair, eye color, nose structure from <image2>. copy the direction of the eye, head rotation, micro expressions from <image1>, high quality, sharp details, 4k.";
  const MAX_IMAGES = 10; // the writer's image_1 … image_10
  const TASK_MAX = 2000; // the notes, capped
  const CANVAS_MEGAPIXELS = 1.4; // <image1>: the Qwen graph's canvas resize
  const REF_MEGAPIXELS = 1.0; // the references

  if (typeof inputs.override === "string" && inputs.override.trim()) return { parts: null, needWriter: false, prefix: PREFIX };
  // the pictures in <imageN> order: an empty slot left out (no clothing), the extras spread in
  const images = [];
  for (const x of [inputs.photo, inputs.face, inputs.body, inputs.expressions, inputs.outfit, inputs.extras]) {
    if (Array.isArray(x)) {
      for (const y of x) if (y !== null && y !== undefined && y !== "") images.push(y);
    } else if (x !== null && x !== undefined && x !== "") images.push(x);
  }
  if (!images.length || images.length > MAX_IMAGES || !images.every((u) => typeof u === "string")) throw new Error(`1 to ${MAX_IMAGES} pictures are needed.`);
  const task = inputs.task === undefined || inputs.task === null ? "" : inputs.task;
  if (typeof task !== "string") throw new Error("task must be text.");
  if (task.length > TASK_MAX) throw new Error(`The task is longer than ${TASK_MAX} characters.`);
  const parts = [];
  images.forEach((url, i) => {
    parts.push({ text: `<image${i + 1}>` });
    parts.push({ file: url, kind: "image", image: { megapixels: i === 0 ? CANVAS_MEGAPIXELS : REF_MEGAPIXELS, format: "png" } });
  });
  const tags = images.map((_, i) => `<image${i + 1}>`).join(", ");
  parts.push({ text: `Images, in order: ${tags}.\n\n${task}` });
  return { parts, needWriter: true, prefix: PREFIX };
};
