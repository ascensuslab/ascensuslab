// Small helpers shared by the Characters pages (Characters, CharacterPage, CharacterSettings).

export const GENDERS = [
  { value: "woman", label: "Woman" },
  { value: "man", label: "Man" },
] as const;

/** The characters routes answer "run supabase/phase-ab-characters.sql" (500) while the tables
 *  are missing — the pages then say so instead of failing. */
export const isMigrationError = (message: string) => message.startsWith("run supabase/");

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A picture's natural size from its (object) URL; null when it can't be read. One helper (LB2): src/lib/imageSize.ts. */
export { imageSize } from "@/lib/imageSize";
