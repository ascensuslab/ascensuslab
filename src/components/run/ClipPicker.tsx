"use client";

// Change inputs › the clip picker (slice U3a, 2026-10-12; CHANGES §8.9 "Change inputs open", the prototype
// WF-Inputs.dc.html): the Clips block — "Clips" + "{n} of {pool} picked · {length}", the source switch Trending ·
// History · Upload (26 px, the --m-sel track), All / None; the 12-column grid of 9:16 tiles (picked: the 2 px ink ring,
// the image at 1, the 14 px tick badge; not picked: .4), the length bottom-left ("0:12"; "1:05" from 60 s), the
// tooltip "{s} s · ≈ ${cost}". Upload = a drop zone + a file input (up to 50; the presign upload). The pools live in
// usePickerPools (the Editor holds them, so a closed popover keeps its picks). Counts only — no spinner.
// SV1 (2026-10-19): a Saved source (the user's Saved reels) with a folder menu beside the switch (All saved · each folder —
// a folder shows its subfolders' reels too); a pick is the reel's trending id, copied at Run like a Trending pick.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readVideoMeta } from "@/components/ui/VideoStill";
import Segmented from "@/components/shell/Segmented";
import { posterUrlOf } from "@/lib/poster";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { readHistory, readSaved, readTrending, startUpload, type PoolClip } from "./clipSources";
import { useSavedTree } from "@/components/saved/useSaved";
import { folderChoicesOf, folderSetOf } from "@/components/saved/savedView";
import { POP_WORDS, SOURCES, pickMeta, tileClock, tileTip, type Source } from "./popoverView";

/** the most clips one run takes from the picker (the upload's 50, the batch route's own cap is higher) */
export const PICK_MAX = 50;

export type PickerPools = {
  source: Source;
  setSource: (s: Source) => void;
  /** Saved is optional in the type (SV1 — a pool built before it, e.g. a golden's, still fits); usePickerPools sets it */
  pool: Record<Exclude<Source, "Saved">, PoolClip[] | null> & { Saved?: PoolClip[] | null };
  errors: Record<Exclude<Source, "Saved">, string | null> & { Saved?: string | null };
  /** picked ids, in the order they were picked (the run walks them in grid order — orderedPicks) */
  picked: string[];
  toggle: (id: string) => void;
  all: () => void;
  none: () => void;
  /** keep only these (Run the first N) */
  keep: (ids: readonly string[]) => void;
  /** add clips given by the caller (a "Send to Run" from History): picked at once, under History */
  give: (clips: PoolClip[]) => void;
  upload: (files: File[]) => void;
  setSeconds: (id: string, s: number) => void;
  /** every clip by id (all sources) */
  byId: Map<string, PoolClip>;
  /** SV1: the Saved source's folder (null / absent = All saved) */
  savedFolder?: string | null;
  setSavedFolder?: (id: string | null) => void;
};

