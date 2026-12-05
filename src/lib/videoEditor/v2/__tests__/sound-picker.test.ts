// Tests du sélecteur de sons « comme Instagram » (Adam, 2026-10-10) :
// catégories du Browse, dédoublonnage, favoris et sons récents, For you,
// curseurs de pagination, choix du passage (fenêtre fixe).
// Lancement : npx tsx --test lib/video-editor/v2/__tests__/*.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BROWSE_CATEGORIES, BROWSE_PAGES_PER_QUERY, BROWSE_REFRESH_MS, FAVORITES_MAX, PART_DURATIONS, browseCategory, browseDue, clampSpan, dedupeSounds, defaultSpan,
  emptyMemberSounds, initialStart, pushRecent, pxPerSecond, rankForYou, setFavorite, startFromScroll, tick,
  tiktokNextCursor,
} from "../sound-picker";
import { type SoundData, hikerNextMaxId, isSoundCdnUrl, isSoundKey, licenceOf, musicInfoOf, sniffAudio, soundKey } from "../sounds";
import { musicShapeError, projectLicence, newProject, type MusicInfo } from "../model";
import * as ops from "../ops";

const sd = (id: string, extra: Partial<SoundData> = {}): SoundData => ({
  network: "instagram", audioId: id, title: `t${id}`, artist: "a", kind: "music", durationMs: 120000, cover: null, url: "", suggestedStartMs: 0, explicit: false, ...extra,
});
const NOW = Date.parse("2026-10-10T12:00:00Z");
const DAY = 86_400_000;

describe("Browse categories", () => {
  it("has 40–60 unique categories, each in a group with queries", () => {
    assert.ok(BROWSE_CATEGORIES.length >= 40 && BROWSE_CATEGORIES.length <= 60, `${BROWSE_CATEGORIES.length}`);
    const ids = new Set(BROWSE_CATEGORIES.map((c) => c.id));
    assert.equal(ids.size, BROWSE_CATEGORIES.length);
    for (const c of BROWSE_CATEGORIES) {
      assert.match(c.id, /^[a-z0-9-]{2,30}$/);
      assert.ok(c.queries.length >= 1 && c.queries.length <= 3, c.id);
      assert.ok(["genre", "mood", "era", "language", "viral"].includes(c.group));
    }
    for (const g of ["genre", "mood", "era", "language", "viral"]) assert.ok(BROWSE_CATEGORIES.some((c) => c.group === g), g);
    for (const id of ["viral", "2000s", "2010s", "90s", "80s", "french", "spanish", "portuguese", "arabic", "english"]) assert.ok(browseCategory(id), id);
    assert.equal(browseCategory("nope"), null);
    assert.equal(browseCategory(42), null);
  });

  it("weekly fill stays near the announced cost (≈2 queries × 2 pages per category)", () => {
    const calls = BROWSE_CATEGORIES.reduce((n, c) => n + c.queries.length * BROWSE_PAGES_PER_QUERY, 0);
    assert.ok(calls <= 240, `${calls} calls per week`);
  });

  it("refreshes never-filled categories first, then the oldest past 7 days", () => {
    const state: Record<string, { at: number }> = {};
    for (const c of BROWSE_CATEGORIES) state[c.id] = { at: NOW - DAY };
    assert.equal(browseDue(state, NOW).length, 0);
    state.pop = { at: NOW - BROWSE_REFRESH_MS - 2 * DAY };
    state.rock = { at: NOW - BROWSE_REFRESH_MS - 5 * DAY };
    delete state.jazz;
    assert.deepEqual(browseDue(state, NOW).map((c) => c.id), ["jazz", "rock", "pop"]);
  });

  it("dedupes pages in arrival order with a cap", () => {
    const out = dedupeSounds([[sd("1"), sd("2")], [sd("2"), sd("3"), sd("1", { network: "tiktok" })]]);
    assert.deepEqual(out.map((s) => `${s.network}:${s.audioId}`), ["instagram:1", "instagram:2", "instagram:3", "tiktok:1"]);
    assert.equal(dedupeSounds([[sd("1"), sd("2"), sd("3")]], 2).length, 2);
  });
});

