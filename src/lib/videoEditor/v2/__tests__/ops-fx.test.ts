// Tests des opérations Retouch (setFx, copyFxToAll) et du fx dans les presets de clip.
// Lancement : npm run video-editor:test (Lab : les tests FR des messages, liés au dictionnaire du CRM, sont retirés)
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type MediaItem, type MediaRef, type Project, newProject } from "../model";
import * as ops from "../ops";
import { applyCard, cardById, readFx, replaceFxPatch } from "../fx/schema";
import type { ClipFx } from "../fx/types";

const vid = (id: string, duration: number): MediaRef => ({ id, kind: "video", name: `${id}.mp4`, source: { type: "r2", key: `k/${id}` }, duration, width: 1080, height: 1920, hasAudio: true });
const img = (id: string): MediaRef => ({ id, kind: "image", name: `${id}.jpg`, source: { type: "r2", key: `k/${id}` }, width: 1080, height: 1350 });
const media = (p: Project, id: string) => ops.findItem(p, id)!.item as MediaItem;
const LUT_ID = "f".repeat(64);

/** Gèle tout l'objet : une opération qui modifierait son entrée lèverait une TypeError. */
function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o as object)) deepFreeze(v);
  }
  return o;
}

/** A (vidéo 0–5 s), B (vidéo), C (photo), D (vidéo figée) ; S = superposition. */
function base(): Project {
  let p = newProject("test@example.com");
  p = ops.addMedia(p, { media: vid("a", 10), id: "A", duration: 5 });
  p = ops.addMedia(p, { media: vid("b", 6), id: "B" });
  p = ops.addMedia(p, { media: img("c"), id: "C" });
  p = ops.addMedia(p, { media: vid("d", 8), id: "D" });
  p = ops.freezeFrame(p, { id: "D", at: media(p, "D").start + 1 });
  p = ops.addOverlay(p, { media: img("s"), id: "S", at: 1, duration: 2 });
  return p;
}

function frozenId(p: Project): string {
  const it = p.tracks[0].items.find((x) => x.type === "media" && x.freeze);
  assert.ok(it, "a frozen clip exists");
  return it!.id;
}

