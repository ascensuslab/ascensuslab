// Bibliothèques de sons de l'éditeur (« Add music », Adam 2026-10-08) —
// fonctions PURES, partagées par le serveur (lib/editor-sounds.ts), le
// navigateur et les tests.
//
// Sources (mesurées le 2026-10-08, appels réels) :
// - Instagram, par HikerAPI (sessions du fournisseur, aucun de nos comptes) :
//   `GET /v2/search/music?query=` → items[].track (musique sous licence :
//   audio_cluster_id, title, display_artist, duration_in_ms,
//   highlight_start_times_in_ms, is_explicit, cover_artwork_thumbnail_uri,
//   progressive_download_url = MORCEAU ENTIER, AAC) ou items[].original_sound
//   (son original : audio_asset_id, ig_artist.username, progressive_download_url) ;
//   `GET /gql/media/clips_metadata?media_ids=` (10 reels par appel) → la
//   musique de chaque reel (music_info.music_asset_info SANS lien de
//   téléchargement + music_consumption_info.audio_asset_start_time_in_ms =
//   passage utilisé par la trend ; ou original_sound_info AVEC lien) ;
//   `GET /v2/track/by/id?track_id=` (audio_cluster_id ou audio_asset_id) →
//   response.metadata.{music_info.music_asset_info | original_sound_info}
//   avec le lien. 0,001 $ la requête.
// - TikTok, par ScrapeCreators : `GET /v1/tiktok/song?clipId=` (id de la
//   musique) → music_info ; `GET /v1/tiktok/search/keyword?query=` → vidéos,
//   chacune avec son objet `music` ; `GET /v2/tiktok/video?url=` (sans trim)
//   et `/v3/tiktok/profile/videos` → `music`. play_url.url_list[0] = son
//   ENTIER (AAC ou MP3). 1 crédit ≈ 0,0019 $.
import { type MusicInfo, type PostNetwork, SOUND_LICENCE, type SoundNetwork, type SoundSource } from "./model";

export type { SoundNetwork, SoundSource };
export const SOUND_NETWORKS: readonly SoundNetwork[] = ["instagram", "tiktok"];
export const isSoundNetwork = (v: unknown): v is SoundNetwork => v === "instagram" || v === "tiktok";
export const isAudioId = (v: unknown): v is string => typeof v === "string" && /^\d{1,30}$/.test(v);

/** Un son tel que le serveur le décrit (avant signature de la référence). */
export interface SoundData {
  network: SoundNetwork;
  audioId: string;
  title: string;
  artist: string;
  kind: "music" | "original";
  durationMs: number;
  cover: string | null;
  /** Lien du fichier chez le réseau (temporaire) ; "" = à redemander. */
  url: string;
  /** Début suggéré (ms) : passage mis en avant par Instagram, ou celui de la trend. */
  suggestedStartMs: number;
  explicit: boolean;
  /** Quand le lien `url` a été obtenu du fournisseur (ms) — pas quand la
   *  référence a été signée : c'est l'âge du LIEN qui compte. */
  fetchedAt?: number;
}

/** Un son tel que le navigateur le reçoit : jamais de lien brut, une
 *  référence signée par le serveur (`ref`) pour écouter ou ajouter. */
export interface SoundItem {
  /** Réseau du son, ou « upload » : fichier déposé par l'équipe dans « Our sounds ». */
  network: SoundSource;
  audioId: string;
  title: string;
  artist: string;
  kind: "music" | "original";
  durationMs: number;
  cover: string | null;
  suggestedStartMs: number;
  explicit: boolean;
  /** Utilisations dans nos trends (onglet Trending). */
  uses?: number;
  lastUsedAt?: string;
  /** Référence signée (recherche, trending) — absente pour « Our sounds ». */
  ref?: string;
  /** « Our sounds » : identifiant dans la bibliothèque, liens signés R2. */
  libraryId?: string;
  previewUrl?: string;
  addedBy?: string;
  addedAt?: string;
  useCount?: number;
  /** Réseaux couverts par la licence du son ; null = aucune restriction (son déposé). */
  licence: PostNetwork[] | null;
  /** Mis en favori par la personne (onglet Saved). */
  saved?: boolean;
  /** « For you » : pourquoi ce son est proposé (anglais, traduit à l'affichage)… */
  reason?: string;
  /** … et combien de fois (utilisations par l'équipe, reels de nos trends). */
  reasonCount?: number;
  /** « Our sounds » : la personne peut-elle le retirer (Owner réel, ou l'avoir déposé) ? */
  canDelete?: boolean;
}

