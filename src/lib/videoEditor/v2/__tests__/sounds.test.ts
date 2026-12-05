// Tests des sons de l'éditeur (Adam, 2026-10-08) : fiche `AudioItem.music`
// (anciens projets toujours valides), licence par réseau (Instagram/Facebook,
// TikTok, mélange), modèles, réponses HikerAPI / ScrapeCreators (formes
// relevées sur de vrais appels le 2026-10-08), classement Trending, format et
// durée du fichier reçu, choix du passage (slip).
// Lancement : npx tsx --test lib/video-editor/v2/__tests__/*.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type AudioItem, type MediaRef, type MusicInfo, type Project, licenceAllows, musicLabel, musicShapeError, newProject, projectLicence, projectMusic } from "../model";
import * as ops from "../ops";
import {
  budgetAllows, cleanAllowed, intersectAllowed, licenceRefusalMessage, linkFresh, mergeLicence, nextFailure, parseLicenceRecord, retryDue, type LicenceRecord,
  fmtMs, fromHikerClips, fromHikerSearch, fromHikerTrack, fromTikTokMusic, fromTikTokVideos, hikerNextMaxId, isClip, isSoundCdnUrl, musicInfoOf,
  mp4DurationSeconds, normalizeQuery, parseTikTokQuery, rankTikTokKeyword, rankTrending, shortcodeToPk, sniffAudio,
} from "../sounds";

const IG: MusicInfo = { source: "instagram", audioId: "1467739367151376", title: "Espresso", artist: "Sabrina Carpenter", kind: "music", trackMs: 175453, suggestedStartMs: 9000 };
const TT: MusicInfo = { source: "tiktok", audioId: "7031101555747080194", title: "Storytelling", artist: "Adriel", kind: "music", trackMs: 173000 };
const audioFile = (id: string, duration: number): MediaRef => ({ id, kind: "audio", name: `${id}.m4a`, source: { type: "r2", key: `crm/editor/media/p1/${id}.m4a` }, duration, hasAudio: true });
const clipFile = (id: string, seconds: number): MediaRef => ({ id, kind: "video", name: `${id}.mp4`, source: { type: "r2", key: `crm/editor/media/p1/${id}.mp4` }, duration: seconds, hasAudio: true });
const item = (p: Project, id: string) => ops.findItem(p, id)!.item as AudioItem;

function withSound(music: MusicInfo | undefined, opts: { muted?: boolean } = {}): Project {
  let p = newProject("t@example.com");
  p = ops.addMedia(p, { media: clipFile("clip", 15), id: "A" });
  p = ops.addAudio(p, { media: audioFile("song", 175), id: "M", start: 0, duration: 15, role: "music", ...(music ? { music } : {}) });
  if (opts.muted) p = ops.setVolume(p, { id: "M", muted: true });
  return p;
}

describe("licence par réseau", () => {
  it("un ancien projet (sans fiche) reste libre", () => {
    const l = projectLicence(withSound(undefined));
    assert.equal(l.allowed, null);
    assert.equal(licenceAllows(l, "tiktok"), true);
  });
  it("son d'Instagram : Instagram et Facebook seulement", () => {
    const l = projectLicence(withSound(IG));
    assert.deepEqual(l.allowed, ["instagram", "facebook"]);
    assert.equal(licenceAllows(l, "Instagram"), true);
    assert.equal(licenceAllows(l, "tiktok"), false);
    assert.equal(licenceAllows(l, "youtube"), false);
  });
  it("son de TikTok : TikTok seulement", () => {
    const l = projectLicence(withSound(TT));
    assert.deepEqual(l.allowed, ["tiktok"]);
    assert.equal(licenceAllows(l, "instagram"), false);
  });
  it("les deux mélangés : aucun réseau", () => {
    const p = ops.addAudio(withSound(IG), { media: audioFile("tt", 173), id: "T", start: 0, duration: 10, music: TT });
    const l = projectLicence(p);
    assert.equal(l.mixed, true);
    assert.deepEqual(l.allowed, []);
    assert.equal(licenceAllows(l, "instagram"), false);
  });
  it("son coupé ou retiré : plus de restriction ; un son découpé compte une fois", () => {
    assert.equal(projectLicence(withSound(IG, { muted: true })).allowed, null);
    assert.equal(projectLicence(ops.remove(withSound(IG), { id: "M" })).allowed, null);
    const split = ops.split(withSound(IG), { id: "M", at: 7, newId: "M2" });
    assert.equal(projectMusic(split).length, 1);
    assert.deepEqual(item(split, "M2").music, IG, "la fiche suit l'élément découpé");
  });
  it("étiquettes", () => {
    assert.equal(musicLabel(IG), "♪ Espresso · Sabrina Carpenter (Instagram)");
    assert.equal(musicLabel({ ...TT, artist: "" }), "♪ Storytelling (TikTok)");
  });
});

