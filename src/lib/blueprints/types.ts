// A blueprint = a saved recipe of steps for one kind of content (docs/BLUEPRINTS.md). It is plain data: each step
// names a model, the pictures that go in (in order: image 1, image 2, …), the prompt and the model's other settings.
// The page pre-fills a step from it; everything stays editable there. Adding a blueprint = one file in this folder
// and one line in index.ts. Nothing here runs anything.

/** What goes into a step, before it is resolved to a file (model.ts resolveRef):
 *  - "frame"            the frame picked from the reel
 *  - "reel"             the reel itself (a video; video steps only)
 *  - "outfit"           the outfit picked from the Library
 *  - "latest"           the result chosen in the nearest earlier step that has one (her picture so far)
 *  - "step:<key>"       the result chosen in that step
 *  - "slot:<n>"         her reference picture in slot n (lib/characterSlots.ts: 1 = face front, 8 = body front, …)
 *  - "template:<key>"   her reference template (characterSlots SLOT_TEMPLATES: face-front, faces, bodies)
 *  - "label:<name>"     her extra picture with that label (Characters › her page; case and spaces ignored)
 *  - "url:<address>"    a picture the user added by hand (an upload, one of her other pictures, an earlier result)
 *  - "<a>|<b>"          the first of these she has (e.g. "label:Face shot|slot:1": that picture, else her face front) */
export type PictureRef = string;

export type BlueprintStep = {
  /** stable key ("swap"), used by "step:<key>" */
  key: string;
  /** the tab's name */
  label: string;
  /** one line under the step's title: what it is for */
  hint: string;
  kind: "image" | "video";
  /** the default model (a catalog id) */
  model: string;
  /** the pictures pre-selected, in order */
  pictures: PictureRef[];
  /** the prompt as it is pre-filled (for the blueprint's own character, word for word) */
  prompt: string;
  /** the prompt for any other character: her hair and tattoos from her own lines (look.ts: {{hair:…}}, {{tattoos:A||B}});
   *  absent = `prompt` for everyone */
  promptAny?: string;
  /** the model's other inputs, by its field names; a field the chosen model lacks is not sent. Video `duration`
   *  "reel" = the reel's length (2–15 s). */
  settings: Record<string, string | number | boolean>;
  /** a step that can be skipped (the next step then takes the earlier result) */
  optional?: boolean;
  /** the step asks for an outfit from the Library */
  outfit?: boolean;
};

export type Blueprint = {
  id: string;
  name: string;
  /** one line: what it makes */
  description: string;
  /** the character it was made with (a name prefix, e.g. "Anna"): she gets each step's `prompt`, anyone else its
   *  `promptAny` */
  own?: string;
  steps: BlueprintStep[];
};