export const soundKey = (network: SoundSource, audioId: string) => `${network}:${audioId}`;
export const isSoundKey = (v: unknown): v is string => typeof v === "string" && /^(instagram|tiktok|upload):\d{1,30}$/.test(v);

/* eslint-disable @typescript-eslint/no-explicit-any */
const str = (v: unknown, max = 300): string => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const num = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const idOf = (v: unknown): string => {
  const s = typeof v === "number" ? String(BigInt(Math.trunc(v))) : str(v, 40);
  return /^\d{1,30}$/.test(s) ? s : "";
};

// ── Adresses autorisées (le serveur ne télécharge que là) ───────────────

const CDN: Record<SoundNetwork, RegExp> = {
  instagram: /(^|\.)(cdninstagram\.com|fbcdn\.net|fbsbx\.com)$/i,
  tiktok: /(^|\.)(tiktokcdn\.com|tiktokcdn-us\.com|tiktokcdn-eu\.com|tiktokv\.com|tiktokv\.us|tiktokv\.eu|ibyteimg\.com|byteoversea\.com|muscdn\.com)$/i,
};

export function isSoundCdnUrl(network: SoundNetwork, raw: unknown): boolean {
  if (typeof raw !== "string" || raw.length > 4000) return false;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return false;
    return CDN[network].test(u.hostname);
  } catch {
    return false;
  }
}

const cleanUrl = (network: SoundNetwork, v: unknown): string => (isSoundCdnUrl(network, v) ? String(v) : "");

// ── Instagram (HikerAPI) ────────────────────────────────────────────────

function fromMusicAsset(a: any, startMs = 0): SoundData | null {
  const id = idOf(a?.audio_cluster_id) || idOf(a?.id) || idOf(a?.audio_asset_id);
  if (!id) return null;
  const highlights: number[] = Array.isArray(a?.highlight_start_times_in_ms) ? a.highlight_start_times_in_ms.map(num).filter((x: number) => x >= 0) : [];
  return {
    network: "instagram",
    audioId: id,
    title: str(a?.title) || "Untitled",
    artist: str(a?.display_artist),
    kind: "music",
    durationMs: num(a?.duration_in_ms),
    cover: cleanUrl("instagram", a?.cover_artwork_thumbnail_uri) || cleanUrl("instagram", a?.cover_artwork_uri) || null,
    url: cleanUrl("instagram", a?.progressive_download_url) || cleanUrl("instagram", a?.fast_start_progressive_download_url),
    // Le passage d'une trend prime ; sinon le premier passage mis en avant par Instagram.
    suggestedStartMs: startMs > 0 ? startMs : highlights[0] ?? 0,
    explicit: a?.is_explicit === true || a?.is_explicit === "True",
  };
}

function fromOriginalSound(o: any): SoundData | null {
  const id = idOf(o?.audio_asset_id);
  if (!id) return null;
  const user = str(o?.ig_artist?.username, 60);
  return {
    network: "instagram",
    audioId: id,
    title: str(o?.original_audio_title) || "Original audio",
    artist: user ? `@${user}` : "",
    kind: "original",
    durationMs: num(o?.duration_in_ms),
    cover: cleanUrl("instagram", o?.ig_artist?.profile_pic_url) || null,
    url: cleanUrl("instagram", o?.progressive_download_url),
    suggestedStartMs: 0,
    explicit: o?.is_explicit === true,
  };
}

