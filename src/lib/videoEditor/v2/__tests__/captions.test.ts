// Tests des sous-titres automatiques (captions.ts) et des opérations de
// l'étape 2 (ops.ts : découpage 4 mots / 24 caractères, texte, chercher /
// remplacer, emplacements de modèle).
// Lancement : npx tsx --test lib/video-editor/v2/__tests__/*.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { speechItems, speechRanges, wordsOnTimeline } from "../captions";
import { type CaptionItem, type CaptionWord, type MediaRef, type Project, newProject, projectDuration } from "../model";
import * as ops from "../ops";

const vid = (id: string, duration: number, extra: Partial<MediaRef> = {}): MediaRef => ({
  id, kind: "video", name: `${id}.mp4`, source: { type: "r2", key: `k/${id}` }, duration, hasAudio: true, ...extra,
});
const voice = (id: string, duration: number): MediaRef => ({ id, kind: "audio", name: `${id}.webm`, source: { type: "r2", key: `k/${id}` }, duration });
const W = (w: string, s: number, e: number): CaptionWord => ({ w, s, e });
const captions = (p: Project) => p.tracks.flatMap((t) => t.items).filter((x): x is CaptionItem => x.type === "caption");

describe("chunkWords (phrases à la Reels)", () => {
  it("4 mots et 24 caractères au plus, coupure sur un silence et une fin de phrase", () => {
    const words = [
      W("Honestly", 0, 0.4), W("this", 0.4, 0.6), W("is", 0.6, 0.7), W("unbelievable", 0.7, 1.3), // 8+1+4+1+2+1+12 = 29 > 24
      W("ok.", 1.4, 1.6), W("Next", 1.7, 1.9),
      W("after", 3, 3.2), // silence de 1,1 s
    ];
    const ph = ops.chunkWords(words, 4, 0.6, 24).map((x) => x.map((w) => w.w).join(" "));
    assert.deepEqual(ph, ["Honestly this is", "unbelievable ok.", "Next", "after"]);
  });
  it("un mot plus long que la limite reste seul", () => {
    const ph = ops.chunkWords([W("a", 0, 0.1), W("supercalifragilisticexpialidocious", 0.1, 1), W("b", 1, 1.1)], 4, 0.6, 24);
    assert.deepEqual(ph.map((x) => x.length), [1, 1, 1]);
  });
});

describe("wordsOnTimeline", () => {
  function project(): Project {
    let p = newProject("t@example.com");
    p = ops.addMedia(p, { media: vid("a", 20), id: "A", inPoint: 4, duration: 6 }); // source 4..10 → 0..6
    p = ops.addMedia(p, { media: vid("a", 20), id: "A2", inPoint: 12, duration: 4 }); // source 12..16, ×2 → timeline 6..8
    p = ops.setSpeed(p, { id: "A2", speed: 2 });
    p = ops.addMedia(p, { media: vid("silent", 5, { hasAudio: false }), id: "S" });
    p = ops.addAudio(p, { media: voice("vo", 3), id: "VO", start: 1, role: "voiceover" });
    p = ops.addAudio(p, { media: voice("music", 30), id: "MU", start: 0, role: "music" });
    return p;
  }

  it("ne garde que les éléments qui parlent (piste principale, voix off)", () => {
    const p = project();
    assert.deepEqual(speechItems(p).map((x) => x.id).sort(), ["A", "A2", "VO"]);
    const r = speechRanges(p);
    assert.deepEqual(r.get("a"), { lo: 4, hi: 16 });
    assert.deepEqual(r.get("vo"), { lo: 0, hi: 3 });
    assert.equal(r.has("music"), false);
  });

  it("pose les mots source sur la timeline (point d'entrée, vitesse, début)", () => {
    const p = project();
    const tl = wordsOnTimeline(p, {
      a: [W("before", 3, 3.5), W("hello", 4.5, 5), W("world", 9.8, 10.4), W("gap", 11, 11.5), W("fast", 14, 15)],
      vo: [W("voice", 0.5, 0.9)],
    });
    assert.deepEqual(tl, [
      W("hello", 0.5, 1), // A : 0 + (4,5 - 4)
      W("voice", 1.5, 1.9), // VO commence à 1
      W("world", 5.8, 6), // fin rabotée au bord de A (source 10)
      W("fast", 7, 7.5), // A2 : 6 + (14 - 12) / 2
    ]);
  });

  it("donne des sous-titres de 4 mots / 24 caractères avec addCaptions", () => {
    const p = project();
    const words = wordsOnTimeline(p, { a: "one two three four five six seven".split(" ").map((w, i) => W(w, 4 + i * 0.3, 4.25 + i * 0.3)) });
    const q = ops.addCaptions(p, { words, maxWords: 4, maxChars: 24, replace: true, highlightStyle: "text" });
    const cs = captions(q);
    assert.deepEqual(cs.map((c) => c.words.map((w) => w.w).join(" ")), ["one two three four", "five six seven"]);
    assert.equal(cs[0].highlightStyle, "text");
    assert.ok(Math.abs(cs[0].start) < 1e-9 && Math.abs(cs[1].start - 1.2) < 1e-9);
  });
});

