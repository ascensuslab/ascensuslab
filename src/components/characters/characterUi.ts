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

/** A picture's natural size from its (object) URL; null when it can't be read. */
export function imageSize(src: string): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve(img.naturalWidth > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : null);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