export function usePickerPools(): PickerPools {
  const [source, setSource] = useState<Source>("Trending");
  const [pool, setPool] = useState<Record<Source, PoolClip[] | null>>({ Trending: null, Saved: null, History: null, Upload: [] });
  const [errors, setErrors] = useState<Record<Source, string | null>>({ Trending: null, Saved: null, History: null, Upload: null });
  const [savedFolder, setSavedFolder] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const loading = useRef<Set<Source>>(new Set());

  // a source is read the first time it is shown
  useEffect(() => {
    if (source === "Upload" || pool[source] != null || loading.current.has(source)) return;
    loading.current.add(source);
    const read = source === "Trending" ? readTrending() : source === "Saved" ? readSaved() : readHistory();
    read
      .then((list) => setPool((p) => ({ ...p, [source]: mergeGiven(p[source], list) })))
      .catch((e: unknown) => {
        setErrors((x) => ({ ...x, [source]: e instanceof Error ? e.message : String(e) }));
        setPool((p) => ({ ...p, [source]: p[source] ?? [] }));
      })
      .finally(() => loading.current.delete(source));
  }, [source, pool]);

  const byId = useMemo(() => {
    const m = new Map<string, PoolClip>();
    for (const s of SOURCES) for (const c of pool[s] ?? []) m.set(c.id, c);
    return m;
  }, [pool]);

  const toggle = useCallback((id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= PICK_MAX ? p : [...p, id])), []);
  const all = useCallback(() => {
    const ids = (pool[source] ?? []).filter((c) => !c.error).map((c) => c.id);
    setPicked((p) => {
      const rest = p.filter((id) => !ids.includes(id));
      return [...rest, ...ids].slice(0, PICK_MAX);
    });
  }, [pool, source]);
  const none = useCallback(() => {
    const ids = new Set((pool[source] ?? []).map((c) => c.id));
    setPicked((p) => p.filter((id) => !ids.has(id)));
  }, [pool, source]);
  const keep = useCallback((ids: readonly string[]) => setPicked((p) => p.filter((id) => ids.includes(id))), []);
  const give = useCallback((clips: PoolClip[]) => {
    if (!clips.length) return;
    setPool((p) => ({ ...p, History: mergeGiven(clips, p.History ?? []) }));
    setPicked((p) => [...p.filter((id) => !clips.some((c) => c.id === id)), ...clips.map((c) => c.id)].slice(0, PICK_MAX));
    setSource("History");
  }, []);
  const setSeconds = useCallback((id: string, s: number) => {
    setPool((p) => {
      const next = { ...p };
      for (const src of SOURCES) {
        const list = p[src];
        if (!list?.some((c) => c.id === id && c.seconds === null)) continue;
        next[src] = list.map((c) => (c.id === id ? { ...c, seconds: s } : c));
      }
      return next;
    });
  }, []);
  const upload = useCallback((files: File[]) => {
    const vids = files.filter((f) => f.type.startsWith("video/")).slice(0, PICK_MAX);
    for (const f of vids) {
      const { clip, done } = startUpload(f);
      const preview = URL.createObjectURL(f);
      readVideoMeta(preview, (m) => setSeconds(clip.id, m.duration));
      setPool((p) => ({ ...p, Upload: [...(p.Upload ?? []), { ...clip, thumb: null }] }));
      setPicked((p) => (p.length >= PICK_MAX ? p : [...p, clip.id]));
      done
        .then((url) => setPool((p) => ({ ...p, Upload: (p.Upload ?? []).map((c) => (c.id === clip.id ? { ...c, url, thumb: thumbFor(url), busy: false } : c)) })))
        .catch((e: unknown) => setPool((p) => ({ ...p, Upload: (p.Upload ?? []).map((c) => (c.id === clip.id ? { ...c, busy: false, error: e instanceof Error ? e.message : String(e) } : c)) })))
        .finally(() => URL.revokeObjectURL(preview));
    }
  }, [setSeconds]);

  return { source, setSource, pool, errors, picked, toggle, all, none, keep, give, upload, setSeconds, byId, savedFolder, setSavedFolder };
}

/** given clips first (a hand-off), then the read list without them */
function mergeGiven(given: readonly PoolClip[] | null, list: readonly PoolClip[]): PoolClip[] {
  const g = given ?? [];
  return [...g, ...list.filter((c) => !g.some((x) => x.id === c.id || (x.url && x.url === c.url)))];
}
const thumbFor = (url: string) => posterUrlOf(url);

/** the picks in grid order: by source (the switch's order), then by their place in the pool */
export function orderedPicks(p: Pick<PickerPools, "pool" | "picked">): PoolClip[] {
  const out: PoolClip[] = [];
  for (const s of SOURCES) for (const c of p.pool[s] ?? []) if (p.picked.includes(c.id)) out.push(c);
  return out;
}

const srcLabel = (s: Source) => (s === "Trending" ? POP_WORDS.trending : s === "Saved" ? POP_WORDS.saved : s === "History" ? POP_WORDS.history : POP_WORDS.upload);

/** SV1: the Saved source's folder menu (All saved · each folder, indented by level) */
function SavedFolderSelect({ value, onChange, choices, phone }: { value: string | null; onChange: (id: string | null) => void; choices: { id: string; label: string; level: number }[]; phone: boolean }) {
  return (
    <select className={`hw-svfold${phone ? " ph" : ""}`} aria-label="Saved folder" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} data-saved-folder>
      <option value="">{POP_WORDS.allSaved}</option>
      {choices.map((c) => (
        <option key={c.id} value={c.id}>
          {`${"\u00a0\u00a0".repeat(c.level - 1)}${c.label}`}
        </option>
      ))}
    </select>
  );
}

