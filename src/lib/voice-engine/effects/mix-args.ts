// Audio effects recipe for ffmpeg: the same settings as ElevenLabs' "Audio effects" panel (which is NOT in their API),
// plus the "real phone voice note" additions:
//   - Filter: Phone, Low Quality Phone, Bright Phone, Cheap Microphone, Old Radio, Robot (as ElevenLabs) + "Smartphone
//     voice note" (phone mic, room silence before/after, phone handling);
//   - Noise: ambience layers looped under the voice (library generated with ElevenLabs sound effects), at a fixed
//     loudness (LUFS) whatever the generated sound;
//   - Space: Small Room, Big Room, Hall, Tunnel, Street, Valley, Forest (+ rooms: bedroom, living, kitchen, bathroom,
//     car, outside; + everyday places: bus, train, plane, cafe, mall, shop, office, gym, elevator, station);
//   - Distance: Near, Medium, Far.
// Very low mic hiss (never digital silence), final level −16 LUFS. Every value is part of the reference setup.
//
// Compatible with ffmpeg 4.1 (the binary the reference setup runs): no `apad whole_dur` and no `amix normalize`
// → `whole_len` and amerge + pan.
//
// PRODUCTION SOURCE: ascensus-content-app/firebase/functions-video/voice-mix.js (`buildMixArgs`, commit de663dd,
// deployed 23/11/2026) called by the Firebase function `mixVoiceNote` (functions-video/index.js:1348-1408). This file
// is a line-for-line port: same chains, same graph, same levels, same argument order. `mixInputFromRecipe` below
// mirrors how `mixVoiceNote` turns the CRM's JSON recipe into the `buildMixArgs` input.

/** Colour of the voice (filter chain). */
export const FILTERS: Record<string, string> = {
  smartphone: "highpass=f=110,lowpass=f=8500,equalizer=f=2800:t=q:w=1.2:g=2.5,acompressor=threshold=-20dB:ratio=3:attack=6:release=90:makeup=2",
  phone: "highpass=f=300,lowpass=f=3400,equalizer=f=1800:t=q:w=1:g=3,acompressor=threshold=-22dB:ratio=4:attack=5:release=80:makeup=3",
  "phone-low": "highpass=f=420,lowpass=f=2700,aresample=8000,aresample=44100,acompressor=threshold=-24dB:ratio=6:attack=3:release=60:makeup=4,acrusher=bits=10:mode=log:aa=1:mix=0.25",
  "phone-bright": "highpass=f=350,lowpass=f=5200,equalizer=f=3200:t=q:w=1:g=6,acompressor=threshold=-22dB:ratio=4:attack=5:release=80:makeup=3",
  "cheap-mic": "highpass=f=160,lowpass=f=6500,equalizer=f=800:t=q:w=1.2:g=5,equalizer=f=4000:t=q:w=1:g=-4,acompressor=threshold=-18dB:ratio=3:makeup=2,acrusher=bits=12:mode=log:aa=1:mix=0.15",
  "old-radio": "highpass=f=500,lowpass=f=3200,equalizer=f=1200:t=q:w=1:g=4,acompressor=threshold=-26dB:ratio=6:makeup=4,acrusher=bits=8:mode=log:aa=1:mix=0.3",
  robot: "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=w512:overlap=0.75,highpass=f=120",
};

