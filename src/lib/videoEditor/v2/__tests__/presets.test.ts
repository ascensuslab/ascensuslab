// Tests des presets de clip (extractPreset / applyPreset, Adam 2026-10-20).
// Lancement : npx tsx --test lib/video-editor/v2/__tests__/*.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type MediaItem, type MediaRef, type Project, type TextItem, type AudioItem, itemEnd, newProject } from "../model";
import * as ops from "../ops";

const vid = (id: string, duration: number): MediaRef => ({ id, kind: "video", name: `${id}.mp4`, source: { type: "r2", key: `k/${id}` }, duration, width: 1080, height: 1920, hasAudio: true });
const img = (id: string): MediaRef => ({ id, kind: "image", name: `${id}.png`, source: { type: "r2", key: `k/${id}` }, width: 500, height: 500 });
const song = (id: string, duration: number): MediaRef => ({ id, kind: "audio", name: `${id}.mp3`, source: { type: "r2", key: `k/${id}` }, duration });
const find = (p: Project, id: string) => ops.findItem(p, id)!.item;
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

/** Clip A (0–8 s) monté : réglages + texte + sticker + musique ; clip B (8–14 s) neuf. */
function edited(): Project {
  let p = newProject("t@x.com");
  p = ops.addMedia(p, { media: vid("a", 20), id: "A", duration: 8 });
  p = ops.addMedia(p, { media: vid("b", 6), id: "B" });
  p = ops.setFilter(p, { id: "A", filter: "juno", intensity: 0.7 });
  p = ops.setAdjust(p, { id: "A", adjust: { contrast: 20, saturation: -10 } });
  p = ops.setVolume(p, { id: "A", volume: 0.4 });
  p = ops.setEffect(p, { id: "A", effect: "zoomPulse" });
  p = ops.setTransform(p, { id: "A", transform: { scale: 1.2, flipH: true } });
  p = ops.addText(p, { text: "POV: me", id: "T", start: 1, duration: 3, style: { color: "#FF0000", bold: true }, transform: { y: 0.3 }, animIn: "pop" });
  p = ops.addOverlay(p, { media: img("s"), id: "S", at: 2, duration: 2 });
  p = ops.addAudio(p, { media: song("m", 30), id: "M", start: 0, duration: 12, role: "music" });
  p = ops.addText(p, { text: "on B only", id: "TB", start: 9, duration: 2 });
  return p;
}

describe("presets", () => {
  it("extracts the clip settings and what sits on it, relative to the clip", () => {
    const p = edited();
    const pr = ops.extractPreset(p, { id: "A" });
    assert.equal(pr.look.filterIntensity, 0.7);
    assert.equal(pr.look.volume, 0.4);
    assert.equal(pr.look.effect, "zoomPulse");
    assert.equal(pr.look.transform?.scale, 1.2);
    assert.equal(pr.look.adjust?.contrast, 20);
    const kinds = pr.layers.map((l) => l.item.type).sort();
    assert.deepEqual(kinds, ["audio", "media", "text"]);
    const text = pr.layers.find((l) => l.item.type === "text")!;
    near(text.offset, 1);
    assert.equal((text.item as TextItem).text, "POV: me");
    assert.equal((text.item as TextItem).style.color, "#FF0000");
    const music = pr.layers.find((l) => l.item.type === "audio")!;
    near(music.item.duration, 8); // coupée à la fin du clip
    assert.ok(pr.media.m && pr.media.s, "files of the music and the sticker are kept");
    assert.ok(!pr.layers.some((l) => l.item.type === "text" && (l.item as TextItem).text === "on B only"));
  });

  it("applies it to another clip: settings + layers at the same relative place, cut to its length", () => {
    let p = edited();
    const pr = ops.extractPreset(p, { id: "A" });
    p = ops.addMedia(p, { media: vid("c", 4), id: "C" }); // clip de 4 s, en fin de piste (14–18 s)
    const before = p.tracks.reduce((n, t) => n + t.items.length, 0);
    p = ops.applyPreset(p, { id: "C", preset: pr });
    const c = find(p, "C") as MediaItem;
    assert.equal(c.filterIntensity, 0.7);
    assert.equal(c.volume, 0.4);
    assert.equal(c.effect, "zoomPulse");
    assert.equal(c.transform.flipH, true);
    assert.equal(c.mediaId, "c", "the video itself is unchanged");
    const after = p.tracks.reduce((n, t) => n + t.items.length, 0);
    assert.equal(after, before + 3);
    const all = p.tracks.slice(1).flatMap((t) => t.items);
    const t = all.find((x) => x.type === "text" && (x as TextItem).text === "POV: me" && x.start >= c.start) as TextItem;
    near(t.start, c.start + 1);
    near(t.duration, 3);
    assert.equal(t.animIn, "pop");
    const music = all.filter((x) => x.type === "audio" && x.start >= c.start - 1e-6) as AudioItem[];
    assert.equal(music.length, 1);
    near(itemEnd(music[0]), itemEnd(c)); // 8 s de musique coupés aux 4 s du clip
    assert.ok(p.media.s && p.media.m);
  });

  it("speed from the preset changes the clip duration like the Speed tool", () => {
    let p = newProject("t@x.com");
    p = ops.addMedia(p, { media: vid("a", 10), id: "A" });
    p = ops.setSpeed(p, { id: "A", speed: 2 });
    const pr = ops.extractPreset(p, { id: "A" });
    p = ops.addMedia(p, { media: vid("b", 8), id: "B" });
    p = ops.applyPreset(p, { id: "B", preset: pr });
    near((find(p, "B") as MediaItem).duration, 4);
  });

  it("a photo gets the look but no speed or sound settings", () => {
    let p = edited();
    const pr = ops.extractPreset(p, { id: "A" });
    p = ops.addMedia(p, { media: img("photo"), id: "P" });
    p = ops.applyPreset(p, { id: "P", preset: pr });
    const ph = find(p, "P") as MediaItem;
    assert.equal(ph.effect, "zoomPulse");
    assert.equal(ph.speed, 1);
    assert.equal(ph.volume, 1);
  });

  it("survives a JSON round trip (stored on the server)", () => {
    let p = edited();
    const pr = JSON.parse(JSON.stringify(ops.extractPreset(p, { id: "A" })));
    p = ops.applyPreset(p, { id: "B", preset: pr });
    assert.equal((find(p, "B") as MediaItem).effect, "zoomPulse");
  });
});
