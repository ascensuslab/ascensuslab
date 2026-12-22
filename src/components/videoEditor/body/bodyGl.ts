/**
 * VB1 (2026-12-22) — draws one frame of a video with her body changed: only she is bent (warpEngine.ts, the photo editor's
 * own field), over a background that stays where it is. The photo editor makes two finished pictures for that
 * (cleanPlate.ts), 140 ms a frame; here the graphics chip takes her off the background as it draws:
 *
 *   pixel p = a(q) · her(q) + (1 − a(q)) · background(p)        q = where the pixel's content comes from
 *
 * `her` is the frame inside her outline; on the outline itself, where a pixel is half her and half what was behind her, it
 * is her colour from just inside (otherwise a bright edge follows her in front of something dark). `background` is the
 * frame outside her and a ring round her, and inside it the finished pictures carried there (plate.ts). A pixel the field
 * does not move is the frame's own pixel.
 */
import type { FieldGrid } from "@/components/lightbox/retouch/v2/warpEngine";
import { GRID } from "./plate";
import type { Box, KeyPicture } from "./track";

const VS = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() { vec2 p = POS[gl_VertexID]; gl_Position = vec4(p, 0.0, 1.0); vUv = vec2((p.x + 1.0) * 0.5, 1.0 - (p.y + 1.0) * 0.5); }
`;
/** her cut-out made wider: full for uInner texels, fading out over uFade more; one direction at a time */
const GROW = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uIn; uniform vec2 uStep; uniform float uInner; uniform float uFade; uniform float uFlip;
void main() {
  vec2 uv = vec2(vUv.x, uFlip > 0.5 ? 1.0 - vUv.y : vUv.y);
  float m = 0.0;
  float R = uInner + uFade;
  for (float i = -24.0; i <= 24.0; i += 1.0) {
    float d = abs(i);
    if (d > R) continue;
    float a = texture(uIn, uv + uStep * i).r;
    m = max(m, min(1.0, a * 12.0) * (1.0 - smoothstep(uInner, R + 0.001, d)));
  }
  o = vec4(m, 0.0, 0.0, 1.0);
}
`;
const FS = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 o;
uniform sampler2D uSrc; uniform vec4 uCrop; uniform vec2 uSrcSize;
uniform sampler2D uMatte; uniform sampler2D uHole; uniform vec4 uBox;
uniform sampler2D uField; uniform vec2 uOut;
uniform sampler2D uK0; uniform sampler2D uK1; uniform sampler2D uG0; uniform sampler2D uG1;
uniform mat3 uM0; uniform mat3 uM1; uniform vec2 uShare; uniform vec2 uHalf;
uniform float uSharp;

vec2 fieldAt(vec2 uv) {
  vec2 n = vec2(textureSize(uField, 0)) - 1.0;
  vec2 c = clamp(uv, 0.0, 1.0) * n;
  ivec2 a = ivec2(floor(c)); ivec2 b = min(a + 1, ivec2(n)); vec2 f = fract(c);
  return mix(mix(texelFetch(uField, a, 0).rg, texelFetch(uField, ivec2(b.x, a.y), 0).rg, f.x),
             mix(texelFetch(uField, ivec2(a.x, b.y), 0).rg, texelFetch(uField, b, 0).rg, f.x), f.y);
}
vec4 gridAt(sampler2D g, vec2 uv, int layer) {
  vec2 n = vec2(${GRID.w - 1}.0, ${GRID.h - 1}.0);
  vec2 c = clamp(uv, 0.0, 1.0) * n;
  ivec2 a = ivec2(floor(c)); ivec2 b = min(a + 1, ivec2(n)); vec2 f = fract(c);
  ivec2 s = ivec2(layer * ${GRID.w}, 0);
  return mix(mix(texelFetch(g, a + s, 0), texelFetch(g, ivec2(b.x, a.y) + s, 0), f.x),
             mix(texelFetch(g, ivec2(a.x, b.y) + s, 0), texelFetch(g, b + s, 0), f.x), f.y);
}
vec2 srcUv(vec2 uv) { return uCrop.xy + clamp(uv, 0.0, 1.0) * uCrop.zw; }
vec3 src(vec2 uv) { return texture(uSrc, srcUv(uv)).rgb; }
vec4 cubic(float t) { float t2 = t * t, t3 = t2 * t;
  return vec4(-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1.0, -1.5 * t3 + 2.0 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2); }
