// Types of the vendored Orb Kit (voice-orb.js, RV1b). The kit's README is the reference; only what Lab uses is typed.

export type OrbFamily = {
  id: string;
  name: string;
  dark: string;
  mid: string;
  light: string;
  ramp: readonly string[];
  accents: readonly string[];
};

export type OrbOptions = {
  /** a family id ("violet"…, "record" = silver, recording only) */
  family?: string | null;
  /** a voice id: the arrangement and a slight shade of its own; alone, it also picks the family */
  seed?: string | null;
  /** px, or "fill" (100 % of the element's width) */
  size?: number | "fill";
  /** speech-like motion (a synthetic level unless setLevel feeds the real one) */
  playing?: boolean;
  /** 0–1, the real audio level */
  level?: number | null;
  /** livelier, without the speech rhythm (e.g. a line being made) */
  active?: boolean;
  /** adds the kit's round play / pause button on the orb */
  onPlay?: (orb: OrbHandle) => void;
  /** the accessible name (the voice's name) */
  label?: string;
};

export type OrbHandle = {
  readonly element: HTMLDivElement;
  readonly family: OrbFamily;
  readonly playing: boolean;
  readonly engine: "webgl" | "css";
  setPlaying(on: boolean): OrbHandle;
  setLevel(level: number | null): OrbHandle;
  setActive(on: boolean): OrbHandle;
  setFamily(family: string | null): OrbHandle;
  setSeed(seed: string | null): OrbHandle;
  setSize(size: number | "fill"): OrbHandle;
  setLabel(label: string): OrbHandle;
  destroy(): void;
};

declare const VoiceOrb: {
  readonly version: string;
  create(element: HTMLElement, options?: OrbOptions): OrbHandle;
  readonly families: readonly OrbFamily[];
  readonly record: OrbFamily;
  family(id: string): OrbFamily | undefined;
  familyFor(seed: string): OrbFamily;
  /** one family per id, never twice (up to 32); ids already in `existing` keep theirs; same input → same result */
  assignFamilies(ids: readonly string[], existing?: Record<string, string>): Record<string, string>;
};

export default VoiceOrb;
