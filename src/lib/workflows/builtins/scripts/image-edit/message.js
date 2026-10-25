// Image · Edit — script step `message` ("Build the writer message"), AR2 (2026-10-24): the pictures that go, in the
// order the model gets them — the photo, the Face, Body and Expressions slots (each only when it goes: a slot the run
// left out — `refAssets.<slot>: null`; the face too, unlike Qwen), the clothing, her extras, the extras — and
// the prompt writer's request for THIS model: the instruction sheet (`sheet`, src/lib/imageEdit/sheet.ts EDIT_SHEET, as
// a literal field) with one line per picture (`lines`), each picture named as the model's prompt names it (`naming`:
// "the first picture" … for a plain list, <IMAGE_0> … for Grok — its schema's own citations); the user message = each
// picture after its name, then "Pictures, in order: …" and the notes. `models` = the three models' facts (the list
// field, the most pictures it takes, how it names them — src/lib/imageEdit/models.ts EDIT_MODEL_FACTS). Outputs the
// picture list under the model's own field (`images`, or `image_urls` for Grok — the other one null, so the model
// step leaves it out) and `roles` (each picture's role, in order — what Open in the Studio maps back). A hand-written
// prompt skips the writer (`needWriter` false). EX1 (2026-10-25): a slot is a POSITION — `kinds` (the character step's)
// says what each slot's picture is when it is one of hers, and a slot holding another kind gets the suffix on its line
// (`cross`: " — here her "Full sheet"; use the face on it."); her extras (`herExtras`: [{ url, label }]) go after the
// clothing, each with its labelled line (`lines.extraLabelled`), before the run's own `extras`. AR1's solo / full are
// gone. Bundled into ../../scripts.generated.ts by `npm run workflows:scripts`.
export default (inputs) => {
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const given = (x) => x !== null && x !== undefined && x !== "";
  const TASK_MAX = 2000; // the notes, capped (the Image built-in's)
  const models = isObj(inputs.models) ? inputs.models : {};
  const m = typeof inputs.model === "string" ? models[inputs.model] : undefined;
  if (!isObj(m)) throw new Error(`No image model "${String(inputs.model)}" here — one of: ${Object.keys(models).join(", ")}.`);
  // AR2: every slot is a choice for these models, the face too — a slot the run named as null does not go
  const left = isObj(inputs.refAssets) ? inputs.refAssets : {};
  const out = (role, x) => (left[role] === null ? null : x);
  // EX1: what each slot's picture is (one of hers), and her extras with their labels; each slot [role, url, kind, label]
  const kinds = isObj(inputs.kinds) ? inputs.kinds : {};
  const kindOf = (slot) => (isObj(kinds[slot]) && typeof kinds[slot].kind === "string" ? kinds[slot] : null);
  const her = (Array.isArray(inputs.herExtras) ? inputs.herExtras : []).filter((x) => isObj(x) && typeof x.url === "string" && x.url);
  const slots = [];
  for (const [role, x] of [
    ["photo", inputs.photo], ["face", out("face", inputs.face)], ["body", out("body", inputs.body)], ["expressions", out("expressions", inputs.expressions)],
    ["clothing", inputs.outfit],
  ]) {
    if (!given(x)) continue;
    const k = role === "face" || role === "body" || role === "expressions" ? kindOf(role) : null;
    slots.push([role, x, k ? k.kind : null, k && typeof k.label === "string" ? k.label : null]);
  }
  for (const x of her) slots.push(["extra", x.url, "extra", typeof x.label === "string" ? x.label : null]);
  for (const y of Array.isArray(inputs.extras) ? inputs.extras : []) if (given(y)) slots.push(["extra", y, null, null]);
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
  const cross = isObj(inputs.cross) ? inputs.cross : {};
  const what = isObj(cross.what) ? cross.what : {};
  // split / join, never replace(): a text with "$" in it stays as it is
  const fill = (text, key, value) => text.split(key).join(value);
  const labelOf = (s) => (typeof s[3] === "string" ? s[3].trim() : "");
  const pictureLines = slots.map((s, i) => {
    const r = s[0];
    // EX1: an extra of hers — its labelled line
    if (r === "extra" && labelOf(s) && typeof lines.extraLabelled === "string") return fill(fill(lines.extraLabelled, "{name}", capital(names[i])), "{label}", labelOf(s));
    let line = fill(String(lines[r] || "- {name}"), "{name}", capital(names[i]));
    // EX1: kind ≠ slot — the suffix on the slot's own line
    if ((r === "face" || r === "body" || r === "expressions") && s[2] && s[2] !== r && typeof cross[r] === "string" && typeof what[s[2]] === "string") {
      line += fill(cross[r], "{what}", s[2] === "extra" ? fill(what.extra, "{label}", labelOf(s) || "extra") : what[s[2]]);
    }
    return line;
  });
  const person = roles.flatMap((r, i) => (r === "face" || r === "body" || r === "expressions" ? [names[i]] : []));
  const firstRule = person.length ? String(first.swap).split("{refs}").join(joined(person)) : String(first.notes);
  let system = fill(inputs.sheet, "{model}", m.label);
  system = fill(system, "{pictures}", pictureLines.join("\n"));
  system = fill(system, "{first}", firstRule);
  system = fill(system, "{photo}", names[0]);
  system = fill(system, "{naming}", String(rule[m.naming] || ""));
  return { ...list, parts, needWriter: true, system };
};
