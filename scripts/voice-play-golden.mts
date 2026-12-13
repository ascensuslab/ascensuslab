// VP2 golden (2026-12-13 — docs/VOICE.md "Playing a sample"): "a click on a voice's play sometimes does nothing". A fake
// <audio> that behaves as the media spec says (a failed load sets `error`, leaves `paused` false and makes every later
// play() reject at once until load()) replays the bug with the players' old click (`paused ? play : pause`, the rejection
// swallowed), then the new one (lib/voice/playback.ts: statusOn + playFromGesture). Also: play()'s rejections (late,
// aborted, blocked, failed, thrown), the one-at-a-time slot's claims (onePlayer.ts), and the app's sound turned back on by
// a click (volume.ts ensureAudible). No network, no browser, nothing paid.   npm run voice:play-golden
import { claimPlayback, releasePlayback } from "@/components/voice/onePlayer";
import { DEFAULT_VOLUME, ensureAudible, followVolume, getVolume, setVolumeLevel, setVolumeMuted } from "@/lib/ui/volume";
import {
  LOAD_TIMEOUT_MS,
  PLAY_ERROR_TEXT,
  clickWants,
  needsReload,
  playFromGesture,
  rejectionKind,
  statusOn,
  type PlayErrorKind,
  type PlayEvent,
  type PlayStatus,
} from "@/lib/voice/playback";

let fail = 0;
let count = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  count++;
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) console.log(`ok   ${name}`);
  else {
    fail++;
    console.log(`FAIL ${name}\n     got  ${g}\n     want ${w}`);
  }
};
const tick = () => new Promise((r) => setTimeout(r, 0));
const dom = (name: string) => new DOMException(name, name);

// ── a fake <audio>: each load asks `server` ("ok" | "fail" | "slow"); events go to `on` ──
type Answer = "ok" | "fail" | "slow" | "blocked";
class FakeAudio {
  paused = true;
  error: { code: number } | null = null;
  networkState = 0; // NETWORK_EMPTY
  sounds = 0; // times sound actually started ("playing")
  log: string[] = [];
  on: (ev: PlayEvent) => void = () => {};
  private pending: { resolve: () => void; reject: (e: unknown) => void } | null = null;
  constructor(private server: () => Answer) {}
  load() {
    this.log.push("load");
    if (this.pending) this.pending.reject(dom("AbortError"));
    this.pending = null;
    this.error = null;
    this.networkState = 0;
    this.paused = true; // the load algorithm: no pause event
  }
  play(): Promise<void> {
    this.log.push("play");
    if (this.error && this.error.code === 4) return Promise.reject(dom("NotSupportedError")); // dead until load()
    const answer = this.server();
    if (answer === "blocked") return Promise.reject(dom("NotAllowedError"));
    const wasPaused = this.paused;
    this.paused = false;
    if (wasPaused) queueMicrotask(() => this.on("play"));
    return new Promise<void>((resolve, reject) => {
      this.pending = { resolve, reject };
      queueMicrotask(() => {
        if (this.pending?.resolve !== resolve) return;
        if (answer === "fail") {
          // the dedicated media source failure steps: error set, NO_SOURCE, `error` fired, promises rejected — paused stays false
          this.error = { code: 4 };
          this.networkState = 3;
          this.pending = null;
          this.on("error");
          reject(dom("NotSupportedError"));
        } else if (answer === "ok") {
          this.pending = null;
          this.sounds++;
          this.on("playing");
          resolve();
        } // "slow": nothing comes
      });
    });
  }
  pause() {
    this.log.push("pause");
    if (this.paused) return;
    this.paused = true;
    if (this.pending) {
      this.pending.reject(dom("AbortError"));
      this.pending = null;
    }
    queueMicrotask(() => this.on("pause"));
  }
}
const serverOf = (...answers: Answer[]) => {
  let i = 0;
  return () => answers[Math.min(i++, answers.length - 1)];
};

