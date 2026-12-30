// Machine keys — pure (no server import): the Claude connector box (a client component) reads them too.
/** A machine key (e.g. "Machine: Raw outfits intake (VPS)"): made for one server pipeline (the agency's raw-outfit intake,
 *  /api/agency/raw-outfits). The MCP refuses it, and the Claude connector box (Settings) leaves it out of its "current
 *  URL" / "older URLs" and lists it on its own line, so a "New token" or "Revoke them" never cuts a pipeline off. */
export const MACHINE_TOKEN_PREFIX = "Machine: ";
/** The ONE key that reads the characters' costs (GET /api/agency/character-costs — CC1): the route takes this exact name and
 *  no other token; the MCP refuses it (a machine key) and so does the raw-outfit intake (isCostsTokenName). */
export const COSTS_TOKEN_NAME = `${MACHINE_TOKEN_PREFIX}Character costs (CRM)`;
export const isCostsTokenName = (name: string | null | undefined): boolean => name === COSTS_TOKEN_NAME;
/** The ONE key that reads how many reels to remake each character has in Saved (GET /api/agency/saved-reels — SR1): the same
 *  rule, its own exact name — the costs' key never opens it, nor this one the costs. */
export const SAVED_TOKEN_NAME = `${MACHINE_TOKEN_PREFIX}Saved reels (CRM)`;
export const isSavedTokenName = (name: string | null | undefined): boolean => name === SAVED_TOKEN_NAME;
/** The ONE key that brings a model's spoken reel into her Saved folder, and takes it back (POST /api/agency/spoken-reels —
 *  SP1): the same rule, its own exact name — no other key opens it, and it opens nothing else. */
export const SPOKEN_TOKEN_NAME = `${MACHINE_TOKEN_PREFIX}Spoken reels (Content Tracker)`;
export const isSpokenTokenName = (name: string | null | undefined): boolean => name === SPOKEN_TOKEN_NAME;
export const isMachineTokenName = (name: string | null | undefined): boolean =>
  typeof name === "string" && name.startsWith(MACHINE_TOKEN_PREFIX);
