// Tests des opérations pures (ops.ts) et de l'historique (history.ts).
// Lancement : npx tsx --test lib/video-editor/v2/__tests__/*.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { History } from "../history";
import { type MediaItem, type MediaRef, type Project, itemEnd, newProject, projectDuration, sourceTime } from "../model";
import * as ops from "../ops";

const vid = (id: string, duration: number, extra: Partial<MediaRef> = {}): MediaRef => ({
  id, kind: "video", name: `${id}.mp4`, source: { type: "r2", key: `k/${id}` }, duration, width: 1080, height: 1920, hasAudio: true, ...extra,
});
const img = (id: string): MediaRef => ({ id, kind: "image", name: `${id}.jpg`, source: { type: "r2", key: `k/${id}` }, width: 1080, height: 1350 });
const song = (id: string, duration: number): MediaRef => ({ id, kind: "audio", name: `${id}.mp3`, source: { type: "r2", key: `k/${id}` }, duration });

/** Gèle tout l'objet : une opération qui modifierait son entrée lèverait une TypeError. */
function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o as object)) deepFreeze(v);
  }
  return o;
}

function base(): Project {
  let p = newProject("test@example.com");
  p = ops.addMedia(p, { media: vid("a", 10), id: "A", duration: 5 });
  p = ops.addMedia(p, { media: vid("b", 6), id: "B" });
  p = ops.addMedia(p, { media: img("c"), id: "C" });
  return p;
}
const main = (p: Project) => p.tracks[0].items;
const item = (p: Project, id: string) => ops.findItem(p, id)!.item;
const media = (p: Project, id: string) => item(p, id) as MediaItem;
const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

function assertPacked(p: Project) {
  let t = 0;
  for (const it of main(p)) {
    near(it.start, t);
    t += it.duration;
  }
}

describe("piste principale aimantée", () => {
  it("ajoute bout à bout, sans trou", () => {
    const p = base();
    assert.deepEqual(main(p).map((i) => [i.id, i.start, i.duration]), [["A", 0, 5], ["B", 5, 6], ["C", 11, ops.DEFAULT_IMAGE_DURATION]]);
    near(projectDuration(p), 14);
  });

  it("insère à la coupe la plus proche de `at` ou à l'index donné", () => {
    let p = base();
    p = ops.addMedia(p, { media: img("d"), id: "D", at: 5.4 });
    assert.deepEqual(main(p).map((i) => i.id), ["A", "D", "B", "C"]);
    p = ops.addMedia(p, { media: img("e"), id: "E", index: 0 });
    assert.equal(main(p)[0].id, "E");
    assertPacked(p);
  });

  it("referme le trou après une suppression", () => {
    const p = ops.remove(base(), { id: "B" });
    assert.deepEqual(main(p).map((i) => [i.id, i.start]), [["A", 0], ["C", 5]]);
  });

  it("réordonne selon la position de dépôt", () => {
    const p = ops.moveItem(base(), { id: "C", start: 0 });
    assert.deepEqual(main(p).map((i) => i.id), ["C", "A", "B"]);
    assertPacked(p);
    // A (5 s) déposé à 3 s : son centre (5,5 s) tombe entre ceux de B (3 s) et C (7,5 s).
    const q = ops.moveItem(base(), { id: "A", start: 3 });
    assert.deepEqual(main(q).map((i) => i.id), ["B", "A", "C"]);
    const r = ops.moveItem(base(), { id: "A", start: 10 });
    assert.deepEqual(main(r).map((i) => i.id), ["B", "C", "A"]);
  });

  it("passe d'une piste à l'autre (principale ↔ superposition)", () => {
    let p = ops.addOverlay(base(), { media: vid("o", 4), id: "O", at: 2 });
    const ovTrack = p.tracks.find((t) => t.kind === "overlay")!;
    assert.equal(media(p, "O").transform.scale, ops.OVERLAY_SCALE);
    p = ops.moveItem(p, { id: "B", trackId: ovTrack.id, start: 8 });
    assert.deepEqual(main(p).map((i) => i.id), ["A", "C"]);
    assertPacked(p);
    const ov = p.tracks.filter((t) => t.kind === "overlay").flatMap((t) => t.items.map((i) => i.id));
    assert.ok(ov.includes("B") && ov.includes("O"));
    p = ops.moveItem(p, { id: "O", trackId: p.tracks[0].id, start: 0 });
    assert.equal(main(p)[0].id, "O");
    assert.equal(media(p, "O").transform.scale, 1);
    assertPacked(p);
  });

  it("une superposition qui chevauche passe sur une autre piste", () => {
    let p = ops.addOverlay(base(), { media: vid("o", 4), id: "O1", at: 0 });
    p = ops.addOverlay(p, { media: vid("o", 4), id: "O2", at: 2 });
    const t1 = ops.findItem(p, "O1")!.trackIndex, t2 = ops.findItem(p, "O2")!.trackIndex;
    assert.notEqual(t1, t2);
    p = ops.moveItem(p, { id: "O2", start: 5 });
    // Les pistes vides disparaissent ; les deux éléments peuvent partager une piste.
    assert.ok(p.tracks.every((t, i) => i === 0 || t.items.length > 0));
  });
});