/** Reverb of the space (aecho = in_gain:out_gain:delays ms:decays). */
export const SPACES: Record<string, string | null> = {
  "small-room": "aecho=0.8:0.85:15|26|38:0.22|0.15|0.09",
  "big-room": "aecho=0.8:0.88:35|62|95|130:0.28|0.2|0.14|0.08",
  hall: "aecho=0.8:0.9:55|110|170|240|320:0.35|0.28|0.2|0.13|0.07",
  tunnel: "aecho=0.8:0.9:70|140|210|280|350:0.45|0.36|0.28|0.2|0.12",
  street: "aecho=0.8:0.75:110|230:0.14|0.07",
  valley: "aecho=0.8:0.9:380|760|1140:0.3|0.16|0.08",
  forest: "aecho=0.8:0.7:28|65:0.08|0.04,lowpass=f=9000",
  // Rooms ("real voice note" render):
  bedroom: "aecho=0.8:0.8:17|29:0.10|0.06",
  living: "aecho=0.8:0.8:22|37:0.12|0.07",
  kitchen: "aecho=0.8:0.8:19|33:0.16|0.09",
  bathroom: "aecho=0.8:0.85:23|41|61:0.30|0.20|0.12",
  car: "aecho=0.8:0.8:8|13:0.08|0.05,lowpass=f=7000",
  outside: null,
  // Everyday places (bus, metro, shopping mall…). The phone is close to her mouth: little room on the voice, even in a
  // big hall (low decays, delays by the size of the place).
  bus: "aecho=0.8:0.8:9|17|28:0.12|0.08|0.04",
  train: "aecho=0.8:0.82:11|21|34:0.14|0.09|0.05",
  plane: "aecho=0.8:0.78:7|13:0.07|0.04,lowpass=f=7500",
  cafe: "aecho=0.8:0.82:24|43|68:0.12|0.08|0.04",
  mall: "aecho=0.8:0.85:48|97|155|220:0.16|0.11|0.07|0.04",
  shop: "aecho=0.8:0.83:31|62|99:0.13|0.09|0.05",
  office: "aecho=0.8:0.8:20|37|57:0.10|0.07|0.04",
  gym: "aecho=0.8:0.84:29|57|92:0.15|0.10|0.06",
  elevator: "aecho=0.8:0.85:5|11|17:0.20|0.13|0.08",
  station: "aecho=0.8:0.87:62|125|196|280:0.17|0.12|0.08|0.05",
};

/** Distance to the mic: farther = fewer highs, quieter, more room. */
export const DISTANCES: Record<string, string> = {
  near: "equalizer=f=180:t=q:w=1:g=2.5,equalizer=f=3000:t=q:w=1:g=1.5",
  medium: "lowpass=f=7000,aecho=0.8:0.8:12|24:0.12|0.07,volume=-3dB",
  far: "highpass=f=180,lowpass=f=4200,aecho=0.8:0.85:18|34|55:0.25|0.18|0.1,volume=-7dB",
};

/** Loudness targets and envelope values of the mix. */
export const MIX_LEVELS = {
  voiceLufs: -18, voiceTruePeak: -2, voiceLra: 11,
  layerLufsMin: -60, layerLufsMax: -30, layerTruePeak: -9, layerLra: 15, layerHighpass: 70, layerFadeIn: 0.25, layerFadeOut: 0.35,
  handlingVolumeDb: -14, handlingTrim: 1.4, handlingFadeStart: 1.1, handlingFadeDuration: 0.3, handlingHighpass: 60,
  hissAmplitude: 0.0012, hissLowpass: 6000,
  limiter: 0.9, finalLufs: -16, finalTruePeak: -1.5, finalLra: 11,
  bitrate: "128k", sampleRate: 44100,
  // Room silence around the voice: "smartphone" 0.8 s before / 0.7 s after by default (the recipe draws 0.6–1.2 s
  // and 0.5–1.0 s), any other filter 0.15 s / 0.2 s; both capped at 2 s.
  preRollSmartphone: 0.8, tailSmartphone: 0.7, preRollOther: 0.15, tailOther: 0.2, maxPad: 2,
} as const;

const r2 = (n: number) => Math.round(n * 1000) / 1000;

/** Hard cap of a mix's length (s): the longest voice the mixer takes (300 s, mixer.ts) + both pads at their max (2 s). */
export const MIX_MAX_OUTPUT_SECONDS = 304;

/** The total length of a mix (s), as `buildMixArgs` computes it (pre-roll + voice + tail). */
export function mixTotal(o: Pick<MixInput, "filter" | "preRoll" | "tail" | "voiceDuration">): number {
  const filter = o.filter !== undefined ? (o.filter && FILTERS[o.filter] ? o.filter : null) : "smartphone";
  const num = (x: unknown, d: number) => (typeof x === "number" && Number.isFinite(x) ? x : d);
  const smartphone = filter === "smartphone";
  const L = MIX_LEVELS;
  const pre = Math.min(L.maxPad, Math.max(0, num(o.preRoll, smartphone ? L.preRollSmartphone : L.preRollOther)));
  const tail = Math.min(L.maxPad, Math.max(0, num(o.tail, smartphone ? L.tailSmartphone : L.tailOther)));
  return r2(pre + o.voiceDuration + tail);
}

