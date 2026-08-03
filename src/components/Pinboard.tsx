"use client";

// The pinboard (Phase D): a persistent right sidebar mounted from the root
// layout — it survives every tab switch and page navigation. Drag any result
// in (studio cards, history rows, batch cells — anything whose drag carries a
// URL); pins live in the pinboard_items table so they follow you across
// browsers and machines. Pins drag back OUT with the same URL payload every
// dropzone in the app accepts. Video pins take a paired reference image, and
// complete pairs batch-queue as SKY video generations.

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import CardMedia, { GEN_DRAG_TYPE, VIDEO_URL_RE } from "@/components/CardMedia";
import { requestShellTab } from "@/lib/shell-tabs";

type Pin = {
  id: string;
  kind: "image" | "video";
  url: string;
  generation_id: string | null;
  pair_image_url: string | null;
  sort: number;
  created_at: string;
};

// Matches the studio's video-preset ladder (all /32 — never add a non-/32).
const PAIR_PRESETS = [
  { label: "576p", w: 576, h: 1024 },
  { label: "704p", w: 704, h: 1280 },
  { label: "864p", w: 864, h: 1536 },
  { label: "960p", w: 960, h: 1696 },
] as const;

type PairState = "queued" | "error";

export default function Pinboard() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [pins, setPins] = useState<Pin[]>([]);
  const [migrationPending, setMigrationPending] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [presetIdx, setPresetIdx] = useState(1);
  const [fps, setFps] = useState<20 | 30>(30);
  const [seconds, setSeconds] = useState(7);
  const [queueing, setQueueing] = useState(false);
  const [pairStates, setPairStates] = useState<Record<string, PairState>>({});
  const loaded = useRef(false);

  useEffect(() => {
    setOpen(localStorage.getItem("rs.pinboard.open") === "1");
  }, []);
  useEffect(() => {
    if (loaded.current) localStorage.setItem("rs.pinboard.open", open ? "1" : "0");
  }, [open]);

  async function load() {
    try {
      const res = await fetch("/api/pinboard", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        setPins(data.pins ?? []);
        setMigrationPending(Boolean(data.migrationPending));
        loaded.current = true;
      }
    } catch {
      // sidebar just stays empty
    }
  }
  // The layout mounts this ONCE — including on /login, where the first load
  // 401s. Re-try on every route change until a load has succeeded (and skip
  // entirely while on auth pages).
  useEffect(() => {
    if (pathname.startsWith("/login") || pathname.startsWith("/auth")) return;
    if (!loaded.current) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Local files from the PC: stage to R2 via the same upload endpoint the
  // studio uses, then pin the resulting URL. Images only (that endpoint's
  // contract); one at a time keeps it simple and the list ordered.
  const [uploadingCount, setUploadingCount] = useState(0);
  async function stageFiles(files: FileList | File[]) {
    const images = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;
    setNotice(null);
    setUploadingCount(images.length);
    for (const file of images) {
      try {
        const fd = new FormData();
        fd.append("image", file);
        const res = await fetch("/api/upload", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "upload failed");
        await addPin(data.url);
      } catch (e) {
        setNotice(e instanceof Error ? e.message : String(e));
      } finally {
        setUploadingCount((n) => n - 1);
      }
    }
  }

  async function addPin(url: string, generationId?: string) {
    setNotice(null);
    const kind = VIDEO_URL_RE.test(url) ? "video" : "image";
    try {
      const res = await fetch("/api/pinboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, kind, generationId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "pin failed");
      setPins((prev) =>
        prev.some((p) => p.id === data.pin.id) ? prev : [...prev, data.pin],
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  }

  async function removePin(id: string) {
    setPins((prev) => prev.filter((p) => p.id !== id));
    await fetch("/api/pinboard", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => load());
  }

  async function setPair(id: string, url: string | null) {
    setPins((prev) =>
      prev.map((p) => (p.id === id ? { ...p, pair_image_url: url } : p)),
    );
    await fetch("/api/pinboard", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, pairImageUrl: url }),
    }).catch(() => load());
  }

  function droppedUrl(e: React.DragEvent): { url: string; genId?: string } | null {
    const url =
      e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
    if (!url || !/^https:\/\//.test(url.trim())) return null;
    const genId = e.dataTransfer.getData(GEN_DRAG_TYPE) || undefined;
    return { url: url.trim().split("\n")[0], genId };
  }

  function reuse(pin: Pin) {
    if (!pin.generation_id) return;
    // In-shell: switch to the studio tab and let it restore; otherwise
    // navigate — the studio reads ?reuse= on mount.
    if (requestShellTab("studio")) {
      window.dispatchEvent(
        new CustomEvent("rs-reuse", { detail: pin.generation_id }),
      );
    } else {
      router.push(`/?reuse=${pin.generation_id}`);
    }
  }

  const pairs = pins.filter((p) => p.kind === "video" && p.pair_image_url);

  async function queuePairs() {
    if (pairs.length === 0 || queueing) return;
    const preset = PAIR_PRESETS[presetIdx];
    if (
      !confirm(
        `Queue ${pairs.length} video generation${pairs.length === 1 ? "" : "s"} at ${preset.w}×${preset.h}, ${fps}→${fps * 2} fps, ≤${seconds}s each?`,
      )
    )
      return;
    setQueueing(true);
    setNotice(null);
    for (const pin of pairs) {
      try {
        const res = await fetch("/api/video", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            videoUrl: pin.url,
            imageUrl: pin.pair_image_url,
            width: preset.w,
            height: preset.h,
            maxSeconds: seconds,
            fps,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "submit failed");
        setPairStates((prev) => ({ ...prev, [pin.id]: "queued" }));
      } catch (e) {
        setPairStates((prev) => ({ ...prev, [pin.id]: "error" }));
        setNotice(e instanceof Error ? e.message : String(e));
        // out of credits etc. — stop instead of burning through the rest
        break;
      }
    }
    window.dispatchEvent(new Event("credits-changed"));
    setQueueing(false);
  }

  // No chrome on auth pages, nor on the /next redesign preview (it gets the
  // designed pinboard tray instead).
  if (
    pathname.startsWith("/login") ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/next")
  )
    return null;

  return (
    <>
      <button
        type="button"
        className={`pinboard-toggle ${open ? "on" : ""}`}
        onClick={() => setOpen((o) => !o)}
        title={open ? "hide pinboard" : "show pinboard"}
      >
        📌 {pins.length > 0 && <b>{pins.length}</b>}
      </button>

      {open && (
        <aside
          className={`pinboard ${dragOver ? "over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (e.dataTransfer.files?.length) {
              stageFiles(e.dataTransfer.files);
              return;
            }
            const d = droppedUrl(e);
            if (d) addPin(d.url, d.genId);
          }}
        >
          <div className="pinboard-head">
            <b>Pinboard</b>
            <span className="muted">{pins.length}/100</span>
            <label className="add-lora pin-upload" title="upload images from this computer">
              {uploadingCount > 0 ? `uploading ${uploadingCount}…` : "+ upload"}
              <input
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files) stageFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          {migrationPending && (
            <p className="lora-empty err-text">
              run supabase/phase-v-pinboard.sql to enable pins
            </p>
          )}
          {pins.length === 0 && !migrationPending && (
            <p className="pinboard-empty">
              Drag results here — they stay across tabs, reloads and machines.
              Video pins take a paired image for batch video generation.
            </p>
          )}

          <div className="pinboard-list">
            {pins.map((pin) => (
              <div key={pin.id} className="pin">
                <div className="pin-media">
                  <CardMedia url={pin.url} draggable title="drag onto any dropzone" />
                </div>
                {pin.kind === "video" && (
                  <div
                    className={`pin-pair ${pin.pair_image_url ? "filled" : ""}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const d = droppedUrl(e);
                      if (d && !VIDEO_URL_RE.test(d.url)) setPair(pin.id, d.url);
                    }}
                    title="drop the reference image for this video"
                  >
                    {pin.pair_image_url ? (
                      <>
                        <CardMedia url={pin.pair_image_url} />
                        <button
                          type="button"
                          className="pin-x"
                          onClick={() => setPair(pin.id, null)}
                          title="remove pairing"
                        >
                          ×
                        </button>
                      </>
                    ) : (
                      <span>+ ref image</span>
                    )}
                  </div>
                )}
                <div className="pin-actions">
                  {pairStates[pin.id] && (
                    <span className={`pin-badge pin-badge--${pairStates[pin.id]}`}>
                      {pairStates[pin.id]}
                    </span>
                  )}
                  {pin.generation_id && (
                    <button type="button" className="add-lora" onClick={() => reuse(pin)}>
                      reuse
                    </button>
                  )}
                  <button
                    type="button"
                    className="pin-x"
                    onClick={() => removePin(pin.id)}
                    title="unpin"
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>

          {pairs.length > 0 && (
            <div className="pinboard-queue">
              <div className="pin-queue-row">
                <select
                  value={presetIdx}
                  onChange={(e) => setPresetIdx(Number(e.target.value))}
                >
                  {PAIR_PRESETS.map((p, i) => (
                    <option key={p.label} value={i}>
                      {p.label} · {p.w}×{p.h}
                    </option>
                  ))}
                </select>
                <select
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value) as 20 | 30)}
                >
                  <option value={20}>20→40 fps</option>
                  <option value={30}>30→60 fps</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={seconds}
                  title="max seconds"
                  onChange={(e) =>
                    setSeconds(Math.min(20, Math.max(1, Math.round(Number(e.target.value) || 1))))
                  }
                />
              </div>
              <button
                type="button"
                className="generate"
                onClick={queuePairs}
                disabled={queueing}
              >
                {queueing ? "Queueing…" : `Queue ${pairs.length} pair${pairs.length === 1 ? "" : "s"}`}
              </button>
            </div>
          )}
          {notice && <p className="lora-empty err-text">{notice}</p>}
        </aside>
      )}
    </>
  );
}
