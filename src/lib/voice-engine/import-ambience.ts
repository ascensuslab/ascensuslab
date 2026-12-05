// Imports the production ambience library into a HOST store, for free (plain downloads of our public takes, no
// ElevenLabs call, no paid API): each take of data/ambience-takes.json is downloaded once (skipped when its key
// already exists), stored under the same key `voices/ambience/<file>.mp3`, then the manifest `voices/ambience.json`
// (place id → keys, the one the mixer reads: src/effects/mixer.ts loadAmbience) gets those places.
//
// In a host: `await importAmbience({ store: yourFileStore })`.
// Lab: `npm run voice:import-ambience` (scripts/voice-import-ambience.mts) — the configured store (src/lib/voice/store.ts).
// (Lab adaptation: moved from scripts/ into the library, the take list imported as JSON, the CLI block dropped.)
//
// A place enters the manifest only when ALL its takes are in the store (a half-imported place is never offered).
// Places of the manifest that are not in the take list (the host's own sounds) are kept as they are.
import type { FetchLike, FileStore } from "./ports";
import { AMBIENCE_MANIFEST_KEY } from "./effects/mixer";
import type { AmbienceManifest } from "./effects/ambience";
import TAKES from "./data/ambience-takes.json";

export interface TakeList {
  base: string;
  library: Record<string, { url: string; key: string }[]>;
}

export const loadTakeList = (): TakeList => TAKES as TakeList;

const KEY_RE = /^voices\/ambience\/[\w.-]+\.mp3$/;

export interface ImportReport {
  downloaded: string[];
  skipped: string[];
  failed: { key: string; error: string }[];
  /** Places written to the manifest. */
  places: string[];
}

export async function importAmbience(deps: {
  store: FileStore;
  fetch?: FetchLike;
  takes?: TakeList;
  only?: string[];
  dry?: boolean;
  log?: (line: string) => void;
}): Promise<ImportReport> {
  const fetchFn: FetchLike = deps.fetch ?? ((u, i) => fetch(u, i));
  const list = deps.takes ?? loadTakeList();
  const log = deps.log ?? (() => {});
  const ids = Object.keys(list.library).filter((id) => !deps.only || deps.only.includes(id));
  const report: ImportReport = { downloaded: [], skipped: [], failed: [], places: [] };
  const complete: AmbienceManifest = {};
  for (const id of ids) {
    let ok = true;
    for (const t of list.library[id]) {
      if (!KEY_RE.test(t.key) || !t.url.endsWith("/" + t.key)) {
        report.failed.push({ key: t.key, error: "unexpected key" });
        ok = false;
        continue;
      }
      if ((await deps.store.getBytes(t.key)) !== null) {
        report.skipped.push(t.key);
        continue;
      }
      if (deps.dry) {
        log(`would download ${t.url}`);
        report.downloaded.push(t.key);
        continue;
      }
      try {
        const res = await fetchFn(t.url, { signal: AbortSignal.timeout(60_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = new Uint8Array(await res.arrayBuffer());
        // An MP3 starts with an ID3 tag or a frame sync; anything else (an error page) is refused.
        const mp3 = body.byteLength > 1000 && ((body[0] === 0x49 && body[1] === 0x44 && body[2] === 0x33) || (body[0] === 0xff && (body[1] & 0xe0) === 0xe0));
        if (!mp3) throw new Error("not an MP3");
        await deps.store.putBytes(t.key, body, "audio/mpeg");
        report.downloaded.push(t.key);
        log(`stored ${t.key} (${body.byteLength} bytes)`);
      } catch (e) {
        report.failed.push({ key: t.key, error: (e as Error).message });
        ok = false;
      }
    }
    if (ok) complete[id] = list.library[id].map((t) => t.key);
  }
  report.places = Object.keys(complete);
  if (!deps.dry && report.places.length) {
    // updateJson reads strictly: a store outage never rewrites the manifest from "empty".
    await deps.store.updateJson<AmbienceManifest>(AMBIENCE_MANIFEST_KEY, (m) => ({ ...(m ?? {}), ...complete }));
  }
  return report;
}
