"use client";
/**
 * VB1 (2026-12-22) — one clip's body on the page: starts the reading worker (read-worker.ts), keeps what it sends (her
 * cut-out and zones per frame, the backgrounds behind her), and draws a frame with the Body sliders' amounts (bodyGl.ts).
 * The page itself only draws: a cut-out to unpack, a small field to work out, one pass on the graphics chip.
 *
 * The clip is read as soon as the Body tab is open; the backgrounds and the part maps only once a slider has moved. Until
 * they are there an edit shows on the frames that are read, its background still moving with her.
 */
import type { FxBody } from "@/lib/videoEditor/v2/fx/types";
import { frameIndexAt } from "@/lib/videoEditor/v2/frame-time";
import type { LayerFxRequest, LayerFxResult } from "@/lib/videoEditor/v2/render";
import type { FieldGrid } from "@/components/lightbox/retouch/v2/warpEngine";
import { fieldOf } from "./amounts";
import { BodyGl, type Shown } from "./bodyGl";
import { unpack } from "./matte";
import type { Zones } from "./steady";
import { sharesOf, type Carry, type FrameRead, type KeyPicture, type ReadMessage, type ReadRequest } from "./track";

export type BodyStage = "wait" | "read" | "background" | "fill" | "parts" | "done" | "nobody" | "failed";
export type BodyStatus = { stage: BodyStage; /** 0..1 of the stage */ p: number; /** every frame is read */ read: boolean; message?: string };

const sizeOf = (s: CanvasImageSource): [number, number] => {
  if (typeof HTMLVideoElement !== "undefined" && s instanceof HTMLVideoElement) return [s.videoWidth, s.videoHeight];
  if (typeof VideoFrame !== "undefined" && s instanceof VideoFrame) return [s.displayWidth, s.displayHeight];
  if (typeof HTMLImageElement !== "undefined" && s instanceof HTMLImageElement) return [s.naturalWidth, s.naturalHeight];
  const c = s as HTMLCanvasElement;
  return [c.width, c.height];
};

export class ClipBody {
  private worker: Worker | null = null;
  private frames: FrameRead[] = [];
  private times: number[] = [];
  private zones: (Zones | null)[] = [];
  private shots: number[] = [0];
  private carry: Carry[][] = [];
  private keys: (KeyPicture | undefined)[] = [];
  private stat: BodyStatus = { stage: "wait", p: 0, read: false };
  private listeners = new Set<() => void>();
  private asked = false;
  private closed = false;
  private gl: BodyGl | null = null;
  private field: { id: string; body: FxBody; grid: FieldGrid } | null = null;
  private version = 0;
  /** ms per step, for the measurements */
  took: Record<string, number> = {};

  constructor(
    private blob: Blob,
    /** something new to show: the page draws the frame on the stage again */
    private changed: () => void,
  ) {}

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  status = (): BodyStatus => this.stat;

  private say(s: Partial<BodyStatus>): void {
    this.stat = { ...this.stat, ...s };
    for (const fn of [...this.listeners]) fn();
  }

  /** the Body tab is open: read the clip (once) */
  open(): void {
    if (this.worker || this.closed || this.stat.stage !== "wait") return;
    try {
      this.worker = new Worker(new URL("./read-worker.ts", import.meta.url), { type: "module" });
    } catch (e) {
      return this.fail(e);
    }
    this.worker.onmessage = (e: MessageEvent<ReadMessage>) => this.take(e.data);
    this.worker.onerror = (e) => {
      e.preventDefault();
      this.fail(new Error(e.message || "the reader stopped"));
    };
    this.say({ stage: "read", p: 0 });
    this.send({ type: "open", blob: this.blob });
  }

  /** a Body slider has moved: the backgrounds behind her too */
  want(): void {
    if (this.asked || this.closed) return;
    this.open();
    this.asked = true;
    this.send({ type: "background" });
  }

  /** after a failure */
  retry(): void {
    if (this.stat.stage !== "failed") return;
    this.frames = [];
    this.times = [];
    this.zones = [];
    this.carry = [];
    this.keys = [];
    const again = this.asked;
    this.asked = false;
    this.stat = { stage: "wait", p: 0, read: false };
    this.open();
    if (again) this.want();
  }

  private send(m: ReadRequest): void {
    this.worker?.postMessage(m);
  }

  private fail(e: unknown): void {
    this.worker?.terminate();
    this.worker = null;
    console.warn("[video body]", e);
    this.say({ stage: "failed", message: String((e as Error)?.message ?? e) });
  }