describe("forme de la fiche (enregistrement, addAudio)", () => {
  it("accepte une fiche complète ou minimale", () => {
    assert.equal(musicShapeError(IG), null);
    assert.equal(musicShapeError({ source: "tiktok", audioId: "1", title: "", artist: "" }), null);
  });
  it("refuse les fiches abîmées, y compris dans addAudio", () => {
    for (const bad of [null, { ...IG, source: "youtube" }, { ...IG, audioId: "../x" }, { ...IG, title: "x".repeat(301) }, { ...IG, kind: "sfx" }, { ...IG, trackMs: -1 }, { ...IG, clip: "yes" }]) {
      assert.ok(musicShapeError(bad), JSON.stringify(bad)?.slice(0, 60));
    }
    assert.throws(() => withSound({ ...IG, audioId: "abc" }));
  });
});

describe("templates de clip", () => {
  it("la musique d'un template garde sa licence dans le projet où il est appliqué", () => {
    const tpl = JSON.parse(JSON.stringify(ops.extractPreset(withSound(IG), { id: "A" })));
    let p = newProject("t@example.com");
    p = ops.addMedia(p, { media: clipFile("other", 10), id: "B" });
    p = ops.applyPreset(p, { id: "B", preset: tpl });
    assert.deepEqual(projectLicence(p).allowed, ["instagram", "facebook"]);
  });
});

describe("choix du passage (slip)", () => {
  it("addAudio au passage suggéré ; slip borné au fichier", () => {
    let p = newProject("t@example.com");
    p = ops.addMedia(p, { media: clipFile("clip", 15), id: "A" });
    p = ops.addAudio(p, { media: audioFile("song", 175), id: "M", start: 0, duration: 15, inPoint: 9, music: IG });
    assert.equal(item(p, "M").inPoint, 9);
    p = ops.slip(p, { id: "M", delta: 1000 });
    assert.equal(Math.round(item(p, "M").inPoint), 160);
  });
  it("extrait plus court que la vidéo : la timeline ne dépasse jamais le fichier", () => {
    let p = newProject("t@example.com");
    p = ops.addMedia(p, { media: clipFile("clip", 60), id: "A" });
    p = ops.addAudio(p, { media: audioFile("s30", 30), id: "M", start: 0, duration: 60, music: { ...IG, clip: true } });
    assert.equal(item(p, "M").duration, 30);
  });
});