/** LAB CHANGE (2026-12-05, VENDORED.md "Lab changes" 1) — a looping layer without a `-stream_loop -1` input in the mix.
 *  Why: ffmpeg 6.0 (ffmpeg-static) deadlocks when a `-stream_loop` audio input is closed by its `atrim` just before
 *  the loop point (its demuxer thread waits for the decoder's last frame length, which never comes): parity bench line
 *  10, 2026-12-05, 3/3. ffmpeg 4.1 (the CRM) and ≥ 6.1 don't freeze. The CRM's layer is kept SAMPLE FOR SAMPLE:
 *  1. `loopedLayerArgs`: the take read as the mix reads it (`-stream_loop <n> -ss <offset> -i take`, `aformat`) but with
 *     a FINITE loop count and nothing closing it early, so it never waits; `ashowinfo` logs each frame's pts and length,
 *     the samples go to a raw float file;
 *  2. `atrimSegments`: the mix's `atrim=0:<total>` applied to those frames exactly as ffmpeg's trim filter does (a frame
 *     is kept while its pts < end, cut at the sample; the first frame at or past the end closes the layer). NB: with
 *     `-ss` + `-stream_loop`, ffmpeg's looped timestamps overlap, so the CRM's layer repeats part of the take after the
 *     loop point — reproduced as is;
 *  3. `floatWav`: those samples as a 32-bit float WAV, read by `buildMixArgs` as a `rendered` layer (no loop, no seek,
 *     no atrim; `asetpts` and every later filter unchanged). */
export function loopedLayerArgs(file: string, offset: number, loops: number, rawOut: string): string[] {
  return [
    "-y", "-hide_banner", "-nostdin", "-loglevel", "info", "-stream_loop", String(loops), "-ss", String(r2(Math.max(0, offset || 0))), "-i", file,
    "-af", "aformat=sample_rates=44100:channel_layouts=mono,ashowinfo", "-f", "f32le", "-c:a", "pcm_f32le", rawOut,
  ];
}

/** `ashowinfo`'s lines → each frame's pts (in samples, the 1/44100 time base after `aformat`) and length. */
export function parseShowinfo(stderr: string): { pts: number; n: number }[] {
  const frames: { pts: number; n: number }[] = [];
  for (const m of stderr.matchAll(/Parsed_ashowinfo[^\n]*?\bpts:(-?\d+)[^\n]*?\bnb_samples:(\d+)/g)) frames.push({ pts: Number(m[1]), n: Number(m[2]) });
  return frames;
}

/** ffmpeg's `atrim=0:<total>` (libavfilter/trim.c, start 0 and end only) on frames laid end to end in a raw file:
 *  the kept [first sample, count] ranges, and whether a frame at or past the end was reached (else: read more loops). */
export function atrimSegments(frames: { pts: number; n: number }[], total: number): { segments: [number, number][]; ended: boolean } {
  const endPts = Math.round(Math.round(total * 1e6) * 44100 / 1e6);
  const segments: [number, number][] = [];
  let at = 0;
  for (const f of frames) {
    if (f.pts + f.n > 0) {
      if (f.pts >= endPts) return { segments, ended: true };
      const start = Math.max(0, Math.min(f.n, -f.pts));
      const end = Math.max(start, Math.min(f.n, endPts - f.pts));
      if (end > start) segments.push([at + start, end - start]);
    }
    at += f.n;
  }
  return { segments, ended: false };
}

/** Mono 44.1 kHz 32-bit float samples → a WAV file (IEEE float, format tag 3). */
export function floatWav(samples: Float32Array): Uint8Array {
  const data = samples.byteLength;
  const b = new ArrayBuffer(44 + data);
  const v = new DataView(b);
  const tag = (o: number, t: string) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  tag(0, "RIFF"); v.setUint32(4, 36 + data, true); tag(8, "WAVE");
  tag(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 3, true); v.setUint16(22, 1, true);
  v.setUint32(24, 44100, true); v.setUint32(28, 44100 * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 32, true);
  tag(36, "data"); v.setUint32(40, data, true);
  new Uint8Array(b, 44).set(new Uint8Array(samples.buffer, samples.byteOffset, data));
  return new Uint8Array(b);
}

// Common format of every layer before the sum (amerge needs identical inputs).
const FMT = "aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=mono";