/** Résultat de `/v2/search/music` → sons (sans doublon). */
export function fromHikerSearch(raw: unknown): SoundData[] {
  const items: any[] = Array.isArray((raw as any)?.items) ? (raw as any).items : [];
  const out: SoundData[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    const s = it?.track ? fromMusicAsset(it.track) : it?.original_sound ? fromOriginalSound(it.original_sound) : null;
    if (!s || seen.has(s.audioId)) continue;
    seen.add(s.audioId);
    out.push(s);
  }
  return out.slice(0, 50);
}

/** Curseur de la page suivante de `/v2/search/music`. */
export const hikerNextMaxId = (raw: unknown): string | null => {
  const p = (raw as any)?.page_info;
  return p?.more_available && p?.next_max_id ? String(p.next_max_id) : null;
};

/** `/gql/media/clips_metadata` → musique de chaque reel (clé = pk du reel ;
 *  null = reel sans son reconnu, à ne plus redemander). */
export function fromHikerClips(raw: unknown): Record<string, SoundData | null> {
  const data = (raw as any)?.data ?? {};
  const listKey = Object.keys(data).find((k) => Array.isArray(data[k]));
  const out: Record<string, SoundData | null> = {};
  for (const e of listKey ? data[listKey] : []) {
    const node = e?.node;
    const pk = str(node?.id, 60).split("_")[0];
    if (!/^\d{1,30}$/.test(pk)) continue;
    const cm = node?.clips_metadata;
    const mi = cm?.music_info;
    if (mi?.music_asset_info) out[pk] = fromMusicAsset(mi.music_asset_info, num(mi.music_consumption_info?.audio_asset_start_time_in_ms));
    else if (cm?.original_sound_info) out[pk] = fromOriginalSound(cm.original_sound_info);
    else out[pk] = null;
  }
  return out;
}

/** `/v2/track/by/id` → le son, avec un lien frais. */
export function fromHikerTrack(raw: unknown): SoundData | null {
  const md = (raw as any)?.response?.metadata ?? (raw as any)?.metadata;
  if (md?.music_info?.music_asset_info) return fromMusicAsset(md.music_info.music_asset_info);
  if (md?.original_sound_info) return fromOriginalSound(md.original_sound_info);
  return null;
}

/** Code d'un reel (shortcode) → identifiant numérique (pk) d'Instagram. */
export function shortcodeToPk(code: string): string | null {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const c = String(code ?? "").trim().slice(0, 11);
  if (!/^[A-Za-z0-9_-]{5,11}$/.test(c)) return null;
  let n = BigInt(0);
  for (const ch of c) n = n * BigInt(64) + BigInt(A.indexOf(ch));
  return n > BigInt(0) ? n.toString() : null;
}

// ── TikTok (ScrapeCreators) ─────────────────────────────────────────────

const firstOf = (o: any): string => (Array.isArray(o?.url_list) ? str(o.url_list[0], 4000) : "");

/** Objet `music` (vidéo) ou `music_info` (son) de TikTok → son. */
export function fromTikTokMusic(m: any): SoundData | null {
  const id = idOf(m?.id_str) || idOf(m?.mid) || idOf(m?.id);
  if (!id) return null;
  const dur = num(m?.duration) || num(m?.shoot_duration);
  return {
    network: "tiktok",
    audioId: id,
    title: str(m?.title) || "Original sound",
    artist: str(m?.author) || str(m?.owner_nickname),
    kind: m?.is_original_sound === true || m?.is_original === true ? "original" : "music",
    durationMs: Math.round(dur * 1000),
    cover: cleanUrl("tiktok", firstOf(m?.cover_medium)) || cleanUrl("tiktok", firstOf(m?.cover_thumb)) || cleanUrl("tiktok", firstOf(m?.cover_large)) || null,
    url: cleanUrl("tiktok", firstOf(m?.play_url)),
    suggestedStartMs: Math.round(num(m?.preview_start_time) * 1000),
    explicit: false,
  };
}