describe("Saved and recent sounds", () => {
  it("stars keep the first date, unstar removes", () => {
    let d = setFavorite(null, "instagram:1", true, "2026-10-01");
    d = setFavorite(d, "instagram:1", true, "2026-10-05");
    assert.equal(d.favorites["instagram:1"], "2026-10-01");
    d = setFavorite(d, "upload:9", true, "2026-10-06");
    d = setFavorite(d, "instagram:1", false, "2026-10-07");
    assert.deepEqual(Object.keys(d.favorites), ["upload:9"]);
  });

  it("favorites are capped: a new star past the cap is refused, an existing one stays", () => {
    let d = emptyMemberSounds();
    for (let i = 0; i < 3; i++) d = setFavorite(d, `instagram:${i}`, true, `t${i}`, 3);
    const full = setFavorite(d, "instagram:9", true, "t9", 3);
    assert.equal(Object.keys(full.favorites).length, 3);
    assert.ok(!Object.hasOwn(full.favorites, "instagram:9"));
    assert.equal(setFavorite(d, "instagram:1", true, "later", 3).favorites["instagram:1"], "t1");
    assert.equal(Object.keys(setFavorite(d, "instagram:1", false, "x", 3).favorites).length, 2);
    assert.equal(FAVORITES_MAX, 500);
  });

  it("recent: a reused sound moves to the top, capped", () => {
    let d = emptyMemberSounds();
    for (let i = 0; i < 50; i++) d = pushRecent(d, `instagram:${i}`, `t${i}`);
    assert.equal(d.recent.length, 40);
    d = pushRecent(d, "instagram:20", "now");
    assert.equal(d.recent[0].id, "instagram:20");
    assert.equal(d.recent.filter((r) => r.id === "instagram:20").length, 1);
  });

  it("library ids include uploaded sounds", () => {
    assert.ok(isSoundKey("upload:1728550000000123456"));
    assert.ok(isSoundKey(soundKey("tiktok", "7031101555747080194")));
    assert.ok(!isSoundKey("upload:abc"));
    assert.ok(!isSoundKey("youtube:1"));
  });
});

describe("For you (agency ranking)", () => {
  it("mixes team uses, our trends, own recents and saved, with the strongest reason", () => {
    const picks = rankForYou({
      library: [
        { id: "instagram:team", uses: 25, lastUsedAt: new Date(NOW - DAY).toISOString() },
        { id: "instagram:old", uses: 25, lastUsedAt: new Date(NOW - 200 * DAY).toISOString() },
      ],
      trends: [{ id: "tiktok:trend", uses: 9 }, { id: "instagram:t2", uses: 1 }],
      favorites: ["upload:fav"],
      recent: [{ id: "instagram:mine", at: new Date(NOW - DAY).toISOString() }],
    }, NOW);
    const byId = Object.fromEntries(picks.map((p) => [p.id, p]));
    assert.equal(picks[0].id, "instagram:team");
    assert.equal(byId["instagram:team"].reason, "team");
    assert.equal(byId["instagram:team"].count, 25);
    assert.equal(byId["tiktok:trend"].reason, "trend");
    assert.equal(byId["instagram:mine"].reason, "recent");
    assert.equal(byId["upload:fav"].reason, "saved");
    // Un vieux tube interne passe derrière un récent.
    assert.ok(byId["instagram:old"].score < byId["instagram:team"].score);
  });

  it("caps the list and ignores zero scores", () => {
    const library = Array.from({ length: 100 }, (_, i) => ({ id: `instagram:${i}`, uses: i, lastUsedAt: new Date(NOW).toISOString() }));
    const picks = rankForYou({ library, trends: [], favorites: [], recent: [] }, NOW, 60);
    assert.equal(picks.length, 60);
    assert.ok(!picks.some((p) => p.id === "instagram:0"));
  });
});

describe("Pagination cursors", () => {
  it("HikerAPI next_max_id and ScrapeCreators cursor", () => {
    // Forme relevée sur un vrai appel /v2/search/music (2026-10-08).
    assert.equal(hikerNextMaxId({ page_info: { more_available: true, next_max_id: "QVFE123" } }), "QVFE123");
    assert.equal(hikerNextMaxId({ page_info: { more_available: false, next_max_id: "QVFE123" } }), null);
    assert.equal(hikerNextMaxId({ page_info: { more_available: true, next_max_id: null } }), null);
    assert.equal(tiktokNextCursor({ has_more: true, cursor: 20 }), "20");
    assert.equal(tiktokNextCursor({ has_more: 1, cursor: "40" }), "40");
    assert.equal(tiktokNextCursor({ has_more: false, cursor: 20 }), null);
    assert.equal(tiktokNextCursor({ has_more: true, cursor: "x;drop" }), null);
  });
});

