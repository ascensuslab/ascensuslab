// Wan 3.0 character replacement — the shared types (docs/WAN30_PORT.md "Types"; slice A owns
// this file, slices B and C import it). Pure and isomorphic, like everything in src/lib/wan/
// except analyze.ts / media.ts. The job shape is exactly what fill.compose() takes in Python.

export type WanGender = "woman" | "man";
export type WanPictureRole = "face" | "body" | "expressions" | "outfit";
export const WAN_SCALES = ["bust", "waist", "hips", "butt"] as const;
export type WanScale = (typeof WAN_SCALES)[number];
export type WanFigure = Record<WanScale, string>;           // a size name per scale (bodyWords keys)

/** A picture slot. The UI stores the R2 public URL (+ display name); the golden
 *  cases use plain booleans. compose() only needs truthiness; uploads() needs the url. */
export type WanPic = { url: string; name?: string } | string | boolean | null | undefined;
export const picUrl = (p: WanPic): string =>
  typeof p === "string" ? p : p && typeof p === "object" ? p.url : "";
export const hasPic = (p: WanPic): boolean => Boolean(p);

export type WanCharacter = {
  name?: string;                 // shown to Gemini as `Subject N: "<name>"`; "" → "Character N"
  gender: WanGender;
  face: WanPic;                  // required (checkJob)
  body?: WanPic;
  expressions?: WanPic;
  outfit?: WanPic;
  target?: string;               // Gemini's assignments[].target (or a user-given one)
  figure?: WanFigure;            // Gemini's body sizes — only women with a body picture
};

/** An extra reference picture ("prop", 2026-09-25d): any picture Wan should keep exactly as
 *  pictured — a car, a handbag, a place — with the user's short label ("the red Porsche"). It
 *  becomes `@ImageN — <label>: …` in the prompt, after the background; Gemini sees it with its
 *  label and token and may cite that token in its notes and changes. */
export type WanProp = { url: string; name?: string; label: string };

/** The whole job = the shape fill.compose() took in Python (golden/cases.json), plus `props`
 *  (2026-09-25d: the repo's own addition — the Python never had it). */
export type WanJob = {
  clip?: WanPic;                 // @Video1 (a URL in the app; absent in golden cases)
  characters: WanCharacter[];    // 1..3
  background?: WanPic;
  props?: WanProp[];             // 0..MAX_PROPS labelled references, uploaded after the background
  goal?: string;                // the user's "Notes for Gemini" (only the analysis reads it)
  user?: string;                 // the extra instruction — normalizeUser() applied at compose
  keep?: string[];               // Gemini: who stays
  notes?: string[];              // Gemini: clip facts (max 6 reach the prompt)
  changes?: string[];            // Gemini: requested changes (max 8)
  description?: string;          // Gemini: what happens (max 3 sentences, only when describe)
  describe?: boolean;
};

/** One upload in @ order. A prop (role "prop", char null) also carries its `label` and its
 *  `index` in job.props; no other role has either. */
export type WanUpload = {
  token: string;
  role: "video" | WanPictureRole | "background" | "prop";
  char: number | null;
  url: string;
  label?: string;
  index?: number;
};
export type ComposeResult = { uploads: WanUpload[]; prompt: string };   // prompt ends with "\n"

export type WanResolution = "480p" | "720p" | "1080p";
export type WanRatio = "adaptive" | "9:16" | "16:9" | "1:1" | "4:3" | "3:4";
/** `audio` (2026-09-26): false = a silent video; absent / true = the clip's sound (the default). */
export type WanSettingsInput = { resolution?: WanResolution; duration?: number | "auto"; ratio?: WanRatio; audio?: boolean; seed?: number | null };
export type WanSettings = { resolution: WanResolution; duration: number; ratio: WanRatio; audio: boolean; enable_thinking: false; seed?: number };

export type WanPerson = { id: string; description: string; on_screen: string };
export type WanAssignment = { label: string; person: string; target: string };
export type WanAnalysis = { people: WanPerson[]; assignments: WanAssignment[]; keep: string[]; notes: string[]; changes: string[]; description: string; problems: string[] };
export type WanBody = { label: string } & WanFigure;
export type WanAnalyzeResult = { model: string; usd: number; analysis: WanAnalysis; bodies: WanBody[]; checks: string[] };

export class WanJobError extends Error {}   // "a job Wan cannot take as it stands" — message = what to change
