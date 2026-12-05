// Retouch (fx) — LE contexte WebGL2 du moteur (spec §10.1).
//
// Un seul contexte, créé à la demande : OffscreenCanvas(1, 1) sinon un <canvas> détaché
// (jamais dans le pool de render.ts). Attributs exacts de la spec (alpha prémultiplié,
// tampon conservé : le canvas rendu est relu par drawImage juste après). Espace sRGB pour
// l'envoi et le tampon quand le navigateur le permet.
// Taille : ne fait que grandir (arrondie à 64, au plus 4096²) ; trim() la réduit.
// Niveaux : « 16f » si EXT_color_buffer_float, sinon « 8 » (le choix par rendu — tactile
// au-delà de 2048 px → « 8 » — est fait par le moteur).
// Perte du contexte : preventDefault, statut « lost », époque + 1, poignées GL abandonnées
// (les caches CPU restent) ; rétabli → reconstruction paresseuse ; pas de retour en 5 s →
// nouveau canvas et nouveau contexte (au plus 3 par session), puis « unsupported ».
// Budget mémoire GPU : chaque texture et cible est comptée ; au-delà (256 Mo, 160 Mo en
// tactile), les moins récemment utilisées sont libérées (jamais celles de l'image en cours).
// Aucun accès au DOM ni au GPU à l'import.

export const MAX_CANVAS = 4096;
export const CANVAS_STEP = 64;
export const RESTORE_TIMEOUT_MS = 5000;
export const MAX_RECREATE = 3;

export const CONTEXT_ATTRIBUTES: WebGLContextAttributes = {
  alpha: true,
  premultipliedAlpha: true,
  preserveDrawingBuffer: true,
  antialias: false,
  depth: false,
  stencil: false,
  powerPreference: "high-performance",
};

export type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;

export interface GlInfo {
  gl: WebGL2RenderingContext;
  canvas: AnyCanvas;
  /** Augmente à chaque perte : toute poignée GL d'une autre époque est morte. */
  epoch: number;
  colorBufferFloat: boolean;
  parallel: { COMPLETION_STATUS_KHR: number } | null;
  maxTexture: number;
  maxSize: number;
  offscreen: boolean;
}

/* ─────────────── Budget mémoire GPU ─────────────── */

interface BudgetEntry { bytes: number; stamp: number; free: () => void }

export class GpuBudget {
  private entries = new Map<string, BudgetEntry>();
  private clock = 0;
  total = 0;
  constructor(public limit: number) {}

  /** Nouvelle image : les entrées touchées ensuite sont protégées jusqu'à la suivante. */
  tick(): number {
    return ++this.clock;
  }
  /** Enregistre (ou met à jour) une ressource ; `free` la libère sur le GPU. */
  track(key: string, bytes: number, free: () => void): void {
    const e = this.entries.get(key);
    if (e) this.total -= e.bytes;
    this.entries.set(key, { bytes, stamp: this.clock, free });
    this.total += bytes;
  }
  touch(key: string): void {
    const e = this.entries.get(key);
    if (e) e.stamp = this.clock;
  }
  has(key: string): boolean {
    return this.entries.has(key);
  }
  /** Retire du compte (la ressource a déjà été libérée par son propriétaire). */
  forget(key: string): void {
    const e = this.entries.get(key);
    if (!e) return;
    this.total -= e.bytes;
    this.entries.delete(key);
  }
  /** Libère et retire. */
  drop(key: string): void {
    const e = this.entries.get(key);
    if (!e) return;
    this.forget(key);
    try { e.free(); } catch { /* contexte perdu : rien à libérer */ }
  }
  /** Libère les plus anciennes au-delà du budget, sauf celles de l'image en cours. */
  enforce(): void {
    if (this.total <= this.limit) return;
    const old = [...this.entries.entries()].filter(([, e]) => e.stamp < this.clock).sort((a, b) => a[1].stamp - b[1].stamp);
    for (const [k] of old) {
      if (this.total <= this.limit) break;
      this.drop(k);
    }
  }
  /** Tout oublier (contexte perdu : les poignées sont mortes, rien à libérer). */
  clear(): void {
    this.entries.clear();
    this.total = 0;
  }
  /** Tout libérer. */
  dropAll(): void {
    for (const k of [...this.entries.keys()]) this.drop(k);
  }
}

