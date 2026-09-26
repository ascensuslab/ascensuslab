"use client";

// Describe state (Addendum 07): the legacy /describe logic — hydrate 30,
// Realtime merge, optimistic submit, ≤1MP prepare — behind the redesigned
// split screen. Cards double as the session recents; one card is "active"
// and fills the output pane; the source stage shows what Describe will run on.

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/components/ui/feedback";
import { uploadFile } from "@/lib/uploadClient";
import { MODELS } from "@/lib/llm-models";

export const DEFAULT_DESCRIBE_INSTRUCTION =
  "Describe this image as a detailed text-to-image prompt: subject, pose, clothing, setting, lighting, camera framing and overall style, as comma-separated tags followed by one flowing sentence.";

// The designed preset chips (Stone redesign: "Character features", "Outfit", "Scene", "Pose",
// "Full caption") — canned instructions, the texts unchanged (History's describe rows and the
// recents find a preset by its text); "Character features" is the legacy default instruction.
export const DESCRIBE_PRESETS: { name: string; text: string }[] = [
  { name: "Character features", text: DEFAULT_DESCRIBE_INSTRUCTION },
  {
    name: "Outfit",
    text: "Describe only the clothing, styling and accessories in this image — garments, fabrics, colors, fit, hair and makeup — as comma-separated tags followed by one flowing sentence. Omit identity and background.",
  },
  {
    name: "Scene",
    text: "Describe the scene and lighting in this image — location, background elements, time of day, light direction and quality, color temperature and mood — as comma-separated tags followed by one flowing sentence. Omit the subject's identity.",
  },
  {
    name: "Pose",
    text: "Describe the subject's pose and the camera framing in this image — body position, gesture, gaze direction, camera angle, shot distance and lens feel — as comma-separated tags followed by one flowing sentence. Omit identity and clothing.",
  },
  {
    name: "Full caption",
    text: "Write one plain, factual sentence describing what is in this image.",
  },
];

export type CardState = "submitting" | "pending" | "done" | "error";

export type DescribeCard = {
  id: string; // React key: the DB row id once known, else a local uuid
  dbId?: string; // describes.id
  status: CardState;
  model: string;
  imageUrl: string;
  instruction: string;
  text?: string;
  error?: string;
  createdAt: number;
  ms?: number;
};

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
    model: row.model ?? MODELS.describe,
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

export type Prepared = {
  url: string;
  width: number;
  height: number;
  scaled: boolean;
  originalWidth?: number;
  originalHeight?: number;
};

const HYDRATE_LIMIT = 30;

export function useDescribe() {
  const searchParams = useSearchParams();
  const [preview, setPreview] = useState(""); // what the user gave us
  const [prepared, setPrepared] = useState<Prepared | null>(null); // ≤1MP copy
  const [preparing, setPreparing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [instruction, setInstruction] = useState(DEFAULT_DESCRIBE_INSTRUCTION);
  const [cards, setCards] = useState<DescribeCard[]>([]);
  const [busy, setBusy] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  // Arriving with ?image= from anywhere in the app.
  useEffect(() => {
    const img = searchParams.get("image");
    if (img && /^https:\/\//.test(img)) {
      queueMicrotask(() => {
        setPreview(img);
        void prepare(img);
      });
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

      const hydrate = async () => {
        const { data: rows } = await supabase
          .from("describes")
          .select(ROW_COLUMNS)
          .order("created_at", { ascending: false })
          .limit(HYDRATE_LIMIT);
        if (!cancelled && rows) setCards((prev) => mergeRows(prev, rows as DescribeRow[]));
      };
      // Hydrate first, reconcile after (2026-09-26): the reconcile expires any
      // legacy WaveSpeed-era pending rows (refund); the cards render from the
      // first select without waiting on it.
      const swept = fetch("/api/reconcile", { method: "POST" }).catch(() => {});
      await hydrate();
      await swept;
      if (cancelled) return;
      // Always re-select (2026-09-26): this read stands where the old single
      // select stood — after the sweep, by which time the Realtime channel has
      // usually joined, so a write landing before the join still shows. It runs after the first select resolved, so an older snapshot never
      // lands last (mergeRows overwrites a known card in place).
      await hydrate();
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
      toast({ kind: "err", title: "Couldn't stage image", detail: e instanceof Error ? e.message : String(e) });
      setPreview("");
    } finally {
      setPreparing(false);
    }
  }

  async function stageFile(file: File) {
    if (!file.type.startsWith("image/")) return;
    setUploading(true);
    try {
      const url = await uploadFile(file);
      setPreview(url);
      await prepare(url);
    } catch (e) {
      toast({ kind: "err", title: "Upload failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setUploading(false);
    }
  }

  function applyUrl(raw: string) {
    const url = raw.trim();
    if (!url) return;
    setPreview(url);
    void prepare(url);
  }

  function clearSource() {
    setPreview("");
    setPrepared(null);
  }

  // One synchronous vision call: optimistic card → done (or error) on response.
  // The Realtime INSERT for the same row collapses via dedupeCards.
  async function runDescribe(imageUrl?: string) {
    const url = imageUrl ?? prepared?.url;
    if (!url || busy) return;
    setBusy(true);
    const card: DescribeCard = {
      id: crypto.randomUUID(),
      status: "submitting",
      model: MODELS.describe,
      imageUrl: url,
      instruction: instruction.trim(),
      createdAt: Date.now(),
    };
    setCards((prev) => [card, ...prev]);
    setActiveId(card.id);
    try {
      const res = await fetch("/api/describe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: url, prompt: instruction }),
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

  // A recents click restores that describe: instruction + output + source.
  function selectCard(card: DescribeCard) {
    setActiveId(card.id);
    if (card.instruction) setInstruction(card.instruction);
    setPreview(card.imageUrl);
    // the stored image_url IS the prepared (≤1MP) copy — no re-prepare needed
    setPrepared({ url: card.imageUrl, width: 0, height: 0, scaled: false });
  }

  const activeCard = activeId ? (cards.find((c) => c.id === activeId) ?? null) : null;

  return {
    preview,
    prepared,
    preparing,
    uploading,
    instruction,
    setInstruction,
    cards,
    busy,
    activeCard,
    prepare,
    stageFile,
    applyUrl,
    clearSource,
    runDescribe,
    selectCard,
  };
}
