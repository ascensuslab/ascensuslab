import type { TwoLayerTextures } from "./cleanPlate";
import type { HealSpot, SkinValues } from "./types";
import type { FieldGrid } from "./warpEngine";

const VS_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  gl_Position = vec4(p, 0.0, 1.0);
  // Flip Y so UV (0,0) = top-left matching HTML/Canvas coordinates
  vUv = vec2((p.x + 1.0) * 0.5, 1.0 - (p.y + 1.0) * 0.5);
}
`;

const FS_SRC = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uOrig;
uniform sampler2D uBgClean;
uniform sampler2D uFgMatte;
uniform sampler2D uSkin;
uniform sampler2D uField;
uniform sampler2D uParts;   // DV1: her parts in colours (partView.ts), colours already multiplied by their cover

uniform sampler2D uRows;    // HT1: which row of the picture each row on the screen shows (heightMap.ts)
uniform float uTall;        // 1.0 = uRows is in use

uniform vec2 uImgSize;
uniform vec2 uFieldSize;
uniform float uBgLock;      // 0.0 = single-layer warp, 1.0 = full two-layer foreground-only warp
uniform float uPlateWhole;  // 1.0 = uBgClean is good right up to the picture's own pixels, so it is the background wherever she moved
uniform float uCompare;     // 1.0 = show untouched original
uniform float uInspect;     // 0 = normal, 1 = mask overlay, 2 = clean plate preview, 3 = her parts in colours
uniform float uReveal;      // 0..1: how far down the picture the colours have come
uniform float uFastPreview; // 1.0 = 1-tap hardware bilinear during live drag, 0.0 = full 16-tap Catmull-Rom
uniform float uSkinTone;    // -1..1 (-1 = paler, +1 = tanner)
uniform float uSkinWarmth;  // -1..1 (-1 = cooler/rosy, +1 = golden/warm)
uniform float uSkinSmooth;  // 0..1
uniform float uSkinGlow;    // 0..1

uniform int uHealCount;
uniform vec4 uHealDest[24]; // xy = dest uv, z = radius, w = unused
uniform vec2 uHealSrc[24];  // xy = source patch uv

// Manual bilinear sample of RG32F displacement texture (works on every WebGL2 GPU without OES_texture_float_linear)
vec2 sampleField(vec2 uv) {
  vec2 c = clamp(uv, 0.0, 1.0) * (uFieldSize - 1.0);
  ivec2 p0 = ivec2(floor(c));
  ivec2 p1 = min(p0 + ivec2(1), ivec2(uFieldSize) - ivec2(1));
  vec2 f = fract(c);
  vec2 d00 = texelFetch(uField, p0, 0).rg;
  vec2 d10 = texelFetch(uField, ivec2(p1.x, p0.y), 0).rg;
  vec2 d01 = texelFetch(uField, ivec2(p0.x, p1.y), 0).rg;
  vec2 d11 = texelFetch(uField, p1, 0).rg;
  return mix(mix(d00, d10, f.x), mix(d01, d11, f.x), f.y);
}

float rowFrom(float v) {
  float n = float(textureSize(uRows, 0).x - 1);
  float c = clamp(v, 0.0, 1.0) * n;
  int i = int(min(floor(c), n - 1.0));
  return mix(texelFetch(uRows, ivec2(i, 0), 0).r, texelFetch(uRows, ivec2(i + 1, 0), 0).r, c - float(i));
}

// True 16-tap Catmull-Rom bicubic interpolation (keeps warped skin, hair, eyes, and clothing razor sharp!)
vec4 catmullWeights(float t) {
  float t2 = t * t;
  float t3 = t2 * t;
  return vec4(
    -0.5 * t3 + t2 - 0.5 * t,
     1.5 * t3 - 2.5 * t2 + 1.0,
    -1.5 * t3 + 2.0 * t2 + 0.5 * t,
     0.5 * t3 - 0.5 * t2
  );
}

vec4 sampleSharp(sampler2D tex, vec2 uv) {
  vec2 pos = clamp(uv, 0.0, 1.0) * uImgSize - 0.5;
  vec2 base = floor(pos);
  vec2 f = pos - base;
  vec4 wx = catmullWeights(f.x);
  vec4 wy = catmullWeights(f.y);
  vec2 inv = 1.0 / uImgSize;

  vec4 sum = vec4(0.0);
  for (int j = -1; j <= 2; j++) {
    float wj = (j == -1) ? wy.x : (j == 0) ? wy.y : (j == 1) ? wy.z : wy.w;
    vec4 row = vec4(0.0);
    for (int i = -1; i <= 2; i++) {
      float wi = (i == -1) ? wx.x : (i == 0) ? wx.y : (i == 1) ? wx.z : wx.w;
      vec2 tc = clamp((base + vec2(float(i), float(j)) + 0.5) * inv, 0.0, 1.0);
      row += texture(tex, tc) * wi;
    }
    sum += row * wj;
  }
  return clamp(sum, 0.0, 1.0);
}

vec3 sampleBase(vec2 uv) {
  vec2 d = sampleField(uv);
  float dLen = length(d);

  // Untouched pixels stay 100% pixel-identical to the sharp original photo (zero halo!)
  if (dLen < 0.00015) {
    return (uTall > 0.5 && uFastPreview < 0.5 ? sampleSharp(uOrig, uv) : texture(uOrig, uv)).rgb;
  }

  if (uBgLock <= 0.001) {
    return (uFastPreview > 0.5 ? texture(uOrig, clamp(uv + d, 0.0, 1.0)) : sampleSharp(uOrig, uv + d)).rgb;
  }

  vec2 bgUv = clamp(uv + d * (1.0 - uBgLock), 0.0, 1.0);
  vec2 rawFgUv = uv + d;
  vec2 fgUv = clamp(rawFgUv, 0.0, 1.0);

  vec3 origCol = texture(uOrig, bgUv).rgb;
  vec3 cleanBg = texture(uBgClean, bgUv).rgb;
  float origA = texture(uFgMatte, bgUv).a;
  float origANear = origA;
  vec4 fg;
  if (uFastPreview > 0.5) {
    fg = texture(uFgMatte, fgUv);
  } else if (uPlateWhole > 0.5) {
    fg = sampleSharp(uFgMatte, fgUv);
  } else {
    // Check a resolution-scaled 2-ring neighborhood (~0.68% of long side, ~14px at 2K) of the original
    // matte so wispy flyaway hair strands sticking out past the crown are cleanly erased to uBgClean!
    float longSide = max(uImgSize.x, uImgSize.y);
    float pxInner = max(3.0, longSide * 0.0028);
    float pxOuter = max(6.5, longSide * 0.0068);
    vec2 f1 = pxInner / uImgSize;
    vec2 f2 = pxOuter / uImgSize;
    origANear = max(origANear, texture(uFgMatte, clamp(bgUv + vec2(f1.x, 0.0), 0.0, 1.0)).a);
    origANear = max(origANear, texture(uFgMatte, clamp(bgUv - vec2(f1.x, 0.0), 0.0, 1.0)).a);
    origANear = max(origANear, texture(uFgMatte, clamp(bgUv + vec2(0.0, f1.y), 0.0, 1.0)).a);
    origANear = max(origANear, texture(uFgMatte, clamp(bgUv - vec2(0.0, f1.y), 0.0, 1.0)).a);
    origANear = max(origANear, texture(uFgMatte, clamp(bgUv + vec2(f2.x, 0.0), 0.0, 1.0)).a);
    origANear = max(origANear, texture(uFgMatte, clamp(bgUv - vec2(f2.x, 0.0), 0.0, 1.0)).a);
    origANear = max(origANear, texture(uFgMatte, clamp(bgUv + vec2(0.0, f2.y), 0.0, 1.0)).a);
    origANear = max(origANear, texture(uFgMatte, clamp(bgUv - vec2(0.0, f2.y), 0.0, 1.0)).a);
    origANear = max(origANear, texture(uFgMatte, clamp(bgUv + vec2(f2.x, f2.y) * 0.72, 0.0, 1.0)).a);
    origANear = max(origANear, texture(uFgMatte, clamp(bgUv + vec2(-f2.x, f2.y) * 0.72, 0.0, 1.0)).a);
    origANear = max(origANear, texture(uFgMatte, clamp(bgUv + vec2(f2.x, -f2.y) * 0.72, 0.0, 1.0)).a);
    origANear = max(origANear, texture(uFgMatte, clamp(bgUv + vec2(-f2.x, -f2.y) * 0.72, 0.0, 1.0)).a);
    fg = sampleSharp(uFgMatte, fgUv);
  }
  // Prevent vertical/horizontal border smearing when backward warp samples outside [0, 1]
  vec2 px = 1.5 / uImgSize;
  float inBounds =
    smoothstep(-px.x, 0.0, rawFgUv.x) * (1.0 - smoothstep(1.0, 1.0 + px.x, rawFgUv.x)) *
    smoothstep(-px.y, 0.0, rawFgUv.y) * (1.0 - smoothstep(1.0, 1.0 + px.y, rawFgUv.y));
  fg.a *= inBounds;

  // Only reveal uBgClean inside the original silhouette (+ tight 2.5px hair fringe) with a smooth transition
  float moveWeight = smoothstep(0.0001, 0.0022, dLen);
  // BP5: LaMa's plate is the picture itself outside its hole and carries on from there, so it is used as it is: stopping
  // short of the hole's edge left a thin line of her old outline, and half a fence post
  float useClean = uPlateWhole > 0.5 ? moveWeight : smoothstep(0.01, 0.32, origANear) * moveWeight;
  vec3 bg = mix(origCol, cleanBg, useClean);

  // Smoothly blend warped foreground over the locked background, keeping untouched zones crisp
  float fgAlpha = clamp(fg.a, 0.0, 1.0);
  vec3 composited = mix(bg, fg.rgb, fgAlpha);
  return mix(origCol, composited, moveWeight);
}

void main() {
  // HT1: Height is the last thing done to the picture: everything below works on its untouched rows
  vec2 uv = vec2(vUv.x, uTall > 0.5 ? rowFrom(vUv.y) : vUv.y);
  if (uCompare > 0.5) {
    fragColor = vec4(texture(uOrig, uv).rgb, 1.0);
    return;
  }

  if (uInspect > 1.5 && uInspect < 2.5) {
    // Clean plate inspection
    fragColor = vec4(texture(uBgClean, uv).rgb, 1.0);
    return;
  }

  vec3 col = sampleBase(uv);

  // Spot heal patches (evaluated in post-warp UV space)
  if (uHealCount > 0) {
    float aspect = uImgSize.x / uImgSize.y;
    for (int i = 0; i < 24; i++) {
      if (i >= uHealCount) break;
      vec2 center = uHealDest[i].xy;
      float r = uHealDest[i].z;
      vec2 diff = uv - center;
      float dist = length(vec2(diff.x * aspect, diff.y));
      if (dist < r) {
        float t = dist / r;
        float w = (1.0 - t * t);
        w = w * w;
        vec2 srcUv = clamp(uHealSrc[i] + diff, 0.0, 1.0);
        vec3 patchCol = sampleBase(srcUv);
        col = mix(col, patchCol, w);
      }
    }
  }

  // Skin edits: Pale/Tan pigment, Undertone, Smoothing, Glow (strictly skin-masked!)
  if (abs(uSkinTone) > 0.001 || abs(uSkinWarmth) > 0.001 || uSkinSmooth > 0.001 || uSkinGlow > 0.001) {
    vec2 d = sampleField(uv);
    float skinW = texture(uSkin, clamp(uv + d, 0.0, 1.0)).r;
    if (skinW > 0.02) {
      // Gentle chroma/luminance guard to keep eyes (sclera/pupils), teeth, eyelashes & dark straps untouched
      float luma0 = dot(col, vec3(0.299, 0.587, 0.114));
      float maxC = max(col.r, max(col.g, col.b));
      float minC = min(col.r, min(col.g, col.b));
      float sat = maxC > 0.001 ? (maxC - minC) / maxC : 0.0;
      // Protect very dark pixels (pupils, lashes, black straps) and pure bright white (teeth, eye whites)
      float darkGuard = smoothstep(0.05, 0.18, luma0);
      float whiteGuard = 1.0 - smoothstep(0.84, 0.96, luma0) * (1.0 - smoothstep(0.04, 0.16, sat));
      float pigmentW = skinW * darkGuard * whiteGuard;

      if (uSkinSmooth > 0.001) {
        vec2 stepPx = (1.0 / uImgSize) * mix(1.4, 3.8, uSkinSmooth);
        vec2 warpedUv = clamp(uv + d, 0.0, 1.0);
        vec3 sum = col;
        float wSum = 1.0;
        const vec2 OFF[8] = vec2[8](
          vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0),
          vec2(0.7, 0.7), vec2(-0.7, 0.7), vec2(0.7, -0.7), vec2(-0.7, -0.7)
        );
        for (int i = 0; i < 8; i++) {
          vec3 s = texture(uOrig, clamp(warpedUv + OFF[i] * stepPx, 0.0, 1.0)).rgb;
          float diff = length(s - col);
          // Bilateral range weight preserves eyes, lips, brows, and hair strands
          float rw = exp(-(diff * diff) / 0.018);
          sum += s * rw;
          wSum += rw;
        }
        vec3 blurred = sum / wSum;
        col = mix(col, blurred, skinW * uSkinSmooth * 0.78);
      }

      // Linear-light Melanin / Pigment curve (Paler <-> Tanner) + Undertone (Cooler/Rosy <-> Golden)
      if ((abs(uSkinTone) > 0.001 || abs(uSkinWarmth) > 0.001) && pigmentW > 0.005) {
        vec3 lin = pow(max(col, vec3(0.0001)), vec3(2.2));
        float linLuma = dot(lin, vec3(0.2126, 0.7152, 0.0722));
        // Specular highlight roll-off: preserves natural sunlit sheen on cheeks/shoulders/legs
        float specGuard = mix(1.0, 0.35, smoothstep(0.42, 0.92, linLuma));

        if (uSkinTone > 0.001) {
          // TANNER: melanin absorbs blue strongest, green moderately, red least -> rich bronze-tan (not muddy orange)
          float t = uSkinTone;
          vec3 melaninPow = vec3(1.0 + t * 0.52, 1.0 + t * 0.68, 1.0 + t * 0.88);
          vec3 tanned = pow(lin, melaninPow);
          // Slight warm bronze tint in midtones
          tanned *= mix(vec3(1.0), vec3(1.03, 0.95, 0.84), t * 0.52);
          lin = mix(lin, tanned, pigmentW * specGuard);
        } else if (uSkinTone < -0.001) {
          // PALER: lift midtones cleanly and gently reduce melanin warmth toward fair/porcelain skin
          float p = -uSkinTone;
          vec3 fairPow = vec3(1.0 / (1.0 + p * 0.44), 1.0 / (1.0 + p * 0.54), 1.0 / (1.0 + p * 0.66));
          vec3 paler = pow(lin, fairPow);
          // Subtle de-tanning (slight desaturation toward cool porcelain without washing out shadows)
          float pLuma = dot(paler, vec3(0.2126, 0.7152, 0.0722));
          paler = mix(paler, vec3(pLuma * 1.01, pLuma * 0.995, pLuma * 1.005), p * 0.16);
          lin = mix(lin, paler, pigmentW * specGuard);
        }

        if (abs(uSkinWarmth) > 0.001) {
          // UNDERTONE: +golden/olive vs -cool/rosy
          vec3 shift = uSkinWarmth > 0.0
            ? mix(vec3(1.0), vec3(1.06, 1.01, 0.86), uSkinWarmth * 0.65)
            : mix(vec3(1.0), vec3(1.03, 0.95, 1.06), (-uSkinWarmth) * 0.55);
          lin = mix(lin, lin * shift, pigmentW * 0.85);
        }

        col = pow(clamp(lin, 0.0, 1.0), vec3(1.0 / 2.2));
      }

      if (uSkinGlow > 0.001) {
        // Gentle skin luminosity + warm lift without clipping highlights
        vec3 lifted = col + (1.0 - col) * col * (uSkinGlow * 0.22);
        col = mix(col, lifted, skinW);
      }
    }
  }

  // Optional matte inspection tint (cyan = foreground mask)
  if (uInspect > 0.5 && uInspect < 1.5) {
    vec2 d = sampleField(uv);
    float a = texture(uFgMatte, clamp(uv + d, 0.0, 1.0)).a;
    col = mix(col * 0.55, mix(col, vec3(0.15, 0.85, 0.78), 0.36), a);
  }

  // DV1 "Show detected": her parts in colours over the edited picture, the rest of it stepped back; the colours come down
  // the picture behind a thin line of light
  if (uInspect > 2.5) {
    vec2 at = clamp(uv + sampleField(uv), 0.0, 1.0);
    vec4 part = texture(uParts, at);
    float her = texture(uFgMatte, at).a;
    vec3 away = mix(col, vec3(dot(col, vec3(0.299, 0.587, 0.114))), 0.4) * 0.5;
    vec3 seen = mix(away, col, her) * (1.0 - part.a) + part.rgb;
    float front = uReveal * 1.12;
    float on = 1.0 - smoothstep(front - 0.1, front, uv.y);
    float light = smoothstep(front - 0.05, front - 0.004, uv.y) * (1.0 - smoothstep(front - 0.004, front, uv.y));
    col = mix(col, seen, on) + light * 0.35 * (1.0 - smoothstep(0.9, 1.0, uReveal));
  }

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export type RenderParams = {
  bgLock: number;     // 0..1
  compare: boolean;
  inspect: 0 | 1 | 2 | 3; // 0 normal, 1 mask, 2 clean plate, 3 her parts in colours
  fast?: boolean;     // true during live slider/mask drag
  skin: SkinValues;
  heals: HealSpot[];
};

export class V2GLCompositor {
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private texOrig: WebGLTexture;
  private texBgClean: WebGLTexture;
  private texFgMatte: WebGLTexture;
  private texSkin: WebGLTexture;
  private texField: WebGLTexture;
  private texParts: WebGLTexture;
  private texRows: WebGLTexture;
  private tall = false;
  private reveal = 1;
  private last: { params: RenderParams; w: number; h: number } | null = null;
  private imgW = 1;
  private imgH = 1;
  private fieldW = 2;
  private fieldH = 2;
  private hasLayers = false;
  private plateWhole = false;

  private uLoc: Record<string, WebGLUniformLocation | null> = {};

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error("WebGL2 is not available in this browser.");
    this.gl = gl;

    const vs = this.compile(gl.VERTEX_SHADER, VS_SRC);
    const fs = this.compile(gl.FRAGMENT_SHADER, FS_SRC);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`WebGL2 link error: ${gl.getProgramInfoLog(prog)}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    this.prog = prog;

    this.vao = gl.createVertexArray()!;
    this.texOrig = this.makeTex(gl.LINEAR);
    this.texBgClean = this.makeTex(gl.LINEAR);
    this.texFgMatte = this.makeTex(gl.LINEAR);
    this.texSkin = this.makeTex(gl.LINEAR);
    this.texField = this.makeTex(gl.NEAREST);
    this.texParts = this.makeTex(gl.LINEAR);
    this.uploadParts(new Uint8Array(4), 1, 1);
    this.texRows = this.makeTex(gl.NEAREST);
    this.uploadRows(null);

    // Initialize dummy 2x2 zero field
    this.uploadField({ w: 2, h: 2, data: new Float32Array(8) });

    const names = [
      "uOrig",
      "uBgClean",
      "uFgMatte",
      "uSkin",
      "uField",
      "uParts",
      "uRows",
      "uTall",
      "uReveal",
      "uImgSize",
      "uFieldSize",
      "uBgLock",
      "uPlateWhole",
      "uCompare",
      "uInspect",
      "uFastPreview",
      "uSkinTone",
      "uSkinWarmth",
      "uSkinSmooth",
      "uSkinGlow",
      "uHealCount",
      "uHealDest",
      "uHealSrc",
    ];
    for (const n of names) this.uLoc[n] = gl.getUniformLocation(prog, n);
  }

  private compile(type: number, src: string): WebGLShader {
    const gl = this.gl;
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(`WebGL2 shader error: ${gl.getShaderInfoLog(sh)}`);
    }
    return sh;
  }

  private makeTex(filter: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  uploadOriginal(img: HTMLImageElement | HTMLCanvasElement): void {
    const gl = this.gl;
    this.imgW = "naturalWidth" in img ? img.naturalWidth : img.width;
    this.imgH = "naturalHeight" in img ? img.naturalHeight : img.height;
    this.hasLayers = false;

    const upload = (tex: WebGLTexture) => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    };
    upload(this.texOrig);
    upload(this.texBgClean);
    upload(this.texFgMatte);

    // Blank 1x1 skin mask until segmentation finishes
    gl.bindTexture(gl.TEXTURE_2D, this.texSkin);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  }

  uploadLayers(layers: TwoLayerTextures): void {
    const gl = this.gl;
    const upload = (tex: WebGLTexture, src: HTMLCanvasElement) => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    };
    upload(this.texBgClean, layers.bgCleanCanvas);
    upload(this.texFgMatte, layers.fgCanvas);
    upload(this.texSkin, layers.skinCanvas);
    this.plateWhole = false;
    this.hasLayers = true;
  }

  /** `whole`: the plate needs no original pixels round her old outline (LaMa's); see uPlateWhole */
  uploadBgClean(canvas: HTMLCanvasElement, whole = false): void {
    const gl = this.gl;
    this.plateWhole = whole;
    gl.bindTexture(gl.TEXTURE_2D, this.texBgClean);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  }

  /** her parts in colours (partView.ts paintView: colours already multiplied by their cover) */
  uploadParts(rgba: Uint8Array, w: number, h: number): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texParts);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  }

  /** draws the last picture again with the parts' colours come down this far (0..1) */
  revealParts(t: number): void {
    this.reveal = t;
    if (this.last) this.render(this.last.params, this.last.w, this.last.h);
  }

  uploadField(field: FieldGrid): void {
    const gl = this.gl;
    this.fieldW = field.w;
    this.fieldH = field.h;
    gl.bindTexture(gl.TEXTURE_2D, this.texField);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, field.w, field.h, 0, gl.RG, gl.FLOAT, field.data);
  }

  /** HT1: the picture's rows with Height on them (heightMap.ts); null = as they are */
  uploadRows(map: { from: (v: number) => number } | null): void {
    const gl = this.gl;
    this.tall = Boolean(map);
    const rows = Float32Array.from({ length: map ? 1025 : 2 }, (_, i) => (map ? map.from(i / 1024) : i));
    gl.bindTexture(gl.TEXTURE_2D, this.texRows);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, rows.length, 1, 0, gl.RED, gl.FLOAT, rows);
  }

  render(params: RenderParams, targetW?: number, targetH?: number): void {
    const gl = this.gl;
    const w = targetW ?? this.canvas.width;
    const h = targetH ?? this.canvas.height;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    gl.viewport(0, 0, w, h);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);

    const bind = (unit: number, tex: WebGLTexture, name: string) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(this.uLoc[name], unit);
    };
    bind(0, this.texOrig, "uOrig");
    bind(1, this.texBgClean, "uBgClean");
    bind(2, this.texFgMatte, "uFgMatte");
    bind(3, this.texSkin, "uSkin");
    bind(4, this.texField, "uField");
    bind(5, this.texParts, "uParts");
    bind(6, this.texRows, "uRows");
    gl.uniform1f(this.uLoc.uTall, this.tall && !params.compare ? 1 : 0);
    this.last = { params, w, h };

    gl.uniform2f(this.uLoc.uImgSize, this.imgW, this.imgH);
    gl.uniform2f(this.uLoc.uFieldSize, this.fieldW, this.fieldH);
    gl.uniform1f(this.uLoc.uBgLock, this.hasLayers ? params.bgLock : 0);
    gl.uniform1f(this.uLoc.uPlateWhole, this.plateWhole ? 1 : 0);
    gl.uniform1f(this.uLoc.uCompare, params.compare ? 1 : 0);
    gl.uniform1f(this.uLoc.uInspect, this.hasLayers ? params.inspect : 0);
    gl.uniform1f(this.uLoc.uReveal, this.reveal);
    gl.uniform1f(this.uLoc.uFastPreview, params.fast ? 1 : 0);
    gl.uniform1f(this.uLoc.uSkinTone, params.skin.tone / 100);
    gl.uniform1f(this.uLoc.uSkinWarmth, params.skin.warmth / 100);
    gl.uniform1f(this.uLoc.uSkinSmooth, params.skin.smooth / 100);
    gl.uniform1f(this.uLoc.uSkinGlow, params.skin.glow / 100);

    const healCount = Math.min(24, params.heals.length);
    gl.uniform1i(this.uLoc.uHealCount, healCount);
    if (healCount > 0) {
      const destArr = new Float32Array(24 * 4);
      const srcArr = new Float32Array(24 * 2);
      for (let i = 0; i < healCount; i++) {
        destArr[i * 4] = params.heals[i].x;
        destArr[i * 4 + 1] = params.heals[i].y;
        destArr[i * 4 + 2] = params.heals[i].r;
        srcArr[i * 2] = params.heals[i].sx;
        srcArr[i * 2 + 1] = params.heals[i].sy;
      }
      gl.uniform4fv(this.uLoc.uHealDest, destArr);
      gl.uniform2fv(this.uLoc.uHealSrc, srcArr);
    }

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Render at full native image resolution and export crisp JPEG/PNG Blob */
  maxExportSide(): number {
    const maxTex = Number(this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE)) || 4096;
    return Math.min(8192, maxTex);
  }

  /** `size`: the picture's new height, 1 = as it was (HT1) */
  async exportFullRes(params: RenderParams, mime: string, size = 1): Promise<{ blob: Blob; width: number; height: number; scaled: boolean }> {
    const prevW = this.canvas.width;
    const prevH = this.canvas.height;
    const cap = this.maxExportSide();
    const newH = Math.round(this.imgH * size);
    const s = Math.min(1, cap / Math.max(this.imgW, newH));
    const ew = Math.max(1, Math.round(this.imgW * s));
    const eh = Math.max(1, Math.round(newH * s));
    this.render({ ...params, compare: false, inspect: 0, fast: false }, ew, eh);
    const outMime = mime === "image/png" ? "image/png" : "image/jpeg";
    const blob = await new Promise<Blob>((resolve, reject) =>
      this.canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Export failed"))),
        outMime,
        outMime === "image/jpeg" ? 0.96 : undefined,
      ),
    );
    // Restore display resolution immediately
    this.render(params, prevW, prevH);
    return { blob, width: ew, height: eh, scaled: ew < this.imgW || eh < newH };
  }

  destroy(): void {
    const gl = this.gl;
    gl.deleteTexture(this.texOrig);
    gl.deleteTexture(this.texBgClean);
    gl.deleteTexture(this.texFgMatte);
    gl.deleteTexture(this.texSkin);
    gl.deleteTexture(this.texField);
    gl.deleteTexture(this.texParts);
    gl.deleteTexture(this.texRows);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.prog);
  }
}
