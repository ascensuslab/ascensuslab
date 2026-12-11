"use client";

// Settings › Models (MU1, 2026-12-11 — Bartolic: "just a button that checks all the new models … and then add new models to
// the web"). An OWNER box (#models): what this deploy holds per provider; "Check for new models" reads both providers'
// public lists (GET /api/models/updates — free) and lists what is new and what is gone; "Add N models" starts the sync
// Action (POST — it writes the catalogs, runs the gates, commits and deploys; the new models then show in the Studio's
// and the Playground's menus, "Show all models", with their own settings from their schema). While it runs the box asks
// again every 20 s and says when it is done. The rules: src/lib/models/updates.ts.

import { useCallback, useEffect, useState } from "react";
import { apiCall } from "@/lib/apiCall";
import type { ModelsCheck, ProviderCheck } from "@/lib/models/updates";

export const MODELS_ANCHOR = "models";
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
      <div className="cn-head">
        <span className="st-ch">Models</span>
      </div>
      <div className="mu-body">
        <span className="cn-dim">
          New models from Atlas Cloud and OpenRouter. Checking is free; adding puts them in the Studio and the Playground (under
          &ldquo;Show all models&rdquo;) with all their settings, live a few minutes later.
        </span>
        {check && (
          <div className="mu-provs">
            {check.providers.map((p) => (
              <ProviderRows key={p.provider} p={p} />
            ))}
          </div>
        )}
        {words && (
          <span className={`cn-dim${running ? " mu-run" : ""}`} data-models-run={check?.sync.last?.status}>
            {words}{" "}
            {check?.sync.last?.url ? (
              <a href={check.sync.last.url} target="_blank" rel="noreferrer">
                Details
              </a>
            ) : null}
          </span>
        )}
        {check?.sync.error && owner && <span className="cn-dim mb-bad" data-models-nokey>{check.sync.error}</span>}
        {error && <span className="cn-dim mb-bad" data-models-error>{error}</span>}
        <div className="cn-row">
          <button type="button" className="cn-btn" disabled={!!busy} onClick={s.onCheck} data-models-check>
            {busy === "check" ? "Checking…" : check ? "Check again" : "Check for new models"}
          </button>
          {owner && check && changes > 0 && (
            <button type="button" className="cn-btn pri" disabled={!!busy || running || !check.sync.canStart} onClick={s.onAdd} data-models-add>
              {busy === "add" ? "Starting…" : running ? "Adding…" : added ? `Add ${added} new model${added === 1 ? "" : "s"}` : "Update the list"}
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/** Settings' Models box (an owner): the section (id "models"). */
export function ModelsBox({ className = "co-keys co-models", owner }: { className?: string; owner: boolean }) {
  const s = useModelsBox();
  return (
    <section id={MODELS_ANCHOR} className={className} aria-label="Models" data-settings-models>
      <ModelsBoxView s={s} owner={owner} />
    </section>
  );
}
