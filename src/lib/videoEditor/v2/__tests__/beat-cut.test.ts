// Tests de « couper sur le beat » (beat-cut.ts, connecteur Claude) : coupes
// sur la grille des beats, clip trop court → dernier beat atteignable, durée
// visée (clips en trop retirés, musique raccourcie avec fondu).
// Lancement : npx tsx --test lib/video-editor/v2/__tests__/*.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type MediaRef, type Project, itemEnd, newProject } from "../model";
import * as ops from "../ops";
import { beatTimes, cutOnBeat } from "../beat-cut";

const vid = (id: string, duration: number): MediaRef => ({ id, kind: "video", name: `${id}.mp4`, source: { type: "r2", key: `crm/editor/media/p/${id}.mp4` }, duration, hasAudio: true });
const song: MediaRef = { id: "song", kind: "audio", name: "song.mp3", source: { type: "r2", key: "crm/editor/media/p/song.mp3" }, duration: 60, hasAudio: true };

/** 120 BPM : un beat toutes les 0,5 s à partir de 0,25 s. */
const BEATS = Array.from({ length: 100 }, (_, i) => Math.round((0.25 + i * 0.5) * 1000) / 1000);

function project(clips: [string, number][]): Project {
  let p = newProject("t@example.com");
  for (const [id, d] of clips) p = ops.addMedia(p, { media: vid(id, d), id });
  p = ops.addAudio(p, { media: song, id: "M", start: 0, role: "music" });
  return ops.setBeats(p, { id: "M", beats: BEATS });
}

const ends = (p: Project) => p.tracks[0].items.map((it) => Math.round(itemEnd(it) * 1000) / 1000);

describe("cutOnBeat", () => {
  it("partage la grille (un beat sur deux) entre les clips jusqu'à la durée visée", () => {
    const r = cutOnBeat(project([["a", 10], ["b", 10], ["c", 10]]), { beatsPerCut: 2, totalDuration: 6 });
    // Grille : 2e beat (0,75), 4e (1,75)… jusqu'à 5,75 (beat le plus proche de 6 s) :
    // 6 points pour 3 clips → deux intervalles chacun.
    assert.deepEqual(ends(r.project), [1.75, 3.75, 5.75]);
    assert.deepEqual(r.cuts, [1.75, 3.75]);
    assert.equal(r.clips, 3);
    assert.deepEqual(r.removed, []);
  });

  it("s'arrête sur la durée visée et retire les clips en trop", () => {
    const r = cutOnBeat(project([["a", 10], ["b", 10], ["c", 10], ["d", 10]]), { beatsPerCut: 4, totalDuration: 4 });
    // Grille 1,75 / 3,75 ; fin au beat le plus proche de 4 s = 3,75.
    assert.deepEqual(ends(r.project), [1.75, 3.75]);
    assert.deepEqual(r.removed, ["c", "d"]);
    assert.equal(r.duration, 3.75);
    const music = r.project.tracks.flatMap((t) => t.items).find((x) => x.id === "M")!;
    assert.equal(Math.round(itemEnd(music) * 1000) / 1000, 3.75, "la musique est raccourcie à la durée du montage");
    assert.equal(music.type === "audio" ? music.fadeOut : -1, 0.5);
  });

  it("un clip trop court s'arrête sur le dernier beat qu'il atteint", () => {
    const r = cutOnBeat(project([["a", 1.1], ["b", 10]]), { beatsPerCut: 4, totalDuration: 6 });
    // a ne peut pas aller jusqu'à 1,75 : il s'arrête au beat 0,75 (dernier ≤ 1,1).
    assert.equal(ends(r.project)[0], 0.75);
    assert.deepEqual(r.offBeat, ["a"]);
    // b, dernier clip, prend le reste de la grille : jusqu'à la fin visée (5,75).
    assert.equal(ends(r.project)[1], 5.75);
  });

  it("garde la musique entière si trimMusic est faux", () => {
    const r = cutOnBeat(project([["a", 10]]), { beatsPerCut: 2, totalDuration: 2, trimMusic: false });
    const music = r.project.tracks.flatMap((t) => t.items).find((x) => x.id === "M")!;
    assert.equal(music.duration, 60);
  });

  it("refuse sans beats", () => {
    let p = newProject("t@example.com");
    p = ops.addMedia(p, { media: vid("a", 5), id: "a" });
    p = ops.addAudio(p, { media: song, id: "M", start: 0, role: "music" });
    assert.throws(() => cutOnBeat(p, {}), /Detect the beats first/);
  });

  it("beatTimes tient compte du point d'entrée et de la vitesse", () => {
    let p = project([["a", 10]]);
    p = ops.slip(p, { id: "M", delta: 1 });
    const m = p.tracks.flatMap((t) => t.items).find((x) => x.id === "M");
    assert.ok(m && m.type === "audio");
    assert.equal(beatTimes(m)[0], 0.25, "beat source 1,25 → timeline 0,25 après un décalage de 1 s");
  });
});