// ── 1. the bug, replayed with the old click: the first load fails (a cold worker), the server is fine afterwards ──
{
  const a = new FakeAudio(serverOf("fail", "ok"));
  const oldClick = () => {
    if (a.paused) void a.play().catch(() => {});
    else a.pause();
  };
  for (let i = 0; i < 5; i++) {
    oldClick();
    await tick();
  }
  eq("old click: one failed load → 5 clicks, never a sound (the button looks alive, nothing plays until a reload)", a.sounds, 0);
  eq("old click: after the failure `paused` stayed false, so the 2nd click only 'paused'", a.log.slice(0, 2), ["play", "pause"]);
}

// ── 2. the same with the new click: the error shows, the next click loads the file again and it plays ──
{
  const a = new FakeAudio(serverOf("fail", "ok"));
  let status: PlayStatus = "idle";
  let why: PlayErrorKind | null = null;
  a.on = (ev) => {
    status = statusOn(status, ev);
    if (ev === "error") why = "failed";
    if (ev === "play") why = null; // the hook clears the reason on a new try
  };
  const deps = (log: string[]) => ({
    claim: () => log.push("claim"),
    ensureAudible: () => log.push("audible"),
    onFail: (k: PlayErrorKind) => {
      status = statusOn(status, "rejected");
      why = k;
    },
  });
  const click = () => (clickWants(status) === "stop" ? a.pause() : playFromGesture(a, deps(a.log)));
  click();
  await tick();
  eq("new click 1: the failed load shows an error (not 'playing')", [status, why, PLAY_ERROR_TEXT[why ?? "failed"]], ["error", "failed", PLAY_ERROR_TEXT.failed]);
  eq("new click 1: a dead element needs a reload", needsReload(a), true);
  click();
  await tick();
  eq("new click 2: it plays (the click a reload used to be needed for)", [status, why, a.sounds], ["playing", null, 1]);
  eq("new click 2: the sound on, the dead element loaded again, the slot claimed, then play()", a.log.slice(-4), ["audible", "load", "claim", "play"]);
  click();
  await tick();
  eq("new click 3: a click while it plays stops it", [status, a.paused], ["idle", true]);
}

// ── 3. the status: every event ──
const S: PlayStatus[] = ["idle", "loading", "playing", "error"];
const E: PlayEvent[] = ["play", "waiting", "playing", "pause", "ended", "error", "timeout", "rejected"];
const table = Object.fromEntries(S.map((s) => [s, E.map((e) => statusOn(s, e)).join(" ")]));
eq("status: play → loading always; waiting only stalls a playing one; an error stays through pause / ended; timeout only while loading", table, {
  idle: "loading idle playing idle idle error idle error",
  loading: "loading loading playing idle idle error error error",
  playing: "loading loading playing idle idle error playing error",
  error: "loading error playing error error error error error",
});
eq("click: stop while loading or playing, else play (an error = retry)", S.map(clickWants), ["play", "stop", "stop", "play"]);
eq("load timeout is 15 s", LOAD_TIMEOUT_MS, 15_000);

// ── 4. play()'s outcomes ──
eq("rejection: interrupted (AbortError) is not an error; blocked; failed; anything else = failed", [
  rejectionKind(dom("AbortError")),
  rejectionKind(dom("NotAllowedError")),
  rejectionKind(dom("NotSupportedError")),
  rejectionKind(new Error("x")),
  rejectionKind(undefined),
], [null, "blocked", "failed", "failed", "failed"]);
{
  const fails: string[] = [];
  const base = { claim: () => {}, ensureAudible: () => {}, onFail: (k: PlayErrorKind) => fails.push(k) };
  const mk = (play: () => Promise<void>) => ({ error: null, networkState: 1, play, load: () => fails.push("load!") });
  playFromGesture(mk(() => Promise.reject(dom("AbortError"))), base);
  playFromGesture(mk(() => Promise.reject(dom("NotAllowedError"))), base);
  playFromGesture(mk(() => Promise.reject(dom("NotSupportedError"))), base);
  playFromGesture(mk(() => {
    throw dom("NotSupportedError");
  }), base);
  playFromGesture(mk(() => undefined as unknown as Promise<void>), base); // an old engine: no promise
  let late: () => void = () => {};
  playFromGesture(mk(() => new Promise<void>((r) => (late = r))), base);
  await tick();
  late();
  await tick();
  eq("play(): aborted → nothing; blocked; failed; thrown → failed; no promise → nothing; late resolve → nothing; a healthy element is never reloaded (the thrown one answers first: it is synchronous)", fails, ["failed", "blocked", "failed"]);
  const order: string[] = [];
  playFromGesture({ error: null, networkState: 1, play: () => (order.push("play"), Promise.resolve()), load: () => order.push("load") }, { claim: () => order.push("claim"), ensureAudible: () => order.push("audible"), onFail: () => {}, reload: true });
  eq("reload (the try before timed out): load() even on a healthy element, before play()", order, ["audible", "load", "claim", "play"]);
  eq("needsReload: error set / NO_SOURCE / healthy", [needsReload({ error: { code: 2 }, networkState: 1, play: async () => {}, load: () => {} }), needsReload({ error: null, networkState: 3, play: async () => {}, load: () => {} }), needsReload({ error: null, networkState: 2, play: async () => {}, load: () => {} })], [true, true, false]);
}

