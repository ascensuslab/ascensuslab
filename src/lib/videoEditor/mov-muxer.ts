// Multiplexeur QuickTime « façon CapCut ».
//
// Un export CapCut iPhone (référence : IMG_7922.MOV, capcut-ref.json) est
// écrit par le libavformat 57.71.100 embarqué dans l'app, en mode MOV :
//   ftyp(qt) · moov(mvhd, trak vidéo, trak audio, meta/keys) · wide · mdat
// avec les handlers « Core Media Video / Audio / Data Handler », vendor FFMP
// dans le stsd, le tapt, l'elst de priming AAC, sgpd/sbgp roll, et 16 clés
// mdta (encoder Lavf57.71.100, com.apple.quicktime.software = JSON TEEditor,
// copyright = empreinte hexadécimale, artwork = JSON produit tiktok…).
// Ce module réécrit exactement cette grammaire, octet par octet là où ça
// compte, à partir des paquets encodés par WebCodecs. Aucune bibliothèque.

export interface VideoSample { data: Uint8Array; durationUs: number; key: boolean; ctsOffsetUs?: number }
export interface AudioSample { data: Uint8Array; samples: number }

export interface MuxInput {
  width: number;
  height: number;
  /** 'hvc1' (HEVC) ou 'avc1' (H.264). */
  codec: "hvc1" | "avc1";
  /** hvcC ou avcC (payload sans l'en-tête de boîte) — `decoderConfig.description`. */
  codecConfig: Uint8Array;
  video: VideoSample[];
  audio?: { sampleRate: number; channels: number; /** AudioSpecificConfig (2 octets typ.) */ asc: Uint8Array; samples: AudioSample[]; bitrate: number } | null;
  /** Débit vidéo visé, écrit dans la clé « bitrate » (CapCut : 6912000 en 1080p). */
  bitrate: number;
  createdAt?: Date;
}

// ---------- outils d'écriture ----------
const te = new TextEncoder();
const u32 = (n: number) => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const u16 = (n: number) => new Uint8Array([(n >>> 8) & 255, n & 255]);
const u64 = (n: number) => { const hi = Math.floor(n / 2 ** 32), lo = n >>> 0; return cat(u32(hi), u32(lo)); };
const hex = (s: string) => new Uint8Array(s.replace(/\s+/g, "").match(/../g)!.map((b) => parseInt(b, 16)));
const str = (s: string) => te.encode(s);
function cat(...parts: Uint8Array[]): Uint8Array {
  let n = 0; for (const p of parts) n += p.length;
  const out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const box = (type: string, ...parts: Uint8Array[]) => { const body = cat(...parts); return cat(u32(8 + body.length), str(type), body); };
const full = (type: string, version: number, flags: number, ...parts: Uint8Array[]) => box(type, u32(((version & 255) << 24) | (flags & 0xffffff)), ...parts);
const fixed16 = (n: number) => u32(Math.round(n * 65536));
const MATRIX = hex("00010000 00000000 00000000 00000000 00010000 00000000 00000000 00000000 40000000");
const macTime = (d: Date) => Math.floor(d.getTime() / 1000) + 2082844800;
const LANG_ENG = 0x15c7;

// ---------- tables d'échantillons ----------
interface Track { samples: { size: number; duration: number; key: boolean; cts?: number }[]; timescale: number }
function stts(t: Track) {
  const entries: [number, number][] = [];
  for (const s of t.samples) {
    const last = entries[entries.length - 1];
    if (last && last[1] === s.duration) last[0]++; else entries.push([1, s.duration]);
  }
  return full("stts", 0, 0, u32(entries.length), ...entries.map(([c, d]) => cat(u32(c), u32(d))));
}
function ctts(t: Track) {
  if (!t.samples.some((s) => (s.cts ?? 0) !== 0)) return null;
  const entries: [number, number][] = [];
  for (const s of t.samples) {
    const v = s.cts ?? 0;
    const last = entries[entries.length - 1];
    if (last && last[1] === v) last[0]++; else entries.push([1, v]);
  }
  return full("ctts", 0, 0, u32(entries.length), ...entries.map(([c, d]) => cat(u32(c), u32(d))));
}
function stss(t: Track) {
  const keys = t.samples.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean);
  if (keys.length === t.samples.length) return null; // tout en clé (images) : pas de stss
  return full("stss", 0, 0, u32(keys.length), ...keys.map(u32));
}
function stsz(t: Track) { return full("stsz", 0, 0, u32(0), u32(t.samples.length), ...t.samples.map((s) => u32(s.size))); }
function stsc(chunks: number[]) {
  // chunks[i] = nombre d'échantillons dans le chunk i → entrées compactées.
  const entries: [number, number][] = [];
  chunks.forEach((n, i) => { const last = entries[entries.length - 1]; if (!last || last[1] !== n) entries.push([i + 1, n]); });
  return full("stsc", 0, 0, u32(entries.length), ...entries.map(([first, n]) => cat(u32(first), u32(n), u32(1))));
}
function stco(offsets: number[]) {
  const big = offsets.some((o) => o > 0xffffffff);
  return big ? full("co64", 0, 0, u32(offsets.length), ...offsets.map(u64)) : full("stco", 0, 0, u32(offsets.length), ...offsets.map(u32));
}

