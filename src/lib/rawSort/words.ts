// RS1 (2026-12-08, Adam) · Raw sort's reader: the prompt and its JSON schema, VERBATIM from the brief. Changing a word
// here changes what the reader decides. Pure and client-safe (no imports).
//   SORT  one picture → { why, person_visible, clothes_shown } — a product picture (clothes alone, no person) is filed in
//         Clean instead of Raw (src/lib/rawSort/decide.ts isProductAnswer).

export const SORT_SYSTEM = `You look at one picture from a clothing library.
why: one short sentence on what the picture shows.
person_visible: true when ANY part of a real person is visible: a face, hair, skin, hands, arms, legs or feet, a body in a mirror, even partly, cropped or blurred. false when the clothes are shown alone: a product photo, a flat-lay, a ghost-mannequin image, items on a plain background, clothes on a hanger or a mannequin.
clothes_shown: true when garments are visible.`;

/** the user message's text part, before the picture */
export const SORT_PHOTO_LABEL = "The picture:";

/** SORT's answer, the fields in the order the prompt fills them (strict json_schema `sort`) */
export const SORT_FORMAT = {
  type: "json_schema",
  json_schema: {
    name: "sort",
    strict: true,
    schema: {
      type: "object",
      properties: { why: { type: "string" }, person_visible: { type: "boolean" }, clothes_shown: { type: "boolean" } },
      required: ["why", "person_visible", "clothes_shown"],
      additionalProperties: false,
    },
  },
};