export default function ClipPicker({
  pools,
  capSeconds,
  costOf,
  phone = false,
}: {
  pools: PickerPools;
  /** the graph's Measure max (a longer clip sends this many seconds) */
  capSeconds: number | null;
  /** what one clip of `s` seconds costs (the tooltip); null while not priced */
  costOf: (seconds: number) => number | null;
  /** the phone's Change inputs (CHANGES phone §5): the head row, the content segmented control under it, 4 across */
  phone?: boolean;
}) {
  const { source, pool } = pools;
  const savedTree = useSavedTree();
  const sTree = savedTree.folders ?? [];
  const sf = pools.savedFolder ?? null;
  const list = source === "Saved" && sf && pool.Saved ? pool.Saved.filter((c) => folderSetOf(sTree, c.folders ?? []).includes(sf)) : pool[source];
  const sent = (c: PoolClip) => (c.seconds === null ? 0 : capSeconds ? Math.min(c.seconds, capSeconds) : c.seconds);
  const picks = orderedPicks(pools);
  const total = picks.reduce((a, c) => a + Math.round(sent(c)), 0);
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  // a clip of our own whose length is not known: read it from the file (metadata only)
  useEffect(() => {
    const stops: (() => void)[] = [];
    for (const c of list ?? []) if (c.seconds === null && c.url && !c.busy) stops.push(readVideoMeta(c.url, (m) => pools.setSeconds(c.id, m.duration)));
    return () => stops.forEach((s) => s());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);

  return (
    <div className={`hw-pick${phone ? " phone" : ""}`}>
      {phone ? (
        <div className="hw-pick-phead">
          <div className="row">
            <b>{POP_WORDS.clips}</b>
            <span className="meta">{pickMeta(picks.length, (list?.length ?? 0) + picks.filter((c) => c.source !== source).length, total)}</span>
            <button type="button" className="hw-txt" onClick={pools.all}>
              {POP_WORDS.all}
            </button>
            <button type="button" className="hw-txt none" onClick={pools.none}>
              {POP_WORDS.none}
            </button>
          </div>
          <Segmented label="Source" size={36} fill value={source} onChange={(k) => pools.setSource(k as Source)} items={SOURCES.map((x) => ({ key: x, label: srcLabel(x) }))} />
          {source === "Saved" && sTree.length > 0 && <SavedFolderSelect value={sf} onChange={(id) => pools.setSavedFolder?.(id)} choices={folderChoicesOf(sTree)} phone />}
        </div>
      ) : (
      <div className="hw-pick-head">
        <b>{POP_WORDS.clips}</b>
        <span className="meta">{pickMeta(picks.length, (list?.length ?? 0) + picks.filter((c) => c.source !== source).length, total)}</span>
        <span className="sp" />
        {source === "Saved" && sTree.length > 0 && <SavedFolderSelect value={sf} onChange={(id) => pools.setSavedFolder?.(id)} choices={folderChoicesOf(sTree)} phone={false} />}
        <span className="hw-srcseg" role="tablist">
          {SOURCES.map((s) => (
            <button key={s} type="button" role="tab" aria-selected={s === source} className={s === source ? "on" : ""} onClick={() => pools.setSource(s)}>
              {srcLabel(s)}
            </button>
          ))}
        </span>
        <button type="button" className="hw-txt" onClick={pools.all}>
          {POP_WORDS.all}
        </button>
        <button type="button" className="hw-txt" onClick={pools.none}>
          {POP_WORDS.none}
        </button>
      </div>
      )}
      {pools.errors[source] && <span className="hw-pick-err">{pools.errors[source]}</span>}
      <div
        className={`hw-grid${over ? " over" : ""}`}
        onDragOver={(e) => {
          if (source !== "Upload") return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          if (source !== "Upload") return;
          e.preventDefault();
          setOver(false);
          pools.upload([...e.dataTransfer.files]);
        }}
      >
        {(list ?? []).map((c) => {
          const on = pools.picked.includes(c.id);
          const s = c.seconds ?? 0;
          const usd = c.seconds === null ? null : costOf(sent(c));
          return (
            <button
              key={c.id}
              type="button"
              className={`hw-tile${on ? " on" : ""}${c.error ? " bad" : ""}`}
              title={c.error ?? (c.seconds === null ? undefined : tileTip(sent(c), usd))}
              aria-pressed={on}
              disabled={!!c.error}
              onClick={() => pools.toggle(c.id)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {c.thumb && <img src={c.source === "Trending" || c.source === "Saved" ? c.thumb : thumbUrl(c.thumb, 200)} onError={thumbFallback} alt="" loading="lazy" draggable={false} />}
              {on && (
                <span className="tick" aria-hidden>
                  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                </span>
              )}
              {c.seconds !== null && <span className="dur">{tileClock(s)}</span>}
            </button>
          );
        })}
        {source === "Upload" && (
          <button type="button" className="hw-tile add" onClick={() => fileRef.current?.click()} aria-label={POP_WORDS.upload}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="M12 5v14 M5 12h14" />
            </svg>
          </button>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="video/*"
        multiple
        hidden
        onChange={(e) => {
          const fs = [...(e.target.files ?? [])];
          e.target.value = "";
          if (fs.length) pools.upload(fs);
        }}
      />
    </div>
  );
}