describe("découpe, glissement, vitesse", () => {
  it("split conserve le temps source de part et d'autre", () => {
    let p = ops.addMedia(newProject("x"), { media: vid("v", 20), id: "V", inPoint: 1, duration: 8 });
    p = ops.setSpeed(p, { id: "V", speed: 2 }); // 8 s → 4 s, source [1, 17]
    const orig = media(p, "V");
    near(orig.duration, 4);
    const q = ops.split(p, { id: "V", at: 1.5, newId: "V2" });
    const L = media(q, "V"), R = media(q, "V2");
    near(L.duration, 1.5);
    near(R.start, 1.5);
    near(R.duration, 2.5);
    near(R.inPoint, 1 + 1.5 * 2);
    for (const t of [0.2, 1.2, 1.49]) near(sourceTime(L, t), sourceTime(orig, t));
    for (const t of [1.51, 3, 3.9]) near(sourceTime(R, t), sourceTime(orig, t));
  });

  it("split d'un clip à l'envers", () => {
    let p = ops.addMedia(newProject("x"), { media: vid("v", 20), id: "V", inPoint: 2, duration: 6 });
    p = ops.setReverse(p, { id: "V", reverse: true });
    const orig = media(p, "V");
    const q = ops.split(p, { id: "V", at: 2, newId: "V2" });
    const L = media(q, "V"), R = media(q, "V2");
    near(L.inPoint, 2 + 4);
    near(R.inPoint, 2);
    for (const t of [0.1, 1.9]) near(sourceTime(L, t), sourceTime(orig, t));
    for (const t of [2.1, 5.9]) near(sourceTime(R, t), sourceTime(orig, t));
  });

  it("split refuse un point hors de l'élément et décale les images-clés", () => {
    let p = base();
    assert.throws(() => ops.split(p, { id: "A", at: 5.05 }), /inside the item/);
    p = ops.addKeyframe(p, { id: "A", prop: "scale", t: 0, v: 1 });
    p = ops.addKeyframe(p, { id: "A", prop: "scale", t: 4, v: 2 });
    p = ops.split(p, { id: "A", at: 2, newId: "A2" });
    assert.deepEqual(item(p, "A2").keyframes?.scale?.map((k) => k.t), [-2, 2]);
    assert.equal(media(p, "A").transition, undefined);
  });

  it("trimStart / trimEnd : bornes du média, durée minimale, piste repackée", () => {
    let p = base();
    p = ops.trimStart(p, { id: "A", delta: 1 });
    near(media(p, "A").inPoint, 1);
    near(media(p, "A").duration, 4);
    near(media(p, "B").start, 4);
    // On ne peut pas reculer avant le début du fichier.
    p = ops.trimStart(p, { id: "A", delta: -5 });
    near(media(p, "A").inPoint, 0);
    near(media(p, "A").duration, 5);
    // Ni dépasser la fin du fichier (10 s).
    p = ops.trimEnd(p, { id: "A", delta: 100 });
    near(media(p, "A").duration, 10);
    p = ops.trimEnd(p, { id: "A", delta: -100 });
    near(media(p, "A").duration, ops.MIN_DURATION);
    // Une photo s'allonge librement.
    p = ops.trimEnd(p, { id: "C", delta: 7 });
    near(media(p, "C").duration, ops.DEFAULT_IMAGE_DURATION + 7);
    assertPacked(p);
  });

  it("trim d'un clip à l'envers : le bord gauche mange le haut de la source", () => {
    let p = ops.addMedia(newProject("x"), { media: vid("v", 10), id: "V", inPoint: 2, duration: 4 });
    p = ops.setReverse(p, { id: "V", reverse: true });
    const q = ops.trimStart(p, { id: "V", delta: 1 });
    near(media(q, "V").inPoint, 2);
    near(media(q, "V").duration, 3);
    near(sourceTime(media(q, "V"), 0), 5);
    const r = ops.trimEnd(p, { id: "V", delta: -1 });
    near(media(r, "V").inPoint, 3);
    near(sourceTime(media(r, "V"), 0), 6);
    const s = ops.trimEnd(p, { id: "V", delta: 10 });
    near(media(s, "V").inPoint, 0);
    near(media(s, "V").duration, 6);
  });

  it("trim hors piste principale bloqué par le voisin", () => {
    let p = ops.addText(base(), { text: "one", id: "T1", start: 0, duration: 2 });
    p = ops.addText(p, { text: "two", id: "T2", start: 3, duration: 2 });
    assert.equal(ops.findItem(p, "T1")!.trackIndex, ops.findItem(p, "T2")!.trackIndex);
    p = ops.trimEnd(p, { id: "T1", delta: 5 });
    near(itemEnd(item(p, "T1")), 3);
    p = ops.trimStart(p, { id: "T2", delta: -5 });
    near(item(p, "T2").start, 3);
  });

  it("slip décale le contenu sans changer la durée", () => {
    let p = ops.addMedia(newProject("x"), { media: vid("v", 10), id: "V", duration: 4 });
    p = ops.slip(p, { id: "V", delta: 3 });
    near(media(p, "V").inPoint, 3);
    near(media(p, "V").duration, 4);
    p = ops.slip(p, { id: "V", delta: 100 });
    near(media(p, "V").inPoint, 6);
    p = ops.slip(p, { id: "V", delta: -100 });
    near(media(p, "V").inPoint, 0);
    assert.throws(() => ops.slip(base(), { id: "C", delta: 1 }), /photo/);
  });

  it("setSpeed garde la plage source et adapte durée et images-clés", () => {
    let p = ops.addKeyframe(base(), { id: "A", prop: "opacity", t: 4, v: 0.5 });
    p = ops.setSpeed(p, { id: "A", speed: 2 });
    near(media(p, "A").duration, 2.5);
    near(item(p, "A").keyframes!.opacity![0].t, 2);
    near(media(p, "B").start, 2.5);
    p = ops.setSpeed(p, { id: "A", speed: 0.5 });
    near(media(p, "A").duration, 10);
    assert.throws(() => ops.setSpeed(p, { id: "A", speed: 0 }), /speed/);
    assert.throws(() => ops.setSpeed(p, { id: "C", speed: 2 }), /Speed only/);
  });

  it("freezeFrame insère une image fixe au bon temps source", () => {
    let p = ops.addMedia(newProject("x"), { media: vid("v", 20), id: "V", inPoint: 2, duration: 6 });
    p = ops.freezeFrame(p, { id: "V", at: 2.5, newId: "F" });
    const ids = main(p).map((i) => i.id);
    assert.equal(ids.length, 3);
    assert.equal(ids[1], "F");
    const f = media(p, "F");
    assert.ok(f.freeze);
    near(f.start, 2.5);
    near(f.inPoint, 4.5);
    near(f.duration, ops.DEFAULT_FREEZE_DURATION);
    near(projectDuration(p), 6 + ops.DEFAULT_FREEZE_DURATION);
    near(sourceTime(f, 3), 4.5);
    near(sourceTime(f, 5.4), 4.5);
    assertPacked(p);
  });

  it("freezeFrame sur une superposition pousse la suite de la piste", () => {
    let p = ops.addOverlay(base(), { media: vid("o", 10), id: "O", at: 1, duration: 4 });
    p = ops.addOverlay(p, { media: img("i"), id: "I", at: 5, duration: 2 });
    assert.equal(ops.findItem(p, "O")!.trackIndex, ops.findItem(p, "I")!.trackIndex);
    p = ops.freezeFrame(p, { id: "O", at: 3, duration: 1, newId: "F" });
    near(item(p, "F").start, 3);
    near(item(p, "I").start, 6);
  });
});

