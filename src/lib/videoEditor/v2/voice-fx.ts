// Éditeur vidéo v2 — effets de voix (WebAudio), PARTAGÉS par l'export
// (OfflineAudioContext, export.ts) et l'aperçu (AudioContext, player.ts) : le
// même graphe de nœuds pour robot, écho et radio, donc le même son.
//
// Hauteur (chipmunk ×1,5, deep ×0,75) :
//   - export : exacte, sur le tampon (export.granular, grains superposés) ;
//   - aperçu : en temps réel, par deux lignes à retard balayées en dents de scie
//     et fondues l'une dans l'autre (le « pitch shifter » classique de WebAudio).
//     Un retard qui diminue de D secondes par période T monte la hauteur d'un
//     facteur 1 + D/T ; deux branches décalées d'une demi-période, pondérées par
//     sin² et cos², masquent les sauts de la rampe. Légère latence (≤ 50 ms).
//
// Ce module ne touche au DOM qu'à l'appel (jamais à l'import).
import type { MediaItem } from "./model";

export type VoiceFx = NonNullable<MediaItem["voiceFx"]>;

/** Facteur de hauteur de chaque effet (1 = inchangé). */
export function voicePitch(fx: VoiceFx | undefined): number {
  return fx === "chipmunk" ? 1.5 : fx === "deep" ? 0.75 : 1;
}

export interface FxChain {
  /** Sortie de la chaîne (à relier à la destination). */
  output: AudioNode;
  /** Arrête les oscillateurs et sources internes (aperçu : changement d'effet). */
  stop(): void;
}

export interface FxOptions {
  /** Bornes de l'oscillateur (export hors ligne). Sans elles : démarre tout
   *  de suite et tourne jusqu'à stop() (aperçu). */
  span?: { start: number; end: number };
  /** Changer la hauteur en temps réel (aperçu). L'export la traite sur le tampon. */
  realtimePitch?: boolean;
}

/** Chaîne d'effet de voix, branchée APRÈS le gain (l'écho garde sa traîne). */
export function voiceFxChain(ctx: BaseAudioContext, input: AudioNode, fx: VoiceFx, opts: FxOptions = {}): FxChain {
  const stops: (() => void)[] = [];
  const stop = () => { for (const s of stops.splice(0)) { try { s(); } catch { /* déjà arrêté */ } } };
  switch (fx) {
    case "robot": {
      // Modulation en anneau (55 Hz) + filtre en peigne court : la voix métallique.
      const ring = ctx.createGain();
      ring.gain.value = 0;
      const osc = ctx.createOscillator();
      osc.frequency.value = 55;
      osc.connect(ring.gain);
      if (opts.span) {
        osc.start(opts.span.start);
        osc.stop(opts.span.end + 0.1);
      } else {
        osc.start();
        stops.push(() => osc.stop());
      }
      input.connect(ring);
      const delay = ctx.createDelay(0.05);
      delay.delayTime.value = 0.011;
      const fb = ctx.createGain();
      fb.gain.value = 0.45;
      const out = ctx.createGain();
      out.gain.value = 1.2;
      ring.connect(out);
      ring.connect(delay);
      delay.connect(fb).connect(delay);
      delay.connect(out);
      return { output: out, stop };
    }
    case "echo": {
      const out = ctx.createGain();
      const delay = ctx.createDelay(1);
      delay.delayTime.value = 0.28;
      const fb = ctx.createGain();
      fb.gain.value = 0.38;
      const wet = ctx.createGain();
      wet.gain.value = 0.5;
      input.connect(out);
      input.connect(delay);
      delay.connect(fb).connect(delay);
      delay.connect(wet).connect(out);
      return { output: out, stop };
    }
    case "radio": {
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 500;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 3200;
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(2.5 * ((i / (curve.length - 1)) * 2 - 1));
      shaper.curve = curve;
      const out = ctx.createGain();
      out.gain.value = 0.9;
      input.connect(hp);
      hp.connect(lp).connect(shaper).connect(out);
      return { output: out, stop };
    }
    case "chipmunk":
    case "deep":
      if (opts.realtimePitch) return pitchShifter(ctx, input, voicePitch(fx));
      return { output: input, stop };
    default:
      return { output: input, stop };
  }
}

/** Changement de hauteur en temps réel (voir l'en-tête). */
function pitchShifter(ctx: BaseAudioContext, input: AudioNode, ratio: number): FxChain {
  const T = 0.1; // période des rampes (s)
  const depth = Math.min(0.09, Math.abs(1 - ratio) * T);
  const up = ratio > 1;
  const rate = ctx.sampleRate;
  const n = Math.max(2, Math.round(T * rate));
  const ramp = ctx.createBuffer(1, n, rate);
  const win = ctx.createBuffer(1, n, rate);
  const r = ramp.getChannelData(0), w = win.getChannelData(0);
  for (let i = 0; i < n; i++) {
    const x = i / n;
    r[i] = up ? 1 - x : x; // retard qui diminue = voix plus aiguë
    w[i] = Math.sin(Math.PI * x) ** 2;
  }
  const out = ctx.createGain();
  const sources: AudioBufferSourceNode[] = [];
  const t0 = ctx.currentTime + 0.01;
  for (const offset of [0, T / 2]) {
    const delay = ctx.createDelay(0.2);
    delay.delayTime.value = 0;
    const rampSrc = ctx.createBufferSource();
    rampSrc.buffer = ramp;
    rampSrc.loop = true;
    const amount = ctx.createGain();
    amount.gain.value = depth;
    rampSrc.connect(amount).connect(delay.delayTime);
    const tap = ctx.createGain();
    tap.gain.value = 0;
    const winSrc = ctx.createBufferSource();
    winSrc.buffer = win;
    winSrc.loop = true;
    winSrc.connect(tap.gain);
    input.connect(delay);
    delay.connect(tap).connect(out);
    rampSrc.start(t0, offset);
    winSrc.start(t0, offset);
    sources.push(rampSrc, winSrc);
  }
  return {
    output: out,
    stop: () => { for (const s of sources) { try { s.stop(); } catch { /* déjà arrêté */ } } },
  };
}