vec3 srcSharp(vec2 uv) {
  if (uSharp < 0.5) return src(uv);
  vec2 pos = srcUv(uv) * uSrcSize - 0.5; vec2 base = floor(pos); vec2 f = pos - base;
  vec4 wx = cubic(f.x), wy = cubic(f.y); vec3 s = vec3(0.0);
  for (int j = 0; j < 4; j++) { vec3 r = vec3(0.0);
    for (int i = 0; i < 4; i++) r += texture(uSrc, clamp((base + vec2(float(i) - 1.0, float(j) - 1.0) + 0.5) / uSrcSize, 0.0, 1.0)).rgb * wx[i];
    s += r * wy[j]; }
  return clamp(s, 0.0, 1.0);
}
float inBox(sampler2D t, vec2 uv) {
  vec2 q = (uv - uBox.xy) / uBox.zw;
  // past the box she is not there, but a box on the picture's own edge goes on
  vec2 e = step(vec2(0.001), uBox.xy); vec2 E = step(uBox.xy + uBox.zw, vec2(0.999));
  if ((q.x < 0.0 && e.x > 0.5) || (q.y < 0.0 && e.y > 0.5) || (q.x > 1.0 && E.x > 0.5) || (q.y > 1.0 && E.y > 0.5)) return 0.0;
  return texture(t, clamp(q, 0.0, 1.0)).r;
}
vec3 carried(sampler2D k, sampler2D g, mat3 m, vec2 uv) {
  vec3 h = m * vec3(uv, 1.0);
  vec2 q = h.xy / h.z + gridAt(g, uv, 0).xy / uHalf;
  return texture(k, clamp(q, 0.0, 1.0)).rgb + gridAt(g, uv, 1).rgb / 255.0;
}
vec3 behind(vec2 uv, vec3 own) {
  float h = inBox(uHole, uv);
  if (h <= 0.002) return own;
  vec3 c = vec3(0.0);
  if (uShare.x > 0.0) c += uShare.x * carried(uK0, uG0, uM0, uv);
  if (uShare.y > 0.0) c += uShare.y * carried(uK1, uG1, uM1, uv);
  c = clamp(c, 0.0, 1.0);
  // beside her, a pixel that already looks like the background is the background
  float a = inBox(uMatte, uv);
  vec3 d = abs(own - c);
  float same = (1.0 - smoothstep(0.008, 0.03, max(d.r, max(d.g, d.b)))) * (1.0 - smoothstep(0.0, 0.03, a));
  return mix(own, c, h * (1.0 - same));
}
// which way is into her at an outline pixel: one cut-out pixel that way, zero where the outline has no side
vec2 inward(vec2 q) {
  vec2 px = uBox.zw / vec2(textureSize(uMatte, 0));
  vec2 g = vec2(inBox(uMatte, q + vec2(2.0 * px.x, 0.0)) - inBox(uMatte, q - vec2(2.0 * px.x, 0.0)),
                inBox(uMatte, q + vec2(0.0, 2.0 * px.y)) - inBox(uMatte, q - vec2(0.0, 2.0 * px.y)));
  float n = length(g);
  return n < 0.02 ? vec2(0.0) : g / n * px;
}
// her colour at an outline pixel, from up to 1 % of the picture further in, the solid ones first
vec3 fromInside(vec2 q, vec2 dir, vec3 I, float a) {
  if (dir == vec2(0.0)) return I;
  vec4 sum = vec4(I, 1.0) * pow(a, 6.0) * 0.5;
  for (float i = 1.0; i <= 6.0; i += 1.0) {
    vec2 at = q + dir * i;
    float w = pow(inBox(uMatte, at), 6.0) / i;
    sum += vec4(src(at), 1.0) * w;
  }
  return sum.a < 0.001 ? I : mix(sum.rgb / sum.a, I, smoothstep(0.8, 0.995, a));
}
// her at an outline pixel: her colour, and how much of her is there. The cut-out is soft and can reach past her, so that
// is read from the picture: how far it has gone from the background's colour to hers, over five pixels along the outline
// so that leaves behind her don't fray it. A colour that is neither (a dark strap on her edge) is hers as it is.
vec4 outline(vec2 q, vec3 I, float a) {
  vec2 dir = inward(q);
  vec3 her = fromInside(q, dir, I, a);
  a = smoothstep(0.1, 0.95, a);
  vec2 px = uBox.zw / vec2(textureSize(uMatte, 0));
  vec2 along = vec2(-dir.y / px.y, dir.x / px.x) * px;
  vec3 here = vec3(0.0), back = vec3(0.0);
  for (float i = -2.0; i <= 2.0; i += 1.0) {
    vec2 at = q + along * i;
    vec3 c = src(at);
    here += c / 5.0;
    back += behind(at, c) / 5.0;
  }
  vec3 span = her - back;
  float far = dot(span, span);
  float t = clamp(dot(here - back, span) / max(far, 1e-4), 0.0, 1.0);
  float other = smoothstep(0.04, 0.1, length(here - mix(back, her, t)));
  return vec4(mix(her, I, other), mix(a, min(a, t), smoothstep(0.01, 0.05, far) * (1.0 - other)));
}
void main() {
  vec2 d = fieldAt(vUv);
  vec3 own = src(vUv);
  float px = length(d * uOut);
  if (px < 0.04) { o = vec4(own, 1.0); return; }
  vec2 q = clamp(vUv + d, 0.0, 1.0);
  vec3 I = srcSharp(q);
  vec3 c;
  if (uShare.x <= 0.0) c = I;
  else {
    float a = inBox(uMatte, q);
    a = clamp((a - 0.02) / 0.96, 0.0, 1.0);
    vec4 her = a > 0.0 && a < 0.995 ? outline(q, I, a) : vec4(I, a);
    c = mix(behind(vUv, own), her.rgb, her.a);
  }
  o = vec4(mix(own, clamp(c, 0.0, 1.0), smoothstep(0.04, 0.7, px)), 1.0);
}
`;

/** a background as a frame shows it: which picture, where it lies, how much of it */
export type Shown = { key: number; picture: KeyPicture; m: readonly number[]; grid: Float32Array; share: number };
export type BodyFrame = {
  src: TexImageSource;
  srcW: number;
  srcH: number;
  /** the part of `src` that is the whole picture, in pixels */
  crop: { sx: number; sy: number; sw: number; sh: number };
  outW: number;
  outH: number;
  field: FieldGrid;
  matte: { data: Uint8Array; w: number; h: number; box: Box; /** changes with the frame */ id: string } | null;
  behind: readonly Shown[];
  sharp: boolean;
};

export class BodyGl {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private main: WebGLProgram;
  private wide: WebGLProgram;
  private at = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private tex: Record<"src" | "matte" | "tmp" | "hole" | "field" | "g0" | "g1", WebGLTexture>;
  private fb: WebGLFramebuffer;
  /** the background pictures on the chip, the last used last */
  private keys = new Map<string, WebGLTexture>();
  private matteId = "";
  private halfOf = [360, 640];

  constructor(canvas: HTMLCanvasElement = document.createElement("canvas")) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    if (!gl) throw new Error("Body edits need graphics acceleration (WebGL2), which this browser refused.");
    this.gl = gl;
    this.main = this.link(VS, FS);
    this.wide = this.link(VS, GROW);
    const t = () => this.texture();
    this.tex = { src: t(), matte: t(), tmp: t(), hole: t(), field: t(), g0: t(), g1: t() };
    this.fb = gl.createFramebuffer()!;
    gl.bindVertexArray(gl.createVertexArray());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  }

  private link(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const p = gl.createProgram()!;
    for (const [type, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, s);
      gl.compileShader(sh);
      gl.attachShader(p, sh);
      gl.deleteShader(sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`The body edit could not start: ${gl.getProgramInfoLog(p) ?? "shader"}`);
    this.at.set(p, new Map());
    return p;
  }

  private u(p: WebGLProgram, name: string): WebGLUniformLocation | null {
    const m = this.at.get(p)!;
    if (!m.has(name)) m.set(name, this.gl.getUniformLocation(p, name));
    return m.get(name)!;
  }

  private texture(): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  }

  private bind(unit: number, t: WebGLTexture): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, t);
  }

  get lost(): boolean {
    return this.gl.isContextLost();
  }

  /** a background picture has a better version now */
  forget(key: number): void {
    for (const [k, t] of this.keys) {
      if (!k.startsWith(`${key}:`)) continue;
      this.gl.deleteTexture(t);
      this.keys.delete(k);
    }
  }

  private keyTexture(s: Shown): WebGLTexture {
    const gl = this.gl;
    const id = `${s.key}:${s.picture.w}`;
    let t = this.keys.get(id);
    this.keys.delete(id);
    if (!t) {
      t = this.texture();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, s.picture.w, s.picture.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(s.picture.rgba.buffer as ArrayBuffer, s.picture.rgba.byteOffset, s.picture.rgba.byteLength));
    }
    this.keys.set(id, t);
    // 3.7 MB each at 720p: the ones a frame needs and the next ones, no more
    for (const [k, old] of this.keys) {
      if (this.keys.size <= 4) break;
      gl.deleteTexture(old);
      this.keys.delete(k);
    }
    return t;
  }

  private uploadMatte(m: NonNullable<BodyFrame["matte"]>): void {
    if (m.id === this.matteId) return;
    this.matteId = m.id;
    const gl = this.gl;
    this.bind(0, this.tex.matte);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, m.w, m.h, 0, gl.RED, gl.UNSIGNED_BYTE, m.data);
    for (const t of [this.tex.tmp, this.tex.hole]) {
      this.bind(0, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, m.w, m.h, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    }
    gl.useProgram(this.wide);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0, 0, m.w, m.h);
    gl.uniform1i(this.u(this.wide, "uIn"), 0);
    // the ring round her, as wide as the reading worker's (1.1 % of the picture's long side), in the crop's own pixels
    const ring = Math.max(3, Math.min(18, (0.011 * Math.max(this.halfOf[0], this.halfOf[1]) * m.w) / Math.max(1, m.box.w * this.halfOf[0])));
    gl.uniform1f(this.u(this.wide, "uInner"), ring);
    gl.uniform1f(this.u(this.wide, "uFade"), Math.max(1.5, ring * 0.3));
    const pass = (from: WebGLTexture, to: WebGLTexture, x: number, y: number) => {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to, 0);
      this.bind(0, from);
      gl.uniform2f(this.u(this.wide, "uStep"), x / m.w, y / m.h);
      // a texture's first row is the picture's top row; drawing turns it over, so each pass turns it back
      gl.uniform1f(this.u(this.wide, "uFlip"), 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    pass(this.tex.matte, this.tex.tmp, 1, 0);
    pass(this.tex.tmp, this.tex.hole, 0, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private uploadGrid(t: WebGLTexture, g: Float32Array): void {
    const gl = this.gl;
    const { w, h, n } = GRID;
    const d = new Float32Array(w * 2 * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const s = (y * w + x) * n;
        const a = (y * w * 2 + x) * 4;
        d[a] = g[s];
        d[a + 1] = g[s + 1];
        const b = a + w * 4;
        d[b] = g[s + 2];
        d[b + 1] = g[s + 3];
        d[b + 2] = g[s + 4];
      }
    }
    this.bind(0, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w * 2, h, 0, gl.RGBA, gl.FLOAT, d);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }

  draw(f: BodyFrame): void {
    const gl = this.gl;
    if (this.canvas.width !== f.outW || this.canvas.height !== f.outH) {
      this.canvas.width = f.outW;
      this.canvas.height = f.outH;
    }
    const behind = f.matte ? f.behind : [];
    if (behind[0]) this.halfOf = [behind[0].picture.w / 2, behind[0].picture.h / 2];
    if (f.matte && behind.length) this.uploadMatte(f.matte);
    this.bind(0, this.tex.src);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, f.src);
    this.bind(0, this.tex.field);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, f.field.w, f.field.h, 0, gl.RG, gl.FLOAT, f.field.data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const pics = behind.map((b) => this.keyTexture(b));
    behind.forEach((b, i) => this.uploadGrid(i ? this.tex.g1 : this.tex.g0, b.grid));

    const p = this.main;
    gl.useProgram(p);
    gl.viewport(0, 0, f.outW, f.outH);
    const set = (name: string, unit: number, t: WebGLTexture) => {
      this.bind(unit, t);
      gl.uniform1i(this.u(p, name), unit);
    };
    set("uSrc", 0, this.tex.src);
    set("uMatte", 1, this.tex.matte);
    set("uHole", 2, this.tex.hole);
    set("uField", 3, this.tex.field);
    set("uK0", 4, pics[0] ?? this.tex.matte);
    set("uK1", 5, pics[1] ?? this.tex.matte);
    set("uG0", 6, this.tex.g0);
    set("uG1", 7, this.tex.g1);
    gl.uniform4f(this.u(p, "uCrop"), f.crop.sx / f.srcW, f.crop.sy / f.srcH, f.crop.sw / f.srcW, f.crop.sh / f.srcH);
    gl.uniform2f(this.u(p, "uSrcSize"), f.srcW, f.srcH);
    gl.uniform2f(this.u(p, "uOut"), f.outW, f.outH);
    const b = f.matte?.box ?? { x: 0, y: 0, w: 1, h: 1 };
    gl.uniform4f(this.u(p, "uBox"), b.x, b.y, b.w, b.h);
    gl.uniform2f(this.u(p, "uShare"), behind[0]?.share ?? 0, behind[1]?.share ?? 0);
    gl.uniform2f(this.u(p, "uHalf"), this.halfOf[0], this.halfOf[1]);
    // rows → columns, as WebGL takes them
    const turn = (m: readonly number[] | undefined) => (m ? [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]] : [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    gl.uniformMatrix3fv(this.u(p, "uM0"), false, turn(behind[0]?.m));
    gl.uniformMatrix3fv(this.u(p, "uM1"), false, turn(behind[1]?.m));
    gl.uniform1f(this.u(p, "uSharp"), f.sharp ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.keys.clear();
  }
}