describe("réglages et validation", () => {
  it("n'altère jamais l'entrée", () => {
    const p = deepFreeze(base());
    const steps: ((q: Project) => Project)[] = [
      (q) => ops.split(q, { id: "B", at: 7 }),
      (q) => ops.trimStart(q, { id: "A", delta: 1 }),
      (q) => ops.trimEnd(q, { id: "B", delta: -1 }),
      (q) => ops.moveItem(q, { id: "C", start: 0 }),
      (q) => ops.setSpeed(q, { id: "B", speed: 3 }),
      (q) => ops.setReverse(q, { id: "B", reverse: true }),
      (q) => ops.freezeFrame(q, { id: "A", at: 1 }),
      (q) => ops.setVolume(q, { id: "A", volume: 1.5, fadeIn: 0.5 }),
      (q) => ops.setTransform(q, { id: "A", transform: { x: 0.3, rotation: 20 } }),
      (q) => ops.setCrop(q, { id: "A", crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 } }),
      (q) => ops.setAdjust(q, { id: "A", adjust: { brightness: 20, vignette: 30 } }),
      (q) => ops.setFilter(q, { id: "A", filter: "clarendon", intensity: 0.7 }),
      (q) => ops.setEffect(q, { id: "A", effect: "vhs" }),
      (q) => ops.setTransition(q, { id: "A", kind: "dissolve", duration: 0.6 }),
      (q) => ops.setChromaKey(q, { id: "A", chromaKey: { color: "#00ff00", similarity: 0.4, smoothness: 0.1 } }),
      (q) => ops.setCutout(q, { id: "A", cutout: true }),
      (q) => ops.setVoiceFx(q, { id: "A", voiceFx: "robot" }),
      (q) => ops.addKeyframe(q, { id: "A", prop: "x", t: 1 }),
      (q) => ops.extractAudio(q, { id: "B" }),
      (q) => ops.duplicate(q, { id: "B" }),
      (q) => ops.replaceMedia(q, { id: "B", media: vid("z", 2) }),
      (q) => ops.slip(q, { id: "A", delta: 2 }),
      (q) => ops.addText(q, { text: "Hello" }),
      (q) => ops.addAudio(q, { media: song("m", 30), start: 1 }),
      (q) => ops.setRatio(q, { ratio: "4:5" }),
      (q) => ops.setBackground(q, { color: "#112233" }),
      (q) => ops.remove(q, { id: "C" }),
    ];
    for (const step of steps) step(p);
  });

  it("refuse les ids et valeurs invalides", () => {
    const p = base();
    assert.throws(() => ops.remove(p, { id: "nope" }), /Item not found/);
    assert.throws(() => ops.setFilter(p, { id: "A", filter: "sepia-x" }), /filter must be one of/);
    assert.throws(() => ops.setVolume(p, { id: "A", volume: 3 }), /volume/);
    assert.throws(() => ops.setVolume(p, { id: "A", volume: Number.NaN }), /finite/);
    assert.throws(() => ops.setEffect(p, { id: "A", effect: "laser" as never }), /effect/);
    assert.throws(() => ops.setRatio(p, { ratio: "2:1" as never }), /ratio/);
    assert.throws(() => ops.addMedia(p, { media: vid("a", 10), id: "A" }), /already exists/);
    assert.throws(() => ops.setCrop(p, { id: "A", crop: { x: 0.6, y: 0, w: 0.6, h: 1 } }), /inside/);
    assert.throws(() => ops.setReverse(p, { id: "C", reverse: true }), /videos/);
  });

  it("setTransition exige un élément suivant et borne la durée", () => {
    let p = base();
    assert.throws(() => ops.setTransition(p, { id: "C", kind: "fade" }), /next item/);
    p = ops.setTransition(p, { id: "A", kind: "slideLeft", duration: 5 });
    near(media(p, "A").transition!.duration, 5); // bornée par A (5 s) et B (6 s)
    p = ops.setTransition(p, { id: "B", kind: "fade", duration: 5 });
    near(media(p, "B").transition!.duration, ops.DEFAULT_IMAGE_DURATION);
    p = ops.setTransition(p, { id: "A", kind: "none" });
    assert.equal(media(p, "A").transition, undefined);
  });

  it("addKeyframe fige la valeur courante, removeKeyframe la retire", () => {
    let p = ops.addKeyframe(base(), { id: "A", prop: "x", t: 0, v: 0 });
    p = ops.addKeyframe(p, { id: "A", prop: "x", t: 4, v: 1 });
    p = ops.addKeyframe(p, { id: "A", prop: "x", t: 2 });
    assert.deepEqual(item(p, "A").keyframes!.x!.map((k) => [k.t, k.v]), [[0, 0], [2, 0.5], [4, 1]]);
    p = ops.addKeyframe(p, { id: "A", prop: "x", t: 2, v: 0.8, ease: "inOut" });
    assert.equal(item(p, "A").keyframes!.x!.length, 3);
    p = ops.removeKeyframe(p, { id: "A", prop: "x", t: 2 });
    assert.equal(item(p, "A").keyframes!.x!.length, 2);
    assert.throws(() => ops.removeKeyframe(p, { id: "A", prop: "x", t: 3 }), /No keyframe/);
    p = ops.removeKeyframe(ops.removeKeyframe(p, { id: "A", prop: "x", t: 0 }), { id: "A", prop: "x", t: 4 });
    assert.equal(item(p, "A").keyframes, undefined);
  });

  it("extractAudio crée l'audio et coupe le son de la vidéo", () => {
    const p = ops.extractAudio(base(), { id: "B", newId: "BA" });
    const a = item(p, "BA");
    assert.equal(a.type, "audio");
    assert.equal(a.type === "audio" && a.role, "extracted");
    near(a.start, 5);
    near(a.duration, 6);
    assert.ok(media(p, "B").muted);
    assert.throws(() => ops.extractAudio(p, { id: "C" }), /Only videos/);
  });

  it("replaceMedia raccourcit si le nouveau média est trop court", () => {
    const p = ops.replaceMedia(base(), { id: "B", media: vid("short", 2.5) });
    near(media(p, "B").duration, 2.5);
    assert.equal(media(p, "B").mediaId, "short");
    assert.ok(p.media.short);
    assertPacked(p);
  });

  it("duplicate place la copie juste après", () => {
    let p = ops.duplicate(base(), { id: "A", newId: "A2" });
    assert.deepEqual(main(p).map((i) => i.id), ["A", "A2", "B", "C"]);
    p = ops.addText(p, { text: "hi", id: "T", start: 1, duration: 2 });
    p = ops.duplicate(p, { id: "T", newId: "T2" });
    near(item(p, "T2").start, 3);
  });
});

