"use client";

// Describe — image → prompt with the full WaveSpeed/OpenRouter vision catalog:
// live prices, price/search filters, and a QUEUE of persistent horizontal
// describe cards (Phase H). Cards mirror the studio's job list: hydrated from
// the describes table on mount, deduped by row id, live-updated via Realtime
// with a slow reconcile fallback — reloads lose nothing, submits stack up.
// "Use as prompt" hands a result to the studio; studio images jump here via
// ?image=.

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import StudioHeader from "@/components/StudioHeader";
import CopyField from "@/components/CopyField";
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

type CardState = "submitting" | "pending" | "done" | "error";

type DescribeCard = {
  id: string; // React key: the DB row id once known, else a local uuid
  dbId?: string; // describes.id
  status: CardState;
  model: string;
  imageUrl: string;
  instruction: string;
  text?: string;
  credits?: number;
  error?: string;
  createdAt: number;
  ms?: number;
};

// A describes row (hydration / Realtime payload) → card shape.
type DescribeRow = {
  id: string;
  status: string;
  image_url: string;
  model: string;
  prompt: string | null;
  result_text: string | null;
  credits_charged: number | null;
  error: string | null;
  created_at: string;
  completed_at: string | null;
};

const ROW_COLUMNS =
  "id, status, image_url, model, prompt, result_text, credits_charged, error, created_at, completed_at";

function rowToCard(row: DescribeRow): DescribeCard {
  return {
    id: row.id,
    dbId: row.id,
    status:
      row.status === "completed" ? "done" : row.status === "failed" ? "error" : "pending",
    model: row.model,
    imageUrl: row.image_url,
    instruction: row.prompt ?? "",
    text: row.result_text ?? undefined,
    credits: row.credits_charged ?? undefined,
    error: row.error ?? undefined,
    createdAt: new Date(row.created_at).getTime(),
    ms:
      row.completed_at && row.created_at
        ? new Date(row.completed_at).getTime() - new Date(row.created_at).getTime()
        : undefined,
  };
}

const STATUS_RANK: Record<CardState, number> = {
  submitting: 0,
  pending: 1,
  done: 2,
  error: 2,
};

// INVARIANT (same as the studio's ghost-card fix): one describes row = exactly
// one card. The optimistic submit card and its DB counterpart (Realtime
// INSERT, hydration, fallback refetch) can race in any order — collapse cards
// sharing a dbId: further-along status wins, missing fields fill in, and the
// first-rendered card keeps its React key.
function dedupeCards(list: DescribeCard[]): DescribeCard[] {
  const byDb = new Map<string, number>();
  const out: DescribeCard[] = [];
  for (const c of list) {
    const at = c.dbId ? byDb.get(c.dbId) : undefined;
    if (at === undefined) {
      if (c.dbId) byDb.set(c.dbId, out.length);
      out.push(c);
      continue;
    }
    const cur = out[at];
    const adv = STATUS_RANK[c.status] >= STATUS_RANK[cur.status] ? c : cur;
    const other = adv === c ? cur : c;
    out[at] = {
      ...other,
      ...adv,
      id: cur.id,
      text: adv.text ?? other.text,
      credits: adv.credits ?? other.credits,
      error: adv.error ?? other.error,
      instruction: adv.instruction || other.instruction,
      ms: adv.ms ?? other.ms,
    };
  }
  return out;
}

// Merge DB rows into the card list: update matches by dbId in place, prepend
// rows we've never seen, then collapse duplicates.
function mergeRows(prev: DescribeCard[], rows: DescribeRow[]): DescribeCard[] {
  let next = prev;
  const fresh: DescribeCard[] = [];
  for (const row of rows) {
    const incoming = rowToCard(row);
    const at = next.findIndex((c) => c.dbId === row.id);
    if (at >= 0) {
      next = next.slice();
      next[at] = { ...next[at], ...incoming, id: next[at].id };
    } else {
      fresh.push(incoming);
    }
  }
  fresh.sort((a, b) => b.createdAt - a.createdAt);
  return dedupeCards(fresh.length ? [...fresh, ...next] : next);
}

type Prepared = {
  url: string;
  width: number;
  height: number;
  scaled: boolean;
  originalWidth?: number;
  originalHeight?: number;
};