describe("HikerAPI (formes relevées le 2026-10-08)", () => {
  const cdn = "https://scontent-dfw6-1.cdninstagram.com/o1/v/t2/f2/m69/AQM.mp4?oe=6ACCFB9B";
  const search = {
    items: [
      { track: { audio_asset_id: "1747512212697470", audio_cluster_id: "1467739367151376", id: "1747512212697470", title: "Espresso", display_artist: "Sabrina Carpenter", duration_in_ms: 175453, highlight_start_times_in_ms: [9000, 64500], is_explicit: true, cover_artwork_thumbnail_uri: "https://scontent-dfw6-1.cdninstagram.com/v/c.jpg", progressive_download_url: cdn }, original_sound: null },
      { track: null, original_sound: { audio_asset_id: 105278062588805, original_audio_title: "Original audio", duration_in_ms: 12000, ig_artist: { username: "someone" }, progressive_download_url: cdn } },
      { track: { audio_cluster_id: "1467739367151376", title: "dup" } },
      { track: { audio_cluster_id: "x", title: "bad id" } },
    ],
    page_info: { more_available: true, next_max_id: "10" },
  };
  it("recherche : musique (cluster id) et son original, sans doublon", () => {
    const list = fromHikerSearch(search);
    assert.deepEqual(list.map((s) => [s.audioId, s.kind]), [["1467739367151376", "music"], ["105278062588805", "original"]]);
    assert.equal(list[0].suggestedStartMs, 9000);
    assert.equal(list[0].explicit, true);
    assert.equal(list[0].url, cdn);
    assert.equal(list[1].artist, "@someone");
    assert.equal(hikerNextMaxId(search), "10");
  });
  it("clips_metadata : musique d'une trend (sans lien, avec son passage) ou son original", () => {
    const raw = { data: { "1$multifetch__XDTMediaDict(ids:$media_ids)": [
      { node: { id: "3998665426388255243_42447219888", clips_metadata: { music_info: { music_asset_info: { audio_asset_id: "1731108374841177", audio_cluster_id: "1817065179708460", title: "Tubo Catodico", display_artist: "Porcodio Luxury", duration_in_ms: "178306", is_explicit: "True" }, music_consumption_info: { audio_asset_start_time_in_ms: "21941" } }, original_sound_info: null } } },
      { node: { id: "4001826278566470202_2264411227", clips_metadata: { music_info: null, original_sound_info: { audio_asset_id: "38959588290353907", original_audio_title: "Original audio", duration_in_ms: 59070, ig_artist: { username: "ofmoliver" }, progressive_download_url: cdn } } } },
      { node: { id: "123_1", clips_metadata: {} } },
    ] } };
    const got = fromHikerClips(raw);
    assert.equal(got["3998665426388255243"]?.audioId, "1817065179708460");
    assert.equal(got["3998665426388255243"]?.url, "", "pas de lien dans clips_metadata : un appel de détails à l'ajout");
    assert.equal(got["3998665426388255243"]?.suggestedStartMs, 21941, "le passage de la trend");
    assert.equal(got["3998665426388255243"]?.durationMs, 178306);
    assert.equal(got["4001826278566470202"]?.kind, "original");
    assert.equal(got["123"], null);
  });
  it("track/by/id : le lien frais", () => {
    const t = fromHikerTrack({ response: { metadata: { music_info: { music_asset_info: { audio_cluster_id: "1817065179708460", title: "Tubo Catodico", progressive_download_url: cdn, highlight_start_times_in_ms: [22050] } } } } });
    assert.equal(t?.url, cdn);
    assert.equal(t?.suggestedStartMs, 22050);
    assert.equal(fromHikerTrack({ response: { metadata: { original_sound_info: { audio_asset_id: "28197538763261124", progressive_download_url: cdn } } } })?.kind, "original");
  });
  it("code d'un reel → pk", () => {
    assert.equal(shortcodeToPk("DeJV8w6xyI6"), "4001826278566470202");
    assert.equal(shortcodeToPk("../x"), null);
  });
});

