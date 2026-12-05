// One voice plays at a time on a page (the voice tiles' rule, CH1), shared by the voice tiles and the RealVoice lines
// (RV1b): playing one pauses the one before.
let playingNow: HTMLAudioElement | null = null;

/** `a` starts playing: the one before is paused */
export function claimPlayback(a: HTMLAudioElement): void {
  if (playingNow && playingNow !== a) playingNow.pause();
  playingNow = a;
}

/** `a` stopped (paused, ended, unmounted) */
export function releasePlayback(a: HTMLAudioElement | null): void {
  if (a && playingNow === a) playingNow = null;
}