export interface MixInput {
  voice: string;
  voiceDuration: number;
  out: string;
  filter?: string | null;
  space?: string | null;
  distance?: string | null;
  /** Older shape { room }: phone mic + the room. */
  room?: string;
  /** `rendered` (Lab): `file` is this layer already looped, seeked and trimmed (`loopedLayerArgs` → `floatWav`). */
  layers?: { file: string; lufs: number; offset: number; loop: boolean; rendered?: boolean }[];
  handleIn?: string | null;
  handleOut?: string | null;
  preRoll?: number;
  tail?: number;
}

/** ffmpeg arguments of the mix (pure). */
export function buildMixArgs(o: MixInput): string[] {
  // voice-mix.js:82 `const filter = o.filter !== undefined ? (FILTERS[o.filter] ? o.filter : null) : 'smartphone';`
  const filter = o.filter !== undefined ? (o.filter && FILTERS[o.filter] ? o.filter : null) : "smartphone";
  const space = o.space !== undefined ? (o.space && o.space in SPACES ? o.space : null) : (o.room && o.room in SPACES ? o.room : "bedroom");
  const distance = o.distance && DISTANCES[o.distance] ? o.distance : null;
  const num = (x: unknown, d: number) => (typeof x === "number" && Number.isFinite(x) ? x : d);
  const smartphone = filter === "smartphone";
  const L = MIX_LEVELS;
  // voice-mix.js:87-88 `Math.min(2, Math.max(0, num(o.preRoll, smartphone ? 0.8 : 0.15)))` (tail: 0.7 : 0.2)
  const pre = Math.min(L.maxPad, Math.max(0, num(o.preRoll, smartphone ? L.preRollSmartphone : L.preRollOther)));
  const tail = Math.min(L.maxPad, Math.max(0, num(o.tail, smartphone ? L.tailSmartphone : L.tailOther)));
  const total = r2(pre + o.voiceDuration + tail);
  // apad whole_dur does not exist in ffmpeg 4.1 → length in samples.
  const padLen = Math.ceil(total * 44100);
  const args = ["-y", "-hide_banner", "-loglevel", "error", "-i", o.voice];
  const filters: string[] = [];
  const mix: string[] = [];

  const chain = [filter ? FILTERS[filter] : null, space ? SPACES[space] : null, distance ? DISTANCES[distance] : null].filter(Boolean).join(",");
  // voice-mix.js:97-101 (voice: colour, room, distance, −18 LUFS, room silence before, padded to the total length)
  filters.push(
    `[0:a]aformat=sample_rates=44100:channel_layouts=mono,` +
    (chain ? `${chain},` : "") +
    `loudnorm=I=${L.voiceLufs}:TP=${L.voiceTruePeak}:LRA=${L.voiceLra},aresample=44100,adelay=${Math.round(pre * 1000)},apad=whole_len=${padLen},${FMT}[v]`,
  );
  mix.push("[v]");

  let idx = 1;
  for (const layer of o.layers ?? []) {
    // voice-mix.js:106-113: a looping layer is read with -stream_loop -1 from its start point; a one-shot (loop false,
    // offset 0) is read once from 0 s, i.e. it plays at the very start of the note, during the room silence.
    // LAB CHANGE (VENDORED.md "Lab changes" 1): a `rendered` layer is the WAV made by `loopedLayerArgs` +
    // `atrimSegments` + `floatWav` (already looped, seeked and trimmed): read as is, without the atrim it went through.
    if (layer.rendered) args.push("-i", layer.file);
    else {
      if (layer.loop) args.push("-stream_loop", "-1");
      args.push("-ss", String(r2(Math.max(0, layer.offset || 0))), "-i", layer.file);
    }
    const lufs = Math.min(L.layerLufsMax, Math.max(L.layerLufsMin, layer.lufs));
    filters.push(
      `[${idx}:a]aformat=sample_rates=44100:channel_layouts=mono,${layer.rendered ? "" : `atrim=0:${total},`}asetpts=N/SR/TB,` +
      `highpass=f=${L.layerHighpass},loudnorm=I=${lufs}:TP=${L.layerTruePeak}:LRA=${L.layerLra},aresample=44100,` +
      `afade=t=in:d=${L.layerFadeIn},afade=t=out:st=${r2(Math.max(0, total - L.layerFadeOut))}:d=${L.layerFadeOut},apad=whole_len=${padLen},${FMT}[l${idx}]`,
    );
    mix.push(`[l${idx}]`);
    idx++;
  }

  // Phone handling: at the very start, then right after the last sentence.
  const handles: [string | null | undefined, number][] = [[o.handleIn, 0.03], [o.handleOut, r2(pre + o.voiceDuration + Math.min(0.25, tail / 2))]];
  for (const [file, at] of handles) {
    if (!file) continue;
    args.push("-i", file);
    filters.push(
      `[${idx}:a]aformat=sample_rates=44100:channel_layouts=mono,atrim=0:${L.handlingTrim},asetpts=N/SR/TB,` +
      `highpass=f=${L.handlingHighpass},volume=${L.handlingVolumeDb}dB,afade=t=out:st=${L.handlingFadeStart}:d=${L.handlingFadeDuration},adelay=${Math.round(at * 1000)},apad=whole_len=${padLen},${FMT}[h${idx}]`,
    );
    mix.push(`[h${idx}]`);
    idx++;
  }

  // voice-mix.js:132 Mic hiss, very low: never perfect digital silence.
  filters.push(`anoisesrc=color=pink:amplitude=${L.hissAmplitude}:sample_rate=44100:duration=${total},lowpass=f=${L.hissLowpass},${FMT}[n]`);
  mix.push("[n]");

  // voice-mix.js:135-142
  filters.push(
    // No atrim after the sum (it ate the leading silence). Sum without normalisation (ffmpeg 4.1's amix divides by
    // the number of inputs): amerge of the mono tracks then pan that adds them.
    `${mix.join("")}amerge=inputs=${mix.length},pan=mono|c0=${mix.map((_, i) => `c${i}`).join("+")},` +
    `alimiter=limit=${L.limiter}:level=disabled,loudnorm=I=${L.finalLufs}:TP=${L.finalTruePeak}:LRA=${L.finalLra},aformat=sample_rates=44100:channel_layouts=mono[out]`,
  );
  args.push("-filter_complex", filters.join(";"), "-map", "[out]", "-t", String(Math.min(total, MIX_MAX_OUTPUT_SECONDS)), "-c:a", "libmp3lame", "-b:a", L.bitrate, "-ar", String(L.sampleRate), "-ac", "1", o.out);
  return args;
}

