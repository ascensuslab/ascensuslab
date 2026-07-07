"use client";

// Describe — image → prompt with the full WaveSpeed/OpenRouter vision catalog:
// live prices, price/search filters, side-by-side model comparison. Inputs are
// downscaled server-side to ≤1MP once per image (vision tokens scale with
// resolution), and every model run reuses the scaled copy. "Use as prompt"
// hands a result to the studio; studio images jump here via ?image=.

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import StudioHeader from "@/components/StudioHeader";
import { DEFAULT_DESCRIBE_INSTRUCTION } from "@/lib/describe-models";
import { sendPromptToStudio } from "@/lib/handoff";
import { createClient } from "@/lib/supabase/client";

type CatalogModel = {
  id: string;
  label: string;
  provider: string;
  priceIn: number;
  priceOut: number;
  ctx: number | null;
  featured: boolean;
  credits: number; // per-call charge, priced server-side
};

type RunState = {
  status: "running" | "done" | "error";
  describeId?: string; // describes.id — how Realtime/reconcile updates find this card
  text?: string;
  ms?: number;
  error?: string;
};

// A describes row → card update (shared by Realtime pushes and the fallback refetch).
type DescribeRow = {
  id: string;
  status: string;
  result_text: string | null;
  error: string | null;
  created_at: string;
  completed_at: string | null;
};

function rowToRun(row: DescribeRow): RunState | null {
  if (row.status === "completed") {
    return {
      status: "done",
      describeId: row.id,
      text: row.result_text ?? "",
      ms:
        row.completed_at && row.created_at
          ? new Date(row.completed_at).getTime() - new Date(row.created_at).getTime()
          : undefined,
    };
  }
  if (row.status === "failed") {
    return { status: "error", describeId: row.id, error: row.error ?? "failed" };
  }
  return null; // still pending
}

type Prepared = {
  url: string;
  width: number;
  height: number;
  scaled: boolean;
  originalWidth?: number;
  originalHeight?: number;
};

const fmtPrice = (n: number) =>
  n === 0 ? "free" : n < 0.01 ? `$${n.toFixed(3)}` : n < 1 ? `$${n.toFixed(2)}` : `$${n.toFixed(1)}`;

function DescribePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [models, setModels] = useState<CatalogModel[]>([]);
  const [catalogSrc, setCatalogSrc] = useState("");
  const [preview, setPreview] = useState(""); // what the user gave us
  const [prepared, setPrepared] = useState<Prepared | null>(null); // ≤1MP copy
  const [preparing, setPreparing] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [uploading, setUploading] = useState(false);
  const [instruction, setInstruction] = useState(DEFAULT_DESCRIBE_INSTRUCTION);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [runs, setRuns] = useState<Record<string, RunState>>({});
  const runsRef = useRef(runs);
  runsRef.current = runs;
  const [dragging, setDragging] = useState(false);
  // filters
  const [search, setSearch] = useState("");
  const [maxIn, setMaxIn] = useState("");
  const [maxOut, setMaxOut] = useState("");
  const [sortBy, setSortBy] = useState<"featured" | "priceIn" | "priceOut" | "name">("featured");

  const busy = Object.values(runs).some((r) => r.status === "running");

  useEffect(() => {
    fetch("/api/describe/models")
      .then((r) => r.json())
      .then((d) => {
        setModels(d.models ?? []);
        setCatalogSrc(d.source ?? "");
        setSelected(new Set((d.models ?? []).filter((m: CatalogModel) => m.featured).slice(0, 4).map((m: CatalogModel) => m.id)));
      })
      .catch(() => setCatalogSrc("error"));
  }, []);

  // Arriving from a studio image ("→ describe" on a card / i2i source).
  useEffect(() => {
    const img = searchParams.get("image");
    if (img && /^https:\/\//.test(img)) {
      setPreview(img);
      prepare(img);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mi = maxIn.trim() === "" ? Infinity : Number(maxIn);
    const mo = maxOut.trim() === "" ? Infinity : Number(maxOut);
    const list = models.filter(
      (m) =>
        (q === "" || m.id.toLowerCase().includes(q) || m.label.toLowerCase().includes(q) || m.provider.toLowerCase().includes(q)) &&
        m.priceIn <= mi &&
        m.priceOut <= mo,
    );
    const by: Record<typeof sortBy, (a: CatalogModel, b: CatalogModel) => number> = {
      featured: (a, b) => Number(b.featured) - Number(a.featured) || a.id.localeCompare(b.id),
      priceIn: (a, b) => a.priceIn - b.priceIn,
      priceOut: (a, b) => a.priceOut - b.priceOut,
      name: (a, b) => a.label.localeCompare(b.label),
    };
    return [...list].sort(by[sortBy]);
  }, [models, search, maxIn, maxOut, sortBy]);

  async function prepare(url: string) {
    setPreparing(true);
    setPrepared(null);
    try {
      const res = await fetch("/api/describe/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: url }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "prepare failed");
      setPrepared(data);
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
      setPreview("");
    } finally {
      setPreparing(false);
    }
  }

  async function stageFile(file: File) {
    if (!file.type.startsWith("image/")) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("image", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "upload failed");
      setPreview(data.url);
      await prepare(data.url);
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
    }
  }

  function useUrl(raw: string) {
    const url = raw.trim();
    if (!url) return;
    setUrlInput("");
    setPreview(url);
    prepare(url);
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Terminal rows arriving from Realtime / the fallback → matching cards.
  function applyRows(rows: DescribeRow[]) {
    if (rows.length === 0) return;
    let anyFailed = false;
    setRuns((prev) => {
      let next = prev;
      for (const row of rows) {
        const update = rowToRun(row);
        if (!update) continue;
        const modelId = Object.keys(prev).find((k) => prev[k].describeId === row.id);
        if (!modelId || next[modelId].status !== "running") continue;
        if (update.status === "error") anyFailed = true;
        next = { ...next, [modelId]: update };
      }
      return next;
    });
    if (anyFailed) window.dispatchEvent(new Event("credits-changed")); // refunds landed
  }

  // Async submits: each call deducts, inserts a pending describes row, and
  // returns immediately — the webhook (prod) or reconcile (dev) completes the
  // row, and Realtime fills the card. Tab-close loses nothing.
  async function run() {
    if (!prepared || selected.size === 0 || busy) return;
    const targets = models.filter((m) => selected.has(m.id));
    setRuns(Object.fromEntries(targets.map((m) => [m.id, { status: "running" as const }])));
    await Promise.all(
      targets.map(async (m) => {
        try {
          const res = await fetch("/api/describe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ imageUrl: prepared.url, model: m.id, prompt: instruction }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
          setRuns((prev) => ({
            ...prev,
            [m.id]: { status: "running", describeId: data.describeId },
          }));
        } catch (e) {
          setRuns((prev) => ({
            ...prev,
            [m.id]: { status: "error", error: e instanceof Error ? e.message : String(e) },
          }));
        }
      }),
    );
    // deductions happened server-side — refresh the header balance
    window.dispatchEvent(new Event("credits-changed"));
  }

  // Realtime: describes rows flipping to terminal fill their cards.
  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user || cancelled) return;
      channel = supabase
        .channel(`describes-live-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "describes", filter: `user_id=eq.${user.id}` },
          (payload) => applyRows([payload.new as DescribeRow]),
        )
        .subscribe();
    });
    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fallback while cards are running: nudge reconcile (the only resolver in
  // local dev) and refetch the pending rows directly in case Realtime dropped.
  useEffect(() => {
    const t = setInterval(async () => {
      const pendingIds = Object.values(runsRef.current)
        .filter((r) => r.status === "running" && r.describeId)
        .map((r) => r.describeId!);
      if (pendingIds.length === 0) return;
      await fetch("/api/reconcile", { method: "POST" }).catch(() => {});
      const supabase = createClient();
      const { data } = await supabase
        .from("describes")
        .select("id, status, result_text, error, created_at, completed_at")
        .in("id", pendingIds);
      if (data) applyRows(data as DescribeRow[]);
    }, 6000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ranked = models.filter((m) => runs[m.id]);

  return (
    <div className="wrap">
      <StudioHeader />
      <div className="lab-head">
        <h2 className="txn-title">Describe — image to prompt</h2>
        <p className="packs-hint">
          {models.length} vision models, live prices ($/Mt in/out
          {catalogSrc === "static-fallback" ? " — catalog offline, showing fallback" : ""}).
          Inputs are downscaled to ≤1MP before hitting the API. Send any result
          to the studio with “Use as prompt”.
        </p>
      </div>

      <div className="lab-layout">
        <div className="panel lab-panel">
          <div className="field">
            <label>Image</label>
            {preview ? (
              <div className="img-preview">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={preview} alt="source" />
                <div className="img-info">
                  <span>
                    {preparing
                      ? "scaling…"
                      : prepared?.scaled
                        ? `${prepared.originalWidth}×${prepared.originalHeight} → ${prepared.width}×${prepared.height} (≤1MP)`
                        : prepared
                          ? `${prepared.width}×${prepared.height} (already ≤1MP)`
                          : ""}
                  </span>
                </div>
                <button
                  type="button"
                  className="img-remove"
                  onClick={() => {
                    setPreview("");
                    setPrepared(null);
                  }}
                >
                  ×
                </button>
              </div>
            ) : (
              <>
                <label
                  className={`dropzone ${dragging ? "over" : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) stageFile(f);
                    else {
                      const u = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
                      if (u) useUrl(u);
                    }
                  }}
                >
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) stageFile(f);
                      e.target.value = "";
                    }}
                  />
                  <span>{uploading ? "Staging…" : "Drop an image, or click to choose"}</span>
                </label>
                <div className="url-row">
                  <input
                    type="text"
                    placeholder="or paste an image URL"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") useUrl(urlInput);
                    }}
                  />
                  <button type="button" className="add-lora" disabled={!urlInput.trim()} onClick={() => useUrl(urlInput)}>
                    Use
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="field">
            <label htmlFor="instruction">Instruction</label>
            <textarea id="instruction" rows={4} value={instruction} onChange={(e) => setInstruction(e.target.value)} />
          </div>

          <div className="field">
            <label>
              Models{" "}
              <span className="dims-readout">
                {selected.size} picked · {shown.length}/{models.length} shown
              </span>
            </label>
            <div className="model-filters">
              <input
                type="text"
                placeholder="search id / provider"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <input
                type="number"
                min={0}
                step={0.1}
                placeholder="max $ in"
                title="max input price, $/Mt"
                value={maxIn}
                onChange={(e) => setMaxIn(e.target.value)}
              />
              <input
                type="number"
                min={0}
                step={0.5}
                placeholder="max $ out"
                title="max output price, $/Mt"
                value={maxOut}
                onChange={(e) => setMaxOut(e.target.value)}
              />
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
                <option value="featured">featured first</option>
                <option value="priceIn">cheapest input</option>
                <option value="priceOut">cheapest output</option>
                <option value="name">name</option>
              </select>
            </div>
            <div className="model-list model-list--tall">
              {shown.map((m) => (
                <label key={m.id} className={`model-row ${selected.has(m.id) ? "on" : ""}`} title={m.id}>
                  <input type="checkbox" checked={selected.has(m.id)} onChange={() => toggle(m.id)} />
                  <span className="model-label">
                    {m.featured ? "★ " : ""}
                    {m.label}
                  </span>
                  <span className="model-provider">{m.provider}</span>
                  <span className="model-price">
                    {fmtPrice(m.priceIn)} / {fmtPrice(m.priceOut)}
                  </span>
                  <span className="model-credits">{m.credits} cr</span>
                </label>
              ))}
              {shown.length === 0 && <p className="lora-empty">No models match the filters.</p>}
            </div>
            <div className="model-bulk">
              <button type="button" className="add-lora" onClick={() => setSelected(new Set(shown.map((m) => m.id)))}>
                Select shown
              </button>
              <button type="button" className="add-lora" onClick={() => setSelected(new Set())}>
                Clear
              </button>
            </div>
          </div>

          <button
            className="generate"
            onClick={run}
            disabled={!prepared || preparing || selected.size === 0 || busy || uploading}
          >
            {busy
              ? "Running…"
              : preparing
                ? "Scaling image…"
                : !prepared
                  ? "Add an image first"
                  : `Describe with ${selected.size} model${selected.size === 1 ? "" : "s"} · ${models
                      .filter((m) => selected.has(m.id))
                      .reduce((s, m) => s + m.credits, 0)} cr`}
          </button>
        </div>

        <div className="lab-results">
          {ranked.length === 0 ? (
            <div className="placeholder">
              Pick models, drop an image, hit Describe — outputs land here side by side.
            </div>
          ) : (
            ranked.map((m) => {
              const r = runs[m.id];
              return (
                <div key={m.id} className={`desc-card desc--${r.status}`}>
                  <div className="desc-head">
                    <b>{m.label}</b>
                    <span className="model-price">
                      {fmtPrice(m.priceIn)} / {fmtPrice(m.priceOut)} per Mt
                    </span>
                    <span className="model-credits">{m.credits} cr</span>
                    {r.ms != null && <span className="desc-ms">{(r.ms / 1000).toFixed(1)}s</span>}
                    {r.status === "done" && r.text && (
                      <span className="desc-actions">
                        <button
                          type="button"
                          className="add-lora add-lora--accent"
                          onClick={() => {
                            sendPromptToStudio(r.text!);
                            router.push("/");
                          }}
                        >
                          Use as prompt →
                        </button>
                        <button type="button" className="add-lora" onClick={() => navigator.clipboard.writeText(r.text!)}>
                          Copy
                        </button>
                      </span>
                    )}
                  </div>
                  {r.status === "running" && (
                    <div className="desc-body muted">
                      <span className="spinner" style={{ display: "inline-block" }} />
                    </div>
                  )}
                  {r.status === "error" && <div className="desc-body err-text">{r.error}</div>}
                  {r.status === "done" && <div className="desc-body">{r.text}</div>}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export default function DescribePageWrapper() {
  return (
    <Suspense>
      <DescribePage />
    </Suspense>
  );
}
