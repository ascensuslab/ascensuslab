"use client";

// Models (design drop 9): the MD rail destination. Overview = bundle cards
// (.rs-mc: 3 covers + count, composition bar, source faces); a focused model =
// two sticky buckets (Generated / Source material) of drop-8 tiles with
// provenance chips, the Library's tile-selection + selbar, a full-column
// dropzone for direct uploads, and the model panel (rename / stats / source
// accounts / two-step delete whose copy names what stays).

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import JSZip from "jszip";
import RailShell from "@/components/rail/RailShell";
import SpendChip from "@/components/costs/SpendChip";
import Button from "@/components/ui/Button";
import { Hint, Input, Label } from "@/components/ui/fields";
import { Chip } from "@/components/ui/chips";
import { ToastHost, toast } from "@/components/ui/feedback";
import { Group } from "@/components/studio/Inspector";
import { Popover, PopoverHeader, PopoverItem } from "@/components/ui/Popover";
import LazyVideo from "@/components/ui/LazyVideo";
import Pfp from "@/components/imports/Pfp";
import { createClient } from "@/lib/supabase/client";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { fmtGb, isSourceBucket, sourceRemoved, type ModelItemRow, type ModelRow } from "@/lib/models";
import type { Platform } from "@/lib/import-adapters";
import SourceGlyph, { GenGlyph, UpGlyph } from "@/components/models/SourceGlyph";
import ModelPicker, { type PickerPayload } from "@/components/models/ModelPicker";
import { useModelsData, type ModelAgg } from "@/components/models/useModelsData";
import {
  cancelUploads,
  clearFinished,
  enqueueUploads,
  subscribeUploads,
  uploadsServerSnapshot,
  uploadsSnapshot,
} from "@/components/models/uploadManager";

type TypeFilter = "all" | "generated" | "source" | "video";

