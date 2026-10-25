// Image · Qwen 2.1 — script step `message` ("Build the writer message"): the pictures + the notes → the prompt
// writer's user message — each picture after its <imageN> tag (the numbering Qwen uses too, so both read <image2> as
// the same picture), then "Images, in order: <image1>, …." and the notes. The order: the photo (the canvas, 1.4 MP),
// the Face slot, the Body slot, the Expressions slot, the clothing, her extras, the extras (1.0 MP each) — PNG, as the
// Qwen graph resizes them; a picture that does not go is left out and the numbers close up (AR1, 2026-10-24:
// src/lib/swapGraph.ts swapRefsOf, the same order). `system` = the writer's instruction sheet for THESE pictures: the
// composed bfs_fullbody system (`sheet`, imported from swapPrompt.ts composeSystem) with its slot list following the
// pictures — a port of src/lib/swap/sheet.ts sheetFor (`npm run swap:graph` S holds the two equal on every subset; the
// standard set gives the sheet back byte for byte). EX1 (2026-10-25): a slot is a POSITION — `kinds` (the character
// step's) says what each slot's picture is when it is one of hers, and a slot holding another kind gets its short line
// ("kind ≠ slot"); her extras (`herExtras`: [{ url, label }], the character step's) go after the clothing, each with
// its own labelled line, and before the run's own `extras` (by URL, in the ADDITIONAL line as before); `extras` out =
// every extra in order (what the gpu step sends). A hand-written prompt skips the writer (`needWriter` false). `prefix`
// = the template's fixed opening (the head-swap trigger), glued in front of the writer's answer by the "Final prompt"
// step. A port of src/lib/swapPrompt.ts buildMessages() + writeSwapPrompt()'s checks and sizes; the prefix is
// composeSystem()'s, copied verbatim (the builtins golden pins it). Bundled into ../../scripts.generated.ts by
// `npm run workflows:scripts`.
export default (inputs) => {
  // the bfs_fullbody template's @prefix block (src/lib/swap/bfsFullbodyTemplate.ts), verbatim
  const PREFIX = "head_swap: start with <image1> as the base image, keeping its lighting, environment, and background. remove the head from <image1> completely and replace it with the head from <image2>, strictly preserving the hair, eye color, nose structure from <image2>. copy the direction of the eye, head rotation, micro expressions from <image1>, high quality, sharp details, 4k.";
  const MAX_IMAGES = 10; // the writer's image_1 … image_10
  const MAX_EXTRAS = 5; // her extras + the extras (the worker's extras)
  const TASK_MAX = 2000; // the notes, capped
  const CANVAS_MEGAPIXELS = 1.4; // <image1>: the Qwen graph's canvas resize
  const REF_MEGAPIXELS = 1.0; // the references
  // AR1 / EX1: the sheet's NEW lines (src/lib/swap/sheet.ts — builtins.ts pins each to it)
  const NO_BODY_LINE = "- <image2> FACE/HEAD reference: the incoming person. There is no BODY reference.";
  const EXTRA_LINE = "- {tag}: an EXTRA reference, \"{label}\" — used for what it shows (the notes say what).";
  const CROSS_LINES = { head: "- {tag} — here {what}; use the face on it.", body: "- {tag} — here {what}; use the body on it.", expressions: "- {tag} — here {what}; use the expressions on it." };
  const CROSS_WHAT = { face: "her face picture", body: "her body picture", expressions: "her expression sheet", extra: "her \"{label}\"" };
  // the template's own slot lines, found in the sheet (never copied here)
  const CANVAS_START = "- <image1> CANVAS:";
  const PERSON_START = "- <image2> FACE/HEAD reference and <image3> BODY reference:";
  const MORE_START = "- <image4> onward: ADDITIONAL references";

  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const given = (x) => x !== null && x !== undefined && x !== "";
  // her extras (labelled) first, then the run's extras by URL
  const her = (Array.isArray(inputs.herExtras) ? inputs.herExtras : []).filter((x) => isObj(x) && typeof x.url === "string" && x.url);
  const more = (Array.isArray(inputs.extras) ? inputs.extras : []).filter(given);
  if (her.length + more.length > MAX_EXTRAS) throw new Error(`At most ${MAX_EXTRAS} extra pictures (hers and the others together).`);
  const extras = [...her.map((x) => x.url), ...more];
  if (typeof inputs.override === "string" && inputs.override.trim()) return { parts: null, needWriter: false, prefix: PREFIX, system: null, extras };
  // the pictures in <imageN> order: an empty slot left out (no body, no clothing …); each [slot, url, kind, label]
  const kinds = isObj(inputs.kinds) ? inputs.kinds : {};
  const kindOf = (slot) => (isObj(kinds[slot]) && typeof kinds[slot].kind === "string" ? kinds[slot] : null);
  const slots = [];
  for (const [role, x, slot] of [["canvas", inputs.photo], ["head", inputs.face, "face"], ["body", inputs.body, "body"], ["expressions", inputs.expressions, "expressions"], ["clothing", inputs.outfit]]) {
    if (!given(x)) continue;
    const k = slot ? kindOf(slot) : null;
    slots.push([role, x, k ? k.kind : null, k && typeof k.label === "string" ? k.label : null]);
  }
  for (const x of her) slots.push(["extra", x.url, "extra", typeof x.label === "string" ? x.label : null]);
  for (const u of more) slots.push(["extra", u, null, null]);
  const images = slots.map((s) => s[1]);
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

  // the instruction sheet for these pictures (sheet.ts sheetFor, step for step)
  let system = null;
  if (typeof inputs.sheet === "string" && inputs.sheet) {
    const roles = slots.map((s) => s[0]);
    if (roles[0] !== "canvas" || roles[1] !== "head") throw new Error("The writer needs the photo and her face picture first.");
    const tag = (n) => `<image${n}>`;
    const fill = (text, key, value) => text.split(key).join(value);
    const labelOf = (s) => (typeof s[3] === "string" ? s[3].trim() : "");
    const labelled = (s) => s[0] === "extra" && !!labelOf(s);
    const lines = inputs.sheet.split("\n");
    const i = lines.findIndex((l) => l.startsWith(CANVAS_START));
    if (i < 0 || !(lines[i + 1] || "").startsWith(PERSON_START) || !(lines[i + 2] || "").startsWith(MORE_START)) throw new Error("The sheet has not the template's slot list.");
    const at = (role) => roles.indexOf(role) + 1;
    const last = roles.length;
    const bodyN = at("body");
    const bodyTag = tag(bodyN || last + 1);
    const OWN = { head: "face", body: "body", expressions: "expressions" };
    const cross = (role) => {
      const n = at(role);
      if (!n) return [];
      const s = slots[n - 1];
      if (!s[2] || s[2] === OWN[role] || !CROSS_WHAT[s[2]]) return [];
      const what = s[2] === "extra" ? fill(CROSS_WHAT.extra, "{label}", labelOf(s) || "extra") : CROSS_WHAT[s[2]];
      return [fill(fill(CROSS_LINES[role], "{tag}", tag(n)), "{what}", what)];
    };
    const out = [lines[i]];
    out.push(bodyN ? lines[i + 1].split("<image3>").join(bodyTag) : NO_BODY_LINE);
    out.push(...cross("head"), ...cross("body"));
    const moreN = [];
    slots.forEach((s, k) => {
      if (s[0] === "expressions" || s[0] === "clothing" || (s[0] === "extra" && !labelled(s))) moreN.push(k + 1);
    });
    if (moreN.length) {
      const runs = [];
      for (const n of moreN) {
        const r = runs[runs.length - 1];
        if (r && r[r.length - 1] + 1 === n) r.push(n);
        else runs.push([n]);
      }
      const names = [];
      runs.forEach((r, k) => {
        if (k === runs.length - 1 && r[r.length - 1] === last) names.push(`${tag(r[0])} onward`);
        else for (const n of r) names.push(tag(n));
      });
      out.push(lines[i + 2].replace("<image4> onward", names.join(", ")));
    }
    out.push(...cross("expressions"));
    slots.forEach((s, k) => {
      if (labelled(s)) out.push(fill(fill(EXTRA_LINE, "{tag}", tag(k + 1)), "{label}", labelOf(s)));
    });
    const rest = lines.slice(i + 3).join("\n").split("<image3>").join(bodyTag);
    system = [...lines.slice(0, i), ...out].join("\n") + "\n" + rest;
  }
  return { parts, needWriter: true, prefix: PREFIX, system, extras };
};
