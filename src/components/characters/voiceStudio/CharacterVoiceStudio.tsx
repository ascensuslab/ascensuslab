"use client";

// CV1 (2026-12-20, docs/changes/2026-12-20-crm-shared-voices.md — Adam: what the CRM has in Model voices › Marketing ›
// Voices is what Lab shows in each character's Voice tab; one database, the CRM). The character's Voice tab:
//   - her CRM models = her agency names that are CRM models with a live voice (modelsForCharacter);
//   - Voice note (record → transcribe → her voice) · Text to speech (engine Auto by default, by hand possible) · the
//     shared marketing history (Voice notes · Text to speech · Trash) — made in the CRM or in Lab, the same rows.
// States: loading → ready | "Voice studio not connected yet" (the key missing on Lab, the CRM side off, the key refused)
// | an error with Retry. Nothing waits forever: every call ends (crmClient's timeouts).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  applyRowAction,
  isNotConnected,
  mergePages,
  modelsForCharacter,
  readHistoryPage,
  readModels,
  readOptions,
  settingsOfRow,
  withRow,
  type CrmModel,
  type CrmOptions,
  type HistoryRow,
} from "@/lib/crmVoices/model";
import { CLIENT_TIMEOUTS, crmVoices } from "./crmClient";
import HistoryCard, { type HistoryState } from "./HistoryCard";
import TtsCard from "./TtsCard";
import VoiceNoteCard, { type NoteReuse } from "./VoiceNoteCard";
import VoiceSamples from "./VoiceSamples";

type Load =
  | { status: "loading" }
  | { status: "not_connected"; why: string }
  | { status: "error"; error: string }
  | { status: "ready"; all: CrmModel[]; options: CrmOptions; me: string | null };

const PAGE = 100;

export const CV_COPY = {
  title: "Voice",
  sub: "Shared with the CRM — Model voices › Marketing",
  marketing: "Marketing voices: for Reels, stories and hooks. Only text that can be published on Instagram and TikTok. Everything made here is in the CRM's marketing history too, never in Chatting.",
  notConnected: "Voice studio not connected yet",
  notConnectedWhy: "Her voices live in the CRM (Model voices › Marketing). Lab will show them here once the CRM link is switched on.",
  noNames: "She has no agency name yet: add the name she has in the agency (Agency names, at the top of her page) to use her CRM voices.",
  noVoice: (names: string) => `No CRM voice for ${names} yet. Voices are added in the CRM (Model voices › Marketing).`,
} as const;

