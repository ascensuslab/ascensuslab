// OP8 D5 (ST-14): the Studio's address for a hand-off. /studio/images and /studio/videos only redirect to
// /studio?…&kind=image|video (next.config.ts and their pages, kept for old links); building the final address here
// saves that detour. The same query the redirect makes: the params as given, `kind` added last when missing.
import type { StudioKind } from "./play";

export function studioHref(kind: StudioKind, query: string | URLSearchParams = ""): string {
  const q = new URLSearchParams(query);
  if (!q.has("kind")) q.set("kind", kind);
  return `/studio?${q}`;
}
