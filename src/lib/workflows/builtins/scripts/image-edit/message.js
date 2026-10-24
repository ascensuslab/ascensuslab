// Image · Edit — script step `message` ("Build the writer message"), AR2 (2026-10-24): the pictures that go, in the
// order the model gets them — the photo, her face, body, expression sheet, solo sheet, full sheet (each only when it
// goes: a role the run left out — `refAssets.<role>: null`; the face too, unlike Qwen), the clothing, the extras — and
// the prompt writer's request for THIS model: the instruction sheet (`sheet`, src/lib/imageEdit/sheet.ts EDIT_SHEET, as
// a literal field) with one line per picture (`lines`), each picture named as the model's prompt names it (`naming`:
// "the first picture" … for a plain list, <IMAGE_0> … for Grok — its schema's own citations); the user message = each
// picture after its name, then "Pictures, in order: …" and the notes. `models` = the three models' facts (the list
// field, the most pictures it takes, how it names them — src/lib/imageEdit/models.ts EDIT_MODEL_FACTS). Outputs the
// picture list under the model's own field (`images`, or `image_urls` for Grok — the other one null, so the model
// step leaves it out) and `roles` (each picture's role, in order — what Open in the Studio maps back). A hand-written
// prompt skips the writer (`needWriter` false). Bundled into ../../scripts.generated.ts by `npm run workflows:scripts`.
export default (inputs) => {
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const given = (x) => x !== null && x !== undefined && x !== "";
  const TASK_MAX = 2000; // the notes, capped (the Image built-in's)
  const models = isObj(inputs.models) ? inputs.models : {};
  const m = typeof inputs.model === "string" ? models[inputs.model] : undefined;
  if (!isObj(m)) throw new Error(`No image model "${String(inputs.model)}" here — one of: ${Object.keys(models).join(", ")}.`);
  // AR2: every role is a choice for these models, the face too — a role the run named as null does not go
  const left = isObj(inputs.refAssets) ? inputs.refAssets : {};
  const out = (role, x) => (left[role] === null ? null : x);
  const slots = [];
  for (const [role, x] of [
    ["photo", inputs.photo], ["face", out("face", inputs.face)], ["body", out("body", inputs.body)], ["expressions", out("expressions", inputs.expressions)],
    ["solo", inputs.solo], ["full", inputs.full], ["clothing", inputs.outfit], ["extra", inputs.extras],
  ]) {
    if (Array.isArray(x)) {
      for (const y of x) if (given(y)) slots.push([role, y]);
    } else if (given(x)) slots.push([role, x]);
  }
  if (!slots.length || slots[0][0] !== "photo") throw new Error("Pick a photo first: it is the picture the model edits.");
  const images = slots.map((s) => s[1]);
  if (!images.every((u) => typeof u === "string")) throw new Error("Every picture is a URL.");
  if (images.length > m.max) throw new Error(`${m.label} takes ${m.max} pictures in all, the photo included: leave ${images.length - m.max} out.`);
  const roles = slots.map((s) => s[0]);
  const list = { images: m.list === "images" ? images : null, image_urls: m.list === "image_urls" ? images : null, roles, count: images.length };
  if (typeof inputs.override === "string" && inputs.override.trim()) return { ...list, parts: null, needWriter: false, system: null };
  const task = inputs.task === undefined || inputs.task === null ? "" : inputs.task;
  if (typeof task !== "string") throw new Error("task must be text.");
  if (task.length > TASK_MAX) throw new Error(`The notes are longer than ${TASK_MAX} characters.`);

  // the names the prompt gives the pictures (src/lib/imageEdit/sheet.ts editPictureName, step for step)
  const N = isObj(inputs.naming) ? inputs.naming : {};
  const ordinals = Array.isArray(N.ordinals) ? N.ordinals : [];
  const nameOf = (i) => (m.naming === "grok" ? String(N.grok).split("{i}").join(String(i)) : String(N.ordinal).split("{n}").join(ordinals[i] || `#${i + 1}`));
  const names = images.map((_, i) => nameOf(i));
  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const joined = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
  // the user message: each picture after its name, then the order and the notes
  const parts = [];
  images.forEach((url, i) => {
    parts.push({ text: capital(names[i]) });
    parts.push({ file: url, kind: "image" });
  });
  parts.push({ text: `${String(N.order).split("{names}").join(names.join(", "))}\n\n${task}` });
  // the sheet for these pictures
  if (typeof inputs.sheet !== "string" || !inputs.sheet) throw new Error("The step needs `sheet`: the writer's instruction sheet.");
  const lines = isObj(inputs.lines) ? inputs.lines : {};
  const first = isObj(inputs.first) ? inputs.first : {};
  const rule = isObj(N.rule) ? N.rule : {};
  const pictureLines = roles.map((r, i) => String(lines[r] || "- {name}").split("{name}").join(capital(names[i])));
  const person = roles.flatMap((r, i) => (r === "face" || r === "body" || r === "expressions" || r === "solo" || r === "full" ? [names[i]] : []));
  const firstRule = person.length ? String(first.swap).split("{refs}").join(joined(person)) : String(first.notes);
  // split / join, never replace(): a text with "$" in it stays as it is
  const fill = (text, key, value) => text.split(key).join(value);
  let system = fill(inputs.sheet, "{model}", m.label);
  system = fill(system, "{pictures}", pictureLines.join("\n"));
  system = fill(system, "{first}", firstRule);
  system = fill(system, "{photo}", names[0]);
  system = fill(system, "{naming}", String(rule[m.naming] || ""));
  return { ...list, parts, needWriter: true, system };
};
