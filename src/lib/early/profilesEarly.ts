// P1b (2026-12-13, the audit's GO on b-results/profiles-boot-plan.md): on a document load of /trending (no query) or
// /saved (no `folder`), the followed profiles' read (GET /api/trending/profiles, useProfiles) starts with the document
// instead of after the page's code. Measured on www after P1a (b-results/profiles-split-after.md): its server part is
// 115-134 ms, but it left only 650-750 ms after the document's first byte (after the JS and the mount) and ended at
// ~2.0 s (Trending) / ~2.35 s (Saved), so the tiles' character names came ~0.6 s after the first tiles. The Trending and
// Saved boots (lib/early/trendingEarly.ts, savedEarly.ts) are the shape copied here:
//   - PROFILES_EARLY_BOOT, an async inline MODULE in the root layout beside the others (a plain inline script waits for
//     every stylesheet ahead of it and holds the parser): on the SAME two documents as those boots — /trending with an
//     empty query, /saved with no `folder` in it (a folder or Trash reads nothing early, as Saved's boot) —
//     it writes the start time and the key, then starts the SAME GET useProfiles makes (PROFILES_URL, the one builder
//     both use) and keeps the promise on window. Any other path or query starts nothing. It never throws and never
//     rejects: a non-2xx answer, bad JSON or any failure → null.
//   - takeProfilesEarly(key): useProfiles' FIRST read takes it ONCE (the taken mark is set first, the keys are cleared,
//     whatever was there); it is used only when its key is the URL the hook asks and it started under 10 s ago, and only
//     when its answer has the profiles' shape (isProfilesAnswer) — anything else → the hook's own read, which says the
//     error as before. A focus refresh, a reload, a tick or a keeper change always reads itself.
//   - HK1b's copy (components/trending/profilesCopy.ts) stays the only paint on a return: a mount that starts from a copy
//     takes nothing and leaves the slot as it is (on a return the boot is already taken or aged out anyway).
//   - Document loads only: no press warmer (the shell's warmers have no profiles row).
//   - Sign-out drops it (AccountMenu, beside clearProfilesCopy). The app has no follow / unfollow write (the profiles
//     routes are GET only; a follow happens in the agency's CRM and reaches the store by its webhook), so the 10 s age
//     is what bounds a change.
// P1c (2026-12-13, the audit's GO after P1b's A/B, b-results/profiles-boot-after.md): the tiles' name is OUR character's
// chip (trendingModel tileOf `chip`), matched against the character list (useOurCharacters → fetchCharacters →
// GET /api/characters), which started only after the page's code — so with P1b the names still came 151-447 ms after the
// first tile, 16-117 ms after the list. The same boot now also starts the list, behind the same path check: the
// statement History's and a character page's boots run (charactersEarly.ts CHARACTERS_EARLY_START — its own slot, its
// own taken mark, its own rules: fetchCharacters' first read takes it once, under 10 s, a clean answer only; every
// character write drops it at its start and its answer, sign-out drops it). Each read starts unless ITS mark is set.
// scripts/profiles-early-golden.mts runs the boot and the pages' first reads together (one profiles GET and one
// /api/characters GET per document load).
// No dependencies but charactersEarly.ts (none either): the root layout (a server component) imports this file.

import { CHARACTERS_EARLY_START } from "@/lib/early/charactersEarly";

/** the followed profiles' read — useProfiles' URL and the boot's (the one builder) */
export const PROFILES_URL = "/api/trending/profiles";
/** the documents whose load starts it: the Trending boot's (lib/early/trendingEarly.ts TRENDING_EARLY_PATH, empty query
 *  only) and the Saved boot's (savedEarly.ts SAVED_EARLY_PATH, no `folder`) — the golden pins them equal */
export const PROFILES_EARLY_PATHS = { trending: "/trending", saved: "/saved" } as const;
/** where the boot keeps the promise, the time it started (Date.now()), the key it read, and the take's mark */
export const PROFILES_EARLY_KEYS = { answer: "__rsProfilesEarly", at: "__rsProfilesEarlyAt", key: "__rsProfilesEarlyKey", taken: "__rsProfilesEarlyTaken" } as const;
/** an early read older than this is dropped (the other boots' 10 s) */
export const PROFILES_EARLY_MAX_MS = 10_000;

const j = JSON.stringify;
const K = PROFILES_EARLY_KEYS;
const P = PROFILES_EARLY_PATHS;
// the profiles read (unless taken), then P1c's list (charactersEarly's statement, `w` = window; unless ITS mark is set)
export const PROFILES_EARLY_BOOT = `(function(){try{var w=window,p=location.pathname,s=location.search;if(typeof fetch!=="function")return;if(!((p===${j(P.trending)}&&s==="")||(p===${j(P.saved)}&&!new URLSearchParams(s).has("folder"))))return;if(!w[${j(K.taken)}]){w[${j(K.at)}]=Date.now();w[${j(K.key)}]=${j(PROFILES_URL)};w[${j(K.answer)}]=fetch(${j(PROFILES_URL)},{cache:"no-store",credentials:"same-origin"}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})}${CHARACTERS_EARLY_START}}catch(e){}})()`;

type Host = Record<string, unknown>;
const windowHost = (): Host | undefined => (typeof window === "undefined" ? undefined : (window as unknown as Host));
const isPromise = (p: unknown): p is Promise<unknown> => !!p && typeof (p as Promise<unknown>).then === "function";

/** the early read for the hook's URL `key`, once: its promise (the answer or null) when it was read for that key and
 *  started under PROFILES_EARLY_MAX_MS ago; else null. The taken mark is set first and every key is cleared, whatever was
 *  there, so a boot that runs later starts nothing. */
export function takeProfilesEarly(key: string, host: Host | undefined = windowHost(), now = Date.now()): Promise<unknown> | null {
  if (!host) return null;
  host[K.taken] = true;
  const p = host[K.answer];
  const at = host[K.at];
  const k = host[K.key];
  host[K.answer] = undefined;
  host[K.at] = undefined;
  host[K.key] = undefined;
  if (!isPromise(p) || k !== key || typeof at !== "number" || now - at < 0 || now - at > PROFILES_EARLY_MAX_MS) return null;
  return p;
}

/** sign-out: whatever the boot read is dropped, and no later boot of this document reads */
export function dropProfilesEarly(host: Host | undefined = windowHost()): void {
  if (!host) return;
  host[K.taken] = true;
  host[K.answer] = undefined;
  host[K.at] = undefined;
  host[K.key] = undefined;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** a clean answer of GET /api/trending/profiles (TrendingProfilesAnswer): `profiles` a list, `source` a source kind */
export const isProfilesAnswer = (v: unknown): boolean => isObj(v) && Array.isArray(v.profiles) && (v.source === "agency" || v.source === "mock");

/** the early answer when it is a clean one, else `read()` (also when the early promise somehow rejects) */
export async function profilesEarlyOr<T>(early: Promise<unknown> | null, read: () => Promise<T>): Promise<T> {
  if (early) {
    const v = await early.catch(() => null);
    if (isProfilesAnswer(v)) return v as T;
  }
  return read();
}
