"use client";

// "New ▾" (slice U1, 2026-10-07; CHANGES.md "Workflows library › Tools row", the look Workflows Library.dc.html "New ▾
// open"): the primary pill opens a `.st-pop` of three rows — Blank "an empty canvas" (→ /workflows/new) · From a model
// "any of the 413, as one step" (→ the Models page's own picker, `ModelPicker`, in the same place: its search, its kinds,
// the curated set + "Show all" → /workflows/new?model=<id>) · Import "a workflow file" (a file input; the page sends it).
// Phone (2f): "New" in the header; the menu and the picker are bottom sheets (stone.css turns every `.st-pop` into one).
// Esc or a click outside closes.

import { useEffect, useRef, useState } from "react";
import ModelPicker from "@/components/models/ModelPicker";
import type { CatalogEntry } from "@/lib/models/types";
import type { PickerKind } from "@/components/models/modelsView";
import { WORDS, fromModelSub } from "@/components/workflows/libraryView";

export default function NewMenu({
  phone,
  curated,
  all,
  onBlank,
  onModel,
  onImport,
}: {
  phone: boolean;
  curated: readonly CatalogEntry[];
  all: readonly CatalogEntry[] | null;
  onBlank: () => void;
  onModel: (id: string) => void;
  onImport: (file: File) => void;
}) {
  const [mode, setMode] = useState<"menu" | "model" | null>(null);
  const [kind, setKind] = useState<PickerKind>("all");
  const [q, setQ] = useState("");
  const [showAll, setShowAll] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const close = () => setMode(null);

  useEffect(() => {
    if (!mode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMode(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode]);
  // the picker opens on its search (desktop; the phone's keyboard would cover the sheet)
  useEffect(() => {
    if (mode === "model" && !phone) searchRef.current?.focus();
  }, [mode, phone]);

  return (
    <span className="wf-newwrap">
      <button
        type="button"
        className="wf-newbtn"
        aria-haspopup="menu"
        aria-expanded={mode !== null}
        onClick={() => setMode((m) => (m ? null : "menu"))}
      >
        {WORDS.newBtn}
        {!phone && (
          <span className="car" aria-hidden>
            ▼
          </span>
        )}
      </button>
      {mode && <div className="wf-catch" onClick={close} aria-hidden />}
      {mode === "menu" && (
        <div className="st-pop wf-menu wf-newmenu" role="menu" aria-label="New workflow">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              onBlank();
            }}
          >
            <b>{WORDS.blank}</b>
            <span>{WORDS.blankSub}</span>
          </button>
          <button type="button" role="menuitem" onClick={() => setMode("model")}>
            <b>{WORDS.fromModel}</b>
            <span>{fromModelSub(all?.length ?? null)}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              fileRef.current?.click();
            }}
          >
            <b>{WORDS.importIt}</b>
            <span>{WORDS.importSub}</span>
          </button>
        </div>
      )}
      {mode === "model" && (
        <div className="st-pop wf-mpick" role="dialog" aria-label={WORDS.fromModel}>
          <ModelPicker
            curated={curated}
            all={all}
            picked={null}
            kind={kind}
            onKind={setKind}
            q={q}
            onQ={setQ}
            showAll={showAll}
            onShowAll={setShowAll}
            onPick={(id) => {
              close();
              onModel(id);
            }}
            sheet={phone}
            searchRef={searchRef}
          />
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onImport(f);
        }}
      />
    </span>
  );
}
