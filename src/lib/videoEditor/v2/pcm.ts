// Éditeur vidéo v2 — petits outils PCM PURS (navigateur, serveur, tests) :
// mélange en mono + rééchantillonnage d'une plage, et WAV 16 bits.
//
// Même méthode que le MonoResampler du navigateur (editor-v2/audio-tools) :
// moyenne « boîte » de tous les échantillons source qui tombent dans un
// échantillon de sortie — un passe-bas grossier, suffisant pour la parole
// (transcription) et l'énergie (silences, beats). Utilisé côté serveur par le
// connecteur Claude (lib/editor-media-server), où il n'y a pas d'AudioBuffer.

/** Accumule des blocs PCM (canaux séparés) dans une sortie mono à `rate` Hz
 *  couvrant [lo, hi] (s, temps source). */
export class MonoAccumulator {
  readonly out: Float32Array;
  private readonly cnt: Uint16Array;
  constructor(readonly rate: number, readonly lo: number, readonly hi: number) {
    const n = Math.max(1, Math.ceil(Math.max(0, hi - lo) * rate));
    this.out = new Float32Array(n);
    this.cnt = new Uint16Array(n);
  }

  /** Bloc commençant à `ts` (s). Deux canaux au plus sont mélangés. */
  add(channels: readonly Float32Array[], sampleRate: number, ts: number): void {
    if (!channels.length || !(sampleRate > 0)) return;
    const chans = Math.min(2, channels.length);
    const len = channels[0].length;
    const k = this.rate / sampleRate;
    const base = (ts - this.lo) * this.rate;
    const n = this.out.length;
    for (let i = 0; i < len; i++) {
      const j = Math.floor(base + i * k);
      if (j < 0) continue;
      if (j >= n) break;
      let v = channels[0][i];
      if (chans > 1) v = (v + channels[1][i]) / 2;
      this.out[j] += v;
      if (this.cnt[j] < 65535) this.cnt[j]++;
    }
  }

  /** Moyenne par case ; une case vide reprend la valeur précédente. */
  finish(): Float32Array {
    let last = 0;
    for (let j = 0; j < this.out.length; j++) {
      if (this.cnt[j]) last = this.out[j] /= this.cnt[j];
      else this.out[j] = last;
    }
    return this.out;
  }
}

/** WAV PCM 16 bits mono (le format que /api/editor/transcribe accepte). */
export function encodeWavBytes(pcm: Float32Array, rate: number): Uint8Array {
  const n = pcm.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const dv = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF");
  dv.setUint32(4, 36 + n * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, 1, true); // mono
  dv.setUint32(24, rate, true);
  dv.setUint32(28, rate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  str(36, "data");
  dv.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, pcm[i])) * 32767), true);
  return new Uint8Array(buf);
}