describe("ScrapeCreators / TikTok (formes relevées le 2026-10-08)", () => {
  const music = { id_str: "7031101555747080194", title: "Storytelling", author: "Adriel", duration: 173, preview_start_time: 0, is_original_sound: false, user_count: 2436063,
    play_url: { url_list: ["https://sf19.tiktokcdn-us.com/obj/tos-alisg-ve-2774/oox6.mp3"] }, cover_medium: { url_list: ["https://p16-sign.tiktokcdn-us.com/c.jpeg"] } };
  it("objet music → son entier", () => {
    const s = fromTikTokMusic(music);
    assert.equal(s?.audioId, "7031101555747080194");
    assert.equal(s?.durationMs, 173000);
    assert.ok(s?.url.startsWith("https://sf19.tiktokcdn-us.com/"));
    assert.equal(fromTikTokMusic({ ...music, play_url: { url_list: ["https://evil.example.com/a.mp3"] } })?.url, "");
  });
  it("vidéos (recherche, profil, vidéo seule) → son de chaque vidéo", () => {
    assert.deepEqual(Object.keys(fromTikTokVideos({ search_item_list: [{ aweme_info: { aweme_id: "7680571483583679765", music } }] })), ["7680571483583679765"]);
    assert.equal(fromTikTokVideos({ aweme_list: [{ aweme_id: "7680571483583679765" }] })["7680571483583679765"], null);
    assert.equal(fromTikTokVideos({ aweme_detail: { aweme_id: "7680571483583679765", music } })["7680571483583679765"]?.title, "Storytelling");
  });
  it("requête : lien d'un son, lien d'une vidéo, id ou mots", () => {
    assert.deepEqual(parseTikTokQuery("https://www.tiktok.com/music/That%27s-Who-I-Praise-7370375686554782506"), { kind: "clip", clipId: "7370375686554782506" });
    assert.deepEqual(parseTikTokQuery("7370375686554782506"), { kind: "clip", clipId: "7370375686554782506" });
    assert.equal(parseTikTokQuery("https://www.tiktok.com/@x/video/7680571483583679765?is_from=1").kind, "video");
    assert.deepEqual(parseTikTokQuery("espresso"), { kind: "keyword", q: "espresso" });
  });
  it("recherche par mots : titres qui correspondent d'abord, puis les plus utilisés", () => {
    const a = fromTikTokMusic({ ...music, id_str: "1", title: "Coffee jazz", user_count: 10 })!;
    const b = fromTikTokMusic({ ...music, id_str: "2", title: "Espresso", author: "Sabrina Carpenter" })!;
    const c = fromTikTokMusic({ ...music, id_str: "3", title: "Lofi" })!;
    assert.deepEqual(rankTikTokKeyword([a, c, b, a], "espresso", { "1": 10, "3": 999 }).map((s) => s.audioId), ["2", "3", "1"]);
  });
});

describe("Trending : nos trends → sons classés", () => {
  const now = Date.parse("2026-10-08T12:00:00Z");
  const s = (id: string) => ({ network: "instagram" as const, audioId: id, title: id, artist: "", kind: "music" as const, durationMs: 1000, cover: null, url: "", suggestedStartMs: 0, explicit: false });
  it("plus de reels et plus récents d'abord ; reels sans son ignorés", () => {
    const r = rankTrending([
      { sound: s("old"), at: "2026-08-01T00:00:00Z" }, { sound: s("old"), at: "2026-08-02T00:00:00Z" }, { sound: s("old"), at: "2026-08-03T00:00:00Z" },
      { sound: s("fresh"), at: "2026-10-07T00:00:00Z" }, { sound: s("fresh"), at: "2026-10-06T00:00:00Z" },
      { sound: s("one"), at: "2026-10-08T00:00:00Z" },
      { sound: null, at: "2026-10-08T00:00:00Z" },
    ], now);
    assert.deepEqual(r.map((x) => [x.sound.audioId, x.uses]), [["fresh", 2], ["one", 1], ["old", 3]]);
    assert.equal(r[0].lastUsedAt, "2026-10-07T00:00:00.000Z");
  });
});

describe("divers", () => {
  it("recherche normalisée (clé de cache)", () => {
    assert.equal(normalizeQuery("  Éspresso   SABRINA "), "espresso sabrina");
    assert.equal(fmtMs(175453), "2:55");
  });
  it("CDN autorisés par réseau, en https", () => {
    assert.equal(isSoundCdnUrl("instagram", "https://scontent-lhr6-2.cdninstagram.com/x.mp4"), true);
    assert.equal(isSoundCdnUrl("instagram", "https://sf19.tiktokcdn-us.com/x.mp3"), false);
    assert.equal(isSoundCdnUrl("tiktok", "https://v16m.tiktokcdn-us.com/x/video/a.mp4"), true);
    assert.equal(isSoundCdnUrl("tiktok", "http://sf19.tiktokcdn-us.com/x.mp3"), false);
    assert.equal(isSoundCdnUrl("instagram", "https://cdninstagram.com.evil.io/x"), false);
    assert.equal(isSoundCdnUrl("instagram", "https://169.254.169.254/latest"), false);
  });
  it("fiche MusicInfo d'un son (extrait détecté)", () => {
    const m = musicInfoOf({ network: "tiktok", audioId: "1", title: "T", artist: "A", kind: "original", durationMs: 182000, suggestedStartMs: 0 }, 30);
    assert.deepEqual(m, { source: "tiktok", audioId: "1", title: "T", artist: "A", kind: "original", trackMs: 182000, clip: true });
  });
});