describe("sous-titres, audio, aimantation", () => {
  const words = [
    { w: "Hello", s: 0.0, e: 0.3 }, { w: "there", s: 0.35, e: 0.6 }, { w: "my", s: 0.65, e: 0.8 },
    { w: "friend.", s: 0.85, e: 1.2 }, { w: "Long", s: 2.5, e: 2.8 }, { w: "pause", s: 2.85, e: 3.1 },
  ];

  it("addCaptions découpe en phrases (ponctuation, silence, nombre de mots)", () => {
    const p = ops.addCaptions(base(), { words, maxWords: 3, idPrefix: "cap" });
    const tr = p.tracks.find((t) => t.kind === "caption")!;
    const phrases = tr.items.map((i) => (i.type === "caption" ? i.words.map((w) => w.w).join(" ") : ""));
    assert.deepEqual(phrases, ["Hello there my", "friend.", "Long pause"]);
    near(tr.items[0].start, 0);
    near(tr.items[2].start, 2.5);
    const q = ops.addCaptions(p, { words: words.slice(0, 2), replace: true });
    assert.equal(q.tracks.filter((t) => t.kind === "caption").length, 1);
  });

  it("déplacer un sous-titre déplace ses mots (temps absolus)", () => {
    let p = ops.addCaptions(base(), { words, maxWords: 4, idPrefix: "cap" });
    p = ops.moveItem(p, { id: "cap-0", start: 1 });
    const c = item(p, "cap-0");
    assert.ok(c.type === "caption");
    near(c.type === "caption" ? c.words[0].s : NaN, 1);
  });

  it("snapPoints : bords et beats convertis en temps de timeline", () => {
    let p = ops.addAudio(base(), { media: song("m", 60), id: "M", start: 2, inPoint: 10 });
    p = ops.setBeats(p, { id: "M", beats: [10.5, 11, 9, 100] });
    const pts = ops.snapPoints(p);
    for (const x of [0, 5, 11, 14, 2, 2.5, 3]) assert.ok(pts.includes(x), `missing ${x}`);
    assert.ok(!pts.includes(1)); // beat 9 s : avant l'entrée de l'élément
    assert.ok(!ops.snapPoints(p, "A").includes(5) || main(p)[1].start === 5);
  });

  it("itemsAt et mainItemAt", () => {
    const p = ops.addText(base(), { text: "x", id: "T", start: 4, duration: 3 });
    assert.equal(ops.mainItemAt(p, 5.5)?.id, "B");
    assert.deepEqual(ops.itemsAt(p, 4.5).map((r) => r.item.id).sort(), ["A", "T"]);
    assert.equal(ops.mainItemAt(p, 100), null);
  });
});

