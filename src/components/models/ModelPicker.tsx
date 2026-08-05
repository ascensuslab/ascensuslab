"use client";

// THE add-to-model popover (design drop 9): one primitive, four launch points
// (Library tile/selection, History tile, Studio lightbox, inside a model).
// Anatomy: payload header · search · model rows (cover, name, "n already in",
// count, ⏎) · always-present "+ New model" inline create · semantics footer.
// Self-contained: loads models + membership on mount, adds via the API, fires
// the ok-toast with Undo, then reports back through onAdded.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chip } from "@/components/ui/chips";
import { toast } from "@/components/ui/feedback";
import { createClient } from "@/lib/supabase/client";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { refKeyOfGeneration, refKeyOfImport } from "@/lib/models";

export type PickerPayload = {
  /** e.g. "Add 7 items to" / "Add this generation to" */
  header: string;
  importItemIds?: string[];
  generations?: { generationId: string; mediaIdx: number }[];
  /** semantics footer line, launch-point specific */
  foot: string;
};

type PickModel = { id: string; name: string; count: number; cover: string | null; already: number };

export default function ModelPicker({
  payload,
  style,
  onClose,
  onAdded,
}: {
  payload: PickerPayload;
  style?: React.CSSProperties;
  onClose: () => void;
  onAdded?: (r: { modelId: string; modelName: string; added: number }) => void;
}) {
  const [models, setModels] = useState<PickModel[] | null>(null);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const refKeys = useMemo(() => {
    const keys = (payload.importItemIds ?? []).map(refKeyOfImport);
    for (const g of payload.generations ?? []) keys.push(refKeyOfGeneration(g.generationId, g.mediaIdx));
    return keys;
  }, [payload]);

  useEffect(() => {
    let on = true;
    (async () => {
      const supabase = createClient();
      const { data: rows } = await supabase
        .from("models")
        .select("id, name, updated_at")
        .order("updated_at", { ascending: false });
      const list = rows ?? [];
      const ids = list.map((m) => m.id);
      const counts = new Map<string, number>();
      const covers = new Map<string, string>();
      const already = new Map<string, number>();
      if (ids.length) {
        const { data: items } = await supabase
          .from("model_items")
          .select("model_id, media_type, media_url, poster_url, created_at")
          .in("model_id", ids)
          .order("created_at", { ascending: false })
          .limit(1000);
        for (const it of items ?? []) {
          counts.set(it.model_id, (counts.get(it.model_id) ?? 0) + 1);
          if (!covers.has(it.model_id)) {
            const c = it.media_type === "video" ? (it.poster_url ?? null) : it.media_url;
            if (c) covers.set(it.model_id, c);
          }
        }
        if (refKeys.length) {
          const { data: mine } = await supabase
            .from("model_items")
            .select("model_id, ref_key")
            .in("ref_key", refKeys.slice(0, 500));
          for (const r of mine ?? []) already.set(r.model_id, (already.get(r.model_id) ?? 0) + 1);
        }
      }
      if (!on) return;
      setModels(
        list.map((m) => ({
          id: m.id,
          name: m.name,
          count: counts.get(m.id) ?? 0,
          cover: covers.get(m.id) ?? null,
          already: already.get(m.id) ?? 0,
        })),
      );
    })();
    return () => {
      on = false;
    };
  }, [refKeys]);

  // Click-away + focus the search on mount.
  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", away);
    queueMicrotask(() => searchRef.current?.focus());
    return () => document.removeEventListener("mousedown", away);
  }, [onClose]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const all = models ?? [];
    return needle ? all.filter((m) => m.name.toLowerCase().includes(needle)) : all;
  }, [models, q]);

  const addTo = useCallback(
    async (modelId: string, modelName: string) => {
      if (busy) return;
      setBusy(true);
      try {
        const res = await fetch("/api/models/items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            modelId,
            importItemIds: payload.importItemIds,
            generations: payload.generations,
          }),
        });
        const body = (await res.json()) as {
          added?: number;
          skipped?: number;
          itemIds?: string[];
          error?: string;
        };
        if (!res.ok) throw new Error(body.error ?? `add failed (${res.status})`);
        const added = body.added ?? 0;
        const skipped = body.skipped ?? 0;
        const itemIds = body.itemIds ?? [];
        toast({
          kind: "ok",
          title:
            added > 0
              ? `Added ${added} item${added === 1 ? "" : "s"} to ${modelName}`
              : `Already in ${modelName}`,
          detail:
            added > 0
              ? skipped > 0
                ? `${skipped} already in — references only, nothing moved`
                : "references only — nothing moved"
              : "every item of this selection was in it",
          action:
            added > 0
              ? {
                  label: "Undo",
                  run: () => {
                    void fetch("/api/models/items", {
                      method: "DELETE",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ modelId, itemIds }),
                    });
                  },
                }
              : undefined,
        });
        onAdded?.({ modelId, modelName, added });
        onClose();
      } catch (e) {
        toast({ kind: "err", title: "Add to model failed", detail: e instanceof Error ? e.message : String(e) });
      } finally {
        setBusy(false);
      }
    },
    [busy, payload, onAdded, onClose],
  );

  const createAndAdd = useCallback(async () => {
    const name = newName.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const body = (await res.json()) as { model?: { id: string; name: string }; error?: string };
      if (!res.ok || !body.model) throw new Error(body.error ?? "create failed");
      setBusy(false);
      await addTo(body.model.id, body.model.name);
    } catch (e) {
      setBusy(false);
      toast({ kind: "err", title: "New model failed", detail: e instanceof Error ? e.message : String(e) });
    }
  }, [newName, busy, addTo]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(filtered.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter" && (e.target as HTMLElement).tagName !== "BUTTON") {
      const inNew = (e.target as HTMLElement).closest(".rs-mnew");
      if (inNew) {
        e.preventDefault();
        void createAndAdd();
      } else if (filtered[active]) {
        e.preventDefault();
        void addTo(filtered[active].id, filtered[active].name);
      }
    }
  };

  const total = refKeys.length;
  return (
    <div className="rs-mpick" style={style} ref={rootRef} onKeyDown={onKey} data-testid="mpick">
      <div className="ph">
        <h5>{payload.header}</h5>
        <span className="ln" />
        <span className="k">↑↓ ⏎ esc</span>
      </div>
      <div className="msearch">
        <input
          ref={searchRef}
          placeholder="Search models"
          spellCheck={false}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
        />
      </div>
      <div className="rs-mprows">
        {models === null && <div className="rs-mprow"><span className="nm" style={{ color: "var(--rs-text-faint)" }}>loading…</span></div>}
        {models !== null && filtered.length === 0 && (
          <div className="rs-mprow">
            <span className="nm" style={{ color: "var(--rs-text-faint)" }}>
              {models.length === 0 ? "no models yet — create one below" : "no match"}
            </span>
          </div>
        )}
        {filtered.map((m, i) => (
          <button
            key={m.id}
            type="button"
            className={`rs-mprow ${i === active ? "on" : ""}`}
            onMouseEnter={() => setActive(i)}
            onClick={() => addTo(m.id, m.name)}
            disabled={busy}
          >
            <span className="rs-cover c22">
              {m.cover && (
                <img src={thumbUrl(m.cover, 64)} alt="" onError={thumbFallback} />
              )}
            </span>
            <span className="nm">{m.name}</span>
            {m.already > 0 && (
              <span className="has">
                {total === 1 ? "already in" : `${m.already} already in`}
              </span>
            )}
            <span className="n">{m.count}</span>
            <span className="ent">⏎</span>
          </button>
        ))}
      </div>
      <div className="rs-mnew">
        <span className="pl">+</span>
        <input
          placeholder="New model — type a name"
          spellCheck={false}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <Chip outline disabled={!newName.trim() || busy} onClick={() => createAndAdd()}>
          Create
        </Chip>
      </div>
      <div className="foot">{payload.foot}</div>
    </div>
  );
}
