"use client";
// The wide source drawer (drop-11 .mpan — SOURCE picking only, the pose mode
// is gone with the composer). Scope chips: Upload · Studio · Library · Models
// · History. Client-side RLS reads; single-select; Esc and outside-mousedown
// close. Upload goes presigned direct-to-R2 (uploadClient) and returns an R2
// URL. The whole panel is a dropzone: image files upload, dragged app tiles
// (text/uri-list) are picked directly.
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Chip } from "@/components/ui/chips";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { uploadFile } from "@/lib/uploadClient";

export type PickedSource = { url: string; name: string; provenance: string };

type Scope = "Upload" | "Studio" | "Library" | "Models" | "History";
type Item = { id: string; url: string; label: string; provenance: string };

export default function MediaPanel({ onPick, onClose }: {
  onPick: (src: PickedSource) => void;
  onClose: () => void;
}) {
  const [scope, setScope] = useState<Scope>("Studio");
  const [items, setItems] = useState<Item[] | null>(null);
  const [q, setQ] = useState("");
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);

  const load = useCallback(async (sc: Scope) => {
    await Promise.resolve(); // effect-safe: never set state synchronously
    setItems(null);
    setErr(null);
    if (sc === "Upload") { setItems([]); return; }
    const db = createClient();
    try {
      if (sc === "Studio" || sc === "History") {
        const { data } = await db
          .from("generations")
          .select("id, prompt, image_urls, mode")
          .eq("status", "completed")
          .order("created_at", { ascending: false })
          .limit(sc === "Studio" ? 60 : 240);
        setItems((data ?? [])
          .filter((g) => !g.mode?.startsWith("video"))
          .flatMap((g) => (g.image_urls ?? [])
            .filter((u: string) => u?.startsWith("http") && !/\.(mp4|webm)/i.test(u))
            .slice(0, 1)
            .map((u: string) => ({
              id: `${g.id}`, url: u,
              label: (g.prompt ?? "").replace(/\[[^\]]*\]/g, "").trim().slice(0, 40) || "untitled",
              provenance: sc === "Studio" ? "Studio" : "History",
            }))));
      } else if (sc === "Library") {
        const { data } = await db
          .from("import_items")
          .select("id, r2_url, media_type, status, caption")
          .eq("status", "done")
          .eq("media_type", "image")
          .order("posted_at", { ascending: false, nullsFirst: false })
          .limit(240);
        setItems((data ?? []).filter((i) => i.r2_url).map((i) => ({
          id: i.id, url: i.r2_url as string,
          label: (i.caption ?? "").slice(0, 40) || "imported",
          provenance: "Library",
        })));
      } else {
        const { data } = await db
          .from("model_items")
          .select("ref_key, media_type, media_url, model_id")
          .eq("media_type", "image")
          .order("created_at", { ascending: false })
          .limit(240);
        setItems((data ?? []).filter((i) => i.media_url).map((i, n) => ({
          id: `${i.model_id}-${n}`, url: i.media_url as string,
          label: "model media", provenance: "Models",
        })));
      }
    } catch (e) {
      setItems([]);
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => { queueMicrotask(() => void load(scope)); }, [scope, load]);

  const upload = async (file: File) => {
    setUploading(true);
    setErr(null);
    try {
      const url = await uploadFile(file);
      onPick({ url, name: file.name.replace(/\.[a-z0-9]+$/i, ""), provenance: "Upload" });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
    }
  };

  // Drop anywhere on the panel, whatever scope is showing: an image FILE
  // uploads (presigned direct-to-R2), an app tile's text/uri-list URL is
  // picked as-is — tiles are draggable everywhere, so both arrive here.
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (uploading) return;
    const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith("image/"));
    if (file) { void upload(file); return; }
    const url = e.dataTransfer.getData("text/uri-list").split("\n")[0]?.trim();
    if (url?.startsWith("http")) {
      const stem = decodeURIComponent((url.split("/").pop() ?? "").split("?")[0]).replace(/\.[a-z0-9]+$/i, "");
      onPick({ url, name: stem || "dropped image", provenance: "Dropped" });
    }
  };

  const filtered = (items ?? []).filter(
    (i) => !q || i.label.toLowerCase().includes(q.toLowerCase()),
  );

  return (
    <div
      className={`rs-mpan ${dragOver ? "over" : ""}`}
      ref={panelRef}
      style={{ left: 16, top: 12 }}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={(e) => {
        if (!panelRef.current?.contains(e.relatedTarget as Node)) setDragOver(false);
      }}
      onDrop={onDrop}
    >
      <div className="ph">
        <h5>Choose a source</h5>
        <span className="ln" />
        <span className="k">esc closes</span>
      </div>
      <div className="bar">
        {(["Upload", "Studio", "Library", "Models", "History"] as Scope[]).map((sc) => (
          <Chip key={sc} on={scope === sc} onClick={() => setScope(sc)}>{sc}</Chip>
        ))}
        <span className="gsp" />
        {scope !== "Upload" && (
          <input placeholder="Filter" value={q} onChange={(e) => setQ(e.target.value)} />
        )}
      </div>
      <div className="rs-mpanbody">
        {scope === "Upload" ? (
          <div className="rs-mpup">
            <input
              ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp"
              style={{ display: "none" }}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }}
            />
            <div
              className={`rs-srcdrop ${dragOver ? "over" : ""}`}
              style={{ width: "80%" }}
              onClick={() => !uploading && fileRef.current?.click()}
            >
              {uploading ? "Uploading…" : "Drop an image here — or click to choose a file"}
            </div>
            <p>JPG, PNG or WEBP. One photo becomes the whole carousel.</p>
          </div>
        ) : items === null ? (
          <div className="rs-mpempty">loading…</div>
        ) : filtered.length === 0 ? (
          <div className="rs-mpempty">nothing here{q ? " for that filter" : ""}</div>
        ) : (
          <div className="rs-pgrid2">
            {filtered.map((i) => (
              <button
                key={i.id} type="button" className="rs-pz2" title={i.label}
                onClick={() => onPick({ url: i.url, name: i.label, provenance: i.provenance })}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(i.url, 200)} alt="" loading="lazy" onError={thumbFallback} />
                <span className="nm">{i.label}</span>
              </button>
            ))}
          </div>
        )}
        {err && <div className="rs-hint bad" style={{ margin: "8px 0" }}>{err}</div>}
      </div>
      <div className="rs-mpanfoot">
        <span className="s">The face, outfit and background of this photo are what every slide preserves.</span>
        <span className="sp" />
        <button type="button" className="rs-btn ghost sm" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}
