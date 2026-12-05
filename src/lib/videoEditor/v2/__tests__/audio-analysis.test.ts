// Tests de l'analyse du son (audio-analysis.ts) sur des signaux synthétiques :
// silences (voix simulée par une sinusoïde modulée + bruit de pièce) et beats
// (train de clics à tempo connu).
// Lancement : npx tsx --test lib/video-editor/v2/__tests__/*.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { autoThreshold, detectBeats, detectSilences, rmsEnvelope, silenceCuts, totalLength } from "../audio-analysis";
import { type MediaRef, newProject, projectDuration } from "../model";
import * as ops from "../ops";

const RATE = 16000;

/** Générateur pseudo-aléatoire déterministe (les tests ne doivent pas varier). */
function rng(seed = 1) {
  let x = seed >>> 0;
  return () => {
    x = (x * 1664525 + 1013904223) >>> 0;
    return x / 0x100000000 - 0.5;
  };
}

/** Morceaux « parole » (sinusoïde modulée, ~-12 dBFS) et « silence » (bruit à ~-62 dBFS). */
function speechAndSilence(parts: { speech: boolean; dur: number }[], rate = RATE): Float32Array {
  const total = Math.round(parts.reduce((a, p) => a + p.dur, 0) * rate);
  const out = new Float32Array(total);
  const noise = rng(7);
  let at = 0;
  for (const p of parts) {
    const n = Math.round(p.dur * rate);
    for (let i = 0; i < n && at + i < total; i++) {
      const t = (at + i) / rate;
      const v = p.speech ? 0.35 * Math.sin(2 * Math.PI * 220 * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t)) : 0;
      out[at + i] = v + noise() * 0.002;
    }
    at += n;
  }
  return out;
}