describe("historique", () => {
  it("annuler / rétablir", () => {
    const h = new History(base());
    const p0 = h.present;
    h.apply((p) => ops.remove(p, { id: "B" }));
    const p1 = h.present;
    h.apply((p) => ops.setRatio(p, { ratio: "1:1" }));
    assert.equal(h.undo(), p1);
    assert.equal(h.undo(), p0);
    assert.equal(h.undo(), null);
    assert.equal(h.redo(), p1);
    assert.ok(h.canRedo);
    h.apply((p) => ops.setBackground(p, { color: "#FFFFFF" }));
    assert.ok(!h.canRedo, "un nouveau changement efface le rétablir");
  });

  it("un geste continu = une seule étape", () => {
    const h = new History(base());
    const p0 = h.present;
    h.begin();
    for (let i = 1; i <= 20; i++) h.update(ops.setVolume(h.present, { id: "A", volume: i / 10 }));
    h.commit();
    assert.equal(h.sizes.past, 1);
    near(media(h.present, "A").volume, 2);
    assert.equal(h.undo(), p0);
    // Un geste sans changement ne crée pas d'étape.
    h.begin();
    h.commit();
    assert.equal(h.sizes.past, 0);
    // cancel revient à l'état d'avant le geste.
    h.begin();
    h.update(ops.remove(h.present, { id: "A" }));
    h.cancel();
    assert.equal(h.present, p0);
    // push pendant un geste reste dans le même groupe.
    h.begin();
    h.push(ops.remove(h.present, { id: "A" }));
    h.push(ops.remove(h.present, { id: "B" }));
    h.commit();
    assert.equal(h.sizes.past, 1);
  });

  it("plafonne la pile à 100 étapes et notifie les abonnés", () => {
    const h = new History<number>(0);
    let calls = 0;
    const off = h.subscribe(() => { calls++; });
    for (let i = 1; i <= 150; i++) h.push(i);
    assert.equal(h.sizes.past, 100);
    assert.equal(calls, 150);
    off();
    h.push(999);
    assert.equal(calls, 150);
    assert.equal(h.getSnapshot(), 999);
  });
});

