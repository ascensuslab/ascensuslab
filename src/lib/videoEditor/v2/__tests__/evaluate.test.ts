// Tests de l'évaluation (evaluate.ts) : temps source, images-clés,
// transitions, animations de texte, sous-titres et plan audio.
// Lancement : npx tsx --test lib/video-editor/v2/__tests__/*.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type MediaLayer,
  type TextLayer,
  type TransitionLayer,
  activeWordIndex,
  audioPlan,
  ease,
  frameAt,
  gainAt,
  interpolateKeyframes,
  mediaLayersOf,
  segmentSourceTime,
} from "../evaluate";
import { type MediaRef, type Project, newProject, sourceTime } from "../model";
import * as ops from "../ops";

const vid = (id: string, duration: number): MediaRef => ({ id, kind: "video", name: id, source: { type: "r2", key: id }, duration, width: 1080, height: 1920, hasAudio: true });
const img = (id: string): MediaRef => ({ id, kind: "image", name: id, source: { type: "r2", key: id }, width: 1000, height: 1000 });
const song = (id: string, duration: number): MediaRef => ({ id, kind: "audio", name: id, source: { type: "r2", key: id }, duration });
const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

function twoClips(): Project {
  let p = newProject("t");
  p = ops.addMedia(p, { media: vid("a", 10), id: "A", inPoint: 1, duration: 4 });
  p = ops.addMedia(p, { media: vid("b", 10), id: "B", inPoint: 2, duration: 4 });
  return p;
}

describe("images-clés", () => {
  const kfs = [{ t: 0, v: 0 }, { t: 2, v: 10, ease: "in" as const }, { t: 4, v: 20, ease: "hold" as const }, { t: 6, v: 0 }];

  it("tient la valeur avant la première et après la dernière clé", () => {
    near(interpolateKeyframes(kfs, -1, 99), 0);
    near(interpolateKeyframes(kfs, 9, 99), 0);
    near(interpolateKeyframes(undefined, 1, 7), 7);
    near(interpolateKeyframes([], 1, 7), 7);
  });

  it("interpole selon la courbe de la clé de départ", () => {
    near(interpolateKeyframes(kfs, 1, 0), 5); // linéaire
    near(interpolateKeyframes(kfs, 3, 0), 10 + 10 * ease("in", 0.5)); // ease in
    near(interpolateKeyframes(kfs, 5.99, 0), 20); // hold
    near(interpolateKeyframes(kfs, 6, 0), 0);
  });

  it("courbes : bornes et symétrie", () => {
    for (const k of ["linear", "in", "out", "inOut"] as const) {
      near(ease(k, 0), 0);
      near(ease(k, 1), 1);
    }
    near(ease("inOut", 0.5), 0.5);
    assert.ok(ease("in", 0.3) < 0.3 && ease("out", 0.3) > 0.3);
    near(ease("hold", 0.99), 0);
  });

  it("frameAt applique les images-clés à la transformation", () => {
    let p = ops.addKeyframe(twoClips(), { id: "A", prop: "x", t: 0, v: 0.2 });
    p = ops.addKeyframe(p, { id: "A", prop: "x", t: 2, v: 0.8 });
    const l = frameAt(p, 1).layers[0] as MediaLayer;
    near(l.transform.x, 0.5);
    near(l.transform.y, 0.5);
  });
});

describe("temps source", () => {
  it("vitesse, marche arrière, arrêt sur image", () => {
    let p = ops.addMedia(newProject("t"), { media: vid("v", 30), id: "V", inPoint: 2, duration: 8 });
    p = ops.setSpeed(p, { id: "V", speed: 2 }); // même plage source [2, 10], 4 s sur la timeline
    near((frameAt(p, 1).layers[0] as MediaLayer).sourceTime, 4);
    p = ops.setReverse(p, { id: "V", reverse: true });
    near((frameAt(p, 0).layers[0] as MediaLayer).sourceTime, 10);
    near((frameAt(p, 1).layers[0] as MediaLayer).sourceTime, 8);
    p = ops.freezeFrame(ops.setReverse(p, { id: "V", reverse: false }), { id: "V", at: 1, newId: "F" });
    const f = ops.findItem(p, "F")!.item;
    assert.ok(f.type === "media");
    near((frameAt(p, 1.5).layers[0] as MediaLayer).sourceTime, 4);
    near((frameAt(p, 3.9).layers[0] as MediaLayer).sourceTime, 4);
    if (f.type === "media") near(sourceTime(f, 100), 4);
  });
});