/* ─────────────── Contexte ─────────────── */

export interface ContextOptions {
  canvas?: AnyCanvas;
  touch?: boolean;
  maxGpuBytes?: number;
  log?: (event: string, data?: Record<string, unknown>) => void;
  /** Contexte perdu (le moteur abandonne ses poignées). */
  onLost?: () => void;
  /** Contexte rétabli ou recréé (le moteur recompile, puis redessine). */
  onRestored?: () => void;
  /** Plus aucun contexte possible. */
  onUnsupported?: () => void;
}

export type ContextState = "idle" | "ok" | "lost" | "unsupported";

function makeCanvas(): AnyCanvas | null {
  try {
    if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(1, 1);
  } catch { /* repli sur le DOM */ }
  try {
    if (typeof document !== "undefined") {
      const c = document.createElement("canvas");
      c.width = 1; c.height = 1;
      return c;
    }
  } catch { /* aucun canvas */ }
  return null;
}

export class FxGlContext {
  state: ContextState = "idle";
  info: GlInfo | null = null;
  readonly budget: GpuBudget;
  private epoch = 0;
  private created = 0;
  private restoreTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners: { canvas: AnyCanvas; lost: (e: Event) => void; restored: () => void } | null = null;

  constructor(private o: ContextOptions = {}) {
    this.budget = new GpuBudget(o.maxGpuBytes ?? (o.touch ? 160 : 256) * 1024 * 1024);
  }

  /** Le contexte, créé au premier appel ; null si WebGL2 est indisponible ou perdu. */
  get(): GlInfo | null {
    if (this.state === "ok" && this.info) return this.info;
    if (this.state === "idle") this.create(this.o.canvas ?? null);
    return this.state === "ok" ? this.info : null;
  }

  isLost(): boolean {
    if (this.state === "lost") return true;
    if (this.state === "ok" && this.info) {
      try {
        if (this.info.gl.isContextLost()) { this.handleLost(); return true; }
      } catch { return true; }
    }
    return false;
  }