function fmtAgo(iso: string | null): string {
  if (!iso) return "—";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.round(s / 86400)}d ago`;
  return `${Math.round(s / 86400 / 7)}w ago`;
}
const fmtDay = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—";

type SortKey = "updated" | "name" | "size";

export default function ModelsNext() {
  const { loaded, missing, models, items, aggs, liveAccOf, refresh } = useModelsData();
  const [focusId, setFocusId] = useState<string | null>(null);
  const [selCard, setSelCard] = useState<string | null>(null); // overview card focus
  const [sort, setSort] = useState<SortKey>("updated");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [cur, setCur] = useState<ModelItemRow | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [zipBusy, setZipBusy] = useState(false);
  const [renameVal, setRenameVal] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [chipOpen, setChipOpen] = useState(false);
  const [picker, setPicker] = useState<PickerPayload | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const dragDepth = useRef(0);
  const lastPickRef = useRef<string | null>(null);
  const newNameRef = useRef<HTMLInputElement>(null);

  // ?m= deep link — read once, write on change.
  useEffect(() => {
    queueMicrotask(() => {
      const m = new URLSearchParams(window.location.search).get("m");
      if (m) setFocusId(m);
    });
  }, []);
  useEffect(() => {
    const url = focusId ? `/models?m=${focusId}` : "/models";
    window.history.replaceState(null, "", url);
  }, [focusId]);

  const uploads = useSyncExternalStore(subscribeUploads, uploadsSnapshot, uploadsServerSnapshot);
  const focusAgg: ModelAgg | null = aggs.find((a) => a.model.id === focusId) ?? null;
  const focus: ModelRow | null = focusAgg?.model ?? null;
  const focusUploads = uploads.filter((u) => u.modelId === focusId);
  // A finished upload should surface its tile: refresh when the done-count moves.
  const doneUploads = uploads.filter((u) => u.status === "done").length;
  const prevDone = useRef(0);
  useEffect(() => {
    if (doneUploads !== prevDone.current) {
      prevDone.current = doneUploads;
      refresh();
    }
  }, [doneUploads, refresh]);

  useEffect(() => {
    // reset the per-model UI when the focused model changes (microtask keeps
    // the effect body setState-free per the compiler rule)
    queueMicrotask(() => {
      setRenameVal(focus?.name ?? "");
      setConfirmDelete(false);
      setCur(null);
      setSelected(new Set());
      lastPickRef.current = null;
      setTypeFilter("all");
    });
  }, [focusId, focus?.name]);

  const modelItems = items.filter((i) => i.model_id === focusId);
  const generatedItems = modelItems.filter((i) => i.source === "generated");
  const sourceItems = modelItems.filter((i) => isSourceBucket(i.source));
  const matchesType = (i: ModelItemRow) =>
    typeFilter === "all"
      ? true
      : typeFilter === "generated"
        ? i.source === "generated"
        : typeFilter === "source"
          ? isSourceBucket(i.source)
          : i.media_type === "video";
  const visGenerated = generatedItems.filter(matchesType);
  const visSource = sourceItems.filter(matchesType);
  const flatVisible = [...visGenerated, ...visSource];

  const removedMap = new Map<string, number>();
  for (const i of sourceItems) {
    if (sourceRemoved(i) && i.source_handle) {
      removedMap.set(i.source_handle, (removedMap.get(i.source_handle) ?? 0) + 1);
    }
  }
  const removedHandles = [...removedMap.entries()];

  // ── selection (drop-8 pattern: mode derived, refs mutated outside updaters) ──
  const selectMode = selected.size > 0;
  const selItems = modelItems.filter((i) => selected.has(i.id));
  const pick = (item: ModelItemRow, shift: boolean) => {
    const last = lastPickRef.current;
    lastPickRef.current = item.id;
    if (shift && last) {
      const a = flatVisible.findIndex((i) => i.id === last);
      const b = flatVisible.findIndex((i) => i.id === item.id);
      if (a !== -1 && b !== -1) {
        const range = flatVisible.slice(Math.min(a, b), Math.max(a, b) + 1).map((i) => i.id);
        setSelected((prev) => {
          const next = new Set(prev);
          for (const id of range) next.add(id);
          return next;
        });
        return;
      }
    }
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  };
  const exitSelect = useCallback(() => {
    setSelected(new Set());
    lastPickRef.current = null;
  }, []);

  function openPickerForSelection() {
    const importIds = selItems.filter((i) => i.import_item_id).map((i) => i.import_item_id!);
    const gens = selItems
      .filter((i) => i.generation_id)
      .map((i) => ({ generationId: i.generation_id!, mediaIdx: i.media_idx }));
    // Uploads + preserved imports can't re-reference (their source rows are the
    // membership itself / gone) — the picker adds what it can.
    if (!importIds.length && !gens.length) {
      toast({ title: "Nothing here can be re-bundled", detail: "uploads and preserved items belong to this model's storage" });
      return;
    }
    const n = importIds.length + gens.length;
    setPicker({
      header: `Add ${n === 1 ? "1 item" : `${n} items`} to`,
      importItemIds: importIds,
      generations: gens,
      foot: "Adding is a reference. Items keep living where they are — and can sit in more than one model.",
    });
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a" && focusId) {
        if (!flatVisible.length) return;
        e.preventDefault();
        setSelected(new Set(flatVisible.map((i) => i.id)));
      } else if (e.key === "Escape") {
        if (picker) setPicker(null);
        else if (selected.size) exitSelect();
        else if (cur) setCur(null);
        else if (focusId) setFocusId(null);
      } else if (e.key.toLowerCase() === "m" && selected.size && !picker) {
        e.preventDefault();
        openPickerForSelection();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── mutations ──
  async function createModel(name: string, open = true) {
    const clean = name.trim();
    if (!clean || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: clean }),
      });
      const body = (await res.json()) as { model?: ModelRow; error?: string };
      if (!res.ok || !body.model) throw new Error(body.error ?? "create failed");
      setNewName("");
      refresh();
      if (open) setFocusId(body.model.id);
      toast({ kind: "ok", title: `Created ${body.model.name}`, detail: "add media from the Library, History or the Studio" });
    } catch (e) {
      toast({ title: "Create failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function renameModel() {
    if (!focus || busy) return;
    const clean = renameVal.trim();
    if (!clean || clean === focus.name) return;
    setBusy(true);
    try {
      const res = await fetch("/api/models", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId: focus.id, name: clean }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "rename failed");
      refresh();
      toast({ kind: "ok", title: `Renamed to ${clean}`, detail: "references follow the model, not the name" });
    } catch (e) {
      toast({ title: "Rename failed", detail: e instanceof Error ? e.message : String(e) });
      setRenameVal(focus.name);
    } finally {
      setBusy(false);
    }
  }

  async function deleteModel() {
    if (!focus || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/models", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId: focus.id }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "delete failed");
      toast({ kind: "ok", title: `Deleted ${focus.name}`, detail: "the bundle only — every item stays where it lives" });
      setFocusId(null);
      refresh();
    } catch (e) {
      toast({ title: "Delete failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function removeFromModel(ids: string[]) {
    if (!focus || !ids.length || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/models/items", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId: focus.id, itemIds: ids }),
      });
      const body = (await res.json()) as { removed?: number; error?: string };
      if (!res.ok) throw new Error(body.error ?? "remove failed");
      toast({
        kind: "ok",
        title: `Removed ${body.removed ?? ids.length} from ${focus.name}`,
        detail: "references only — nothing was deleted",
      });
      exitSelect();
      setCur(null);
      refresh();
    } catch (e) {
      toast({ title: "Remove failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function downloadSelected() {
    if (!selItems.length || zipBusy) return;
    setZipBusy(true);
    try {
      const zip = new JSZip();
      let failures = 0;
      await Promise.all(
        selItems.map(async (it, idx) => {
          try {
            const raw = it.media_url;
            const u = `${raw}${raw.includes("?") ? "&" : "?"}cors=${Date.now()}-${idx}`;
            const res = await fetch(u, { cache: "reload", mode: "cors" });
            if (!res.ok) throw new Error(String(res.status));
            const ext = it.media_type === "video" ? "mp4" : (raw.match(/\.(png|jpe?g|webp)(\?|$)/i)?.[1] ?? "jpg");
            zip.file(`${it.source}-${it.id.slice(0, 8)}.${ext}`, await res.blob());
          } catch {
            failures++;
          }
        }),
      );
      if (Object.keys(zip.files).length === 0) throw new Error("nothing could be fetched");
      const blob = await zip.generateAsync({ type: "blob" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${focus?.name ?? "model"}-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast({
        kind: "ok",
        title: `Zipped ${Object.keys(zip.files).length} file${Object.keys(zip.files).length === 1 ? "" : "s"}`,
        detail: failures ? `${failures} failed to fetch` : undefined,
      });
    } catch (e) {
      toast({ title: "Download failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setZipBusy(false);
    }
  }

  // ── drag-and-drop upload (model view only) ──
  const onDragEnter = (e: React.DragEvent) => {
    if (!focusId || !e.dataTransfer.types.includes("Files")) return;
    dragDepth.current++;
    setDragOver(true);
  };
  const onDragLeave = () => {
    if (!focusId) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragOver(false);
  };
  const onDrop = (e: React.DragEvent) => {
    if (!focusId) return;
    e.preventDefault();
    dragDepth.current = 0;
    setDragOver(false);
    const files = [...e.dataTransfer.files];
    if (!files.length) return;
    const rejected = enqueueUploads(focusId, files);
    for (const r of rejected) toast({ title: "Not uploaded", detail: r });
  };

  // ── sorted overview cards ──
  const sortedAggs = useMemo(() => {
    const list = [...aggs];
    if (sort === "name") list.sort((a, b) => a.model.name.localeCompare(b.model.name));
    else if (sort === "size") list.sort((a, b) => b.bytes - a.bytes);
    else list.sort((a, b) => (b.model.updated_at > a.model.updated_at ? 1 : -1));
    return list;
  }, [aggs, sort]);
  const totals = useMemo(
    () => ({
      items: aggs.reduce((s, a) => s + a.items, 0),
      generated: aggs.reduce((s, a) => s + a.generated, 0),
      imported: aggs.reduce((s, a) => s + a.imported, 0),
      uploaded: aggs.reduce((s, a) => s + a.uploaded, 0),
      bytes: aggs.reduce((s, a) => s + a.bytes, 0),
    }),
    [aggs],
  );
  const selCardAgg = aggs.find((a) => a.model.id === selCard) ?? null;
  const hasModels = models.length > 0;
  const allFaces = useMemo(() => {
    const seen = new Set<string>();
    const out: ModelAgg["faces"] = [];
    for (const a of aggs) {
      for (const f of a.faces) {
        const k = f.accountId ?? `${f.platform}:${f.handle}`;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(f);
        if (out.length >= 2) return out;
      }
    }
    return out;
  }, [aggs]);

  const uploadsActive = focusUploads.some((u) => u.status === "queued" || u.status === "uploading");
  const uploadsShown = focusUploads.length > 0;

  return (
    <div className="rs-app">
      <RailShell active="models" />
      <main
        className="rs-main"
        onDragEnter={onDragEnter}
        onDragOver={(e) => focusId && e.preventDefault()}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <div className="rs-topbar">
          <span className="rs-crumb">
            Models {focus && <b>/ {focus.name}</b>}
          </span>
          <span style={{ position: "relative", display: "inline-flex" }}>
            <button
              type="button"
              className="rs-mchip"
              style={hasModels ? undefined : { color: "var(--rs-text-faint)" }}
              onClick={() => hasModels && setChipOpen((o) => !o)}
              data-testid="mchip"
            >
              {focus && focusAgg ? (
                <>
                  <span className="rs-cover c16">
                    {focusAgg.covers[0] && <img src={thumbUrl(focusAgg.covers[0], 64)} alt="" onError={thumbFallback} />}
                  </span>
                  <span>{focus.name}</span>
                  <span className="cnt">{focusAgg.items}</span>
                </>
              ) : hasModels ? (
                <>
                  {allFaces.length > 0 && (
                    <span className="rs-faces">
                      {allFaces.map((f, i) => (
                        <Pfp key={i} platform={(f.platform as Platform) ?? "instagram"} src={f.avatar} size={18} stack />
                      ))}
                    </span>
                  )}
                  <span>All models</span>
                  <span className="cnt">{models.length}</span>
                </>
              ) : (
                <span>No models yet</span>
              )}
              {hasModels && <span className="cv">▾</span>}
            </button>
            <Popover open={chipOpen} onClose={() => setChipOpen(false)} style={{ width: 296 }}>
              <PopoverHeader>
                <span className="rs-sectionhead">Models</span>
              </PopoverHeader>
              <PopoverItem
                on={focusId === null}
                name="All models"
                meta={String(models.length)}
                onClick={() => {
                  setFocusId(null);
                  setChipOpen(false);
                }}
              />
              {sortedAggs.map((a) => (
                <PopoverItem
                  key={a.model.id}
                  on={focusId === a.model.id}
                  name={
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
                      <span className="rs-cover c22">
                        {a.covers[0] && <img src={thumbUrl(a.covers[0], 64)} alt="" onError={thumbFallback} />}
                      </span>
                      {a.model.name}
                    </span>
                  }
                  meta={String(a.items)}
                  onClick={() => {
                    setFocusId(a.model.id);
                    setChipOpen(false);
                  }}
                />
              ))}
              <div
                className="rs-pop-add"
                onClick={() => {
                  setChipOpen(false);
                  setFocusId(null);
                  queueMicrotask(() => newNameRef.current?.focus());
                }}
              >
                + New model
              </div>
            </Popover>
          </span>
          <span className="rs-spacer" />
          {hasModels && (
            <span className="rs-tip" style={{ fontSize: "10.5px" }}>
              {focus && focusAgg
                ? `${focusAgg.items} items · ${fmtGb(focusAgg.bytes)} · updated ${fmtAgo(focus.updated_at)}`
                : `${models.length} model${models.length === 1 ? "" : "s"} · ${totals.items} items · ${fmtGb(totals.bytes)}`}
            </span>
          )}
          <SpendChip />
        </div>

        {!loaded ? (
          <div className="rs-lib-empty">
            <p>Loading…</p>
          </div>
        ) : missing ? (
          <div className="rs-lib-empty">
            <h1>Models needs its database tables</h1>
            <p>run supabase/phase-m-models.sql in the Supabase SQL editor</p>
          </div>
        ) : !hasModels ? (
          <div className="rs-lib-empty">
            <h1>No models yet</h1>
            <p>
              A model is one named place for a character: the generations you keep, plus the
              imported and uploaded material behind them. Items stay where they live — a model
              only points at them.
            </p>
            <div className="plats">
              <span>
                <GenGlyph size={13} /> From the Studio or History
              </span>
              <span>
                <Pfp platform="instagram" size={18} src={null} /> From the Library
              </span>
              <span>
                <UpGlyph size={13} /> Uploaded directly
              </span>
            </div>
            <div className="point">
              <span>Name it in the panel</span>
              <i />
              <span>→</span>
            </div>
          </div>
        ) : !focus ? (
          <>
            <div className="rs-libhd">
              <h2>All models</h2>
              <span className="n">
                {totals.items} items · {fmtGb(totals.bytes)}
              </span>
              <span className="f">
                <Chip on={sort === "updated"} onClick={() => setSort("updated")}>
                  Updated
                </Chip>
                <Chip on={sort === "name"} onClick={() => setSort("name")}>
                  Name
                </Chip>
                <Chip on={sort === "size"} onClick={() => setSort("size")}>
                  Size
                </Chip>
                <span className="sep" />
                <span className="rs-tip">click a model to open</span>
              </span>
            </div>
            <div className="rs-lib">
              <div className="rs-mgrid">
                {sortedAggs.map((a) => (
                  <ModelCard
                    key={a.model.id}
                    agg={a}
                    on={selCard === a.model.id}
                    onFocus={() => setSelCard(a.model.id)}
                    onOpen={() => setFocusId(a.model.id)}
                  />
                ))}
                <button
                  type="button"
                  className="rs-mc new"
                  onClick={() => newNameRef.current?.focus()}
                  data-testid="new-model-card"
                >
                  <span className="plus">+</span>
                  <span className="lb">New model</span>
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="rs-libhd">
              <h2>{focus.name}</h2>
              <span className="n">
                {focusAgg!.items} items · {fmtGb(focusAgg!.bytes)}
              </span>
              <span className="f">
                <Chip on={typeFilter === "all"} onClick={() => setTypeFilter("all")}>
                  All
                </Chip>
                <Chip on={typeFilter === "generated"} onClick={() => setTypeFilter("generated")}>
                  Generated
                </Chip>
                <Chip on={typeFilter === "source"} onClick={() => setTypeFilter("source")}>
                  Source
                </Chip>
                <Chip on={typeFilter === "video"} onClick={() => setTypeFilter("video")}>
                  Video
                </Chip>
                <span className="sep" />
                <span className="rs-tip">
                  {dragOver ? "drop anywhere in this column" : selectMode ? "shift-click for a range" : "⌘A selects all"}
                </span>
              </span>
            </div>
            <div className={`rs-lib ${dragOver ? "rs-hasdrop" : ""}`} data-testid="model-body">
              {dragOver && (
                <div className="rs-dropzone">
                  <h3>Drop to upload into {focus.name}</h3>
                  <p>
                    Photos and videos land in <b>Source material</b> and are stored in your
                    account. They are files, not references — deleting the model keeps them in
                    your storage.
                  </p>
                  <div className="gl">
                    <span>JPG PNG WEBP</span>
                    <span>MP4 MOV</span>
                    <span>up to 200 MB each</span>
                  </div>
                </div>
              )}
              {modelItems.length === 0 && !uploadsShown && (
                <div className="rs-lib-empty" style={{ padding: "40px 40px" }}>
                  <h1>{focus.name} is empty</h1>
                  <p>
                    Add media from the Library or History with the + on any tile, press M on a
                    result in the Studio lightbox, or drop files anywhere in this column to
                    upload them directly.
                  </p>
                </div>
              )}
              {(typeFilter === "all" || typeFilter === "generated" || (typeFilter === "video" && visGenerated.length > 0)) &&
                (generatedItems.length > 0 || typeFilter === "generated") && (
                  <div className="sec">
                    <div className="rs-ash" style={{ cursor: "default" }}>
                      <span className="rs-bh">
                        <span className="lb">
                          <GenGlyph size={11} /> Generated
                        </span>
                      </span>
                      <span className="n">
                        {generatedItems.length} item{generatedItems.length === 1 ? "" : "s"} ·{" "}
                        {fmtGb(generatedItems.reduce((s, i) => s + (i.bytes ?? 0), 0))}
                      </span>
                      <span className="sp" />
                      <span className="ck rs-mono">
                        {generatedItems.length ? `newest ${fmtAgo(generatedItems[0].created_at)}` : "—"}
                      </span>
                      <span className="a" onClick={(e) => e.stopPropagation()}>
                        {visGenerated.length > 0 && (
                          <Chip
                            outline
                            onClick={() => {
                              const ids = visGenerated.map((i) => i.id);
                              setSelected((prev) => {
                                const next = new Set(prev);
                                const allIn = ids.every((id) => next.has(id));
                                for (const id of ids) {
                                  if (allIn) next.delete(id);
                                  else next.add(id);
                                }
                                return next;
                              });
                            }}
                          >
                            Select all {visGenerated.length}
                          </Chip>
                        )}
                      </span>
                    </div>
                    <div className="rs-hgrid">
                      {visGenerated.map((it) => (
                        <ModelTile
                          key={it.id}
                          item={it}
                          on={selected.has(it.id)}
                          curr={cur?.id === it.id}
                          selectMode={selectMode}
                          onPick={(shift) => pick(it, shift)}
                          onOpen={() => setCur(cur?.id === it.id ? null : it)}
                        />
                      ))}
                    </div>
                  </div>
                )}
              {(typeFilter === "all" || typeFilter === "source" || (typeFilter === "video" && visSource.length > 0)) &&
                (sourceItems.length > 0 || typeFilter === "source" || uploadsShown) && (
                  <div className="sec">
                    <div className="rs-ash" style={{ cursor: "default" }}>
                      <span className="rs-bh">
                        <span className="lb">
                          <UpGlyph size={11} /> Source material
                        </span>
                      </span>
                      <span className="n">
                        {sourceItems.length} item{sourceItems.length === 1 ? "" : "s"} ·{" "}
                        {fmtGb(sourceItems.reduce((s, i) => s + (i.bytes ?? 0), 0))}
                      </span>
                      <span className="sp" />
                      <span className="ck rs-mono">
                        {focusAgg!.imported} imported · {focusAgg!.uploaded} uploaded
                      </span>
                      <span className="a" onClick={(e) => e.stopPropagation()}>
                        {visSource.length > 0 && (
                          <Chip
                            outline
                            onClick={() => {
                              const ids = visSource.map((i) => i.id);
                              setSelected((prev) => {
                                const next = new Set(prev);
                                const allIn = ids.every((id) => next.has(id));
                                for (const id of ids) {
                                  if (allIn) next.delete(id);
                                  else next.add(id);
                                }
                                return next;
                              });
                            }}
                          >
                            Select all {visSource.length}
                          </Chip>
                        )}
                      </span>
                    </div>
                    {removedHandles.map(([handle, n]) => (
                      <div className="rs-callout" key={handle}>
                        <Pfp platform={"instagram"} src={null} size={18} />
                        <span>
                          <b>@{handle} was removed from your Library.</b> Its {n} item
                          {n === 1 ? "" : "s"} stay in this model and in your storage — nothing
                          here changed.
                        </span>
                      </div>
                    ))}
                    <div className="rs-hgrid">
                      {visSource.map((it) => (
                        <ModelTile
                          key={it.id}
                          item={it}
                          on={selected.has(it.id)}
                          curr={cur?.id === it.id}
                          selectMode={selectMode}
                          onPick={(shift) => pick(it, shift)}
                          onOpen={() => setCur(cur?.id === it.id ? null : it)}
                        />
                      ))}
                    </div>
                  </div>
                )}
            </div>
            {selectMode && (
              <div className="rs-lib-selbar" style={{ position: "relative" }}>
                <span className="c">{selected.size} selected</span>
                <span className="k">
                  {selItems.filter((i) => i.source === "generated").length} generated ·{" "}
                  {selItems.filter((i) => isSourceBucket(i.source)).length} source
                </span>
                <span className="sp" />
                <span className="rs-tip">references only — nothing is deleted</span>
                <Button
                  variant="ghost"
                  style={{ whiteSpace: "nowrap", borderColor: "var(--rs-text-faint)", background: "var(--rs-surface-sunk)" }}
                  onClick={() => openPickerForSelection()}
                >
                  Add to another model ▸
                </Button>
                <Button variant="ghost" style={{ whiteSpace: "nowrap" }} disabled={zipBusy} onClick={() => downloadSelected()}>
                  {zipBusy ? "Zipping…" : "Download (zip)"}
                </Button>
                <Button
                  variant="ghost"
                  style={{ whiteSpace: "nowrap" }}
                  disabled={busy}
                  onClick={() => removeFromModel(selItems.map((i) => i.id))}
                >
                  Remove from model
                </Button>
                <Button variant="ghost" onClick={exitSelect}>
                  Done<span className="k" style={{ marginLeft: 6 }}>esc</span>
                </Button>
                {picker && (
                  <ModelPicker
                    payload={picker}
                    style={{ right: 16, bottom: 54 }}
                    onClose={() => setPicker(null)}
                    onAdded={() => refresh()}
                  />
                )}
              </div>
            )}
          </>
        )}
      </main>

      <aside className="rs-inspector">
        <div className="rs-insp-body">
          {!focus ? (
            <>
              {selCardAgg && (
                <Group title="Selected">
                  <div className="rs-mhead">
                    <span className="rs-cover c34">
                      {selCardAgg.covers[0] && (
                        <img src={thumbUrl(selCardAgg.covers[0], 200)} alt="" onError={thumbFallback} />
                      )}
                    </span>
                    <span className="m">
                      <span className="h">{selCardAgg.model.name}</span>
                      <span className="p">
                        created {fmtDay(selCardAgg.model.created_at)} · updated{" "}
                        {fmtAgo(selCardAgg.model.updated_at)}
                      </span>
                    </span>
                  </div>
                  <div className="rs-astats">
                    <div>
                      <div className="k">Items</div>
                      <div className="v">{selCardAgg.items}</div>
                    </div>
                    <div>
                      <div className="k">Generated</div>
                      <div className="v">{selCardAgg.generated}</div>
                    </div>
                    <div>
                      <div className="k">Source</div>
                      <div className="v">{selCardAgg.source}</div>
                    </div>
                  </div>
                  <div style={{ marginTop: 9 }}>
                    <Button style={{ width: "100%" }} onClick={() => setFocusId(selCardAgg.model.id)}>
                      Open {selCardAgg.model.name}
                    </Button>
                  </div>
                </Group>
              )}
              <Group title="New model">
                <div style={{ display: "flex", gap: 6 }}>
                  <Input
                    ref={newNameRef}
                    placeholder="Name it"
                    spellCheck={false}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.metaKey || e.ctrlKey || !hasModels)) createModel(newName);
                      else if (e.key === "Enter") createModel(newName);
                    }}
                    data-testid="new-model-name"
                  />
                  <Button disabled={!newName.trim() || busy} onClick={() => createModel(newName)}>
                    Create
                  </Button>
                </div>
                <Hint>
                  {hasModels
                    ? "You can also create one from the picker while adding items — the model doesn't have to exist first."
                    : "The name is the identity — everywhere else in the app you'll pick this model by name. Lowercase, no spaces reads best in menus."}
                </Hint>
              </Group>
              {hasModels && (
                <Group title="Across all models">
                  <div className="rs-kv">
                    <span>Generated</span>
                    <b>{totals.generated}</b>
                  </div>
                  <div className="rs-kv">
                    <span>Imported</span>
                    <b>{totals.imported}</b>
                  </div>
                  <div className="rs-kv">
                    <span>Uploaded</span>
                    <b>{totals.uploaded}</b>
                  </div>
                  <div className="rs-kv">
                    <span>Stored</span>
                    <b>{fmtGb(totals.bytes)}</b>
                  </div>
                  <Hint>
                    Items counted once per model. The same item can sit in two models — it&apos;s a
                    reference, not a copy, and it&apos;s stored once.
                  </Hint>
                </Group>
              )}
              {!hasModels && (
                <Group title="What a model holds">
                  <div className="rs-kv">
                    <span>Generations you add</span>
                    <b>
                      <GenGlyph size={11} />
                    </b>
                  </div>
                  <div className="rs-kv">
                    <span>Imported media, by reference</span>
                    <b>
                      <Pfp platform="instagram" src={null} size={18} />
                    </b>
                  </div>
                  <div className="rs-kv">
                    <span>Files you upload here</span>
                    <b>
                      <UpGlyph size={11} />
                    </b>
                  </div>
                  <Hint>
                    <b>Removing an imported account never empties a model</b> — material you added
                    survives its source account&apos;s deletion.
                    <br />
                    <br />
                    <b>Deleting a model deletes the bundle, never the media</b> — items go back to
                    being Library items and History rows.
                  </Hint>
                </Group>
              )}
            </>
          ) : cur ? (
            <SelectedItemPanel item={cur} allItems={items} aggs={aggs} liveAccOf={liveAccOf} />
          ) : (
            <>
              {uploadsShown && (
                <Group
                  title="Uploading"
                  tag={`${focusUploads.filter((u) => u.status === "done").length} of ${focusUploads.length}`}
                >
                  {focusUploads.map((u) => (
                    <div key={u.id} className={`rs-upl ${u.status === "failed" ? "bad" : ""}`}>
                      <span className="fn" title={u.error}>
                        {u.filename}
                      </span>
                      {u.status === "done" ? (
                        <span className="dn">✓</span>
                      ) : u.status === "failed" ? null : (
                        <span className="bar">
                          <i style={{ width: `${u.pct}%` }} />
                        </span>
                      )}
                      <span className="pc">
                        {u.status === "done"
                          ? "done"
                          : u.status === "failed"
                            ? (u.error === "cancelled" ? "cancelled" : "failed")
                            : u.status === "queued"
                              ? "queued"
                              : `${u.pct}%`}
                      </span>
                    </div>
                  ))}
                  <Hint>Tiles appear as each file lands. You can leave the page — uploads continue.</Hint>
                  <div style={{ marginTop: 10 }}>
                    {uploadsActive ? (
                      <Button style={{ width: "100%" }} onClick={() => cancelUploads(focus.id)}>
                        Cancel remaining
                      </Button>
                    ) : (
                      <Button style={{ width: "100%" }} onClick={() => clearFinished(focus.id)}>
                        Clear
                      </Button>
                    )}
                  </div>
                </Group>
              )}
              <Group title="Model">
                <div className="rs-mhead">
                  <span className="rs-cover c34">
                    {focusAgg!.covers[0] && (
                      <img src={thumbUrl(focusAgg!.covers[0], 200)} alt="" onError={thumbFallback} />
                    )}
                  </span>
                  <span className="m">
                    <span className="h">{focus.name}</span>
                    <span className="p">
                      created {fmtDay(focus.created_at)} · updated {fmtAgo(focus.updated_at)}
                    </span>
                  </span>
                </div>
                <Label>Name</Label>
                <Input
                  value={renameVal}
                  spellCheck={false}
                  onChange={(e) => setRenameVal(e.target.value)}
                  onBlur={() => renameModel()}
                  onKeyDown={(e) => e.key === "Enter" && renameModel()}
                  data-testid="rename-model"
                />
                <Hint>Renaming is safe — references follow the model, not the name.</Hint>
                <div className="rs-astats" style={{ marginTop: 11 }}>
                  <div>
                    <div className="k">Items</div>
                    <div className="v">{focusAgg!.items}</div>
                  </div>
                  <div>
                    <div className="k">Generated</div>
                    <div className="v">{focusAgg!.generated}</div>
                  </div>
                  <div>
                    <div className="k">Source</div>
                    <div className="v">{focusAgg!.source}</div>
                  </div>
                </div>
                <div className="rs-astats two">
                  <div>
                    <div className="k">Stored</div>
                    <div className="v">{fmtGb(focusAgg!.bytes)}</div>
                  </div>
                  <div>
                    <div className="k">Uploaded here</div>
                    <div className="v">{focusAgg!.uploaded}</div>
                  </div>
                </div>
              </Group>
              {focusAgg!.faces.length > 0 && (
                <Group title="Source accounts">
                  {sourceAccountRows(modelItems, liveAccOf).map((r) => (
                    <div className="rs-srow" key={r.key}>
                      <Pfp platform={(r.platform as Platform) ?? "instagram"} src={r.avatar} size={22} />
                      <span className="nm">@{r.handle ?? "unknown"}</span>
                      {r.gone && <span className="rs-gone">removed</span>}
                      <span className="n">{r.count}</span>
                    </div>
                  ))}
                  <Hint>
                    Removing an account from the Library never empties a model — its items stay
                    here.
                  </Hint>
                </Group>
              )}
              <Group title="Delete">
                {!confirmDelete ? (
                  <div className="rs-rowact">
                    <span>
                      <span className="t2">Delete {focus.name}</span>
                      <span className="s">
                        Deletes the bundle only — nothing leaves your storage, History or Library.
                      </span>
                    </span>
                    <div style={{ marginTop: 9 }}>
                      <Button style={{ width: "100%" }} onClick={() => setConfirmDelete(true)}>
                        Delete model…
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="rs-conf">
                    <h5>Delete {focus.name}?</h5>
                    <p>
                      Deletes the bundle only. All <b>{focusAgg!.items} items stay</b> where they
                      live — {focusAgg!.generated} generations in History, {focusAgg!.imported}{" "}
                      imported items in their Library accounts, {focusAgg!.uploaded} uploads in
                      your storage. Nothing is removed from your account. The bundle itself
                      can&apos;t be restored.
                    </p>
                    <div className="r">
                      <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                        Keep
                      </Button>
                      <Button variant="danger" disabled={busy} onClick={() => deleteModel()}>
                        Delete model
                      </Button>
                    </div>
                  </div>
                )}
              </Group>
            </>
          )}
        </div>
        {focus && cur && (
          <div className="rs-insp-foot">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
              <Button onClick={() => window.open(cur.media_url, "_blank")}>Download</Button>
              {cur.post_url ? (
                <Button onClick={() => window.open(cur.post_url!, "_blank")}>Open original ↗</Button>
              ) : (
                <Button disabled={busy} onClick={() => removeFromModel([cur.id])}>
                  Remove from model
                </Button>
              )}
            </div>
            {cur.post_url && (
              <p className="rs-hint" style={{ textAlign: "center", marginTop: 6 }}>
                <span
                  style={{ cursor: "pointer", textDecoration: "underline", textUnderlineOffset: 2 }}
                  onClick={() => removeFromModel([cur.id])}
                >
                  Remove from model
                </span>{" "}
                leaves the file in your storage.
              </p>
            )}
          </div>
        )}
      </aside>
      <ToastHost />
    </div>
  );
}

/* ── overview card ── */

function ModelCard({
  agg,
  on,
  onFocus,
  onOpen,
}: {
  agg: ModelAgg;
  on: boolean;
  onFocus: () => void;
  onOpen: () => void;
}) {
  const total = Math.max(1, agg.items);
  const genPct = Math.round((agg.generated / total) * 100);
  return (
    <button
      type="button"
      className={`rs-mc ${on ? "on" : ""}`}
      onClick={() => (on ? onOpen() : onFocus())}
      onDoubleClick={onOpen}
      data-testid="model-card"
    >
      {agg.covers.length ? (
        <div className="strip">
          {agg.covers.slice(0, 3).map((c, i) => (
            <span key={i}>
              <img src={thumbUrl(c, 200)} alt="" onError={thumbFallback} loading="lazy" />
            </span>
          ))}
          {agg.items > 3 ? (
            <span className="more">+{agg.items - 3}</span>
          ) : (
            <span className="more">{agg.items}</span>
          )}
        </div>
      ) : (
        <div className="empty-cov">empty — add from the Library or History</div>
      )}
      <div className="mb">
        <div className="r1">
          <span className="nm">{agg.model.name}</span>
          <span className="n">{agg.items}</span>
        </div>
        <div className="rs-cb">
          <i className="g" style={{ width: `${genPct}%` }} />
          <i className="s" style={{ width: `${100 - genPct}%` }} />
        </div>
        <div className="rs-lg">
          {agg.generated} generated · {agg.source} source
        </div>
        <div className="r3">
          {agg.faces.length > 0 && (
            <span className="rs-faces">
              {agg.faces.map((f, i) => (
                <Pfp key={i} platform={(f.platform as Platform) ?? "instagram"} src={f.avatar} size={18} stack />
              ))}
            </span>
          )}
          <span className="gb">
            {fmtGb(agg.bytes)} · {agg.newestAt ? fmtAgo(agg.newestAt) : "empty"}
          </span>
        </div>
      </div>
    </button>
  );
}

/* ── tile ── */

function ModelTile({
  item,
  on,
  curr,
  selectMode,
  onPick,
  onOpen,
}: {
  item: ModelItemRow;
  on: boolean;
  curr: boolean;
  selectMode: boolean;
  onPick: (shift: boolean) => void;
  onOpen: () => void;
}) {
  return (
    <div
      className={`rs-hc ${on ? "on" : ""} ${curr ? "cur" : ""}`}
      onClick={(e) => {
        if (selectMode || e.metaKey || e.ctrlKey || e.shiftKey) onPick(e.shiftKey);
        else onOpen();
      }}
      draggable={item.media_type === "image"}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/uri-list", item.media_url);
        e.dataTransfer.setData("text/plain", item.media_url);
      }}
      data-testid="model-tile"
      data-source={item.source}
    >
      {item.media_type === "video" ? (
        <LazyVideo src={item.media_url} poster={item.poster_url ?? undefined} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumbUrl(item.media_url, 400)}
          alt=""
          loading="lazy"
          onError={thumbFallback}
          draggable={false}
        />
      )}
      <span className="rs-prov" title={item.source === "generated" ? "generated here" : item.source === "uploaded" ? "uploaded" : `imported · @${item.source_handle ?? ""}`}>
        <SourceGlyph source={item.source} size={9.5} />
      </span>
      <span
        className="pick"
        onClick={(e) => {
          e.stopPropagation();
          onPick(e.shiftKey);
        }}
      >
        <svg viewBox="0 0 12 12" width={9} height={9} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.3 6.2l2.4 2.4 5-5.2" />
        </svg>
      </span>
    </div>
  );
}

/* ── selected item detail ── */

function sourceAccountRows(
  modelItems: ModelItemRow[],
  liveAccOf: Map<string, { platform: string; handle: string; avatar_url: string | null }>,
) {
  const map = new Map<
    string,
    { key: string; platform: string | null; handle: string | null; avatar: string | null; gone: boolean; count: number }
  >();
  for (const it of modelItems) {
    if (it.source === "generated" || it.source === "uploaded") continue;
    const key = it.source_account_id ?? `gone:${it.source_platform}:${it.source_handle}`;
    const live = it.source_account_id ? liveAccOf.get(it.source_account_id) : undefined;
    const prev = map.get(key);
    if (prev) prev.count++;
    else
      map.set(key, {
        key,
        platform: live?.platform ?? it.source_platform,
        handle: live?.handle ?? it.source_handle,
        avatar: live?.avatar_url ?? it.source_avatar_url,
        gone: !live,
        count: 1,
      });
  }
  return [...map.values()];
}

function SelectedItemPanel({
  item,
  allItems,
  aggs,
  liveAccOf,
}: {
  item: ModelItemRow;
  allItems: ModelItemRow[];
  aggs: ModelAgg[];
  liveAccOf: Map<string, { platform: string; handle: string; avatar_url: string | null }>;
}) {
  const [gen, setGen] = useState<{ seed?: string; template?: string } | null>(null);
  useEffect(() => {
    queueMicrotask(() => setGen(null));
    if (!item.generation_id) return;
    let on = true;
    (async () => {
      const { data } = await createClient()
        .from("generations")
        .select("params")
        .eq("id", item.generation_id!)
        .maybeSingle();
      if (!on || !data) return;
      const p = (data.params ?? {}) as Record<string, unknown>;
      setGen({
        seed: p.seed != null ? String(p.seed) : undefined,
        template: typeof p.templateName === "string" ? p.templateName : undefined,
      });
    })();
    return () => {
      on = false;
    };
  }, [item.id, item.generation_id]);

  const inModels = aggs
    .map((a) => ({ agg: a, has: allItems.some((i) => i.model_id === a.model.id && i.ref_key === item.ref_key) }))
    .filter((x) => x.has);
  const removed = sourceRemoved(item);
  const live = item.source_account_id ? liveAccOf.get(item.source_account_id) : undefined;
  const tag = item.source === "generated" ? "generated" : item.source === "uploaded" ? "uploaded" : "imported";
  const platformName =
    item.source_platform === "instagram" ? "Instagram" : item.source_platform === "tiktok" ? "TikTok" : item.source_platform === "x" ? "X" : "—";

  return (
    <>
      <Group title="Selected" tag={tag}>
        <div className="rs-prev" style={{ position: "relative" }}>
          {item.media_type === "video" ? (
            <video src={item.media_url} poster={item.poster_url ?? undefined} controls muted playsInline style={{ width: "100%", borderRadius: "var(--rs-radius-sm)", display: "block", background: "var(--rs-media-empty)" }} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(item.media_url, 800)} alt="" onError={thumbFallback} style={{ width: "100%", borderRadius: "var(--rs-radius-sm)", display: "block" }} />
          )}
        </div>
        {tag === "imported" && (
          <div className="rs-srow" style={{ borderBottom: "none", paddingBottom: 2 }}>
            <Pfp
              platform={((live?.platform ?? item.source_platform) as Platform) ?? "instagram"}
              src={live?.avatar_url ?? item.source_avatar_url}
              size={22}
            />
            <span className="nm">@{live?.handle ?? item.source_handle ?? "unknown"}</span>
            {removed && <span className="rs-gone">removed</span>}
          </div>
        )}
        {removed && (
          <p className="rs-hint" style={{ marginTop: 0 }}>
            The account was removed from your Library. Its media stayed in the models that had it —
            this file is still yours{item.post_url ? ", and the original post is still public" : ""}.
          </p>
        )}
        <div style={{ marginTop: 10 }}>
          {tag === "imported" && (
            <div className="rs-kv">
              <span>Platform</span>
              <b>{platformName}</b>
            </div>
          )}
          {item.posted_at && (
            <div className="rs-kv">
              <span>{tag === "generated" ? "Generated" : tag === "uploaded" ? "Uploaded" : "Posted"}</span>
              <b>{fmtDay(item.posted_at)}</b>
            </div>
          )}
          <div className="rs-kv">
            <span>Added to model</span>
            <b>{fmtDay(item.created_at)}</b>
          </div>
          {gen?.template && (
            <div className="rs-kv">
              <span>Template</span>
              <b>{gen.template}</b>
            </div>
          )}
          {gen?.seed && (
            <div className="rs-kv">
              <span>Seed</span>
              <b>{gen.seed}</b>
            </div>
          )}
          <div className="rs-kv">
            <span>Size</span>
            <b>
              {item.width && item.height ? `${item.width} × ${item.height}` : "—"}
              {item.bytes ? ` · ${fmtGb(item.bytes)}` : ""}
            </b>
          </div>
        </div>
        {item.caption && (
          <p className="rs-hint" style={{ marginTop: 9 }} title={item.caption}>
            {item.caption.length > 160 ? `${item.caption.slice(0, 160)}…` : item.caption}
          </p>
        )}
        {item.source === "generated" && (
          <Hint>
            Still a History row — it kept its prompt, seed and inputs.{" "}
            <a href="/history">Open History ↗</a>
          </Hint>
        )}
        {item.source === "uploaded" && (
          <Hint>
            A file, not a reference — deleting the model keeps it in your storage under Uploads.
          </Hint>
        )}
      </Group>
      {inModels.length > 0 && (
        <Group title="In models">
          {inModels.map(({ agg }) => (
            <div className="rs-srow" key={agg.model.id}>
              <span className="rs-cover c22">
                {agg.covers[0] && <img src={thumbUrl(agg.covers[0], 64)} alt="" onError={thumbFallback} />}
              </span>
              <span className="nm">{agg.model.name}</span>
              <span className="n">{agg.model.id === item.model_id ? "here" : "also in"}</span>
            </div>
          ))}
          {inModels.length > 1 && (
            <Hint>
              One item, {inModels.length} models. It&apos;s stored once; removing it from one
              leaves the others untouched.
            </Hint>
          )}
        </Group>
      )}
    </>
  );
}