  private take(m: ReadMessage): void {
    if (this.closed) return;
    switch (m.type) {
      case "about":
        return;
      case "frame":
        this.frames[m.i] = m.read;
        this.times[m.i] = m.read.t;
        this.zones[m.i] = m.read.zones;
        if (m.i % 4 === 0) this.say({ stage: "read", p: m.p });
        if (m.i % 12 === 0) this.changed();
        return;
      case "read":
        this.zones = m.zones;
        this.shots = m.shots;
        this.version++;
        this.say(m.found ? { stage: this.asked ? "background" : "read", p: this.asked ? 0 : 1, read: true } : { stage: "nobody", p: 1, read: true });
        break;
      case "carry":
        this.carry = m.carry;
        return;
      case "key":
        this.keys[m.index] = m.picture;
        this.gl?.forget(m.index);
        break;
      case "stage":
        if (this.stat.stage !== "nobody") this.say({ stage: m.stage, p: m.p });
        return;
      case "zones":
        this.zones = m.zones;
        this.version++;
        break;
      case "done":
        this.took = m.ms;
        this.worker?.terminate();
        this.worker = null;
        if (this.stat.stage !== "nobody") this.say({ stage: "done", p: 1 });
        break;
      case "failed":
        return this.fail(new Error(m.message));
    }
    this.changed();
  }

  /** the export waits here until everything is as good as it gets */
  whole(onStage?: (s: BodyStatus) => void, signal?: AbortSignal): Promise<void> {
    this.want();
    return new Promise((ok, no) => {
      const off: (() => void)[] = [];
      const look = () => {
        const s = this.stat;
        onStage?.(s);
        if (signal?.aborted) end(() => no(new DOMException("Export cancelled.", "AbortError")));
        else if (s.stage === "done" || s.stage === "nobody") end(ok);
        else if (s.stage === "failed") end(() => no(new Error(`Her body could not be read on this video: ${s.message ?? "try again"}.`)));
      };
      const end = (f: () => void) => {
        off.forEach((x) => x());
        f();
      };
      off.push(this.subscribe(look));
      signal?.addEventListener("abort", look);
      off.push(() => signal?.removeEventListener("abort", look));
      look();
    });
  }

  private behind(i: number): Shown[] {
    const own = this.carry[i];
    if (!own?.length) return [];
    let s = 0;
    while (s + 1 < this.shots.length && this.shots[s + 1] <= i) s++;
    const frames = this.keys.map((k) => k?.frame ?? -1);
    if (frames.some((f) => f < 0)) return [];
    const shot = [this.shots[s], (this.shots[s + 1] ?? this.frames.length) - 1] as const;
    const list = sharesOf(i, frames, shot).flatMap(({ key, share }) => {
      const c = own.find((o) => o.key === key);
      const picture = this.keys[key];
      return c && picture ? [{ key, picture, m: c.m, grid: c.grid, share }] : [];
    });
    const sum = list.reduce((a, b) => a + b.share, 0);
    return sum > 0 ? list.map((l) => ({ ...l, share: l.share / sum })) : [];
  }

  /** is the frame at `t` read already */
  has(t: number): boolean {
    return this.stat.read || (this.times.length > 0 && t <= this.times[this.times.length - 1]);
  }

  /** the frame at `t` with these amounts; null = nothing to change on it */
  draw(req: Pick<LayerFxRequest, "outW" | "outH">, src: CanvasImageSource, crop: LayerFxRequest["crop"], t: number, body: FxBody, sharp: boolean): LayerFxResult | null {
    if (!this.frames.length || this.closed) return null;
    const i = Math.max(0, frameIndexAt(this.times, t));
    // past what is read so far
    if (i === this.frames.length - 1 && !this.stat.read && t > this.times[i] + 0.1) return null;
    const f = this.frames[i];
    const z = this.zones[i];
    const [srcW, srcH] = sizeOf(src);
    if (!f || !z || !f.matte || !srcW || !srcH) return null;
    const id = `${this.version}:${i}`;
    if (this.field?.id !== id || this.field.body !== body) this.field = { id, body, grid: fieldOf(body, z, srcW, srcH) };
    if (!this.gl || this.gl.lost) {
      this.gl?.dispose();
      this.gl = new BodyGl();
    }
    this.gl.draw({
      src: src as TexImageSource,
      srcW,
      srcH,
      crop,
      outW: req.outW,
      outH: req.outH,
      field: this.field.grid,
      matte: { data: unpack(f.matte, f.w * f.h), w: f.w, h: f.h, box: f.box, id: String(i) },
      behind: this.behind(i),
      sharp,
    });
    return { canvas: this.gl.canvas, crop: { sx: 0, sy: 0, sw: req.outW, sh: req.outH } };
  }

  close(): void {
    this.closed = true;
    this.worker?.terminate();
    this.worker = null;
    this.gl?.dispose();
    this.gl = null;
    this.frames = [];
    this.keys = [];
    this.carry = [];
    this.listeners.clear();
  }
}