/** Vidéos TikTok (recherche par mot-clé, vidéos d'un profil) → { id vidéo → son }. */
export function fromTikTokVideos(raw: unknown): Record<string, SoundData | null> {
  const r = raw as any;
  const list: any[] = Array.isArray(r?.search_item_list) ? r.search_item_list : Array.isArray(r?.aweme_list) ? r.aweme_list : r?.aweme_detail ? [r.aweme_detail] : [];
  const out: Record<string, SoundData | null> = {};
  for (const it of list) {
    const a = it?.aweme_info ?? it;
    const vid = idOf(a?.aweme_id);
    if (!vid) continue;
    out[vid] = a?.music ? fromTikTokMusic(a.music) : null;
  }
  return out;
}

/** Recherche TikTok : lien d'un son, lien d'une vidéo, id, ou mots-clés. */
export type TikTokQuery = { kind: "clip"; clipId: string } | { kind: "video"; url: string } | { kind: "keyword"; q: string };

export function parseTikTokQuery(q: string): TikTokQuery {
  const s = q.trim();
  if (/^\d{15,25}$/.test(s)) return { kind: "clip", clipId: s };
  try {
    const u = new URL(s);
    if (/(^|\.)tiktok\.com$/i.test(u.hostname)) {
      const music = /\/music\/[^/]*?-?(\d{15,25})(?:$|[/?])/.exec(u.pathname + "/");
      if (music) return { kind: "clip", clipId: music[1] };
      return { kind: "video", url: `${u.origin}${u.pathname}` };
    }
  } catch { /* pas un lien */ }
  return { kind: "keyword", q: s };
}

/** Recherche Instagram : lien d'un son (…/reels/audio/<id>), lien d'un Reels
 *  (…/reel/<code>, /reels/<code>, /p/<code>), ou mots-clés (Adam, 2026-10-19). */
export type InstagramQuery = { kind: "audio"; audioId: string } | { kind: "reel"; pk: string } | { kind: "keyword"; q: string };

export function parseInstagramQuery(q: string): InstagramQuery {
  const s = q.trim();
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (/(^|\.)instagram\.com$/i.test(u.hostname)) {
      const audio = /\/audio\/(\d{6,30})(?:\/|$)/.exec(u.pathname);
      if (audio) return { kind: "audio", audioId: audio[1] };
      const reel = /^\/(?:[\w.]+\/)?(?:reels?|p)\/([A-Za-z0-9_-]{5,40})(?:\/|$)/.exec(u.pathname);
      const pk = reel ? shortcodeToPk(reel[1]) : null;
      if (pk) return { kind: "reel", pk };
    }
  } catch { /* pas un lien */ }
  return { kind: "keyword", q: s };
}

/** Sons d'une recherche TikTok par mots : ceux dont le titre ou l'artiste
 *  contient les mots d'abord, puis les plus utilisés. */
export function rankTikTokKeyword(sounds: SoundData[], q: string, userCount: Record<string, number> = {}): SoundData[] {
  const words = normalizeQuery(q).split(" ").filter(Boolean);
  const hit = (s: SoundData) => words.length > 0 && words.every((w) => normalizeQuery(`${s.title} ${s.artist}`).includes(w));
  const seen = new Set<string>();
  const uniq = sounds.filter((s) => (seen.has(s.audioId) ? false : (seen.add(s.audioId), true)));
  return uniq.sort((a, b) => Number(hit(b)) - Number(hit(a)) || (userCount[b.audioId] ?? 0) - (userCount[a.audioId] ?? 0));
}

// ── Trending : nos trends → sons classés ────────────────────────────────

export interface TrendUse {
  /** Le son du reel (null : pas de son reconnu). */
  sound: SoundData | null;
  /** Date du reel dans nos trends (envoi Telegram, ou publication pour un profil suivi). */
  at: string | null;
}

