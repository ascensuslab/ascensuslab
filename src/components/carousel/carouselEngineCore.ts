// Carousel v2 engine — module-level Map (batchEngineCore pattern) so SPA
// navigation never drops a run. One engine per carousel id. The engine owns:
//   load (deduped)  ·  auto-start analysis  ·  2.5 s poll while in flight
//   retry / re-roll  ·  rename / reorder  ·  zip progress  ·  notices
// All server truth lives in the rows; the only engine-local state is the
// analyzing flag (the ~30 s Luna window has no DB footprint by design).

import { COPY, type CarouselRow, type SlideRow } from "@/lib/carousels";

export type ZipState = { at: number; label: string } | null;

export type EngineSnap = {
  carousel: CarouselRow | null;
  slides: SlideRow[];
  loaded: boolean;
  notFound: boolean;
  analyzing: boolean;
  analysisError: string | null;
  runStartedAt: number | null;
  zip: ZipState;
  notice: string | null;
};

type Listener = () => void;

const fireCreditsChanged = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("credits-changed"));
};

export class CarouselEngine {
  private snap: EngineSnap = {
    carousel: null, slides: [], loaded: false, notFound: false,
    analyzing: false, analysisError: null, runStartedAt: null, zip: null, notice: null,
  };
  private listeners = new Set<Listener>();
  private loadPromise: Promise<void> | null = null;
  private startedOnce = false;

  constructor(readonly carouselId: string) {}

  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getSnapshot = (): EngineSnap => this.snap;
  private patch(p: Partial<EngineSnap>) {
    this.snap = { ...this.snap, ...p };
    for (const fn of this.listeners) fn();
  }

  hasActive(): boolean {
    return this.snap.analyzing || this.snap.slides.some((s) => s.status === "generating");
  }

  /** initial fetch (deduped) + one rescue poll for runs left behind */
  load = async () => {
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = (async () => {
      try {
        const res = await fetch("/api/carousels", { cache: "no-store" });
        const body = await res.json();
        const row = (body.carousels as CarouselRow[] | undefined)
          ?.find((c) => c.id === this.carouselId);
        if (!row) {
          this.patch({ loaded: true, notFound: true });
          return;
        }
        this.patch({ carousel: row, slides: row.slides, loaded: true });
        this.syncRunClock();
        if (row.slides.some((s) => s.status === "generating")) await this.poll();
      } catch {
        this.patch({ loaded: true, notFound: true });
      }
    })();
    return this.loadPromise;
  };

  /** Auto-start: fires once per mount when nothing has run yet. The server
   *  guard (claim-before-deduct) makes an accidental double-fire harmless. */
  maybeStart = async () => {
    if (this.startedOnce || !this.snap.carousel) return;
    const allWait = this.snap.slides.length > 0 && this.snap.slides.every((s) => s.status === "wait");
    if (!allWait || this.snap.analysisError) return;
    this.startedOnce = true;
    await this.startAnalysis();
  };

  startAnalysis = async () => {
    if (this.snap.analyzing) return;
    this.patch({ analyzing: true, analysisError: null, runStartedAt: Date.now(), notice: null });
    try {
      const res = await fetch("/api/carousels/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ carouselId: this.carouselId }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 428 || body.error === "no_atlas_key") {
          this.patch({ analyzing: false, notice: COPY.noKey });
        } else if (body.analysisFailed) {
          this.patch({ analyzing: false, analysisError: String(body.error ?? "analysis failed") });
        } else {
          this.patch({ analyzing: false, notice: String(body.error ?? `analyze failed (${res.status})`) });
        }
        return;
      }
      if (Array.isArray(body.slides)) this.setSlides(body.slides);
      this.patch({ analyzing: false });
      fireCreditsChanged();
      this.syncRunClock();
    } catch (e) {
      // the request died client-side; the server may still finish — the poll rescues
      this.patch({
        analyzing: false,
        notice: `analysis request interrupted: ${e instanceof Error ? e.message : String(e)} — refreshing`,
      });
      await this.poll();
    }
  };

  poll = async () => {
    try {
      const res = await fetch("/api/carousels/poll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ carouselId: this.carouselId }),
      });
      if (res.status === 428) {
        // key removed mid-flight — slides stay put; polling resumes once it's back
        if (!this.snap.notice) this.patch({ notice: COPY.noKey });
        return;
      }
      if (!res.ok) return;
      const body = await res.json();
      if (Array.isArray(body.slides)) this.setSlides(body.slides);
      if (body.newFailures > 0) fireCreditsChanged();
      this.syncRunClock();
    } catch { /* transient — next tick */ }
  };

  /** retry a failed slide, or re-roll a finished one (same endpoint) */
  retry = async (slideId: string) => {
    this.patch({ notice: null });
    try {
      const res = await fetch("/api/carousels/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slideId }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        this.patch({
          notice: res.status === 428 || body.error === "no_atlas_key"
            ? COPY.noKey
            : String(body.error ?? `retry failed (${res.status})`),
        });
        return;
      }
      if (Array.isArray(body.slides)) this.setSlides(body.slides);
      fireCreditsChanged();
      this.syncRunClock();
    } catch (e) {
      this.patch({ notice: e instanceof Error ? e.message : String(e) });
    }
  };

  rename = async (name: string) => {
    if (!this.snap.carousel) return;
    const prev = this.snap.carousel;
    this.patch({ carousel: { ...prev, name } });
    const res = await fetch("/api/carousels", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: this.carouselId, name }),
    }).catch(() => null);
    if (!res || !res.ok) this.patch({ carousel: prev, notice: "rename failed" });
  };

  reorder = async (orderedIds: string[]) => {
    const prev = this.snap.slides;
    const byId = new Map(prev.map((s) => [s.id, s]));
    this.setSlides(orderedIds
      .map((id, i) => ({ ...(byId.get(id) as SlideRow), idx: i + 1 }))
      .filter(Boolean));
    const res = await fetch("/api/carousels", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: this.carouselId, orderedIds }),
    }).catch(() => null);
    if (!res || !res.ok) this.patch({ slides: prev, notice: "reorder didn't save" });
  };

  setZip = (zip: ZipState) => this.patch({ zip });
  setNotice = (notice: string | null) => this.patch({ notice });

  private setSlides(slides: SlideRow[]) {
    const sorted = [...slides].sort((a, b) => a.idx - b.idx);
    this.patch({
      slides: sorted,
      carousel: this.snap.carousel ? { ...this.snap.carousel, slides: sorted } : null,
    });
  }

  /** the run clock lives on the snapshot so render never reads a ref */
  private syncRunClock() {
    const active = this.hasActive();
    if (active && this.snap.runStartedAt == null) this.patch({ runStartedAt: Date.now() });
    if (!active && this.snap.runStartedAt != null && !this.snap.analyzing) {
      this.patch({ runStartedAt: null });
    }
  }
}

const registry = new Map<string, CarouselEngine>();
export function getCarouselEngine(carouselId: string): CarouselEngine {
  let e = registry.get(carouselId);
  if (!e) {
    e = new CarouselEngine(carouselId);
    registry.set(carouselId, e);
  }
  return e;
}
