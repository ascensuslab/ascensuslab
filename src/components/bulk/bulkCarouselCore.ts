// Bulk carousels — module-level firing engine (the batchEngineCore pattern):
// the loop belongs to the browser realm, so SPA navigation mid-fire is safe
// (the done-CTA literally navigates to /carousels). One lane per staged image:
// (upload if local) → create the set → fire analyze on the user's Atlas key.
// The core's job ends at "fired" — webhooks settle the slides from there.
// Hard reload mid-fire: unfired images simply never start; created-but-
// unfired sets sit on /carousels as `wait` and auto-resume when opened.

import { autoTitle, type Ratio } from "@/lib/carousels";
import { parallel } from "@/lib/parallel";
import { toast } from "@/components/ui/feedback";
import type { StagedSource } from "@/components/bulk/useBulkStaging";

export const BULK_CAROUSEL_CAP = 50;

export type KeyMeta = { set: boolean; last4: string | null };
export type BulkCarouselFailure = { name: string; error: string; carouselId?: string };
export type BulkCarouselSnap = {
  phase: "idle" | "firing" | "done";
  ratio: Ratio;
  keyMeta: KeyMeta | null; // null = not checked yet
  total: number;
  done: number;   // settled lanes (fired + failures)
  fired: number;  // analyze accepted — slides generating
  failures: BulkCarouselFailure[];
  noKey: boolean; // a 428 mid-run — remaining lanes short-circuit
  startedAt: number | null;
};

type Listener = () => void;

class BulkCarouselCore {
  private snap: BulkCarouselSnap = {
    phase: "idle", ratio: "4:5", keyMeta: null,
    total: 0, done: 0, fired: 0, failures: [], noKey: false, startedAt: null,
  };
  private listeners = new Set<Listener>();

  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  getSnapshot = (): BulkCarouselSnap => this.snap;
  private patch(p: Partial<BulkCarouselSnap>) {
    this.snap = { ...this.snap, ...p };
    for (const fn of this.listeners) fn();
  }

  setRatio = (ratio: Ratio) => {
    if (this.snap.phase !== "firing") this.patch({ ratio });
  };

  /** cheap; called on every tab activation so a key saved elsewhere is seen */
  ensureKeyMeta = async () => {
    try {
      const res = await fetch("/api/carousels/key");
      const body = await res.json();
      this.patch({
        keyMeta: { set: !!body.set, last4: body.last4 ?? null },
        ...(body.set ? { noKey: false } : {}),
      });
    } catch {
      if (!this.snap.keyMeta) this.patch({ keyMeta: { set: false, last4: null } });
    }
  };

  reset = () => {
    if (this.snap.phase === "firing") return;
    this.patch({ phase: "idle", total: 0, done: 0, fired: 0, failures: [], noKey: false, startedAt: null });
  };

  fire = async (sources: StagedSource[]) => {
    if (this.snap.phase === "firing" || sources.length === 0) return;
    const list = sources.slice(0, BULK_CAROUSEL_CAP); // footer blocks >cap; belt+braces
    this.patch({
      phase: "firing", total: list.length, done: 0, fired: 0,
      failures: [], noKey: false, startedAt: Date.now(),
    });
    const fail = (name: string, error: string, carouselId?: string) =>
      this.patch({
        failures: [...this.snap.failures, { name, error, carouselId }],
        done: this.snap.done + 1,
      });

    await parallel(list, 3, async (src) => {
      const name = (src.kind === "file"
        ? src.file.name
        : decodeURIComponent((src.url.split("/").pop() ?? "image").split("?")[0])
      ).replace(/\.[a-z0-9]+$/i, "");
      if (this.snap.noKey) { fail(name, "not started — Atlas key missing"); return; }

      // 1 · a public URL for the source (the bulk-staging upload shape)
      let url: string | null = src.kind === "url" ? src.url : null;
      if (!url) {
        for (let attempt = 0; attempt < 2 && !url; attempt++) {
          try {
            const fd = new FormData();
            fd.append("image", src.kind === "file" ? src.file : "");
            const res = await fetch("/api/upload", { method: "POST", body: fd });
            const body = await res.json().catch(() => ({}));
            if (res.ok && body.url) url = body.url as string;
            else if (attempt === 1) { fail(name, String(body.error ?? `upload failed (${res.status})`)); return; }
          } catch (e) {
            if (attempt === 1) { fail(name, e instanceof Error ? e.message : String(e)); return; }
          }
        }
      }
      if (!url) { fail(name, "upload failed"); return; }

      // 2 · create the set (4 wait slides; charges nothing)
      let carouselId: string | undefined;
      try {
        const res = await fetch("/api/carousels", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sourceUrl: url, ratio: this.snap.ratio, name: autoTitle({ prompt: name, url }) }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) { fail(name, String(body.error ?? `create failed (${res.status})`)); return; }
        carouselId = body.carousel?.id as string | undefined;
        if (!carouselId) { fail(name, "create returned no id"); return; }
      } catch (e) {
        fail(name, e instanceof Error ? e.message : String(e));
        return;
      }

      // 3 · fire the run (Luna read + 4 submits, webhook-settled)
      try {
        const res = await fetch("/api/carousels/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ carouselId }),
        });
        const body = await res.json().catch(() => ({}));
        if (res.status === 428 || body.error === "no_atlas_key") {
          this.patch({ noKey: true });
          fail(name, "set saved, not started — Atlas key missing", carouselId);
          return;
        }
        if (!res.ok) {
          fail(name, String(body.error ?? (body.analysisFailed ? "couldn't read the photo" : `start failed (${res.status})`)), carouselId);
          return;
        }
        this.patch({ fired: this.snap.fired + 1, done: this.snap.done + 1 });
      } catch (e) {
        // request died client-side; the server may still be running it — the
        // set exists either way, so surface it as recoverable
        fail(name, e instanceof Error ? e.message : String(e), carouselId);
      }
    });

    this.patch({ phase: "done" });
    const { fired, total } = this.snap;
    if (fired === total) {
      toast({ kind: "ok", title: "Carousels firing", detail: `${fired} set${fired === 1 ? "" : "s"} started — watch them land on Carousels` });
    } else {
      toast({ title: "Some sets didn't start", detail: `${fired} of ${total} started — details in the panel` });
    }
  };
}

export const bulkCarouselCore = new BulkCarouselCore();
