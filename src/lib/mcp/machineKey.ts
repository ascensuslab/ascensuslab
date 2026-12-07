// Machine keys — pure (no server import): the Claude connector box (a client component) reads them too.
/** A machine key (e.g. "Machine: Raw outfits intake (VPS)"): made for one server pipeline (the agency's raw-outfit intake,
 *  /api/agency/raw-outfits). The MCP refuses it, and the Claude connector box (Settings) leaves it out of its "current
 *  URL" / "older URLs" and lists it on its own line, so a "New token" or "Revoke them" never cuts a pipeline off. */
export const MACHINE_TOKEN_PREFIX = "Machine: ";
export const isMachineTokenName = (name: string | null | undefined): boolean =>
  typeof name === "string" && name.startsWith(MACHINE_TOKEN_PREFIX);
