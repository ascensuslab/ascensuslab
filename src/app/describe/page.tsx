"use client";

// Describe — image → prompt, Grok-only (Phase A of the UX overhaul stripped
// the WaveSpeed multi-model catalog, 2026-08-02). One image + one instruction
// → one synchronous Grok result. Cards queue up and persist: hydrated from
// the describes table on mount, deduped by row id, live-updated via Realtime.
// "Use as prompt" hands a result to the studio.

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import CopyField from "@/components/CopyField";
import CardMedia from "@/components/CardMedia";
import { sendPromptToStudio } from "@/lib/handoff";
import { createClient } from "@/lib/supabase/client";

const DEFAULT_DESCRIBE_INSTRUCTION =
  "Describe this image as a detailed text-to-image prompt: subject, pose, clothing, setting, lighting, camera framing and overall style, as comma-separated tags followed by one flowing sentence.";

type CardState = "submitting" | "pending" | "done" | "error";

type DescribeCard = {
  id: string; // React key: the DB row id once known, else a local uuid
  dbId?: string; // describes.id
  status: CardState;
  model: string; // "grok" for everything new; legacy rows keep their name
  imageUrl: string;
  instruction: string;
  text?: string;
  error?: string;
  createdAt: number;
  ms?: number;
};

// A describes row (hydration / Realtime payload) → card shape.
type DescribeRow = {
  id: string;
  status: string;
  model: string | null;
  image_url: string;
  prompt: string | null;
  result_text: string | null;
  error: string | null;
  created_at: string;
  completed_at: string | null;
};

const ROW_COLUMNS =
  "id, status, model, image_url, prompt, result_text, error, created_at, completed_at";

function rowToCard(row: DescribeRow): DescribeCard {
  return {
    id: row.id,
    dbId: row.id,
    status:
      row.status === "completed" ? "done" : row.status === "failed" ? "error" : "pending",
    model: row.model ?? "grok",
    imageUrl: row.image_url,
    instruction: row.prompt ?? "",
    text: row.result_text ?? undefined,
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

// One describes row = exactly one card: the optimistic submit card and its DB
// counterpart (Realtime INSERT, hydration) can race in any order — collapse
// cards sharing a dbId; further-along status wins.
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
      error: adv.error ?? other.error,
      instruction: adv.instruction || other.instruction,
      ms: adv.ms ?? other.ms,
    };
  }
  return out;
}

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

function DescribePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [preview, setPreview] = useState(""); // what the user gave us
  const [prepared, setPrepared] = useState<Prepared | null>(null); // ≤1MP copy
  const [preparing, setPreparing] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [uploading, setUploading] = useState(false);
  const [instruction, setInstruction] = useState(DEFAULT_DESCRIBE_INSTRUCTION);
  const [cards, setCards] = useState<DescribeCard[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);

  // Arriving with ?image= from anywhere in the app.
  useEffect(() => {
    const img = searchParams.get("image");
    if (img && /^https:\/\//.test(img)) {
      setPreview(img);
      prepare(img);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hydrate the card list from the DB + live-update via Realtime.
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
          },
        )
        .subscribe();

      // Expires any legacy WaveSpeed-era pending rows (refund), then hydrate.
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
  }, []);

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

  function applyUrl(raw: string) {
    const url = raw.trim();
    if (!url) return;
    setUrlInput("");
    setPreview(url);
    prepare(url);
  }

  // One synchronous Grok call: optimistic card → done (or error) on response.
  // The Realtime INSERT for the same row collapses via dedupeCards.
  async function run() {
    if (!prepared || busy) return;
    setBusy(true);
    const card: DescribeCard = {
      id: crypto.randomUUID(),
      status: "submitting",
      model: "grok",
      imageUrl: prepared.url,
      instruction: instruction.trim(),
      createdAt: Date.now(),
    };
    setCards((prev) => [card, ...prev]);
    try {
      const res = await fetch("/api/describe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: prepared.url, prompt: instruction }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setCards((prev) =>
        dedupeCards(
          prev.map((c) =>
            c.id === card.id
              ? {
                  ...c,
                  dbId: data.describeId ?? undefined,
                  status: "done",
                  text: data.text,
                  ms: Date.now() - card.createdAt,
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
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap">
      <div className="lab-head">
        <h2 className="txn-title">Describe — image to prompt</h2>
        <p className="packs-hint">
          Grok vision, free. Inputs are downscaled to ≤1MP; describes queue up
          and persist — reloads keep them.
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
                      if (u) applyUrl(u);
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
                      if (e.key === "Enter") applyUrl(urlInput);
                    }}
                  />
                  <button type="button" className="add-lora" disabled={!urlInput.trim()} onClick={() => applyUrl(urlInput)}>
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

          <button
            className="generate"
            onClick={run}
            disabled={!prepared || preparing || uploading || busy}
          >
            {preparing
              ? "Scaling image…"
              : !prepared
                ? "Add an image first"
                : busy
                  ? "Describing…"
                  : "Describe"}
          </button>
        </div>

        <div className="lab-results">
          {cards.length === 0 ? (
            <div className="placeholder">
              Drop an image, hit Describe — cards queue up here and survive
              reloads.
            </div>
          ) : (
            cards.map((c) => (
              <div key={c.id} className={`dcard dcard--${c.status}`}>
                <div className="dcard-img">
                  <CardMedia url={c.imageUrl} linkOut />
                </div>
                <div className="dcard-body">
                  <div className="dcard-meta">
                    <b>{c.model}</b>
                    <span className={`dcard-status dcard-status--${c.status}`}>
                      {c.status === "submitting" ? "describing…" : c.status}
                    </span>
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