export interface RankedSound {
  sound: SoundData;
  uses: number;
  lastUsedAt: string | null;
  score: number;
  /** Copie R2 de la pochette (les liens des CDN expirent en 1 à 4 jours). */
  coverKey?: string;
}

/** Demi-vie du poids d'une utilisation : une trend de 2 semaines compte moitié. */
export const TREND_HALF_LIFE_DAYS = 14;

/**
 * Classe les sons par nombre de reels qui les utilisent, pondéré par la
 * fraîcheur : chaque reel vaut 0,5^(âge / 14 jours). Égalité : le plus utilisé,
 * puis le plus récent.
 */
export function rankTrending(uses: TrendUse[], now = Date.now()): RankedSound[] {
  const by = new Map<string, RankedSound>();
  for (const u of uses) {
    if (!u.sound) continue;
    const t = u.at ? Date.parse(u.at) : NaN;
    const ageDays = Number.isFinite(t) ? Math.max(0, (now - t) / 86_400_000) : 60;
    const w = Math.pow(0.5, ageDays / TREND_HALF_LIFE_DAYS);
    const k = u.sound.audioId;
    const cur = by.get(k);
    if (!cur) {
      by.set(k, { sound: u.sound, uses: 1, lastUsedAt: Number.isFinite(t) ? new Date(t).toISOString() : null, score: w });
    } else {
      cur.uses++;
      cur.score += w;
      if (Number.isFinite(t) && (!cur.lastUsedAt || new Date(t).toISOString() > cur.lastUsedAt)) cur.lastUsedAt = new Date(t).toISOString();
      // Garde la fiche la plus complète (un lien, une pochette).
      if (!cur.sound.url && u.sound.url) cur.sound = { ...u.sound, suggestedStartMs: cur.sound.suggestedStartMs || u.sound.suggestedStartMs };
    }
  }
  return [...by.values()].sort((a, b) => b.score - a.score || b.uses - a.uses || (b.lastUsedAt ?? "").localeCompare(a.lastUsedAt ?? ""));
}

// ── Divers ──────────────────────────────────────────────────────────────

/** Recherche normalisée (clé de cache) : minuscules, sans accents, espaces réduits. */
export function normalizeQuery(q: unknown): string {
  return typeof q === "string"
    ? q.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 200)
    : "";
}

