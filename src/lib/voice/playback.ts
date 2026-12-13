// VP2 (2026-12-13, docs/VOICE.md "Playing a sample"): how a voice player starts and what it shows — shared by the voice
// tiles (Character page, Voice), her lines (Make her say) and the orb previews (useVoicePreview). Pure (the element and the
// side effects are passed in): the golden drives it with a fake <audio>.
//
// The bug it fixes ("a click on play sometimes does nothing"):
//   - a load that failed once (a cold or slow storage worker, a network blip while travelling) leaves the <audio> dead: its
//     `error` is set and its networkState is NO_SOURCE, so every later play() rejects at once (NotSupportedError) or does
//     nothing — and the players swallowed the rejection, so the button just stayed as it was until the page was reloaded.
//     Now a dead element is loaded again first (`needsReload` → load()), inside the same click.
//   - a failed load does not pause the element (`paused` stays false, no `pause` event): the UI read "playing" with no sound,
//     and the next click "paused" it. Now the state comes from the events + the play() promise (`statusOn`), never from
//     `paused` alone, and an error stays shown until the next try.
//   - the app's one volume muted (or at 0) made the sample play in silence. A click on play is a request to hear it: the
//     app's sound is turned back on (`ensureAudible`, the floating Sound control shows it).
//   - preload="none" + a slow worker: the click looked dead for seconds. Now "loading" shows, and after LOAD_TIMEOUT_MS it
//     stops and says so (with a retry) instead of waiting forever.

/** what a voice player shows */
export type PlayStatus = "idle" | "loading" | "playing" | "error";
/** why the last try failed */
export type PlayErrorKind = "blocked" | "failed" | "timeout";
/** what happened to the element (its media events, the load timeout, the play() promise's rejection) */
export type PlayEvent = "play" | "waiting" | "playing" | "pause" | "ended" | "error" | "timeout" | "rejected";

/** a sample that has not started making sound after this long stops and says so (the retry is one click) */
export const LOAD_TIMEOUT_MS = 15_000;

export const PLAY_ERROR_TEXT: Readonly<Record<PlayErrorKind, string>> = Object.freeze({
  blocked: "The browser blocked the sound. Click play again.",
  failed: "This sample could not be loaded. Check the connection and try again.",
  timeout: "This sample is taking too long to load. Try again.",
});
export const PLAY_RETRY = "Retry";
export const PLAY_RETRY_TIP = "Load the sample again and play it";
export const PLAY_LOADING_TIP = "Loading the sample…";

/** the next status after an event. An error stays until the next try (`play`): the pause and the end that follow a failed
 *  load don't hide it. */
export function statusOn(prev: PlayStatus, ev: PlayEvent): PlayStatus {
  switch (ev) {
    case "play":
      return "loading";
    case "waiting":
      return prev === "playing" ? "loading" : prev;
    case "playing":
      return "playing";
    case "pause":
    case "ended":
      return prev === "error" ? "error" : "idle";
    case "timeout":
      return prev === "loading" ? "error" : prev;
    case "error":
    case "rejected":
      return "error";
  }
}

/** a click on the player: stop when it plays (or loads), else play (an error = a retry) */
export const clickWants = (s: PlayStatus): "stop" | "play" => (s === "playing" || s === "loading" ? "stop" : "play");

/** play()'s rejection → why, or null when it was only interrupted (a pause or another voice took over: not an error) */
export function rejectionKind(e: unknown): PlayErrorKind | null {
  const name = e && typeof e === "object" && "name" in e ? String((e as { name: unknown }).name) : "";
  if (name === "AbortError") return null;
  if (name === "NotAllowedError") return "blocked";
  return "failed";
}

/** the part of an <audio> the helpers drive (an HTMLAudioElement; a fake one in the golden) */
export interface MediaLike {
  readonly error: unknown;
  readonly networkState: number;
  play(): Promise<void>;
  load(): void;
}

/** HTMLMediaElement.NETWORK_NO_SOURCE */
const NETWORK_NO_SOURCE = 3;

/** a load failed (or found no source): play() on it rejects at once until it loads again */
export const needsReload = (a: MediaLike): boolean => a.error != null || a.networkState === NETWORK_NO_SOURCE;

/** a click's play, all inside the user's gesture: the sound on, a dead element loaded again (or a stalled one, `reload`:
 *  the try before timed out), the one-at-a-time slot taken, play(). `onFail` hears a real failure (never an interruption). */
export function playFromGesture(
  a: MediaLike,
  deps: { claim: (a: MediaLike) => void; ensureAudible: () => void; onFail: (kind: PlayErrorKind) => void; reload?: boolean },
): void {
  deps.ensureAudible();
  if (deps.reload || needsReload(a)) a.load();
  deps.claim(a);
  let p: Promise<void> | undefined;
  try {
    p = a.play();
  } catch (e) {
    const k = rejectionKind(e);
    if (k) deps.onFail(k);
    return;
  }
  // old engines answer undefined: the media events tell the rest
  if (p && typeof p.catch === "function") {
    p.catch((e: unknown) => {
      const k = rejectionKind(e);
      if (k) deps.onFail(k);
    });
  }
}