const near = (a: number, b: number, tol: number, msg?: string) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} ${a} ≉ ${b} (±${tol})`);

describe("rmsEnvelope", () => {
  it("mesure une sinusoïde pleine échelle à environ -3 dBFS et le silence numérique au plancher", () => {
    const pcm = new Float32Array(RATE);
    for (let i = 0; i < RATE / 2; i++) pcm[i] = Math.sin((2 * Math.PI * 440 * i) / RATE);
    const env = rmsEnvelope(pcm, RATE);
    near(env.db[5], -3.01, 0.2);
    assert.equal(env.db[env.db.length - 1], -120);
    near(env.hop, 0.01, 1e-9);
  });
  it("seuil automatique entre la parole et le bruit de pièce", () => {
    const env = rmsEnvelope(speechAndSilence([{ speech: true, dur: 1 }, { speech: false, dur: 1 }]), RATE);
    const thr = autoThreshold(env);
    assert.ok(thr > -55 && thr < -28, `seuil ${thr}`);
  });
});

describe("detectSilences", () => {
  const pcm = speechAndSilence([
    { speech: true, dur: 1 },
    { speech: false, dur: 0.6 }, // gardé : ≥ 0,35 s
    { speech: true, dur: 1 },
    { speech: false, dur: 0.2 }, // trop court : ignoré
    { speech: true, dur: 1 },
    { speech: false, dur: 0.8 }, // en fin de fichier : raccourci du côté parole seulement
  ]);

  it("trouve les silences d'au moins 0,35 s, raccourcis de 0,08 s côté parole", () => {
    const s = detectSilences(pcm, RATE);
    assert.equal(s.length, 2, JSON.stringify(s));
    near(s[0].start, 1.08, 0.03, "début");
    near(s[0].end, 1.52, 0.03, "fin");
    near(s[1].start, 3.88, 0.03, "début du silence final");
    near(s[1].end, 4.6, 1e-6, "fin du fichier");
  });

  it("un silence au tout début n'est raccourci qu'à droite", () => {
    const s = detectSilences(speechAndSilence([{ speech: false, dur: 0.5 }, { speech: true, dur: 1 }]), RATE);
    assert.equal(s.length, 1);
    assert.equal(s[0].start, 0);
    near(s[0].end, 0.42, 0.03);
  });

  it("respecte un seuil et une durée minimale donnés", () => {
    assert.equal(detectSilences(pcm, RATE, { minSilence: 0.7 }).length, 1, "seul le silence final dépasse 0,7 s");
    // Seuil au-dessus de la « parole » : tout est silence.
    const all = detectSilences(pcm, RATE, { thresholdDb: -1 });
    assert.equal(all.length, 1);
    near(totalLength(all), 4.6, 1e-6);
  });

  it("rien à couper dans une parole continue ou un PCM vide", () => {
    assert.deepEqual(detectSilences(speechAndSilence([{ speech: true, dur: 2 }]), RATE), []);
    assert.deepEqual(detectSilences(new Float32Array(0), RATE), []);
  });
});

describe("silenceCuts + ops.removeRanges (coupe des silences)", () => {
  const vid = (id: string, duration: number): MediaRef => ({ id, kind: "video", name: `${id}.mp4`, source: { type: "r2", key: `k/${id}` }, duration, hasAudio: true });

  it("place les silences source sur la timeline (point d'entrée, vitesse) et les retire en une fois", () => {
    let p = newProject("t@example.com");
    p = ops.addMedia(p, { media: vid("a", 10), id: "A", inPoint: 2, duration: 6 }); // source 2..8 → timeline 0..6
    p = ops.addMedia(p, { media: vid("b", 10), id: "B", duration: 4 }); // timeline 6..10
    p = ops.setSpeed(p, { id: "B", speed: 2 }); // source 0..4 en 2 s → timeline 6..8
    const cuts = silenceCuts(p, {
      a: [{ start: 0, end: 2.5 }, { start: 4, end: 5 }, { start: 7.95, end: 9 }], // le dernier : 0,05 s utile → ignoré
      b: [{ start: 1, end: 2 }],
    });
    assert.deepEqual(cuts, [
      { id: "A", from: 0, to: 0.5 },
      { id: "A", from: 2, to: 3 },
      { id: "B", from: 6.5, to: 7 },
    ]);
    const q = ops.removeRanges(p, { ranges: cuts });
    near(projectDuration(q), 8 - 0.5 - 1 - 0.5, 1e-6, "durée");
    const main = q.tracks[0].items;
    // A perd ses sources 2..2,5 et 4..5 ; B (vitesse 2) perd sa source 1..2.
    assert.equal(main.length, 4);
    const src = main.map((it) => (it.type === "media" ? [it.mediaId, Math.round(it.inPoint * 100) / 100, Math.round(it.duration * 100) / 100] : null));
    assert.deepEqual(src, [["a", 2.5, 1.5], ["a", 5, 3], ["b", 0, 0.5], ["b", 2, 1]]);
    // Bout à bout, sans trou.
    let t = 0;
    for (const it of main) { near(it.start, t, 1e-6); t += it.duration; }
  });

  it("ignore les plans figés, inversés ou sans son", () => {
    let p = newProject("t@example.com");
    p = ops.addMedia(p, { media: vid("a", 4), id: "A" });
    p = ops.setReverse(p, { id: "A", reverse: true });
    p = ops.addMedia(p, { media: { ...vid("m", 4), hasAudio: false }, id: "M" });
    assert.deepEqual(silenceCuts(p, { a: [{ start: 1, end: 2 }], m: [{ start: 1, end: 2 }] }), []);
  });
});

describe("detectBeats", () => {
  /** Clics (bruit décroissant de 30 ms) tous les `period` s, sur un fond très bas. */
  function clicks(period: number, count: number, offset = 0.25, rate = 22050): { pcm: Float32Array; times: number[] } {
    const total = Math.round((offset + period * count + 0.5) * rate);
    const pcm = new Float32Array(total);
    const r = rng(3);
    for (let i = 0; i < total; i++) pcm[i] = r() * 0.001;
    const times: number[] = [];
    for (let k = 0; k < count; k++) {
      const t0 = offset + k * period;
      times.push(t0);
      const a = Math.round(t0 * rate);
      for (let i = 0; i < Math.round(0.03 * rate) && a + i < total; i++) pcm[a + i] += r() * 1.4 * Math.exp(-i / (0.008 * rate));
    }
    return { pcm, times };
  }

  it("retrouve un train de clics à 120 BPM (à 30 ms près)", () => {
    const { pcm, times } = clicks(0.5, 12);
    const beats = detectBeats(pcm, 22050);
    assert.equal(beats.length, times.length, JSON.stringify(beats));
    beats.forEach((b, i) => near(b, times[i], 0.03, `beat ${i}`));
  });

  it("respecte l'écart minimal et ne voit rien dans le silence", () => {
    const { pcm } = clicks(0.12, 10);
    const beats = detectBeats(pcm, 22050, { minInterval: 0.25 });
    for (let i = 1; i < beats.length; i++) assert.ok(beats[i] - beats[i - 1] >= 0.25 - 1e-9);
    assert.deepEqual(detectBeats(new Float32Array(22050), 22050), []);
  });
});
