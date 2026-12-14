// CA2 (2026-12-14) — From Content Tracker, the browser's call (POST /api/characters/ct-photos). The rules: photos.ts.

import { characterWrite } from "@/lib/characters";
import { CT_PHOTOS_ADD_MAX, CT_PHOTO_UNREAD, type CtPhotoAdded } from "@/lib/ctExport/photos";

/** Content Tracker photos → her candid photos, CT_PHOTOS_ADD_MAX a call, one call after the other → a promise per photo:
 *  null = added, else why not in words (it never rejects) */
export function addCtPhotos(characterId: string, ids: readonly string[]): Map<string, Promise<string | null>> {
  const out = new Map<string, Promise<string | null>>();
  let before: Promise<unknown> = Promise.resolve();
  for (let i = 0; i < ids.length; i += CT_PHOTOS_ADD_MAX) {
    const part = ids.slice(i, i + CT_PHOTOS_ADD_MAX);
    const answer = before
      .then(() => characterWrite<{ results: CtPhotoAdded[] }>("POST", "/api/characters/ct-photos", { character_id: characterId, ids: part }))
      .then(
        (r) => new Map(r.results.map((x) => [x.id, x.ok ? null : x.error])),
        (e: unknown) => (e instanceof Error ? e.message : String(e)),
      );
    before = answer;
    for (const id of part) out.set(id, answer.then((a) => (typeof a === "string" ? a : a.has(id) ? (a.get(id) ?? null) : CT_PHOTO_UNREAD)));
  }
  return out;
}