const HYDRATE_LIMIT = 30;
const FALLBACK_MS = 6000;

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
  const [cards, setCards] = useState<DescribeCard[]>([]);
  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  const [dragging, setDragging] = useState(false);
  // filters
  const [search, setSearch] = useState("");
  const [maxIn, setMaxIn] = useState("");
  const [maxOut, setMaxOut] = useState("");
  const [sortBy, setSortBy] = useState<"featured" | "priceIn" | "priceOut" | "name">("featured");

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

  // Hydrate the card list from the DB + live-update via Realtime — reloads
  // keep every describe, and still-pending ones fill in as rows go terminal.
  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || cancelled) return;

      channel = supabase
        .channel(`describes-live-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "describes", filter: `user_id=eq.${user.id}` },
          (payload) => {
            const row = payload.new as DescribeRow;
            if (!row?.id) return;
            setCards((prev) => mergeRows(prev, [row]));
            if (row.status === "failed") window.dispatchEvent(new Event("credits-changed"));
          },
        )
        .subscribe();

      await fetch("/api/reconcile", { method: "POST" }).catch(() => {});
      const { data: rows } = await supabase
        .from("describes")
        .select(ROW_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(HYDRATE_LIMIT);
      if (!cancelled && rows) setCards((prev) => mergeRows(prev, rows as DescribeRow[]));
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Slow fallback while anything is pending — the only resolver in local dev
  // (no reachable webhook) and the safety net for dropped Realtime.
  useEffect(() => {
    const t = setInterval(async () => {
      const active = cardsRef.current.some(
        (c) => c.status === "submitting" || c.status === "pending",
      );
      if (!active) return;
      await fetch("/api/reconcile", { method: "POST" }).catch(() => {});
      const supabase = createClient();
      const { data: rows } = await supabase
        .from("describes")
        .select(ROW_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(HYDRATE_LIMIT);
      if (rows) setCards((prev) => mergeRows(prev, rows as DescribeRow[]));
    }, FALLBACK_MS);
    return () => clearInterval(t);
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

  // Queue describes: prepend optimistic cards (never wiping the list), then
  // stamp each with its DB identity as the submit responses land. Realtime
  // INSERTs regularly beat the response — dedupeCards collapses the pair.
  async function run() {
    if (!prepared || selected.size === 0) return;
    const targets = models.filter((m) => selected.has(m.id));
    const batch = targets.map((m) => ({
      model: m,
      card: {
        id: crypto.randomUUID(),
        status: "submitting" as CardState,
        model: m.id,
        imageUrl: prepared.url,
        instruction: instruction.trim(),
        createdAt: Date.now(),
      },
    }));
    setCards((prev) => [...batch.map((b) => b.card), ...prev]);

    await Promise.all(
      batch.map(async ({ model: m, card }) => {
        try {
          const res = await fetch("/api/describe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ imageUrl: prepared.url, model: m.id, prompt: instruction }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
          setCards((prev) =>
            dedupeCards(
              prev.map((c) =>
                c.id === card.id
                  ? {
                      ...c,
                      dbId: data.describeId,
                      credits: data.creditsCharged,
                      status: c.status === "submitting" ? "pending" : c.status,
                    }
                  : c,
              ),
            ),
          );
        } catch (e) {
          setCards((prev) =>
            prev.map((c) =>
              c.id === card.id
                ? { ...c, status: "error", error: e instanceof Error ? e.message : String(e) }
                : c,
            ),
          );
        }
      }),
    );
    window.dispatchEvent(new Event("credits-changed"));
  }

  const modelLabel = (id: string) => models.find((m) => m.id === id)?.label ?? id;

  return (
    <div className="wrap">
      <StudioHeader />
      <div className="lab-head">
        <h2 className="txn-title">Describe — image to prompt</h2>
        <p className="packs-hint">
          {models.length} vision models, live prices ($/Mt in/out
          {catalogSrc === "static-fallback" ? " — catalog offline, showing fallback" : ""}).
          Inputs are downscaled to ≤1MP before hitting the API. Describes queue
          up and persist — reloads keep them.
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
            disabled={!prepared || preparing || selected.size === 0 || uploading}
          >
            {preparing
              ? "Scaling image…"
              : !prepared
                ? "Add an image first"
                : `Describe with ${selected.size} model${selected.size === 1 ? "" : "s"} · ${models
                    .filter((m) => selected.has(m.id))
                    .reduce((s, m) => s + m.credits, 0)} cr`}
          </button>
        </div>

        <div className="lab-results">
          {cards.length === 0 ? (
            <div className="placeholder">
              Pick models, drop an image, hit Describe — cards queue up here and
              survive reloads.
            </div>
          ) : (
            cards.map((c) => (
              <div key={c.id} className={`dcard dcard--${c.status}`}>
                <div className="dcard-img">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <a href={c.imageUrl} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.imageUrl} alt="" loading="lazy" />
                  </a>
                </div>
                <div className="dcard-body">
                  <div className="dcard-meta">
                    <b>{modelLabel(c.model)}</b>
                    <span className={`dcard-status dcard-status--${c.status}`}>
                      {c.status === "submitting" ? "submitting…" : c.status}
                    </span>
                    {c.credits != null && <span>{c.credits} cr</span>}
                    {c.ms != null && <span>{(c.ms / 1000).toFixed(1)}s</span>}
                    <span className="dcard-time">{new Date(c.createdAt).toLocaleTimeString()}</span>
                  </div>
                  {c.instruction && <CopyField label="Instruction" text={c.instruction} />}
                  {c.status === "done" && c.text && (
                    <CopyField
                      label="Description"
                      text={c.text}
                      onUse={() => {
                        sendPromptToStudio(c.text!);
                        router.push("/");
                      }}
                    />
                  )}
                  {c.status === "error" && <div className="dcard-error err-text">{c.error}</div>}
                  {(c.status === "pending" || c.status === "submitting") && (
                    <div className="dcard-loading">
                      <span className="spinner" />
                      <span className="muted">describing…</span>
                    </div>
                  )}
                </div>
              </div>
            ))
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