describe("transitions", () => {
  it("chevauchent la coupe de part et d'autre (à cheval)", () => {
    const p = ops.setTransition(twoClips(), { id: "A", kind: "dissolve", duration: 1 });
    assert.equal(frameAt(p, 3.4).layers[0].kind, "media");
    const a = frameAt(p, 3.6).layers[0] as TransitionLayer;
    assert.equal(a.kind, "transition");
    assert.equal(a.transition, "dissolve");
    near(a.progress, 0.1);
    assert.equal(a.from.item.id, "A");
    assert.equal(a.to.item.id, "B");
    // L'entrant commence 0,4 s avant son début : poignée prise avant son point d'entrée.
    near(a.to.sourceTime, 2 - 0.4);
    near(a.from.sourceTime, 1 + 3.6);
    const b = frameAt(p, 4.4).layers[0] as TransitionLayer;
    assert.equal(b.kind, "transition");
    near(b.progress, 0.9);
    // Le sortant continue 0,4 s après sa fin.
    near(b.from.sourceTime, 1 + 4.4);
    const c = frameAt(p, 4.6).layers[0] as MediaLayer;
    assert.equal(c.kind, "media");
    assert.equal(c.item.id, "B");
    assert.equal(mediaLayersOf(frameAt(p, 4)).length, 2);
    // La durée totale ne change pas.
    near(p.tracks[0].items[1].start, 4);
  });

  it("poignées bornées par le fichier source", () => {
    let p = newProject("t");
    p = ops.addMedia(p, { media: vid("a", 4), id: "A" });
    p = ops.addMedia(p, { media: vid("b", 4), id: "B" });
    p = ops.setTransition(p, { id: "A", kind: "slideLeft", duration: 1 });
    const l = frameAt(p, 4.4).layers[0] as TransitionLayer;
    assert.ok(l.from.sourceTime <= 4 && l.from.sourceTime > 3.9);
    const m = frameAt(p, 3.6).layers[0] as TransitionLayer;
    near(m.to.sourceTime, 0);
  });
});