// ── Fichiers synthétiques ───────────────────────────────────────────────

function box(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + body.length);
  new DataView(out.buffer).setUint32(0, out.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  return out;
}
const cat = (...parts: Uint8Array[]) => { const o = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };
function mvhd(version: 0 | 1, timescale: number, duration: number): Uint8Array {
  const b = new Uint8Array(version === 1 ? 108 : 96);
  const dv = new DataView(b.buffer);
  b[0] = version;
  if (version === 1) { dv.setUint32(20, timescale); dv.setBigUint64(24, BigInt(duration)); } else { dv.setUint32(12, timescale); dv.setUint32(16, duration); }
  return box("mvhd", b);
}
const ftyp = box("ftyp", new Uint8Array([0x4d, 0x34, 0x41, 0x20, 0, 0, 0, 0]));

describe("fichier reçu : format et durée", () => {
  it("format reconnu à ses octets (un MP3 TikTok arrive en video/mp4)", () => {
    assert.equal(sniffAudio(cat(ftyp, box("free", new Uint8Array(4))))?.ext, "m4a");
    assert.equal(sniffAudio(new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, 0, 0]))?.ext, "mp3");
    assert.equal(sniffAudio(new Uint8Array([0xff, 0xfb, 0x90, 0, 0, 0, 0, 0, 0, 0, 0, 0]))?.ext, "mp3");
    assert.equal(sniffAudio(new TextEncoder().encode("<html>nope</html>")), null);
  });
  it("durée MP4 (mvhd v0 et v1, moov en fin de fichier)", () => {
    assert.equal(mp4DurationSeconds(cat(ftyp, box("mdat", new Uint8Array(32)), box("moov", mvhd(0, 44100, 44100 * 30)))), 30);
    assert.equal(mp4DurationSeconds(cat(ftyp, box("moov", mvhd(1, 1000, 182000)))), 182);
    assert.equal(mp4DurationSeconds(cat(ftyp, box("mdat", new Uint8Array(8)))), null);
  });
  it("extrait ou morceau entier", () => {
    assert.equal(isClip(30, 182000), true);
    assert.equal(isClip(175.57, 175453), false, "mesuré : fichier HikerAPI de 175,57 s pour 175 453 ms");
    assert.equal(isClip(null, 182000), false);
  });
});