describe("setFx", () => {
  it("merges a patch without touching its input", () => {
    const p = deepFreeze(base());
    const before = JSON.stringify(p);
    const q = ops.setFx(p, { id: "A", fx: { body: { waist: 20 }, grain: { amount: 30 } } });
    assert.equal(JSON.stringify(p), before);
    assert.deepEqual(media(q, "A").fx, { body: { waist: 20 }, grain: { amount: 30 } });
    const r = ops.setFx(q, { id: "A", fx: { body: { hips: 10 }, grain: { amount: 0 }, color: { hsl: { red: { h: 12 } } } } });
    assert.deepEqual(media(r, "A").fx, { body: { waist: 20, hips: 10 }, color: { hsl: { red: { h: 12 } } } });
    assert.equal(media(r, "B").fx, undefined, "other clips untouched");
    assert.equal(r.tracks[0].items[1], q.tracks[0].items[1], "structural sharing");
  });

  it("null removes everything, a neutral result removes the field", () => {
    let p = ops.setFx(base(), { id: "A", fx: { skin: { smooth: 30 } } });
    const cleared = ops.setFx(p, { id: "A", fx: null });
    assert.ok(!("fx" in media(cleared, "A")));
    p = ops.setFx(p, { id: "A", fx: { skin: { smooth: 0 } } });
    assert.ok(!("fx" in media(p, "A")), "neutral fx is not stored");
    const same = base();
    assert.equal(ops.setFx(same, { id: "A", fx: null }), same, "nothing to remove");
    assert.deepEqual(media(ops.setFx(base(), { id: "A", fx: { grain: { size: 50 } } }), "A").fx, { grain: { size: 50 } }, "a lone choice is kept");
  });

  it("validates strictly with readable messages", () => {
    const p = base();
    assert.throws(() => ops.setFx(p, { id: "A", fx: { body: { waist: 101 } } }), { message: "Body waist must be between -100 and 100." });
    assert.throws(() => ops.setFx(p, { id: "A", fx: { lut: { intensity: 40 } } }), { message: "Import a LUT first." });
    assert.throws(() => ops.setFx(p, { id: "A", fx: "x" as never }), { message: "Retouch settings must be an object or null." });
    assert.throws(() => ops.setFx(p, { id: "nope", fx: null }), /Item not found/);
    const withText = ops.addText(p, { text: "hi", id: "T", start: 0, duration: 1 });
    assert.throws(() => ops.setFx(withText, { id: "T", fx: { body: { waist: 1 } } }), { message: "This operation needs a video or photo item." });
  });

  it("refuses stabilization on a photo or a frozen clip", () => {
    const p = base();
    assert.throws(() => ops.setFx(p, { id: "C", fx: { stabilize: { mode: "smooth" } } }), { message: "Stabilization works on videos only." });
    assert.throws(() => ops.setFx(p, { id: frozenId(p), fx: { stabilize: { mode: "lock" } } }), { message: "Stabilization works on videos only." });
    // « off » ne demande rien : accepté (forme canonique vide).
    assert.equal(media(ops.setFx(p, { id: "C", fx: { stabilize: { mode: "off" }, grain: { amount: 5 } } }), "C").fx?.stabilize, undefined);
    // Un clip vidéo figé APRÈS coup garde sa stabilisation sans bloquer les autres réglages.
    let q = ops.setFx(p, { id: "B", fx: { stabilize: { mode: "smooth" } } });
    q = ops.freezeFrame(q, { id: "B", at: media(q, "B").start + 1 });
    const fz = q.tracks[0].items.find((x) => x.type === "media" && x.freeze && x.mediaId === "b")!;
    const r = ops.setFx(q, { id: fz.id, fx: { skin: { smooth: 20 } } });
    assert.equal(media(r, fz.id).fx?.skin?.smooth, 20);
  });

  it("a card applied through replaceFxPatch lands exactly", () => {
    let p = ops.setFx(base(), { id: "A", fx: { body: { waist: 5 }, grain: { amount: 90, size: 10 } } });
    const next = applyCard(readFx(media(p, "A")), cardById("film-35")!);
    p = ops.setFx(p, { id: "A", fx: replaceFxPatch(next) });
    assert.deepEqual(media(p, "A").fx, next);
    assert.equal(media(p, "A").fx?.grain?.size, undefined, "the card replaced the grain part");
  });
});

describe("copyFxToAll", () => {
  it("copies the fx to every main clip, without stabilization on stills", () => {
    let p = base();
    const fx: ClipFx = { skin: { smooth: 30 }, stabilize: { mode: "smooth", strength: 60 }, lut: { id: LUT_ID, name: "Teal", size: 17 } };
    p = ops.setFx(p, { id: "A", fx });
    p = ops.setFx(p, { id: "S", fx: { grain: { amount: 40 } } });
    deepFreeze(p);
    const q = ops.copyFxToAll(p, { fromId: "A" });
    assert.deepEqual(media(q, "B").fx, media(q, "A").fx);
    assert.notEqual(media(q, "B").fx, media(q, "A").fx, "deep copy");
    assert.notEqual(media(q, "B").fx!.skin, media(q, "A").fx!.skin);
    assert.deepEqual(media(q, "C").fx, { skin: { smooth: 30 }, lut: { id: LUT_ID, name: "Teal", size: 17 } });
    assert.equal(media(q, frozenId(q)).fx?.stabilize, undefined);
    assert.deepEqual(media(q, "S").fx, { grain: { amount: 40 } }, "overlays are not main clips");
  });

  it("a stills-only stabilize source clears the photos; a neutral source clears every clip", () => {
    let p = base();
    p = ops.setFx(p, { id: "A", fx: { stabilize: { mode: "lock" } } });
    p = ops.setFx(p, { id: "C", fx: { grain: { amount: 10 } } });
    const q = ops.copyFxToAll(p, { fromId: "A" });
    assert.ok(!("fx" in media(q, "C")));
    assert.deepEqual(media(q, "B").fx, { stabilize: { mode: "lock" } });
    const cleared = ops.copyFxToAll(q, { fromId: "C" });
    for (const it of cleared.tracks[0].items) assert.ok(!("fx" in it), it.id);
    const empty = base();
    assert.equal(ops.copyFxToAll(empty, { fromId: "A" }), empty, "nothing to change");
  });

  it("respects a locked main track", () => {
    let p = ops.setFx(base(), { id: "S", fx: { grain: { amount: 40 } } });
    p = ops.setTrack(p, { trackId: p.tracks[0].id, locked: true });
    assert.throws(() => ops.copyFxToAll(p, { fromId: "S" }), { message: "This track is locked." });
  });
});