describe("presse-papiers et calques", () => {
  it("colle un clip de la piste principale à la coupe la plus proche", () => {
    const p = deepFreeze(base());
    const q = ops.pasteItem(p, { item: item(p, "C"), at: 5.2, main: true, newId: "C2" });
    assert.deepEqual(main(q).map((x) => x.id), ["A", "C2", "B", "C"]);
    assertPacked(q);
  });

  it("colle un texte à la tête de lecture et un clip d'un autre projet avec sa fiche", () => {
    let p = ops.addText(base(), { text: "Hi", id: "T", start: 1 });
    p = deepFreeze(p);
    const q = ops.pasteItem(p, { item: item(p, "T"), at: 7, newId: "T2" });
    assert.equal(item(q, "T2").start, 7);
    assert.equal(ops.findItem(q, "T2")!.track.kind, "text");
    const other = newProject("x@example.com");
    assert.throws(() => ops.pasteItem(other, { item: item(p, "A"), at: 0, main: true }), /media of this item is missing/);
    const r = ops.pasteItem(other, { item: item(p, "A"), at: 0, main: true, media: p.media.a, newId: "A2" });
    assert.equal(r.media.a.id, "a");
    assert.equal(main(r)[0].id, "A2");
  });

  it("passe une superposition devant puis derrière celle qui la chevauche", () => {
    let p = ops.addOverlay(base(), { media: img("o1"), id: "O1", at: 0, duration: 4 });
    p = ops.addOverlay(p, { media: img("o2"), id: "O2", at: 1, duration: 4 });
    p = deepFreeze(p);
    const idx = (q: Project, id: string) => ops.findItem(q, id)!.trackIndex;
    assert.ok(idx(p, "O2") > idx(p, "O1"));
    const q = ops.shiftLayer(p, { id: "O1", dir: 1 });
    assert.ok(idx(q, "O1") > idx(q, "O2"));
    assert.throws(() => ops.shiftLayer(q, { id: "O1", dir: 1 }), /already in front/);
    const r = ops.shiftLayer(q, { id: "O1", dir: -1 });
    assert.ok(idx(r, "O1") < idx(r, "O2"));
    assert.throws(() => ops.shiftLayer(r, { id: "O1", dir: -1 }), /already at the back/);
    assert.throws(() => ops.shiftLayer(r, { id: "A", dir: 1 }), /main track/);
  });
});