/** What the CRM sends to `mixVoiceNote` (JSON body), with the layer files already downloaded (`file`). */
export interface MixRecipeInput {
  filter?: string | null; space?: string | null; distance?: string | null; room?: string;
  layers?: { file: string; lufs?: unknown; offset?: unknown; loop?: unknown }[];
  handleIn?: string | null; handleOut?: string | null; preRoll?: unknown; tail?: unknown;
}

/** Recipe → `buildMixArgs` input, exactly as `mixVoiceNote` does it (functions-video/index.js):
 *  :1362 `const layers = Array.isArray(b.layers) ? b.layers.slice(0, 5) : []; // 2 lieux + 3 fonds`
 *  :1384 `file: …, lufs: Number(l.lufs) || -42, offset: Number(l.offset) || 0, loop: l.loop !== false,`
 *  :1390-1393 `room: String(b.room || 'bedroom'), …, preRoll: Number(b.preRoll), tail: Number(b.tail),
 *              ...('filter' in b ? { filter: b.filter, space: b.space, distance: b.distance } : {})`
 *  The recipe crossed JSON in production: an undefined field is absent (so `space` undefined → the `room` rule). */
export function mixInputFromRecipe(r: MixRecipeInput, voice: string, voiceDuration: number, out: string): MixInput {
  const layers = (Array.isArray(r.layers) ? r.layers.slice(0, 5) : []).map((l) => ({
    file: l.file, lufs: Number(l.lufs) || -42, offset: Number(l.offset) || 0, loop: l.loop !== false,
  }));
  const has = (k: "filter" | "space" | "distance") => k in r && r[k] !== undefined;
  return {
    voice, voiceDuration, out, room: String(r.room || "bedroom"), layers, handleIn: r.handleIn ?? null, handleOut: r.handleOut ?? null,
    preRoll: Number(r.preRoll), tail: Number(r.tail),
    ...(has("filter") ? { filter: r.filter ?? null, ...(has("space") ? { space: r.space ?? null } : {}), ...(has("distance") ? { distance: r.distance ?? null } : {}) } : {}),
  };
}