describe("fx follows the clip", () => {
  it("split and duplicate carry fx", () => {
    let p = ops.setFx(base(), { id: "A", fx: { face: { eyes: 10 } } });
    p = ops.split(p, { id: "A", at: 2, newId: "A2" });
    assert.deepEqual(media(p, "A").fx, { face: { eyes: 10 } });
    assert.deepEqual(media(p, "A2").fx, { face: { eyes: 10 } });
    p = ops.duplicate(p, { id: "A2", newId: "A3" });
    assert.deepEqual(media(p, "A3").fx, { face: { eyes: 10 } });
  });

  it("extractPreset and applyPreset carry fx", () => {
    let p = ops.setFx(base(), { id: "A", fx: { skin: { smooth: 30 }, stabilize: { mode: "smooth" } } });
    const pr = ops.extractPreset(p, { id: "A" });
    assert.deepEqual(pr.look.fx, { skin: { smooth: 30 }, stabilize: { mode: "smooth" } });
    assert.notEqual(pr.look.fx, media(p, "A").fx, "copied");
    p = ops.applyPreset(p, { id: "B", preset: pr });
    assert.deepEqual(media(p, "B").fx, { skin: { smooth: 30 }, stabilize: { mode: "smooth" } });
    p = ops.applyPreset(p, { id: "C", preset: pr });
    assert.deepEqual(media(p, "C").fx, { skin: { smooth: 30 } }, "a photo gets no stabilization");
    const fz = frozenId(p);
    p = ops.applyPreset(p, { id: fz, preset: pr });
    assert.deepEqual(media(p, fz).fx, { skin: { smooth: 30 } });
  });

  it("applyPreset normalises a stored template leniently and drops invalid fx silently", () => {
    const p = ops.setFx(base(), { id: "B", fx: { grain: { amount: 12 } } });
    const pr = ops.extractPreset(p, { id: "A" });
    const messy = { ...pr, look: { ...pr.look, fx: { body: { waist: 400, tummy: 3 }, sparkle: true } as unknown as ClipFx } };
    assert.deepEqual(media(ops.applyPreset(p, { id: "A", preset: messy }), "A").fx, { body: { waist: 100 } });
    const junk = { ...pr, look: { ...pr.look, fx: "glitter" as unknown as ClipFx } };
    const q = ops.applyPreset(p, { id: "B", preset: junk });
    assert.deepEqual(media(q, "B").fx, { grain: { amount: 12 } }, "invalid fx dropped: the clip keeps its own");
    const onlyStab = { ...pr, look: { ...pr.look, fx: { stabilize: { mode: "lock" } } as ClipFx } };
    assert.equal(media(ops.applyPreset(p, { id: "C", preset: onlyStab }), "C").fx, undefined);
  });

  it("projects and templates without fx stay unchanged", () => {
    const p = base();
    const pr = ops.extractPreset(p, { id: "A" });
    assert.ok(!("fx" in pr.look));
    const q = ops.applyPreset(p, { id: "B", preset: pr });
    for (const it of q.tracks.flatMap((t) => t.items)) assert.ok(!("fx" in it), it.id);
    // Un modèle enregistré avant Retouch (sans clé fx) garde l'fx du clip visé.
    const r = ops.setFx(p, { id: "B", fx: { film: { fade: 20 } } });
    assert.deepEqual(media(ops.applyPreset(r, { id: "B", preset: pr }), "B").fx, { film: { fade: 20 } });
    assert.ok(ops.PRESET_LOOK_KEYS.includes("fx"));
  });
});
