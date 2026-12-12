"use client";

// The Playground's "New models" (MU1 2026-12-11, moved from Settings the same day — Bartolic: "This button should be in
// Playground, because Playground actually shows all the models"). An OWNER's button in the catalogue's title row (desktop)
// and tools row (phone); it opens a panel: "Check for new models" reads Atlas Cloud's and OpenRouter's public lists
// (GET /api/models/updates — free) and lists what is new and what is gone; "Add N new models" starts the sync Action
// (POST — it writes both catalogs, runs the gates, commits and deploys; the new models then show here and in the Studio's
// "Show all models", with their own settings from their schema). While it runs the panel asks again every 20 s. The
// check runs when the panel first opens. The rules: src/lib/models/updates.ts.

import { use, useCallback, useEffect, useRef, useState } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { apiCall } from "@/lib/apiCall";
import type { ModelsCheck, ProviderCheck } from "@/lib/models/updates";

const POLL_MS = 20_000;
const LIST_MAX = 12;

const NAMES: Record<ProviderCheck["provider"], { name: string; what: string }> = {
  atlas: { name: "Atlas Cloud", what: "picture, video and audio models" },
  openrouter: { name: "OpenRouter", what: "language models" },
};
const day = (iso: string) => (iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");

function runWords(c: ModelsCheck): string | null {
  const r = c.sync.last;
  if (!r) return null;
  if (r.status !== "completed") return `Adding now (started ${day(r.at)}) — the new models are live a few minutes after it ends.`;
  return r.conclusion === "success" ? `Last sync ${day(r.at)} · done` : `Last sync ${day(r.at)} · failed (nothing was changed)`;
}

function ProviderRows({ p }: { p: ProviderCheck }) {
  const [all, setAll] = useState(false);
  const n = NAMES[p.provider];
  const shown = all ? p.added : p.added.slice(0, LIST_MAX);
  return (
    <div className="mu-prov" data-models-provider={p.provider}>
      <div className="mu-line">
        <span className="who">{n.name}</span>
        <span className="sep"> · </span>
        {p.error ? (
          <span className="bad">{p.error}</span>
        ) : (
          <span>
            {p.added.length ? <b data-models-new={p.added.length}>{p.added.length} new</b> : "nothing new"}
            {p.gone.length ? <span className="mute"> · {p.gone.length} no longer offered</span> : null}
          </span>
        )}
      </div>
      {shown.length > 0 && (
        <ul className="mu-list">
          {shown.map((m) => (
            <li key={m.id} title={m.id}>
              <span className="nm">{m.name}</span>
              <span className="mute"> · {m.kind === "llm" ? "language" : m.kind}</span>
            </li>
          ))}
          {p.added.length > LIST_MAX && (
            <li>
              <button type="button" className="mu-more" onClick={() => setAll((v) => !v)}>
                {all ? "Show fewer" : `Show all ${p.added.length}`}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

export type ModelsBoxState = {
  check: ModelsCheck | null;
  busy: "check" | "add" | null;
  error: string | null;
  running: boolean;
  onCheck: () => void;
  onAdd: () => void;
};

/** the state: the check on press, the add, and the re-check every 20 s while a sync runs */
export function useModelsBox(): ModelsBoxState {
  const [check, setCheck] = useState<ModelsCheck | null>(null);
  const [busy, setBusy] = useState<"check" | "add" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const read = useCallback(async () => {
    setError(null);
    try {
      setCheck(await apiCall<ModelsCheck>("GET", "/api/models/updates", undefined, "models check"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const running = !!check?.sync.last && check.sync.last.status !== "completed";
  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => void read(), POLL_MS);
    return () => clearTimeout(t);
  }, [running, check, read]);

  return {
    check,
    busy,
    error,
    running,
    onCheck: () => {
      if (busy) return;
      setBusy("check");
      void read().finally(() => setBusy(null));
    },
    onAdd: () => {
      if (busy) return;
      setBusy("add");
      setError(null);
      apiCall("POST", "/api/models/updates", undefined, "models sync")
        .then(() => read())
        .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
        .finally(() => setBusy(null));
    },
  };
}

/** The box's contents, pure on the state (desktop and phone alike — the page's CSS sizes them). */
export function ModelsBoxView({ s, owner }: { s: ModelsBoxState; owner: boolean }) {
  const { check, busy, error, running } = s;
  const changes = check ? check.providers.reduce((n, p) => n + p.added.length + p.gone.length, 0) : 0;
  const added = check ? check.providers.reduce((n, p) => n + p.added.length, 0) : 0;
  const words = check ? runWords(check) : null;
  return (
    <>
      <div className="mu-head">
        <span className="t">Models</span>
      </div>
      <div className="mu-body">
        <span className="mu-dim">
          New models from Atlas Cloud and OpenRouter. Checking is free; adding puts them here and in the Studio (under &ldquo;Show
          all models&rdquo;) with all their settings, live a few minutes later.
        </span>
        {check && (
          <div className="mu-provs">
            {check.providers.map((p) => (
              <ProviderRows key={p.provider} p={p} />
            ))}
          </div>
        )}
        {words && (
          <span className={`mu-dim${running ? " mu-run" : ""}`} data-models-run={check?.sync.last?.status}>
            {words}{" "}
            {check?.sync.last?.url ? (
              <a href={check.sync.last.url} target="_blank" rel="noreferrer">
                Details
              </a>
            ) : null}
          </span>
        )}
        {check?.sync.error && owner && <span className="mu-dim mu-bad" data-models-nokey>{check.sync.error}</span>}
        {error && <span className="mu-dim mu-bad" data-models-error>{error}</span>}
        <div className="mu-row">
          <button type="button" className="mu-btn" disabled={!!busy} onClick={s.onCheck} data-models-check>
            {busy === "check" ? "Checking…" : check ? "Check again" : "Check for new models"}
          </button>
          {owner && check && changes > 0 && (
            <button type="button" className="mu-btn pri" disabled={!!busy || running || !check.sync.canStart} onClick={s.onAdd} data-models-add>
              {busy === "add" ? "Starting…" : running ? "Adding…" : added ? `Add ${added} new model${added === 1 ? "" : "s"}` : "Update the list"}
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/** The title row's "New models" button and its panel — the agency's owners only (`canSync`: the Playground page's
 *  answer from their owner seat, voice/ownerGate.ts agencyOwner, the same gate as the POST; wave 4 A2 — every solo
 *  account is its own "owner", so the team role was no gate); null otherwise. The check runs on the first open. Under
 *  a Suspense boundary: the page streams before the seat is read. */
export function NewModelsButton({ phone = false, canSync }: { phone?: boolean; canSync: Promise<boolean> }) {
  const allowed = use(canSync);
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const s = useModelsBox();
  if (!allowed) return null;
  const toggle = () => {
    if (!open && !s.check && !s.busy) s.onCheck();
    setOpen((v) => !v);
  };
  return (
    <>
      <button ref={btn} type="button" className="pg-qbtn pg-newm" aria-expanded={open} onClick={toggle} data-models-open>
        New models
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} align={phone ? "left" : "right"} role="dialog" label="New models" className="hl-pop mu-pop">
        <ModelsBoxView s={s} owner />
      </AnchoredPop>
    </>
  );
}