describe("ordre des calques et textes", () => {
  it("principale, superpositions, puis textes et sous-titres", () => {
    let p = twoClips();
    p = ops.addCaptions(p, { words: [{ w: "hey", s: 0, e: 1 }], idPrefix: "c" });
    p = ops.addText(p, { text: "Title", id: "T", start: 0, duration: 3 });
    p = ops.addOverlay(p, { media: img("i"), id: "O", at: 0 });
    const kinds = frameAt(p, 0.5).layers.map((l) => (l.kind === "transition" ? "transition" : l.item.id));
    assert.deepEqual(kinds, ["A", "O", "T", "c-0"]);
    const hidden = ops.setTrack(p, { trackId: ops.findItem(p, "O")!.track.id, hidden: true });
    assert.ok(!frameAt(hidden, 0.5).layers.some((l) => l.kind === "media" && l.item.id === "O"));
  });

  it("animations d'entrée / sortie et machine à écrire", () => {
    let p = ops.addText(twoClips(), { text: "Hello world", id: "T", start: 1, duration: 3, animIn: "fade", animOut: "slideUp" });
    const t0 = frameAt(p, 1).layers.find((l) => l.kind === "text") as TextLayer;
    near(t0.opacity, 0);
    const mid = frameAt(p, 2.5).layers.find((l) => l.kind === "text") as TextLayer;
    near(mid.opacity, 1);
    near(mid.transform.y, 0.5);
    const out = frameAt(p, 3.9).layers.find((l) => l.kind === "text") as TextLayer;
    assert.ok(out.opacity < 0.5 && out.transform.y < 0.5, "la sortie monte et s'efface");
    p = ops.setText(p, { id: "T", animIn: "typewriter", animOut: "none" });
    const tw = (t: number) => (frameAt(p, t).layers.find((l) => l.kind === "text") as TextLayer).visibleChars;
    assert.equal(tw(1), 0);
    assert.ok(tw(1.2) > 0 && tw(1.2) < 11);
    assert.equal(tw(3), 11);
  });

  it("sous-titres : mot en cours", () => {
    const words = [{ w: "a", s: 1, e: 1.2 }, { w: "b", s: 1.5, e: 1.7 }, { w: "c", s: 2, e: 2.5 }];
    assert.equal(activeWordIndex(words, 0.5), -1);
    assert.equal(activeWordIndex(words, 1.1), 0);
    assert.equal(activeWordIndex(words, 1.3), 0); // le silence garde le mot précédent
    assert.equal(activeWordIndex(words, 2.2), 2);
    const p = ops.addCaptions(twoClips(), { words, idPrefix: "c" });
    const l = frameAt(p, 1.6).layers.find((x) => x.kind === "caption");
    assert.equal(l?.kind === "caption" && l.activeWord, 1);
  });
});

describe("plan audio", () => {
  it("son des vidéos, musique, fondus, ducking", () => {
    let p = twoClips();
    p = ops.addAudio(p, { media: song("m", 60), id: "M", start: 6, duration: 2 });
    p = ops.setVolume(p, { id: "A", volume: 0.8, fadeIn: 1 });
    p = { ...p, duckUnderMusic: true };
    const plan = audioPlan(p);
    assert.deepEqual(plan.map((s) => s.itemId), ["A", "B", "M"]);
    const a = plan[0];
    near(gainAt(a, 0), 0);
    near(gainAt(a, 0.5), 0.4);
    near(gainAt(a, 2), 0.8);
    const b = plan[1];
    near(gainAt(b, 5), 1);
    near(gainAt(b, 7), 0); // la musique joue : vidéo coupée
    assert.ok(gainAt(b, 5.95) > 0 && gainAt(b, 5.95) < 1, "rampe avant la musique");
    const m = plan[2];
    near(m.sourceStart, 0);
    near(gainAt(m, 7), 1);
  });

  it("exclut sourdine, arrêt sur image et vidéo sans son ; images-clés de volume", () => {
    let p = twoClips();
    p = ops.setVolume(p, { id: "A", muted: true });
    p = ops.freezeFrame(p, { id: "B", at: 5, newId: "F" });
    p = ops.addKeyframe(p, { id: "B", prop: "volume", t: 0, v: 0 });
    p = ops.addKeyframe(p, { id: "B", prop: "volume", t: 1, v: 2 });
    const plan = audioPlan(p);
    assert.ok(!plan.some((s) => s.itemId === "A" || s.itemId === "F"));
    const b = plan.find((s) => s.itemId === "B")!;
    near(gainAt(b, 4.5), 1);
    near(gainAt(b, 5), 2);
  });

  it("temps source d'un segment (vitesse et marche arrière)", () => {
    let p = ops.addMedia(newProject("t"), { media: vid("v", 30), id: "V", inPoint: 2, duration: 8 });
    p = ops.setSpeed(p, { id: "V", speed: 2 });
    let seg = audioPlan(p)[0];
    near(segmentSourceTime(seg, 1), 4);
    p = ops.setReverse(p, { id: "V", reverse: true });
    seg = audioPlan(p)[0];
    assert.ok(seg.reverse);
    near(seg.sourceEnd, 10);
    near(segmentSourceTime(seg, 1), 8);
  });
});
