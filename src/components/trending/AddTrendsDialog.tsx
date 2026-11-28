"use client";

// Trending › Add — paste Instagram / TikTok links and they go to Trend Hub (Adam's CRM) AS THE PERSON: POST
// /api/trending/hub { path: "/api/trends", method: "PUT", body: { links, note? } } (src/lib/trending/hubCalls.ts allows
// exactly this PUT). Trend Hub fetches the reels; they come back to Trending through the mirror (the webhook, within
// seconds; the hourly sync heals a lost one). Without a live connection the dialog says so and links to Settings › Trend
// Hub instead of offering Add (2026-11-27, TH3 "add by link" — docs/TRENDING.md).

import { useEffect, useMemo, useState } from "react";
import Button from "@/components/ui/Button";
import { toast } from "@/components/ui/feedback";
import { HUB_IDS_MAX } from "@/lib/trending/hubCalls";
import { hubRefusalToast, TR_COPY } from "@/components/trending/trendingModel";

export const ADD_COPY = {
  button: "Add",
  buttonTip: "Add trends to Trend Hub by link",
  title: "Add trends",
  sub: "Paste Instagram or TikTok links, one per line. They go to Trend Hub under your name and show up here once it has them.",
  linksHint: "https://www.instagram.com/reel/…",
  note: "Note (optional)",
  noteHint: "Why this one, who it is for…",
  add: (n: number) => (n > 1 ? `Add ${n}` : "Add"),
  cancel: "Cancel",
  checking: "Checking your Trend Hub connection…",
  notConnected: "Connect your CRM account in Settings › Trend Hub first. Adding goes to Trend Hub under your name.",
  openSettings: "Open Settings",
  tooMany: (max: number) => `Up to ${max} links at a time.`,
  notLinks: (n: number) => (n === 1 ? "1 line is not a link and is left out." : `${n} lines are not links and are left out.`),
  sent: (n: number) => (n === 1 ? "Sent 1 link to Trend Hub" : `Sent ${n} links to Trend Hub`),
  sentDetail: "It shows up in Trending in a few seconds.",
  failed: "Not added",
} as const;

const NOTE_MAX = 500;

/** the pasted text → its links (http/https, in order, each once) and how many other lines there were */
export function linksOf(text: string): { links: string[]; other: number } {
  const seen = new Set<string>();
  const links: string[] = [];
  let other = 0;
  for (const raw of text.split(/[\s,]+/)) {
    const s = raw.trim();
    if (!s) continue;
    let u: URL | null = null;
    try {
      u = new URL(s);
    } catch {
      u = null;
    }
    if (!u || (u.protocol !== "https:" && u.protocol !== "http:")) {
      other++;
      continue;
    }
    if (seen.has(s)) continue;
    seen.add(s);
    links.push(s);
  }
  return { links, other };
}

type Conn = "checking" | "connected" | "none";

/** mounted only while open (TrendingPage), so each opening starts empty and reads the connection again */
export default function AddTrendsDialog({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [conn, setConn] = useState<Conn>("checking");

  // the connection, read each time it opens (a person may have connected in another tab)
  useEffect(() => {
    let on = true;
    fetch("/api/agency/connection", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { state?: string } | null) => on && setConn(d?.state === "connected" ? "connected" : "none"))
      // a failed read: let them try — the call itself answers 428 when there is no connection
      .catch(() => on && setConn("connected"));
    return () => {
      on = false;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const parsed = useMemo(() => linksOf(text), [text]);
  const n = parsed.links.length;
  const tooMany = n > HUB_IDS_MAX;

  const close = () => {
    if (busy) return;
    onClose();
  };

  const add = async () => {
    if (!n || tooMany || busy) return;
    setBusy(true);
    try {
      const body: { links: string[]; note?: string } = { links: parsed.links };
      if (note.trim()) body.note = note.trim().slice(0, NOTE_MAX);
      const res = await fetch("/api/trending/hub", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: "/api/trends", method: "PUT", body }),
      });
      const d = (await res.json().catch(() => null)) as { error?: unknown; code?: unknown } | null;
      if (!res.ok) {
        const refusal = hubRefusalToast({ status: res.status, code: d?.code });
        if (refusal) {
          setConn("none");
          toast({ title: refusal.title, action: { label: refusal.action.label, run: () => window.location.assign(refusal.action.href) } });
        } else {
          toast({ title: ADD_COPY.failed, detail: typeof d?.error === "string" ? d.error : `HTTP ${res.status}` });
        }
        return;
      }
      toast({ kind: "ok", title: ADD_COPY.sent(n), detail: ADD_COPY.sentDetail });
      setText("");
      setNote("");
      onClose();
    } catch (e) {
      toast({ title: ADD_COPY.failed, detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rs-modal-ov" onClick={close}>
      <div className="rs-dialog tr-adddlg" role="dialog" aria-modal="true" aria-label={ADD_COPY.title} onClick={(e) => e.stopPropagation()}>
        <h3>{ADD_COPY.title}</h3>
        {conn === "none" ? (
          <>
            <p>{ADD_COPY.notConnected}</p>
            <div className="row">
              <Button variant="ghost" size="sm" onClick={close}>
                {ADD_COPY.cancel}
              </Button>
              <Button size="sm" onClick={() => window.location.assign(TR_COPY.hubConnectHref)}>
                {ADD_COPY.openSettings}
              </Button>
            </div>
          </>
        ) : (
          <>
            <p>{ADD_COPY.sub}</p>
            <textarea
              className="rs-textarea tr-addlinks"
              value={text}
              placeholder={ADD_COPY.linksHint}
              onChange={(e) => setText(e.target.value)}
              autoFocus
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              aria-label={ADD_COPY.title}
            />
            {(parsed.other > 0 || tooMany) && <p className="tr-addwarn">{tooMany ? ADD_COPY.tooMany(HUB_IDS_MAX) : ADD_COPY.notLinks(parsed.other)}</p>}
            <input
              className="rs-input tr-addnote"
              value={note}
              maxLength={NOTE_MAX}
              placeholder={ADD_COPY.noteHint}
              onChange={(e) => setNote(e.target.value)}
              aria-label={ADD_COPY.note}
            />
            <div className="row">
              <Button variant="ghost" size="sm" onClick={close} disabled={busy}>
                {ADD_COPY.cancel}
              </Button>
              <Button size="sm" onClick={() => void add()} disabled={busy || conn === "checking" || !n || tooMany} title={conn === "checking" ? ADD_COPY.checking : undefined}>
                {busy ? "…" : ADD_COPY.add(n)}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