describe("Part picker (fixed window, scrolling waveform)", () => {
  it("durations and spans", () => {
    assert.deepEqual([...PART_DURATIONS], [5, 10, 15, 30, 60]);
    assert.equal(clampSpan(60, 30), 30, "an extract never stretches");
    assert.equal(clampSpan(15, 180), 15);
    assert.equal(defaultSpan(23.4, 180), 23.4, "match video by default");
    assert.equal(defaultSpan(0, 180), 15);
    assert.equal(defaultSpan(0, 8), 8);
  });

  it("scroll ↔ start, bounded to the song", () => {
    const pps = pxPerSecond(358, 15);
    assert.ok(Math.abs(pps * 15 - 358 * 0.6) < 1e-9, "window ≈ 60% of the width");
    assert.equal(pxPerSecond(358, 0.5), 60, "short parts capped at 60 px/s");
    assert.ok(pxPerSecond(358, 600) >= 1);
    assert.equal(startFromScroll(0, pps, 180, 15), 0);
    assert.ok(Math.abs(startFromScroll(42 * pps, pps, 180, 15) - 42) < 1e-9);
    assert.equal(startFromScroll(10_000 * pps, pps, 180, 15), 165);
    assert.equal(startFromScroll(-50, pps, 180, 15), 0);
    assert.equal(tick(12.345), 12.3);
    assert.equal(initialStart(170, 180, 15), 165);
    assert.equal(initialStart(42, 180, 15), 42);
    assert.equal(initialStart(-3, 180, 15), 0);
  });

  it("choosing a part and a duration on a music item (slip + trimEnd)", () => {
    const music: MusicInfo = { source: "instagram", audioId: "1467739367151376", title: "Espresso", artist: "Sabrina Carpenter", kind: "music", trackMs: 175453 };
    let p = newProject("a@b.c");
    p = ops.addAudio(p, { media: { id: "m1", kind: "audio", name: "e.m4a", source: { type: "r2", key: "k.m4a" }, duration: 175.4, hasAudio: true }, id: "a1", start: 0, duration: 15, inPoint: 9, role: "music", music });
    p = ops.slip(p, { id: "a1", delta: 42 - 9 });
    let it = ops.findItem(p, "a1")!.item as { inPoint: number; duration: number };
    assert.equal(it.inPoint, 42);
    p = ops.trimEnd(p, { id: "a1", delta: 30 - it.duration });
    it = ops.findItem(p, "a1")!.item as { inPoint: number; duration: number };
    assert.equal(it.duration, 30);
    // Au bout de la chanson, la durée est bornée par le fichier.
    p = ops.slip(p, { id: "a1", delta: 1000 });
    it = ops.findItem(p, "a1")!.item as { inPoint: number; duration: number };
    assert.ok(Math.abs(it.inPoint - (175.4 - 30)) < 1e-6);
  });
});

describe("Uploaded sounds (source 'upload')", () => {
  it("no licence restriction, valid music info, not counted in the project licence", () => {
    assert.equal(licenceOf("upload"), null);
    assert.deepEqual(licenceOf("instagram"), ["instagram", "facebook"]);
    const info = musicInfoOf({ network: "upload", audioId: "1728550000000123456", title: "Our jingle", artist: "", kind: "music", durationMs: 30000, suggestedStartMs: 0 }, 30);
    assert.equal(info.source, "upload");
    assert.equal(musicShapeError(info), null);
    let p = newProject("a@b.c");
    p = ops.addAudio(p, { media: { id: "m1", kind: "audio", name: "j.mp3", source: { type: "r2", key: "k.mp3" }, duration: 30, hasAudio: true }, id: "a1", start: 0, duration: 10, role: "music", music: info });
    const lic = projectLicence(p);
    assert.equal(lic.allowed, null);
    assert.equal(lic.mixed, false);
  });

  it("recognises ADTS AAC files by their bytes", () => {
    const adts = new Uint8Array([0xff, 0xf1, 0x50, 0x80, 0x02, 0x1f, 0xfc, 0, 0, 0, 0, 0]);
    assert.deepEqual(sniffAudio(adts), { ext: "aac", contentType: "audio/aac" });
    const mp3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.equal(sniffAudio(mp3)?.ext, "mp3");
  });
});
