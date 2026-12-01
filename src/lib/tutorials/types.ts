// Tutorials (TU1, 2026-11-30 — Bartolic: "in tutorials tab for now just showcase the full aria video pipeline with full
// example exact input/outputs prompts and references and every step and every model every parameter"). A tutorial is
// plain data: one real run, step by step, with what went in, what was sent and what came out, word for word and file for
// file (the originals on our storage). The page (src/components/tutorials/TutorialsPage.tsx) only shows it; nothing on it
// runs or spends.

/** a picture or a video on our storage, as the step used it (the original, never a re-encode) */
export type TutMedia = {
  kind: "image" | "video";
  url: string;
  /** what it is in the step: "Image 1 · Depth map", "@Video1 · the clip" */
  label: string;
  /** pixel size, and for a video its length and frame rate (ffprobe of the original) */
  w?: number;
  h?: number;
  seconds?: number;
  fps?: number;
  /** a cut-out on a transparent background: shown on the checkerboard */
  checker?: boolean;
};

/** a text the step was given or gave back (Neon's answer, a script's output) */
export type TutText = { kind: "text"; label: string; text: string; json?: boolean };

export type TutItem = TutMedia | TutText;

/** one setting as it was sent ("size" · "1152*2048") */
export type TutSetting = { name: string; value: string; note?: string };

export type TutStep = {
  key: string;
  title: string;
  /** the model as the app names it, and its id at the provider; null = ffmpeg or a script on the worker */
  model: { name: string; id: string; provider: "Atlas" | "OpenRouter" } | null;
  /** what does it when it is not a model ("ffmpeg on the worker", "the recipe's code") */
  tool?: string;
  /** one line: why the step is there */
  why: string;
  inputs: TutItem[];
  /** the exact prompt sent (all of it, word for word); absent = the step takes none */
  prompt?: string;
  settings: TutSetting[];
  outputs: TutItem[];
  /** where a person does this step by hand in the app */
  byHand: string;
  /** what to check before going on (a person's eye) */
  check?: string;
  /** what the step cost, USD (absent = free) */
  usd?: number;
  /** how long it took, seconds */
  took?: number;
  /** a note on this run (a step the recipe now leaves out, a take not used) */
  note?: string;
};

export type Tutorial = {
  id: string;
  name: string;
  /** the example: the reel, its account, the run and the day */
  example: { reel: string; handle: string; run: string; date: string };
  /** the source reel and the final video, side by side at the top */
  source: TutMedia;
  result: TutMedia;
  /** her reference pictures (the character's), in the order the steps use them */
  refs: TutMedia[];
  steps: TutStep[];
  /** the whole run: USD and minutes */
  total: { usd: number; minutes: number };
};