  private create(given: AnyCanvas | null): void {
    if (this.created >= 1 + MAX_RECREATE) { this.giveUp(); return; }
    const canvas = given ?? makeCanvas();
    if (!canvas) { this.giveUp(); return; }
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = (canvas as OffscreenCanvas).getContext("webgl2", CONTEXT_ATTRIBUTES) as WebGL2RenderingContext | null;
    } catch {
      gl = null;
    }
    if (!gl) {
      // Un OffscreenCanvas sans WebGL2 (vieux Safari) : essayer un <canvas> avant d'abandonner.
      if (!given && typeof OffscreenCanvas !== "undefined" && canvas instanceof OffscreenCanvas && typeof document !== "undefined") {
        try {
          const c = document.createElement("canvas");
          gl = c.getContext("webgl2", CONTEXT_ATTRIBUTES) as WebGL2RenderingContext | null;
          if (gl) return this.adopt(c, gl);
        } catch { /* rien */ }
      }
      this.o.log?.("fx:webgl2-unavailable");
      this.giveUp();
      return;
    }
    this.adopt(canvas, gl);
  }

  private adopt(canvas: AnyCanvas, gl: WebGL2RenderingContext): void {
    this.created++;
    const g = gl as WebGL2RenderingContext & { unpackColorSpace?: string; drawingBufferColorSpace?: string };
    try { if ("unpackColorSpace" in g) g.unpackColorSpace = "srgb"; } catch { /* non pris en charge */ }
    try { if ("drawingBufferColorSpace" in g) g.drawingBufferColorSpace = "srgb"; } catch { /* non pris en charge */ }
    const colorBufferFloat = !!gl.getExtension("EXT_color_buffer_float");
    const parallel = gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
    const maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
    const rb = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number;
    const maxSize = Math.min(MAX_CANVAS, maxTexture, rb, vp[0], vp[1]);
    this.epoch++;
    this.info = {
      gl, canvas, epoch: this.epoch, colorBufferFloat, parallel, maxTexture, maxSize,
      offscreen: typeof OffscreenCanvas !== "undefined" && canvas instanceof OffscreenCanvas,
    };
    this.state = "ok";
    this.listen(canvas);
    this.o.log?.("fx:context", { colorBufferFloat, parallel: !!parallel, maxTexture, maxSize, offscreen: this.info.offscreen });
  }

  private listen(canvas: AnyCanvas): void {
    this.unlisten();
    const lost = (e: Event) => { e.preventDefault(); this.handleLost(); };
    const restored = () => this.handleRestored();
    canvas.addEventListener("webglcontextlost", lost as EventListener, false);
    canvas.addEventListener("webglcontextrestored", restored as EventListener, false);
    this.listeners = { canvas, lost, restored };
  }
  private unlisten(): void {
    const l = this.listeners;
    if (!l) return;
    l.canvas.removeEventListener("webglcontextlost", l.lost as EventListener, false);
    l.canvas.removeEventListener("webglcontextrestored", l.restored as EventListener, false);
    this.listeners = null;
  }

  private handleLost(): void {
    if (this.state === "lost" || this.state === "unsupported") return;
    this.state = "lost";
    this.epoch++;
    if (this.info) this.info.epoch = this.epoch;
    this.budget.clear();
    this.o.log?.("fx:context-lost");
    this.o.onLost?.();
    if (this.restoreTimer) clearTimeout(this.restoreTimer);
    this.restoreTimer = setTimeout(() => {
      this.restoreTimer = null;
      if (this.state !== "lost") return;
      // Pas de retour : nouveau canvas, nouveau contexte (au plus MAX_RECREATE fois).
      this.unlisten();
      this.info = null;
      this.state = "idle";
      this.create(null);
      if ((this.state as ContextState) === "ok") this.o.onRestored?.();
    }, RESTORE_TIMEOUT_MS);
  }

  private handleRestored(): void {
    if (this.state !== "lost" || !this.info) return;
    if (this.restoreTimer) { clearTimeout(this.restoreTimer); this.restoreTimer = null; }
    this.epoch++;
    this.info.epoch = this.epoch;
    const gl = this.info.gl;
    try { gl.getExtension("EXT_color_buffer_float"); gl.getExtension("KHR_parallel_shader_compile"); } catch { /* rien */ }
    this.state = "ok";
    this.o.log?.("fx:context-restored");
    this.o.onRestored?.();
  }

  private giveUp(): void {
    this.state = "unsupported";
    this.info = null;
    this.o.onUnsupported?.();
  }

  /** Agrandit le canvas pour contenir w×h (arrondi à 64, au plus maxSize). */
  ensureSize(w: number, h: number): { w: number; h: number } {
    const info = this.info;
    if (!info) return { w: 0, h: 0 };
    const c = info.canvas;
    const want = (x: number, cur: number) => Math.min(info.maxSize, Math.max(cur, Math.ceil(x / CANVAS_STEP) * CANVAS_STEP));
    const W = want(w, c.width), H = want(h, c.height);
    if (W !== c.width || H !== c.height) { c.width = W; c.height = H; }
    return { w: c.width, h: c.height };
  }

  /** Réduit le canvas au minimum (après un export). */
  shrink(): void {
    const c = this.info?.canvas;
    if (c && (c.width > CANVAS_STEP || c.height > CANVAS_STEP)) { c.width = CANVAS_STEP; c.height = CANVAS_STEP; }
  }

  /** Simule une perte (tests, banc) si WEBGL_lose_context existe. */
  loseForTest(): { restore(): void } | null {
    const ext = this.info?.gl.getExtension("WEBGL_lose_context") as { loseContext(): void; restoreContext(): void } | null | undefined;
    if (!ext) return null;
    ext.loseContext();
    return { restore: () => ext.restoreContext() };
  }

  dispose(): void {
    if (this.restoreTimer) clearTimeout(this.restoreTimer);
    this.restoreTimer = null;
    if (this.state === "ok") this.budget.dropAll();
    this.unlisten();
    this.info = null;
    this.state = "idle";
  }
}
