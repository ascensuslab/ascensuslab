/**
 * VB1 (2026-12-22) — the Body sliders in the video editor's preview and in its export. The retouch engine (fx-bridge.ts)
 * keeps Face and Skin and gets the clip without its body amounts; what it draws then goes through ClipBody.
 */
import type { MediaLayer } from "@/lib/videoEditor/v2/evaluate";
import type { ExportFxHooks } from "@/lib/videoEditor/v2/export";
import type { FxPlayerHook } from "@/lib/videoEditor/v2/fx-bridge";
import { fxActive, readFx } from "@/lib/videoEditor/v2/fx/schema";
import type { ClipFx } from "@/lib/videoEditor/v2/fx/types";
import type { MediaItem, Project } from "@/lib/videoEditor/v2/model";
import type { LayerFxRequest, LayerFxResult } from "@/lib/videoEditor/v2/render";
import { hasBody, withoutBody } from "./amounts";
import type { ClipBody } from "./clipBody";

/** the same item each time for the same clip: the engine keeps what it made per item */
const kept = new WeakMap<MediaItem, MediaItem>();

export function itemWithoutBody(it: MediaItem): MediaItem {
  if (!it.fx?.body) return it;
  let r = kept.get(it);
  if (!r) {
    const fx = withoutBody(it.fx as ClipFx);
    r = { ...it };
    if (fx && fxActive(fx)) r.fx = fx;
    else delete r.fx;
    kept.set(it, r);
  }
  return r;
}

export function projectWithoutBody(p: Project): Project {
  if (!p.tracks.some((t) => t.items.some((it) => it.type === "media" && it.fx?.body))) return p;
  return { ...p, tracks: p.tracks.map((t) => ({ ...t, items: t.items.map((it) => (it.type === "media" ? itemWithoutBody(it) : it)) })) };
}

/** the item each layer shows, made once per layer */
const layerWithoutBody = (l: MediaLayer): MediaLayer => {
  const item = itemWithoutBody(l.item);
  return item === l.item ? l : { ...l, item };
};

export type BodyView = { body: () => ClipBody | null; /** Compare is held: the video as it was */ original: () => boolean; playing: () => boolean };

export function previewHook(inner: FxPlayerHook, view: BodyView): FxPlayerHook {
  return (layer, req, frameTime, image) => {
    if (view.original()) return null;
    const plain = layerWithoutBody(layer);
    const first = plain.item.fx ? inner(plain, req, frameTime, image) : null;
    const fx = readFx(layer.item);
    const clip = view.body();
    if (!clip || !fx || !hasBody(fx)) return first;
    return clip.draw(req, first?.canvas ?? req.src, first?.crop ?? req.crop, frameTime, fx.body!, !view.playing()) ?? first;
  };
}

/** `share` = the part of the progress bar the reading may take */
export function exportHooks(inner: ExportFxHooks | undefined, clip: ClipBody, onStage: (text: string | null) => void, say: (s: ReturnType<ClipBody["status"]>) => string | null): ExportFxHooks {
  return {
    weight: Math.max(inner?.weight ?? 0, 0.3),
    async prepare(project, blob, onProgress, signal) {
      await clip.whole((s) => onStage(say(s)), signal);
      onStage(null);
      if (inner) await inner.prepare(projectWithoutBody(project), blob, onProgress, signal);
      onProgress(1);
    },
    async beforeLayer(layer, image, frameTime) {
      const plain = layerWithoutBody(layer);
      if (inner && plain.item.fx) await inner.beforeLayer(plain, image, frameTime);
    },
    render(layer: MediaLayer, req: LayerFxRequest, frameTime: number | null): LayerFxResult | null {
      const plain = layerWithoutBody(layer);
      const first = inner && plain.item.fx ? inner.render(plain, req, frameTime) : null;
      const fx = readFx(layer.item);
      if (!fx || !hasBody(fx) || frameTime === null) return first;
      return clip.draw(req, first?.canvas ?? req.src, first?.crop ?? req.crop, frameTime, fx.body!, true) ?? first;
    },
    recover: async (e) => (inner ? inner.recover(e) : false),
    end: () => inner?.end(),
  };
}