// ── 5. a slow cold worker: the old click showed "playing" forever; the new one times out to an error, then retries ──
{
  const a = new FakeAudio(serverOf("slow", "ok"));
  let status: PlayStatus = "idle";
  a.on = (ev) => (status = statusOn(status, ev));
  playFromGesture(a, { claim: () => {}, ensureAudible: () => {}, onFail: () => (status = statusOn(status, "rejected")) });
  await tick();
  eq("slow: loading (not 'playing') while nothing is heard", status, "loading");
  status = statusOn(status, "timeout"); // the hook's LOAD_TIMEOUT_MS timer
  a.pause();
  await tick();
  eq("slow: the timeout leaves an error (the pause that follows does not hide it)", status, "error");
  playFromGesture(a, { claim: () => {}, ensureAudible: () => {}, onFail: () => (status = statusOn(status, "rejected")), reload: true });
  await tick();
  eq("slow: the retry loads the file again and plays", [status, a.sounds, a.log.slice(-2)], ["playing", 1, ["load", "play"]]);
}

// ── 6. one at a time: claims between the tile, a preview orb and a line ──
{
  const paused: string[] = [];
  const el = (n: string) => ({ pause: () => paused.push(n) }) as unknown as HTMLAudioElement;
  const tile = el("tile");
  const orb = el("orb");
  const line = el("line");
  claimPlayback(tile);
  claimPlayback(tile); // the click's claim, then the `play` event's: never pauses itself
  claimPlayback(orb); // the preview orb takes over
  releasePlayback(tile); // the tile's late `pause` event: must not free the orb's slot
  claimPlayback(line); // so the line still pauses the orb
  releasePlayback(line);
  claimPlayback(tile); // released: nobody to pause
  eq("claims: a claim twice never pauses itself; a stale release keeps the new owner; a release frees the slot", paused, ["tile", "orb"]);
  releasePlayback(tile);
}

// ── 7. the app's sound: a click on play turns it back on ──
{
  const fake = { volume: 1, muted: false } as unknown as HTMLVideoElement;
  const unfollow = followVolume(fake);
  setVolumeLevel(0.5);
  setVolumeMuted(true);
  const muted = [fake.muted, fake.volume];
  const changed = ensureAudible();
  eq("muted: the click unmutes (the follower too), the level kept", [muted, changed, getVolume(), fake.muted, fake.volume], [[true, 0.5], true, { level: 0.5, muted: false }, false, 0.5]);
  setVolumeLevel(0);
  eq("at 0: the default level comes back", [ensureAudible(), getVolume()], [true, { level: DEFAULT_VOLUME.level, muted: false }]);
  eq("audible already: nothing changes", [ensureAudible(), getVolume()], [false, { level: DEFAULT_VOLUME.level, muted: false }]);
  unfollow();
}

if (fail) {
  console.log(`\n${fail}/${count} FAILED`);
  process.exit(1);
}
console.log(`\nvoice play golden: ${count}/${count} ok`);
