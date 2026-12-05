// RV1b (2026-12-05, docs/VOICE.md "The orbs"): which colour family each agency voice's orb wears — one family per voice,
// never twice (the Orb Kit's rule; silver is the recording orb's and never a voice's).
// Where it comes from: the CRM keeps the assignment (crm/voices/orb-families.json behind GET /api/voices/orb-families),
// but that route needs a CRM session — Lab can't read it server-to-server. So Lab assigns the families itself with the
// kit's own `assignFamilies` over EVERY agency voice id (the whole listing, sorted): deterministic (same listing → same
// colours on every page and visit) and distinct up to 32 voices. A voice may wear another colour than in the CRM, and a
// voice added to the agency's listing can move the colours of the voices sorted after it.
import VoiceOrbKit from "./orb/voice-orb";

let last: { key: string; map: Record<string, string> } | null = null;

/** voice id → family id, for the whole listing (memoized on the listing's ids). */
export function orbFamiliesOf(voiceIds: readonly string[]): Record<string, string> {
  const ids = [...new Set(voiceIds.filter(Boolean))].sort();
  const key = ids.join("|");
  if (last?.key === key) return last.map;
  const map = VoiceOrbKit.assignFamilies(ids);
  last = { key, map };
  return map;
}