export default function CharacterVoiceStudio({ agencyNames }: { agencyNames: readonly string[] }) {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [hist, setHist] = useState<HistoryState>({ rows: [], status: "loading", error: null, cursor: null, more: false });
  const [noteReuse, setNoteReuse] = useState<NoteReuse | null>(null);
  const [ttsReuse, setTtsReuse] = useState<NoteReuse | null>(null);
  const top = useRef<HTMLDivElement | null>(null);

  const ready = load.status === "ready" ? load : null;
  const mine = ready ? modelsForCharacter(ready.all, agencyNames) : [];
  const names = mine.map((m) => m.model);
  const namesKey = names.join("|");
  // every CRM voice id (the orb colours are assigned over the whole listing, as the old Voice tab did)
  const allIds = useMemo(() => (ready ? ready.all.flatMap((m) => m.voices.map((v) => v.voice_id)) : []), [ready]);

  const start = useCallback(async () => {
    setLoad({ status: "loading" });
    const [models, options] = await Promise.all([crmVoices<unknown>("GET", ""), crmVoices<unknown>("GET", "/options")]);
    const bad = !models.ok ? models : !options.ok ? options : null;
    if (bad && !bad.ok) {
      setLoad(isNotConnected(bad.code) ? { status: "not_connected", why: bad.error } : { status: "error", error: bad.error });
      return;
    }
    if (!models.ok || !options.ok) return;
    const me = typeof (models.data as { me?: unknown }).me === "string" ? ((models.data as { me: string }).me || null) : null;
    setLoad({ status: "ready", all: readModels(models.data), options: readOptions(options.data), me });
  }, []);

  useEffect(() => {
    queueMicrotask(() => void start());
  }, [start]);

  /** her models' history: one page per model (trash included), merged newest first; `more` = a model has older rows */
  const cursors = useRef<Record<string, string | null>>({});
  const readHistory = useCallback(
    async (older: boolean) => {
      const list = namesKey ? namesKey.split("|") : [];
      if (!list.length) return;
      setHist((h) => ({ ...h, status: "loading", error: null, ...(older ? {} : { rows: [] }) }));
      if (!older) cursors.current = {};
      const want = older ? list.filter((m) => cursors.current[m]) : list;
      const pages = await Promise.all(
        want.map(async (m) => {
          const q = new URLSearchParams({ model: m, trash: "include", limit: String(PAGE) });
          const c = older ? cursors.current[m] : null;
          if (c) q.set("cursor", c);
          return [m, await crmVoices<unknown>("GET", `/history?${q.toString()}`)] as const;
        }),
      );
      const failed = pages.find(([, r]) => !r.ok)?.[1];
      let rows: HistoryRow[] = [];
      for (const [m, r] of pages) {
        if (!r.ok) continue;
        const p = readHistoryPage(r.data);
        cursors.current[m] = p.next_cursor;
        rows = mergePages(rows, p.items);
      }
      const more = Object.values(cursors.current).some(Boolean);
      setHist((h) => ({
        rows: older ? mergePages(h.rows, rows) : rows,
        status: failed && !failed.ok ? "error" : "ready",
        error: failed && !failed.ok ? failed.error : null,
        cursor: null,
        more,
      }));
    },
    [namesKey],
  );

  useEffect(() => {
    if (ready && namesKey) queueMicrotask(() => void readHistory(false));
  }, [ready, namesKey, readHistory]);

  const onCreated = (r: HistoryRow) => setHist((h) => ({ ...h, rows: withRow(h.rows, r) }));

  const onAction = async (r: HistoryRow | null, action: "trash" | "restore" | "delete_forever" | "empty_trash"): Promise<string | null> => {
    const res = await crmVoices<{ trashedAt?: string; trashedBy?: string }>("POST", "/history", r ? { action, kind: r.kind, id: r.id } : { action }, CLIENT_TIMEOUTS.write);
    if (!res.ok) {
      if (res.status === 403) {
        return action === "delete_forever" || action === "empty_trash"
          ? "Only a CRM Owner or Admin can delete forever."
          : "Only the person who made it, or a CRM Owner, Admin or Manager, can do that.";
      }
      return res.error;
    }
    if (action === "empty_trash") setHist((h) => ({ ...h, rows: h.rows.filter((x) => !x.trashed_at) }));
    else if (r) {
      const at = res.data.trashedAt ?? new Date().toISOString();
      const who = res.data.trashedBy ?? "you";
      setHist((h) => ({ ...h, rows: applyRowAction(h.rows, r.id, action, who, at) }));
    }
    return null;
  };

  const onReuse = (r: HistoryRow) => {
    const s = settingsOfRow(r);
    const reuse: NoteReuse = { nonce: Date.now(), model: r.model ?? "", voiceId: r.voice_id, engine: s.engine, language: s.language, voice: s.voice, effects: s.effects };
    if (r.kind === "voice_note") setNoteReuse(reuse);
    else setTtsReuse(reuse);
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <section className="ch-sec ch-voice cv-studio" data-voice-studio={load.status} ref={top}>
      <div className="ch-sech">
        <span className="t">{CV_COPY.title}</span>
        <span className="s">{CV_COPY.sub}</span>
      </div>
      {load.status === "loading" && (
        <p className="cv-small" role="status">
          Loading her voices…
        </p>
      )}
      {load.status === "not_connected" && (
        <div className="cv-state cv-off" role="status" data-state="not-connected">
          <span className="t">{CV_COPY.notConnected}</span>
          <span className="cv-small">{CV_COPY.notConnectedWhy}</span>
          <button type="button" className="rs-btn ghost sm" onClick={() => void start()}>
            Retry
          </button>
        </div>
      )}
      {load.status === "error" && (
        <div className="cv-state" role="alert" data-state="error">
          <span>{load.error}</span>
          <button type="button" className="rs-btn ghost sm" onClick={() => void start()}>
            Retry
          </button>
        </div>
      )}
      {ready && !mine.length && (
        <div className="cv-state" role="status" data-state="no-voice">
          <span className="cv-small">{agencyNames.length ? CV_COPY.noVoice(agencyNames.join(", ")) : CV_COPY.noNames}</span>
        </div>
      )}
      {ready && mine.length > 0 && (
        <>
          <p className="cv-info cv-mkt" data-voices-purpose="marketing">
            {CV_COPY.marketing}
          </p>
          <VoiceSamples models={mine} allVoiceIds={allIds} />
          <VoiceNoteCard key={`n:${namesKey}`} models={mine} options={ready.options} reuse={noteReuse} onCreated={onCreated} />
          <div className="cv-grid">
            <TtsCard key={`t:${namesKey}`} models={mine} options={ready.options} reuse={ttsReuse} onCreated={onCreated} />
            <HistoryCard state={hist} me={ready.me} models={names} onRetry={() => void readHistory(false)} onMore={() => void readHistory(true)} onAction={onAction} onReuse={onReuse} />
          </div>
        </>
      )}
    </section>
  );
}