// ---------- entrées de description ----------
function videoStsd(inp: MuxInput) {
  const name = new Uint8Array(32); // compressor name : pascal string vide
  const entry = box(
    inp.codec,
    hex("000000000000"), u16(1), // reserved, data_reference_index
    u16(0), u16(0), str("FFMP"), // version, revision, vendor (libavformat écrit FFMP)
    u32(0x200), u32(0x200), // temporal / spatial quality
    u16(inp.width), u16(inp.height),
    u32(0x480000), u32(0x480000), // 72 dpi
    u32(0), u16(1), name, u16(0x18), u16(0xffff),
    box(inp.codec === "hvc1" ? "hvcC" : "avcC", inp.codecConfig)
  );
  return full("stsd", 0, 0, u32(1), entry);
}
function audioStsd(a: NonNullable<MuxInput["audio"]>) {
  // ESDS (MPEG-4 audio) tel que libavformat l'écrit : ES_Descr → DecoderConfig → DecSpecificInfo → SLConfig.
  const dsi = cat(hex("05"), u8len(a.asc.length), a.asc);
  const avgBr = u32(a.bitrate), maxBr = u32(Math.round(a.bitrate * 1.5));
  const decConf = cat(hex("04"), u8len(13 + dsi.length), hex("40 15"), hex("000000"), maxBr, avgBr, dsi);
  const sl = hex("06 01 02");
  const es = cat(hex("03"), u8len(3 + decConf.length + sl.length), u16(2), hex("00"), decConf, sl);
  const esds = full("esds", 0, 0, es);
  const wave = box("wave", box("frma", str("mp4a")), box("mp4a", u32(0)), esds, hex("00000008 00000000"));
  const chan = full("chan", 0, 0, u32(a.channels === 1 ? 0x640001 : 0x650002), u32(0), u32(0));
  const entry = box(
    "mp4a",
    hex("000000000000"), u16(1),
    u16(1), u16(0), u32(0), // version 1 (QuickTime), revision, vendor
    u16(a.channels), u16(16), u16(0xfffe), u16(0), fixed16(a.sampleRate),
    u32(1024), u32(0), u32(0), u32(2), // samples/packet, bytes/packet, bytes/frame, bytes/sample
    wave, chan
  );
  return full("stsd", 0, 0, u32(1), entry);
}
// Longueur d'un descripteur MPEG-4 : libavformat écrit toujours 4 octets (0x80 0x80 0x80 n).
function u8len(n: number) { return new Uint8Array([0x80 | ((n >> 21) & 0x7f), 0x80 | ((n >> 14) & 0x7f), 0x80 | ((n >> 7) & 0x7f), n & 0x7f]); }