describe("texte et chercher / remplacer", () => {
  function withCaptions(): Project {
    const p = newProject("t@example.com");
    return ops.addCaptions(ops.addMedia(p, { media: vid("a", 10), id: "A" }), {
      words: [W("ngl", 0, 0.3), W("this", 0.3, 0.6), W("sex", 0.6, 1), W("tape", 1, 1.4), W("Sexy", 2.5, 3)],
      idPrefix: "c",
    });
  }

  it("retimeWords garde les instants à nombre de mots égal, sinon répartit au prorata", () => {
    const words = [W("a", 1, 1.5), W("b", 1.5, 2)];
    assert.deepEqual(ops.retimeWords(words, "x y", 1, 2), [W("x", 1, 1.5), W("y", 1.5, 2)]);
    const r = ops.retimeWords(words, "hi everyone here", 1, 2);
    assert.equal(r.length, 3);
    assert.equal(r[0].s, 1);
    assert.ok(Math.abs(r[2].e - 2) < 1e-9);
    assert.ok(r[1].e - r[1].s > r[0].e - r[0].s, "le mot long dure plus longtemps");
  });

  it("setCaptionText corrige un mot sans décaler le karaoké", () => {
    const p = ops.setCaptionText(withCaptions(), { id: "c-0", text: "ngl this s€x tape" });
    const c = captions(p)[0];
    assert.deepEqual(c.words.map((w) => [w.w, w.s]), [["ngl", 0], ["this", 0.3], ["s€x", 0.6], ["tape", 1]]);
    assert.throws(() => ops.setCaptionText(p, { id: "c-0", text: "  " }), /empty/);
  });

  it("replaceInCaptions : mot entier, sans casse par défaut, partout", () => {
    const p = withCaptions();
    assert.equal(ops.countInCaptions(p, { find: "sex" }), 1, "« Sexy » n'est pas le mot entier « sex »");
    assert.equal(ops.countInCaptions(p, { find: "sex", wholeWord: false }), 2);
    const q = ops.replaceInCaptions(p, { find: "SEX", replace: "s€x" });
    assert.deepEqual(captions(q).map((c) => c.words.map((w) => w.w).join(" ")), ["ngl this s€x tape", "Sexy"]);
    const r = ops.replaceInCaptions(p, { find: "sexy", replace: "" });
    assert.equal(captions(r).length, 1, "un sous-titre vidé disparaît");
    assert.equal(ops.replaceInCaptions(p, { find: "absent", replace: "x" }), p, "rien trouvé : même projet");
  });
});

describe("emplacements de modèle (swapMedia / removeMediaUses)", () => {
  function template(): Project {
    let p = newProject("t@example.com");
    const slot = (id: string, d: number): MediaRef => ({ id, kind: "video", name: id, source: { type: "slot" }, duration: d, hasAudio: true });
    p = ops.addMedia(p, { media: slot("s1", 10), id: "A", inPoint: 1, duration: 3 });
    p = ops.addMedia(p, { media: slot("s1", 10), id: "B", inPoint: 6, duration: 2 });
    p = ops.addMedia(p, { media: slot("s2", 4), id: "C" });
    p = ops.addText(p, { text: "Hook", id: "T", start: 0, duration: 2 });
    return p;
  }

  it("remplit un emplacement partout, en gardant place et durée (raccourcie si besoin)", () => {
    const q = ops.swapMedia(template(), { mediaId: "s1", media: vid("real", 7) });
    const [a, b] = q.tracks[0].items;
    assert.equal(q.media.s1, undefined);
    assert.ok(q.media.real);
    assert.deepEqual([a.type === "media" && a.mediaId, a.type === "media" && a.inPoint, a.duration], ["real", 1, 3]);
    // B voulait la source 6..8 : le clip de 7 s ne va que jusqu'à 7 → départ à 5.
    assert.deepEqual([b.type === "media" && b.inPoint, b.duration], [5, 2]);
    assert.equal(projectDuration(q), 9);
    assert.ok(q.tracks.some((t) => t.items.some((i) => i.id === "T")), "le texte reste");
    assert.throws(() => ops.swapMedia(q, { mediaId: "s2", media: voice("v", 3) }), /audio item/);
  });

  it("un clip trop court raccourcit l'élément ; un emplacement vidé retire ses éléments", () => {
    const q = ops.swapMedia(template(), { mediaId: "s1", media: vid("short", 2) });
    assert.deepEqual(q.tracks[0].items.slice(0, 2).map((x) => [x.type === "media" && x.inPoint, x.duration]), [[0, 2], [0, 2]]);
    const r = ops.removeMediaUses(template(), { mediaId: "s1" });
    assert.deepEqual(r.tracks[0].items.map((x) => x.id), ["C"]);
    assert.equal(r.media.s1, undefined);
  });
});
