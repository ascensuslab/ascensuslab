"use client";

// The Undo toast after a delete (docs/TRASH.md "Undo"), mounted once in the shell. Deletes that land close together (a
// multi-select removing one by one) share ONE toast — "N moved to Trash · Undo", 10 s on screen. Undo restores exactly
// those Trash rows (POST /api/trash/restore) and reloads the page, so every list shows them again.

import { useEffect } from "react";
import { UNDO_MS, toast } from "@/components/ui/feedback";
import { TRASH_PAGE_COPY as C, restoreDetail } from "@/lib/trash/model";
import { UNDO_EVENT } from "@/lib/trash/undo";
import { dropFeedEarly } from "@/lib/early/feedEarly";

const GATHER_MS = 400;

async function restore(ids: string[]): Promise<void> {
  try {
    // F2: a restore drops All generations' early first screen at its start and its answer (lib/early/feedEarly.ts)
    dropFeedEarly();
    const r = await fetch("/api/trash/restore", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) }).finally(() => dropFeedEarly());
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) throw new Error(j?.error ?? `HTTP ${r.status}`);
    const a = j as { restored: number; skipped: number; left?: number };
    toast({ kind: "ok", title: C.undone, detail: restoreDetail(a) });
    window.location.reload();
  } catch (e) {
    toast({ title: C.restoreFailed, detail: e instanceof Error ? e.message : String(e) });
  }
}

export function UndoHost() {
  useEffect(() => {
    let gathered: string[] = [];
    let timer: ReturnType<typeof setTimeout> | null = null;
    const show = () => {
      const list = gathered;
      gathered = [];
      timer = null;
      toast({ kind: "ok", title: C.moved(list.length), ms: UNDO_MS, action: { label: C.undo, run: () => void restore(list) } });
    };
    const onUndo = (e: Event) => {
      const ids = (e as CustomEvent<string[]>).detail;
      if (!Array.isArray(ids) || !ids.length) return;
      gathered.push(...ids);
      if (timer) clearTimeout(timer);
      timer = setTimeout(show, GATHER_MS);
    };
    window.addEventListener(UNDO_EVENT, onUndo);
    return () => {
      window.removeEventListener(UNDO_EVENT, onUndo);
      if (timer) clearTimeout(timer);
    };
  }, []);
  return null;
}