function hdlr(component: string, subtype: string, name: string) {
  const n = str(name);
  return full("hdlr", 0, 0, str(component), str(subtype), str("appl"), u32(0), u32(0), new Uint8Array([n.length]), n);
}
const DATA_HANDLER = () => hdlr("dhlr", "alis", "Core Media Data Handler");
const DINF = () => box("dinf", full("dref", 0, 0, u32(1), full("alis", 0, 1)));

// ---------- clés CapCut ----------
function randomHex32() {
  const b = new Uint8Array(16);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
const b64 = (s: string) => (typeof btoa === "function" ? btoa(s) : Buffer.from(s).toString("base64"));
function capcutKeys(inp: MuxInput, mdatPos: number, moovPos: number, created: Date): [string, string][] {
  const software = JSON.stringify({ publicMode: "1", TEEditor: "2", isFastImport: "0", alpha_split_type: "0", transType: "2", te_is_reencode: "1", source: "1" });
  const artwork = JSON.stringify({
    data: {
      effect_source: b64("1"),
      resource_list: b64(String(10_000_000_000 + Math.floor(Math.random() * 9_000_000_000))),
      metInfo: { tab_key: "carousel_fav", met_parent_template_resource_id: "", is_met_template_used_in_publish: 0 },
      prop_list: b64(String(2_000_000_000 + Math.floor(Math.random() * 900_000_000))),
      product: "tiktok",
      prop_category: b64("3340"),
      editingEffectsList: [],
      prop_selected_from: b64("prop_carousel_used"),
      isSaveLocalReupload: false,
      is_default_prop: b64("0"),
    },
  });
  // Même ordre que la référence. creation_time : quelques secondes avant la
  // fin d'écriture, comme dans le fichier d'origine (00:29:53 pour 00:30:06).
  const ct = new Date(created.getTime() - 13_000).toISOString().replace(/\.\d{3}Z$/, "Z");
  return [
    ["moov_pos", String(moovPos)], ["writerType", "-1"], ["com.apple.quicktime.copyright", randomHex32()], ["mdat_pos", String(mdatPos)],
    ["minor_version", "512"], ["encoder", "Lavf57.71.100"], ["com.apple.quicktime.software", software], ["source", "1"], ["Hw", "1"],
    ["bitrate", String(inp.bitrate)], ["major_brand", "qt  "], ["maxrate", "0"], ["compatible_brands", "qt  "], ["te_is_reencode", "1"],
    ["creation_time", ct], ["com.apple.quicktime.artwork", artwork],
  ];
}
function metaBox(keys: [string, string][]) {
  const keysBox = full("keys", 0, 0, u32(keys.length), ...keys.map(([k]) => box("mdta", str(k))));
  const ilst = box("ilst", ...keys.map(([, v], i) => { const idx = u32(i + 1); const data = box("data", u32(1), u32(0), str(v)); return cat(u32(8 + data.length), idx, data); }));
  const h = hex("0000002268646c7200000000000000006d6474610000000000000000000000000000"); // hdlr mdta, tel quel
  return box("meta", h, keysBox, ilst);
}

// ---------- assemblage ----------
export function muxCapCutMov(inp: MuxInput): Uint8Array {
  const created = inp.createdAt ?? new Date();
  const now = macTime(created);
  const V_TS = 1_000_000;
  const vTrack: Track = { timescale: V_TS, samples: inp.video.map((s) => ({ size: s.data.length, duration: s.durationUs, key: s.key, cts: s.ctsOffsetUs ?? 0 })) };
  const vDurUs = vTrack.samples.reduce((n, s) => n + s.duration, 0);
  const a = inp.audio ?? null;
  const aTrack: Track | null = a ? { timescale: a.sampleRate, samples: a.samples.map((s) => ({ size: s.data.length, duration: s.samples, key: true })) } : null;
  const aDurSamples = aTrack ? aTrack.samples.reduce((n, s) => n + s.duration, 0) : 0;
  // Amorce AAC (priming) : libavformat pose media_time = 2112 échantillons dans l'elst audio
  // (valeur de la référence, 0x840) et retire autant de la durée présentée.
  const PRIMING = 2112;
  const movieDurMs = Math.round(vDurUs / 1000);
  const aPresentedMs = aTrack ? Math.round(Math.max(0, aDurSamples - PRIMING) / a!.sampleRate * 1000) : 0;

  // Entrelacement en chunks d'environ 0,5 s alternés vidéo / audio : la
  // référence (5,2 s) compte 9 chunks vidéo et 10 audio.
  const CHUNK = 0.5;
  const chunksV: number[] = [], chunksA: number[] = [];
  const order: ("v" | "a")[] = [];
  {
    let vi = 0, ai = 0, vT = 0, aT = 0;
    const vTotal = vTrack.samples.length, aTotal = aTrack ? aTrack.samples.length : 0;
    while (vi < vTotal || ai < aTotal) {
      const pickV = ai >= aTotal || (vi < vTotal && vT / V_TS <= aT / (a ? a.sampleRate : 1));
      if (pickV) {
        const start = vT; let n = 0;
        while (vi < vTotal && (n === 0 || vT - start < V_TS * CHUNK)) { vT += vTrack.samples[vi].duration; vi++; n++; }
        chunksV.push(n); order.push("v");
      } else {
        const start = aT; let n = 0;
        while (ai < aTotal && (n === 0 || aT - start < a!.sampleRate * CHUNK)) { aT += aTrack!.samples[ai].duration; ai++; n++; }
        chunksA.push(n); order.push("a");
      }
    }
  }
  const mdatPayload: Uint8Array[] = [];
  const offV: number[] = [], offA: number[] = [];
  const offsetsFor = (mdatStart: number) => {
    let pos = mdatStart + 8, vi = 0, ai = 0, cv = 0, ca = 0;
    offV.length = 0; offA.length = 0;
    for (const o of order) {
      if (o === "v") { offV.push(pos); for (let k = 0; k < chunksV[cv]; k++) pos += inp.video[vi++].data.length; cv++; }
      else { offA.push(pos); for (let k = 0; k < chunksA[ca]; k++) pos += a!.samples[ai++].data.length; ca++; }
    }
  };
  { let vi = 0, ai = 0, cv = 0, ca = 0;
    for (const o of order) {
      if (o === "v") { for (let k = 0; k < chunksV[cv]; k++) mdatPayload.push(inp.video[vi++].data); cv++; }
      else { for (let k = 0; k < chunksA[ca]; k++) mdatPayload.push(a!.samples[ai++].data); ca++; }
    } }
  const mdatSize = 8 + mdatPayload.reduce((n, p) => n + p.length, 0);

  const buildMoov = () => {
    const mvhd = full("mvhd", 0, 0, u32(now), u32(now), u32(1000), u32(movieDurMs), u32(0x10000), u16(0x100), hex("0000 00000000 00000000"), MATRIX, u32(0), u32(0), u32(0), u32(0), u32(0), u32(0), u32(aTrack ? 3 : 2));
    const vtkhd = full("tkhd", 0, 0xf, u32(now), u32(now), u32(1), u32(0), u32(movieDurMs), u32(0), u32(0), u16(0), u16(0), u16(0), u16(0), MATRIX, fixed16(inp.width), fixed16(inp.height));
    const dim = cat(fixed16(inp.width), fixed16(inp.height));
    const tapt = box("tapt", full("clef", 0, 0, dim), full("prof", 0, 0, dim), full("enof", 0, 0, dim));
    const vedts = box("edts", full("elst", 0, 0, u32(1), u32(movieDurMs), u32(0), u32(0x10000)));
    const vmdhd = full("mdhd", 0, 0, u32(now), u32(now), u32(V_TS), u32(vDurUs), u16(LANG_ENG), u16(0));
    const vstbl = box("stbl", ...[videoStsd(inp), stts(vTrack), stss(vTrack), ctts(vTrack), stsc(chunksV), stsz(vTrack), stco(offV)].filter((b): b is Uint8Array => !!b));
    const vminf = box("minf", full("vmhd", 0, 1, hex("0040 8000 8000 8000")), DATA_HANDLER(), DINF(), vstbl);
    const vtrak = box("trak", vtkhd, tapt, vedts, box("mdia", vmdhd, hdlr("mhlr", "vide", "Core Media Video"), vminf));
    let atrak: Uint8Array | null = null;
    if (a && aTrack) {
      const atkhd = full("tkhd", 0, 0xf, u32(now), u32(now), u32(2), u32(0), u32(aPresentedMs), u32(0), u32(0), u16(0), u16(0), u16(0x100), u16(0), MATRIX, u32(0), u32(0));
      const aedts = box("edts", full("elst", 0, 0, u32(1), u32(aPresentedMs), u32(PRIMING), u32(0x10000)));
      const amdhd = full("mdhd", 0, 0, u32(now), u32(now), u32(a.sampleRate), u32(aDurSamples), u16(LANG_ENG), u16(0));
      const sgpd = full("sgpd", 1, 0, str("roll"), u32(2), u32(1), u16(0xffff));
      const sbgp = full("sbgp", 0, 0, str("roll"), u32(1), u32(aTrack.samples.length), u32(1));
      const astbl = box("stbl", audioStsd(a), sgpd, sbgp, stts(aTrack), stsc(chunksA), stsz(aTrack), stco(offA));
      const aminf = box("minf", full("smhd", 0, 0, u32(0)), DATA_HANDLER(), DINF(), astbl);
      atrak = box("trak", atkhd, aedts, box("mdia", amdhd, hdlr("mhlr", "soun", "Core Media Audio"), aminf));
    }
    return { mvhd, vtrak, atrak };
  };

  const ftyp = box("ftyp", str("qt  "), u32(0), str("qt  ")); // minor version 0 dans le ftyp (la clé mdta dit 512, comme la référence)
  const wide = box("wide");
  // Positions « au moment de l'écriture » (moov à la fin), telles que CapCut les
  // note avant son passage faststart : mdat juste après ftyp+wide, moov après mdat.
  const mdatPosOriginal = ftyp.length + wide.length;
  const moovPosOriginal = mdatPosOriginal + mdatSize;
  const keys = capcutKeys(inp, mdatPosOriginal, moovPosOriginal, created);
  const meta = metaBox(keys);
  // Deux passes : la taille de moov détermine les offsets des chunks.
  offsetsFor(0);
  let parts = buildMoov();
  let moovLen = 8 + parts.mvhd.length + parts.vtrak.length + (parts.atrak?.length ?? 0) + meta.length;
  for (let pass = 0; pass < 3; pass++) {
    offsetsFor(ftyp.length + moovLen + wide.length);
    parts = buildMoov();
    const len = 8 + parts.mvhd.length + parts.vtrak.length + (parts.atrak?.length ?? 0) + meta.length;
    if (len === moovLen) break;
    moovLen = len;
  }
  const moov = box("moov", parts.mvhd, parts.vtrak, ...(parts.atrak ? [parts.atrak] : []), meta);
  const mdat = cat(u32(mdatSize), str("mdat"), ...mdatPayload);
  return cat(ftyp, moov, wide, mdat);
}

/** Nom de fichier tel que CapCut le donne à un export partagé depuis l'app. */
export function capcutFileName(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `lv_0_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.mp4`;
}
