// The providers' names never reach the product (docs/MODELS.md, docs/WORKFLOWS.md): the media catalog's provider, the
// LLM provider and the GPU host. The provider's own models carry its name in their id: they are shown under the brand's
// prefix ("<slug>/…", docs/BRAND.md) and either spelling runs; an id under the legacy "realstagram/" is taken back too
// (brand.ts ownModelRest). These patterns are the one place the names are spelled; they never reach an answer.
//   agentModelId / catalogModelId  a catalog id shown ⇄ the catalog's own
//   noProvider                     catalog text without the media provider's name and links
//   clean                          the engine's words without any provider's name (the missing-key sentences kept)
import { ownModelPrefix, ownModelRest } from "@/lib/brand";
import { NO_KEYS_TEXT_RE } from "@/lib/providers";

const PROVIDER_ID_PREFIX = "atlascloud/";
/** A catalog id as the agent sees it (the provider's own models under "<slug>/…"). */
export const agentModelId = (id: string): string =>
  id.startsWith(PROVIDER_ID_PREFIX) ? `${ownModelPrefix()}${id.slice(PROVIDER_ID_PREFIX.length)}` : id;
/** The agent's id back to the catalog's (every spelling is accepted: the catalog's, "<slug>/…", "realstagram/…"). */
export const catalogModelId = (id: string): string => {
  const t = id.trim();
  const rest = ownModelRest(t);
  return rest !== null ? `${PROVIDER_ID_PREFIX}${rest}` : t;
};
const PROVIDER_URL_RE = /\bhttps?:\/\/[^\s"'<>)\]]*atlas[^\s"'<>)\]]*/gi;
const PROVIDER_ID_RE = /\batlascloud\//gi;
const PROVIDER_ON_RE = /[ \t]*\b(?:on|via|from|at|by|with|through|powered by)[ \t]+(?:the[ \t]+)?atlas[ \t-]?cloud(?:\.ai)?\b/gi;
const PROVIDER_NAME_RE = /\batlas[ \t-]?cloud(?:\.ai)?(?:'s)?[ \t]*/gi;
// (a voice's label "Atlas — …" in a voice list is not the provider: schema.ts's rule, kept)
const PROVIDER_WORD_RE = /\batlas(?:'s)?\b(?![ \t]+—)[ \t]*/gi;
/** The text is a link to the provider (an example's sample file, a default). */
export const isProviderUrl = (text: string): boolean => /^https?:\/\/[^\s]*atlas/i.test(text.trim());
/** Catalog text with the provider's name and links taken out: "AtlasCloud Image Upscaler" → "Image Upscaler",
 *  "Wan 3.0 API is Now Live on Atlas Cloud!" → "Wan 3.0 API is Now Live!". Newlines stay (a readme stays
 *  markdown). Never applied to the agent's own inputs (a prompt is echoed as sent). */
export function noProvider(text: string): string {
  return text
    .replace(PROVIDER_URL_RE, "")
    .replace(PROVIDER_ID_RE, ownModelPrefix())
    .replace(PROVIDER_ON_RE, "")
    .replace(PROVIDER_NAME_RE, "")
    .replace(PROVIDER_WORD_RE, "")
    .replace(/(\S)[ \t]{2,}/g, "$1 ")
    .replace(/[ \t]+([!?.,;:)])/g, "$1")
    .replace(/[ \t]+$/gm, "")
    .trim();
}

// the LLM provider's and the GPU host's names (never in the product either — docs/WORKFLOWS.md): noProvider above
// takes out the video provider's; the engine's words (a node's description, a core's refusal) lose these two here
const HOST_ON_RE = /[ \t]*\b(?:on|via|from|at|by|with|through|powered by)[ \t]+(?:the[ \t]+)?(?:open[ -]?router|run[-]?pod)(?:\.(?:ai|io))?\b/gi;
const HOST_RE = /\b(?:open[ -]?router|run[-]?pod)(?:\.(?:ai|io))?(?:'s)?\b[ \t]*/gi;
/** Words from the engine without any provider's name (noProvider + the LLM provider and the GPU host). */
export const clean = (text: string): string => {
  // PK1 (2026-10-30): the missing-key sentences name the provider on purpose (whose key to add) — kept through the scrub
  const kept: string[] = [];
  const held = text.replace(NO_KEYS_TEXT_RE, (m) => `\u0000${kept.push(m) - 1}\u0000`);
  const out = noProvider(held.replace(HOST_ON_RE, "").replace(HOST_RE, ""));
  return kept.length ? out.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => kept[Number(i)] ?? "") : out;
};