describe("licence d'un contenu envoyé (registre par contenu)", () => {
  const rec = (allowed: LicenceRecord["allowed"], music: LicenceRecord["music"] = [{ source: "instagram", audioId: "1", title: "Espresso", artist: "Sabrina Carpenter" }]): LicenceRecord => ({ at: "t", by: "a@x", projectId: "p1", allowed, music });
  it("intersection : jamais plus large", () => {
    assert.deepEqual(intersectAllowed(["instagram", "facebook"], ["tiktok"]), []);
    assert.deepEqual(intersectAllowed(["instagram", "facebook"], ["instagram"]), ["instagram"]);
    assert.deepEqual(intersectAllowed(["tiktok"], null), ["tiktok"]);
    assert.equal(intersectAllowed(null, null), null);
  });
  it("une nouvelle inscription n'élargit jamais l'ancienne ; sons réunis", () => {
    const m = mergeLicence(rec(["instagram", "facebook"]), rec(["instagram", "facebook", "tiktok"], [{ source: "tiktok", audioId: "2", title: "Storytelling", artist: "" }]));
    assert.deepEqual(m.allowed, ["instagram", "facebook"]);
    assert.deepEqual(m.music.map((x) => x.audioId), ["1", "2"]);
    assert.deepEqual(mergeLicence(rec(["tiktok"]), rec(["instagram", "facebook"])).allowed, []);
    assert.deepEqual(mergeLicence(null, rec(["tiktok"])).allowed, ["tiktok"]);
  });
  it("fiche relue : réseaux inconnus écartés, fiche illisible refusée", () => {
    assert.deepEqual(cleanAllowed(["tiktok", "youtube", "__proto__"]), ["tiktok"]);
    assert.equal(parseLicenceRecord({ allowed: "instagram", music: [] }), null);
    assert.equal(parseLicenceRecord(null), null);
    const r = parseLicenceRecord({ allowed: ["instagram"], music: [{ source: "instagram", audioId: "12", title: 5 }, { source: "x", audioId: "1" }] });
    assert.deepEqual(r?.music, [{ source: "instagram", audioId: "12", title: "5", artist: "" }]);
  });
  it("refus de programmation par réseau (Threads compris)", () => {
    assert.equal(licenceRefusalMessage([], "tiktok"), null);
    assert.equal(licenceRefusalMessage([rec(["instagram", "facebook"])], "Instagram"), null);
    assert.match(licenceRefusalMessage([rec(["instagram", "facebook"])], "tiktok") ?? "", /Instagram's library \(Espresso · Sabrina Carpenter\)\. It can only be posted on Instagram or Facebook/);
    assert.match(licenceRefusalMessage([rec(["instagram", "facebook"])], "threads") ?? "", /only be posted on Instagram or Facebook/);
    assert.match(licenceRefusalMessage([rec(["tiktok"])], "youtube") ?? "", /TikTok's library.*only be posted on TikTok/);
    assert.match(licenceRefusalMessage([rec([])], "instagram") ?? "", /mixes Instagram and TikTok/);
  });
});

describe("liens, échecs, budget", () => {
  const now = Date.parse("2026-10-08T12:00:00Z");
  it("âge du LIEN (obtenu quand), et expiration oe d'Instagram", () => {
    const url = `https://scontent.cdninstagram.com/a.mp4?oe=${Math.floor((now + 3600e3) / 1000).toString(16).toUpperCase()}`;
    assert.equal(linkFresh({ url, fetchedAt: now - 60e3 }, now, 12 * 3600e3), true);
    assert.equal(linkFresh({ url, fetchedAt: undefined }, now, 12 * 3600e3), false, "date inconnue : redemandé");
    assert.equal(linkFresh({ url, fetchedAt: now - 13 * 3600e3 }, now, 12 * 3600e3), false);
    const soon = `https://scontent.cdninstagram.com/a.mp4?oe=${Math.floor((now + 5 * 60e3) / 1000).toString(16)}`;
    assert.equal(linkFresh({ url: soon, fetchedAt: now }, now, 12 * 3600e3), false, "expire dans 5 min");
    assert.equal(linkFresh({ url: "", fetchedAt: now }, now, 12 * 3600e3), false);
  });
  it("échec : nouvel essai à 30 min puis 2 h, abandon au 3e", () => {
    const f1 = nextFailure(undefined, now);
    assert.deepEqual(f1, { tries: 1, next: now + 30 * 60e3 });
    const f2 = nextFailure(f1, now);
    assert.equal(f2.next, now + 2 * 3600e3);
    assert.equal(nextFailure(f2, now).tries, 3);
    assert.equal(retryDue(f1, now), false);
    assert.equal(retryDue(f1, now + 31 * 60e3), true);
    assert.equal(retryDue(undefined, now), true);
  });
  it("budget : la tâche de fond ne prend que la moitié du plafond", () => {
    assert.equal(budgetAllows({ total: 149, backfill: 149 }, 300, "backfill"), true);
    assert.equal(budgetAllows({ total: 150, backfill: 150 }, 300, "backfill"), false);
    assert.equal(budgetAllows({ total: 150, backfill: 150 }, 300, "user"), true);
    assert.equal(budgetAllows({ total: 300, backfill: 10 }, 300, "user"), false);
    assert.equal(budgetAllows({ total: 299, backfill: 0 }, 300, "backfill"), true);
  });
});
