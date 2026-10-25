// The prompt writer's instruction sheet for the Image mode's edit models (slice AR2, 2026-10-24 — the brief: "the same
// writer with a model-specific instruction sheet: no <imageN> token convention for models that take a plain list").
// PURE, client-safe. The texts only — the system workflow builtin:image-edit hands them to its `message` script as
// literal fields (builtins/imageEdit.ts; builtins.ts pins each to this file), which fills them for the pictures that go
// (builtins/scripts/image-edit/message.js). FOR REVIEW: every sentence here is new wording (AR2 NOTES.md).
//   - Nano Banana 2 and GPT Image 2 take a plain list of pictures: the sheet and the prompt name them in words — "the
//     first picture", "the second picture" — never a number tag;
//   - Grok Imagine Image 2.0's schema documents its own citations, <IMAGE_0>, <IMAGE_1> … (0-based): those, exactly.
// {model} = the model's name · {pictures} = one line per picture that goes (EDIT_LINES, in order) · {photo} = the
// photo's name · {first} = the first rule (EDIT_FIRST: with a picture of her / without one) · {naming} = how to name them
// (EDIT_NAMING.rule).
// EX1 (2026-10-25 — opus5-changes/2026-10-25-extras/BRIEFS.md): the Face / Body / Expressions slots are POSITIONS (any
// picture of hers in any of them); AR1's solo / full lines are gone (her sheets are extras now). An extra of hers gets
// its labelled line (EDIT_LINES.extraLabelled — the Qwen sheet's words); a slot holding a picture of another kind gets
// the suffix on its own line (EDIT_CROSS: " — here her "Full sheet"; use the face on it.").

export const EDIT_SHEET = `You write the prompt for {model}, an image-editing model. It receives the pictures below, in this order, together with your prompt, and nothing else. It edits the photo: the person in it becomes the incoming person shown in the references, and everything else stays as it is.

The pictures:
{pictures}

Write one paragraph of 80 to 160 words in plain, direct sentences:
- {first}
- Keep from {photo}: its framing and crop, the camera angle and distance, her pose and hands, the background, the light and the colours.
- Take from the references, naming the picture each one comes from: her face, hair, eye colour, skin tone and body shape.
- Say what she wears: the clothing reference when there is one, else the clothes in {photo}.
- Follow the notes after the pictures; where they differ from these rules, the notes win.
Name the pictures only as {naming}. Write no list, no heading and no quotation marks: only the prompt.`;

/** the sheet's first rule: with a picture of the incoming person ({refs} = their names), or without one */
export const EDIT_FIRST = {
  swap: "Say first what to do: replace the person in {photo} with the incoming person shown in {refs}.",
  notes: "Say first what to change in {photo}, as the notes ask: there is no picture of the incoming person.",
} as const;

/** one line per picture that goes, by its role ({name} = how the prompt names it) */
export const EDIT_LINES = {
  photo: "- {name}: the PHOTO to edit. Its framing, camera, pose, scene and light stay.",
  face: "- {name}: her FACE, the incoming person's face and hair.",
  body: "- {name}: her BODY, the incoming person's body shape and skin.",
  expressions: "- {name}: her EXPRESSIONS, a sheet of her face in several expressions. It shows who she is, not a pose.",
  clothing: "- {name}: the CLOTHING she wears.",
  extra: "- {name}: an EXTRA reference, used for what it shows (the notes say what).",
  /** EX1: an extra of hers ({label} = its label) */
  extraLabelled: "- {name}: an EXTRA reference, \"{label}\" — used for what it shows (the notes say what).",
} as const;
export type EditRole = Exclude<keyof typeof EDIT_LINES, "extraLabelled">;
/** the person pictures (the first rule's {refs}) — the three slots */
export const EDIT_PERSON_ROLES: readonly EditRole[] = ["face", "body", "expressions"];
/** EX1: kind ≠ slot — the suffix on a slot's line when its picture is of another kind ({what} = EDIT_CROSS.what) */
export const EDIT_CROSS = {
  face: " — here {what}; use the face on it.",
  body: " — here {what}; use the body on it.",
  expressions: " — here {what}; use the expressions on it.",
  what: { face: "her face picture", body: "her body picture", expressions: "her expression sheet", extra: "her \"{label}\"" },
} as const;

/** how the pictures are named: in words (index 0 = "the first picture"), or by the schema's tokens (<IMAGE_0>) */
export const EDIT_NAMING = {
  ordinals: ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth"],
  ordinal: "the {n} picture",
  grok: "<IMAGE_{i}>",
  rule: {
    ordinal: "\"the first picture\", \"the second picture\" and so on, never by a number, a tag or a file name",
    grok: "<IMAGE_0>, <IMAGE_1> and so on, exactly as above (<IMAGE_0> is the first picture)",
  },
  /** the user message's last part: the names in order, then the notes */
  order: "Pictures, in order: {names}.",
} as const;

/** how the prompt names picture i (0-based) — the same rule the message script runs */
export function editPictureName(naming: "ordinal" | "grok", i: number): string {
  return naming === "grok" ? EDIT_NAMING.grok.replace("{i}", String(i)) : EDIT_NAMING.ordinal.replace("{n}", EDIT_NAMING.ordinals[i] ?? `#${i + 1}`);
}
