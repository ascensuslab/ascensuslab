// The prompt's @ tags as each model reads them (HFD6, 2026-12-13, the owner: "Why are we using Chinese letters … we
// just use the English word … in the app we have @ and then we reference it … videos and images are different
// references … you can have audio references as well"). The app writes every reference as @Image1 / @Video1 / @Audio1,
// numbered per kind in the order sent, as the tiles show them. A model whose own docs name its inputs with other words
// gets those words only on the wire (lib/models/run.ts step 8): the app keeps and shows its @ tags everywhere
// (params.run.inputs and params.run.sent keep them; Reuse and the Used panel read them back as typed).
// HappyWan Reference-to-video (its Atlas schema's prompt field): "图1"… for reference_images, "视频1"… for
// reference_videos, "音频1"… for reference_audios. MP1 (2026-12-14): HappyWan Prime Reference-to-video's schema names
// them the same way (Motion control's Model pick sends it the same prompt).

type Words = { image: string; video: string; audio: string };

const WORDS: Readonly<Record<string, Words>> = {
  "alibaba/happywan/reference-to-video": { image: "图", video: "视频", audio: "音频" },
  "alibaba/happywan-prime/reference-to-video": { image: "图", video: "视频", audio: "音频" },
};

/** @Image1 · @image 1 · @Video2 · @Audio1 … (any case, an optional space before the number) */
const TAG = /@(image|video|audio) ?(\d+)/gi;

/** the prompt in the model's own words for its references; unchanged for a model that reads the app's tags. Pure. */
export function wirePromptText(modelId: string, prompt: string): string {
  const w = WORDS[modelId];
  if (!w) return prompt;
  return prompt.replace(TAG, (_m, kind: string, n: string) => `${w[kind.toLowerCase() as keyof Words]}${n}`);
}

/** the body as the model gets it: its prompt's @ tags in the model's words. Pure; the same object when nothing changes. */
export function wirePrompt<T extends Record<string, unknown>>(modelId: string, body: T): T {
  if (typeof body.prompt !== "string") return body;
  const prompt = wirePromptText(modelId, body.prompt);
  return prompt === body.prompt ? body : { ...body, prompt };
}
