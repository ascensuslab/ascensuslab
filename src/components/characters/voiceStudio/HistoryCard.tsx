"use client";

// CV1 (2026-12-20): the shared marketing history (the CRM's history card, marketing side: no Infloww, no type): Voice
// notes · Text to speech · Trash, her model(s) only, made in the CRM or in Lab. A row: ▶, the text, "Model · by X (you)
// · date", Reuse · Download · Move to trash; in the Trash: Restore · Delete forever, and Empty trash. The CRM decides who
// may do what (own items; Owner / Admin / Manager anyone's; delete forever only Owner / Admin) — a refusal is said here.
import { useState } from "react";
import { confirm as confirmDialog } from "@/components/ui/Dialog";
import { downloadName, firstHistoryTab, splitHistory, type HistoryRow, type HistoryTab } from "@/lib/crmVoices/model";
import { saveAudio, whenText } from "./crmClient";
import { ClipPlayer, Glyph, Pick, REUSE, TRASH, DOWN } from "./parts";

export type HistoryState = { rows: HistoryRow[]; status: "loading" | "ready" | "error"; error: string | null; cursor: string | null; more: boolean };

export default function HistoryCard({ state, me, models, onRetry, onMore, onAction, onReuse }: {
  state: HistoryState;
  me: string | null;
  models: readonly string[];
  onRetry: () => void;
  onMore: () => void;
  onAction: (r: HistoryRow | null, action: "trash" | "restore" | "delete_forever" | "empty_trash") => Promise<string | null>;
  onReuse: (r: HistoryRow) => void;
}) {
  // null = not picked yet: open on the first tab with rows (Voice notes, else Text to speech); a click keeps that tab.
  const [picked, setTab] = useState<HistoryTab | null>(null);
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = model ? state.rows.filter((r) => (r.model ?? "").toLowerCase() === model.toLowerCase()) : state.rows;
  const split = splitHistory(shown);
  const tab = picked ?? firstHistoryTab(split);
  const rows = split[tab];

  const act = async (r: HistoryRow | null, action: "trash" | "restore" | "delete_forever" | "empty_trash") => {
    if (action === "delete_forever" || action === "empty_trash") {
      const ok = await confirmDialog({
        title: action === "empty_trash" ? `Empty the trash (${split.trash.length})?` : "Delete forever?",
        body: action === "empty_trash" ? "Every voice in the marketing trash is deleted for good, in the CRM too. This can't be undone." : "This voice is deleted for good, in the CRM too. This can't be undone.",
        confirmLabel: action === "empty_trash" ? "Empty trash" : "Delete forever",
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(r ? `${action}:${r.id}` : action);
    setError(null);
    const err = await onAction(r, action);
    setBusy(null);
    if (err) setError(err);
  };

  const tabs: { id: HistoryTab; label: string; n: number }[] = [
    { id: "notes", label: "Voice notes", n: split.notes.length },
    { id: "tts", label: "Text to speech", n: split.tts.length },
    { id: "trash", label: "Trash", n: split.trash.length },
  ];
  return (
    <section className="cv-card cv-history" data-card="history">
      <div className="cv-histh">
        <div className="ch-viewseg" role="tablist" aria-label="History">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} data-history-tab={t.id} onClick={() => setTab(t.id)}>
              {t.id === "trash" && <Glyph d={TRASH} size={12} />} {t.label} <span className="cv-n tnum">{t.n}</span>
            </button>
          ))}
        </div>
        {models.length > 1 && <Pick label="Model" value={model} onChange={setModel} options={[{ value: "", label: "All her models" }, ...models.map((m) => ({ value: m, label: m }))]} />}
        {tab === "trash" && split.trash.length > 0 && (
          <button type="button" className="rs-btn ghost sm cv-push" disabled={busy !== null} onClick={() => void act(null, "empty_trash")} title="Delete everything in the trash forever (CRM Owner or Admin)">
            Empty trash
          </button>
        )}
      </div>
      {tab === "trash" && <p className="cv-small">Deleted items stay here: you can restore them. Only a CRM Owner or Admin can delete them forever.</p>}
      {error && (
        <p className="cv-bad" role="alert">
          {error}
        </p>
      )}
      <div className="cv-rows" data-rows={rows.length}>
        {state.status === "error" && !state.rows.length ? (
          <div className="cv-state" role="status">
            <span>{state.error ?? "The history could not be read."}</span>
            <button type="button" className="rs-btn ghost sm" onClick={onRetry}>
              Retry
            </button>
          </div>
        ) : state.status === "loading" && !state.rows.length ? (
          <p className="cv-small">Loading the history…</p>
        ) : rows.length === 0 ? (
          <p className="cv-small">{tab === "trash" ? "The trash is empty." : "Nothing yet."}</p>
        ) : (
          rows.map((r) => {
            const trashed = !!r.trashed_at;
            const mine = !!me && r.by_email === me;
            return (
              <div key={`${r.kind}:${r.id}`} className={`cv-row${trashed ? " trashed" : ""}`} data-row={r.id} data-kind={r.kind} data-source={r.source}>
                <ClipPlayer src={r.url} label={r.text} compact />
                <div className="cv-rowtext">
                  <div className="cv-line">{r.text || "—"}</div>
                  <div className="cv-meta">
                    {trashed && <span className="cv-kind">{r.kind === "voice_note" ? "Voice note" : r.kind === "sound_effect" ? "Sound" : "TTS"}</span>}
                    {r.model ?? r.voice_name ?? "Voice"} · by <b>{r.by || "someone"}</b>
                    {mine && <span> (you)</span>} · {whenText(r.created_at)}
                    {r.source === "lab" && <span className="cv-src"> · Lab</span>}
                    {trashed && (
                      <span>
                        {" "}
                        · deleted by {r.trashed_by ?? "someone"} · {whenText(String(r.trashed_at))}
                      </span>
                    )}
                  </div>
                </div>
                <div className="cv-rowacts">
                  {trashed ? (
                    <>
                      <button type="button" className="rs-btn quiet sm" disabled={busy !== null} onClick={() => void act(r, "restore")} title="Put it back in the history">
                        Restore
                      </button>
                      <button type="button" className="rs-btn quiet sm cv-danger" disabled={busy !== null} onClick={() => void act(r, "delete_forever")} title="Delete forever (CRM Owner or Admin)">
                        Delete forever
                      </button>
                    </>
                  ) : (
                    <>
                      {r.kind !== "sound_effect" && (
                        <button type="button" className="cv-icon" onClick={() => onReuse(r)} title="Reuse the exact settings of this one for a new sentence" aria-label="Reuse">
                          <Glyph d={REUSE} />
                        </button>
                      )}
                      <button type="button" className="cv-icon" onClick={() => void saveAudio(r.url, downloadName(r))} title="Download the mp3" aria-label="Download">
                        <Glyph d={DOWN} />
                      </button>
                      <button type="button" className="cv-icon" disabled={busy !== null} onClick={() => void act(r, "trash")} title="Move to trash" aria-label="Move to trash">
                        <Glyph d={TRASH} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
        {state.more && (
          <button type="button" className="rs-btn quiet sm cv-more" disabled={state.status === "loading"} onClick={onMore}>
            {state.status === "loading" ? "Loading…" : "Load older"}
          </button>
        )}
      </div>
    </section>
  );
}