/** « 3:05 » */
export function fmtMs(ms: number): string {
  if (!(ms > 0)) return "";
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Fiche MusicInfo (élément audio) d'un son. */
export function musicInfoOf(s: Pick<SoundData, "audioId" | "title" | "artist" | "kind" | "durationMs" | "suggestedStartMs"> & { network: SoundSource }, fileSeconds?: number | null): MusicInfo {
  return {
    source: s.network,
    audioId: s.audioId,
    title: s.title.slice(0, 300),
    artist: s.artist.slice(0, 300),
    kind: s.kind,
    ...(s.durationMs ? { trackMs: Math.round(s.durationMs) } : {}),
    ...(s.suggestedStartMs > 0 ? { suggestedStartMs: Math.round(s.suggestedStartMs) } : {}),
    ...(isClip(fileSeconds, s.durationMs) ? { clip: true } : {}),
  };
}

export const licenceOf = (n: SoundSource): PostNetwork[] | null => (n === "upload" ? null : [...SOUND_LICENCE[n]]);

// ── Liens, échecs, budget (règles pures, testées) ───────────────────────

/** Lien d'un son encore utilisable : obtenu il y a moins de `maxAgeMs`, et
 *  (Instagram) pas sur le point d'expirer — `oe` = date d'expiration en
 *  hexadécimal dans l'URL du CDN de Meta. */
export function linkFresh(d: Pick<SoundData, "url" | "fetchedAt">, now: number, maxAgeMs: number): boolean {
  if (!d.url || !d.fetchedAt || now - d.fetchedAt > maxAgeMs) return false;
  try {
    const oe = new URL(d.url).searchParams.get("oe");
    if (oe && /^[0-9a-f]{8}$/i.test(oe) && parseInt(oe, 16) * 1000 < now + 10 * 60 * 1000) return false;
  } catch {
    return false;
  }
  return true;
}

/** Échec de lecture de la musique d'un reel : nouvel essai plus tard (30 min,
 *  2 h, puis abandon au 3e échec — le reel compte alors comme « sans son »). */
export interface FailMark { tries: number; next: number }
export const FAIL_MAX_TRIES = 3;
export function nextFailure(prev: FailMark | undefined, now: number): FailMark {
  const tries = (prev?.tries ?? 0) + 1;
  return { tries, next: now + 30 * 60 * 1000 * Math.pow(4, tries - 1) };
}
export const retryDue = (f: FailMark | undefined, now: number): boolean => !f || f.next <= now;

/**
 * Budget quotidien d'un fournisseur : `user` (recherche, écoute, ajout) peut
 * aller jusqu'au plafond ; `backfill` (Trending en tâche de fond) ne prend que
 * la moitié du plafond, l'autre moitié reste aux personnes.
 */
export function budgetAllows(used: { total: number; backfill: number }, cap: number, kind: "user" | "backfill"): boolean {
  if (used.total >= cap) return false;
  return kind === "user" || used.backfill < Math.floor(cap / 2);
}

// ── Licence d'un contenu envoyé dans le Content Tracker ─────────────────

const POST_NETWORKS: readonly PostNetwork[] = ["instagram", "facebook", "tiktok"];

/** Fiche de licence d'un contenu (crm/editor/sound-licence/<contentId>.json). */
export interface LicenceRecord {
  at: string;
  by: string;
  projectId: string;
  /** Réseaux où le contenu peut partir ([] = sons mélangés : aucun). */
  allowed: PostNetwork[];
  music: { source: SoundNetwork; audioId: string; title: string; artist: string }[];
}

/** Réseaux permis par deux licences (null = aucune restriction). */
export function intersectAllowed(a: readonly PostNetwork[] | null, b: readonly PostNetwork[] | null): PostNetwork[] | null {
  if (!a) return b ? [...b] : null;
  if (!b) return [...a];
  return a.filter((n) => b.includes(n));
}

/** Liste de réseaux reçue (navigateur, R2) : seulement des réseaux connus, sans doublon. */
export function cleanAllowed(v: unknown): PostNetwork[] | null {
  if (!Array.isArray(v)) return null;
  return POST_NETWORKS.filter((n) => v.includes(n));
}

/** Nouvelle inscription sur une ancienne : jamais plus large (intersection des
 *  réseaux), sons réunis. */
export function mergeLicence(cur: LicenceRecord | null, next: LicenceRecord): LicenceRecord {
  if (!cur) return next;
  const seen = new Set<string>();
  const music = [...cur.music, ...next.music].filter((m) => {
    const k = soundKey(m.source, m.audioId);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { ...next, allowed: intersectAllowed(cur.allowed, next.allowed) ?? [], music };
}

/** Fiche relue sur R2 : forme vérifiée (null = illisible). */
export function parseLicenceRecord(raw: unknown): LicenceRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const allowed = cleanAllowed(r.allowed);
  if (!allowed || !Array.isArray(r.music)) return null;
  const music = (r.music as unknown[]).flatMap((x) => {
    const m = x as Record<string, unknown> | null;
    return m && isSoundNetwork(m.source) && isAudioId(m.audioId) ? [{ source: m.source, audioId: m.audioId, title: str(m.title), artist: str(m.artist) }] : [];
  });
  return { at: String(r.at ?? ""), by: String(r.by ?? ""), projectId: String(r.projectId ?? ""), allowed, music };
}

/**
 * Refus de programmation pour ce réseau (clé Zernio : instagram, tiktok,
 * twitter, youtube, facebook, threads), ou null si les contenus peuvent
 * partir. Message en anglais : la fenêtre du Content Tracker l'affiche tel quel.
 */
export function licenceRefusalMessage(records: readonly LicenceRecord[], platform: string): string | null {
  const net = platform.trim().toLowerCase();
  const blocking = records.find((e) => !(e.allowed as string[]).includes(net));
  if (!blocking) return null;
  const m = blocking.music[0];
  const song = m ? ` (${m.title}${m.artist ? ` · ${m.artist}` : ""})` : "";
  if (!blocking.allowed.length) return `This video mixes Instagram and TikTok sounds${song}: it can't be posted on any network without breaking one of the licences.`;
  const tiktok = blocking.allowed.includes("tiktok");
  return `This video uses a sound from ${tiktok ? "TikTok's" : "Instagram's"} library${song}. It can only be posted on ${tiktok ? "TikTok" : "Instagram or Facebook"}.`;
}

// ── Fichier reçu ────────────────────────────────────────────────────────

export interface SniffedAudio {
  ext: "m4a" | "mp3" | "aac" | "ogg" | "wav" | "flac";
  contentType: string;
}

const ascii = (b: Uint8Array, o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));

/** Format réel d'un fichier son, d'après ses premiers octets (les CDN servent
 *  `video/mp4` pour un MP3 TikTok). */
export function sniffAudio(b: Uint8Array): SniffedAudio | null {
  if (b.length < 12) return null;
  if (ascii(b, 4, 4) === "ftyp") return { ext: "m4a", contentType: "audio/mp4" };
  // AAC brut (ADTS) : même mot de synchronisation que le MP3, mais « couche » 00.
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return { ext: "aac", contentType: "audio/aac" };
  if (ascii(b, 0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return { ext: "mp3", contentType: "audio/mpeg" };
  if (ascii(b, 0, 4) === "OggS") return { ext: "ogg", contentType: "audio/ogg" };
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WAVE") return { ext: "wav", contentType: "audio/wav" };
  if (ascii(b, 0, 4) === "fLaC") return { ext: "flac", contentType: "audio/flac" };
  return null;
}

/** Durée (s) d'un MP4/M4A lue dans moov/mvhd ; null si illisible. */
export function mp4DurationSeconds(b: Uint8Array): number | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const find = (start: number, end: number, type: string): [number, number] | null => {
    let o = start;
    while (o + 8 <= end) {
      let size = dv.getUint32(o);
      let header = 8;
      if (size === 1) {
        if (o + 16 > end) return null;
        size = Number(dv.getBigUint64(o + 8));
        header = 16;
      } else if (size === 0) {
        size = end - o;
      }
      if (size < header || o + size > end) return null;
      if (ascii(b, o + 4, 4) === type) return [o + header, o + size];
      o += size;
    }
    return null;
  };
  try {
    const moov = find(0, b.length, "moov");
    const mvhd = moov && find(moov[0], moov[1], "mvhd");
    if (!mvhd) return null;
    const p = mvhd[0];
    const v1 = b[p] === 1;
    if (p + (v1 ? 32 : 20) > mvhd[1]) return null;
    const timescale = dv.getUint32(p + (v1 ? 20 : 12));
    const duration = v1 ? Number(dv.getBigUint64(p + 24)) : dv.getUint32(p + 16);
    return timescale > 0 && duration > 0 ? duration / timescale : null;
  } catch {
    return null;
  }
}

/** Extrait (fichier nettement plus court que le morceau annoncé) ? Plus de 3 s
 *  ET plus de 5 % d'écart : les arrondis d'encodage ne comptent pas. */
export function isClip(fileSeconds: number | null | undefined, trackMs: number): boolean {
  if (!fileSeconds || !(trackMs > 0)) return false;
  const gap = trackMs / 1000 - fileSeconds;
  return gap > 3 && gap > (trackMs / 1000) * 0.05;
}
