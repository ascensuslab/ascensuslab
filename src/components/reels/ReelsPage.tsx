"use client";

// Reels (RP1, 2026-11-30 — Bartolic: "everything needs to be in one place easy to use", for the managers): the approved
// reel recipe on one page. 1 Start: her four reel pictures (set once) + reels from a Saved folder (or Saved / Trending's
// selection) → Make cut-outs (one batch, one swap take, three Neon calls, paused after the cut-out; the price on the
// button). 2 Check: each reel's frame | swap | cut-out → OK / Skip, or Change outfit (a new swap with other clothes, a
// real generation). 3 Videos: the OK'd reels → Wan 3.0 Prime at 480p or 720p (the price on the button), the videos on
// their cards. The rules: src/lib/reels/pageModel.ts; the server: src/lib/reels/server.ts and /api/reels/*.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { characterAvatar, fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { REEL_MAX_SECONDS } from "@/lib/reels/definition";
import { REEL_RESOLUTIONS, moneyWords, type ReelResolution } from "@/lib/reels/estimate";
import { OUTFIT_MAX } from "@/lib/reels/outfit";
import {
  batchLine, readHandOff, readyForVideo, skipped, toCheck, videoPrice,
  type ReelBatch, type ReelCard, type ReelSetup, type ReelsAnswer,
} from "@/lib/reels/pageModel";
import { ARIA_LOOK } from "@/lib/reels/prompts";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { FINAL_RESOLUTION, TEST_RESOLUTION } from "@/lib/models/lowRes";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { ask } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { uploadPics } from "@/components/ui/useMediaDrop";

type Pick = { id: string; poster: string | null; label: string };
type Folder = { id: string; name: string; level: number; total: number };
type Filter = "all" | "check" | "ok" | "skip" | "videos" | "out" | "working";

const LAST_CHAR = "reels-char";
const RES_KEY = "reels-res";
const SLOT_NAMES = ["Face", "Expressions", "Bust", "Body"] as const;
const LOOK_FIELDS: { key: keyof typeof ARIA_LOOK; label: string }[] = [
  { key: "hair", label: "Hair" },
  { key: "figure", label: "Body" },
  { key: "tattoos", label: "Tattoos" },
  { key: "age", label: "Age line" },
  { key: "describe", label: "How Neon writes her" },
];

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) }, cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || `Something went wrong (${res.status}).`);
  return body;
}
const store = {
  get(k: string): string | null {
    try {
      return window.localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      window.localStorage.setItem(k, v);
    } catch {
      // private window: remembered for this visit only
    }
  },
};
const flat = (nodes: unknown[], out: Folder[] = []): Folder[] => {
  for (const n of nodes as { id: string; name: string; level: number; total: number; children?: unknown[] }[]) {
    out.push({ id: n.id, name: n.name, level: n.level, total: n.total });
    if (Array.isArray(n.children)) flat(n.children, out);
  }
  return out;
};
const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
};
const thumb = (u: string | null, w: 200 | 400 = 400) => (u ? thumbUrl(u, w) : null);

// ── small pieces ────────────────────────────────────────────────────────────────────────────────────────────────
function Pic({ url, label, checker, w = 400 }: { url: string | null; label: string; checker?: boolean; w?: 200 | 400 }) {
  return (
    <figure className={`rl-pic${checker ? " chk" : ""}`}>
      {url ? (
        <a href={url} target="_blank" rel="noreferrer" title={`${label} · open the original`}>
          <img src={thumb(url, w) ?? ""} alt={label} loading="lazy" onError={thumbFallback} />
        </a>
      ) : (
        <div className="none" />
      )}
      <figcaption>{label}</figcaption>
    </figure>
  );
}

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: readonly T[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="rl-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={o === value} className={o === value ? "on" : ""} onClick={() => onChange(o)}>
          {o}
        </button>
      ))}
    </div>
  );
}

// ── the page ────────────────────────────────────────────────────────────────────────────────────────────────────
export default function ReelsPage() {
  const [data, setData] = useState<ReelsAnswer | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [chars, setChars] = useState<CharacterWithAssets[] | null>(null);
  const [charId, setCharId] = useState<string | null>(null);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [starting, setStarting] = useState(false);
  const handOff = useRef<{ ids: string[]; forId: string | null } | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<ReelsAnswer>("/api/reels"));
      setLoadErr(null);
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : String(e));
    }
  }, []);

  // first: the hand-off (Saved / Trending's selection), the characters, the page's state
  useEffect(() => {
    handOff.current = readHandOff(window.location.search);
    if (handOff.current) setPicks(handOff.current.ids.map((id) => ({ id, poster: null, label: id.split(":").pop() || id })));
    fetchCharacters().then(setChars, () => setChars([]));
    void load();
  }, [load]);

  // the character: the hand-off's, the last one used here, the newest batch's, else the first with pictures
  useEffect(() => {
    if (charId || !chars || !data) return;
    const ids = new Set(chars.map((c) => c.id));
    const first = [handOff.current?.forId, store.get(LAST_CHAR), data.batches[0]?.characterId, Object.keys(data.setups)[0], chars[0]?.id]
      .find((x): x is string => !!x && ids.has(x));
    if (first) setCharId(first);
  }, [chars, data, charId]);

  // live: every 8 s while something is being made, else every minute
  const live = !!data?.batches.some((b) => b.cards.some((c) => c.stage === "waiting" || c.stage === "working" || c.stage === "rendering" || c.outfits.some((o) => o.status === "queued" || o.status === "running")));
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, live ? 8_000 : 60_000);
    return () => window.clearInterval(t);
  }, [live, load]);

  const char = chars?.find((c) => c.id === charId) ?? null;
  const setup = (charId && data?.setups[charId]) || null;
  const prices = data?.prices ?? null;
  const batches = useMemo(() => (data?.batches ?? []).filter((b) => !charId || !b.characterId || b.characterId === charId), [data, charId]);

  const pickChar = (id: string) => {
    setCharId(id);
    store.set(LAST_CHAR, id);
  };

  const start = async () => {
    if (!charId || !picks.length || !setup || !prices) return;
    setStarting(true);
    try {
      const r = await api<{ id: string; left?: { id: string; error: string }[] }>("/api/reels/start", { method: "POST", body: JSON.stringify({ characterId: charId, reels: picks.map((p) => p.id) }) });
      const left = r.left?.length ?? 0;
      toast({ kind: "ok", title: `${picks.length - left} reels started`, detail: left ? `${left} could not be used: ${r.left!.map((x) => x.error).join(" · ")}` : "Each stops at its cut-out for your check." });
      setPicks([]);
      if (handOff.current) window.history.replaceState(null, "", "/reels");
      await load();
    } catch (e) {
      toast({ kind: "err", title: "Not started", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="rl">
      <header className="rl-head">
        <h1 className="t">Reels</h1>
        <span className="meta">Her in the reel: cut-outs, your check, videos</span>
        <span className="sp" />
        <CharacterMenu chars={chars} current={char} onPick={pickChar} />
      </header>

      <div className="rl-body">
        {loadErr && !data ? <p className="rl-err">{loadErr}</p> : null}
        {!data || !chars ? <p className="rl-note pad">Loading</p> : null}

        {data && chars && char ? (
          <section className="rl-panel rl-start" aria-label="New reels">
            <div className="rl-sec-h">
              <span className="n">1</span>
              <h2>New reels</h2>
            </div>
            <div className="rl-start-grid">
              <SetupBox key={char.id} characterId={char.id} name={char.name} setup={setup} onSaved={load} />
              <ReelPicks picks={picks} setPicks={setPicks} />
            </div>
            <div className="rl-foot">
              <span className="rl-note">
                {!setup ? "Add her four pictures first." : picks.length ? "One swap and three Neon calls a reel. Each stops at its cut-out for your check." : "Add the reels from a Saved folder."}
              </span>
              <span className="sp" />
              <button type="button" className="rl-main" disabled={!setup || !picks.length || starting || !prices} onClick={start}>
                {starting ? "Starting" : `Make ${picks.length || ""} cut-out${picks.length === 1 ? "" : "s"}`}
                {prices && picks.length ? <span className="price">{moneyWords(prices.cutout * picks.length)}</span> : null}
              </button>
            </div>
          </section>
        ) : null}

        {data && chars && !chars.length ? <p className="rl-note pad">Make a character first (Characters).</p> : null}

        {data && prices
          ? batches.map((b) => <BatchView key={b.id} batch={b} prices={prices} onChanged={load} />)
          : null}
        {data && !batches.length && char ? <p className="rl-note pad">Her reels will show here, ready for your check.</p> : null}
      </div>
    </div>
  );
}

// ── the character menu ──────────────────────────────────────────────────────────────────────────────────────────
function CharacterMenu({ chars, current, onPick }: { chars: CharacterWithAssets[] | null; current: CharacterWithAssets | null; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const av = current ? characterAvatar(current) : null;
  return (
    <>
      <button ref={btn} type="button" className="rl-who" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} disabled={!chars?.length}>
        <span className="av">{av ? <img src={thumbUrl(av, 64)} alt="" onError={thumbFallback} /> : null}</span>
        <span className="nm">{current?.name ?? "Character"}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} align="right" className="rl-menu" label="Character">
        {(chars ?? []).map((c) => {
          const a = characterAvatar(c);
          return (
            <button key={c.id} type="button" role="menuitem" className={c.id === current?.id ? "on" : ""} onClick={() => { onPick(c.id); setOpen(false); }}>
              <span className="av">{a ? <img src={thumbUrl(a, 64)} alt="" onError={thumbFallback} /> : null}</span>
              <span className="nm">{c.name}</span>
            </button>
          );
        })}
      </AnchoredPop>
    </>
  );
}

// ── her four pictures (+ her look in words) ─────────────────────────────────────────────────────────────────────
function SetupBox({ characterId, name, setup, onSaved }: { characterId: string; name: string; setup: (ReelSetup & { origin: string }) | null; onSaved: () => Promise<void> }) {
  const [busy, setBusy] = useState<number | null>(null);
  const [lookOpen, setLookOpen] = useState(false);
  const [look, setLook] = useState<Record<string, string>>(() => ({ ...(setup?.look ?? {}) }));
  const file = useRef<HTMLInputElement>(null);
  const slot = useRef(0);
  // the four slots: face, expressions, bust (body picture 1), body (body picture 2); a stored set's further body
  // pictures (up to 4) ride along unchanged
  const slotsOf = (s: ReelSetup | null) => [s?.face ?? null, s?.expressions ?? null, s?.bodyRefs[0] ?? null, s?.bodyRefs[1] ?? null];
  const [draft, setDraft] = useState<(string | null)[]>(() => slotsOf(setup));
  // the page polls: take the stored set again only when it really changed (an unsaved, half-filled set stays)
  const setupKey = JSON.stringify(setup ? [setup.face, setup.expressions, setup.bodyRefs] : null);
  const [seenKey, setSeenKey] = useState(setupKey);
  if (setupKey !== seenKey) {
    setSeenKey(setupKey);
    if (setup) setDraft(slotsOf(setup));
  }
  const extra = setup?.bodyRefs.slice(2) ?? [];

  const save = async (next: (string | null)[], words: Record<string, string>) => {
    const bodyRefs = [next[2], next[3], ...extra].filter((x): x is string => !!x).slice(0, 4);
    if (!next[0] || !next[1] || !bodyRefs.length) return false;
    await api("/api/reels/setup", { method: "PUT", body: JSON.stringify({ characterId, face: next[0], expressions: next[1], bodyRefs, look: words }) });
    await onSaved();
    return true;
  };

  const onFile = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    const i = slot.current;
    setBusy(i);
    try {
      const [pic] = await uploadPics([f]);
      if (!pic) return;
      const next = draft.slice();
      next[i] = pic.url;
      setDraft(next);
      const saved = await save(next, look);
      if (!saved) toast({ kind: "ok", title: `${SLOT_NAMES[i]} added`, detail: "Add the other pictures to save them." });
    } catch (e) {
      toast({ kind: "err", title: "Not saved", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
      if (file.current) file.current.value = "";
    }
  };
  const saveLook = async () => {
    try {
      const ok = await save(draft, look);
      toast(ok ? { kind: "ok", title: "Her look is saved" } : { kind: "err", title: "Add her four pictures first" });
    } catch (e) {
      toast({ kind: "err", title: "Not saved", detail: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <div className="rl-setup">
      <div className="rl-lab">
        {name}&apos;s reel pictures
        {setup?.origin === "last-run" ? <span className="tag" title="Taken from her last reels. Replace any picture to save your own set.">from her last reels</span> : null}
      </div>
      <div className="rl-slots">
        {SLOT_NAMES.map((n, i) => (
          <button key={n} type="button" className={`rl-slot${draft[i] ? "" : " empty"}`} title={draft[i] ? `Replace ${n.toLowerCase()}` : `Add ${n.toLowerCase()}`}
            onClick={() => { slot.current = i; file.current?.click(); }} disabled={busy !== null}>
            {draft[i] ? <img src={thumbUrl(draft[i]!, 200)} alt={n} onError={thumbFallback} /> : <span className="plus">+</span>}
            {busy === i ? <span className="busy">Uploading</span> : null}
            <span className="cap">{n}</span>
          </button>
        ))}
      </div>
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void onFile(e.target.files)} />
      <button type="button" className="rl-link" onClick={() => setLookOpen((o) => !o)} aria-expanded={lookOpen}>
        {lookOpen ? "Hide her look in words" : "Her look in words"}
      </button>
      {lookOpen ? (
        <div className="rl-look">
          {LOOK_FIELDS.map((f) => (
            <label key={f.key}>
              <span>{f.label}</span>
              <textarea rows={2} value={look[f.key] ?? ""} placeholder={ARIA_LOOK[f.key]} onChange={(e) => setLook((l) => ({ ...l, [f.key]: e.target.value }))} />
            </label>
          ))}
          <div className="row">
            <span className="rl-note">Empty = Aria&apos;s words (shown faded).</span>
            <span className="sp" />
            <button type="button" className="rl-quiet" onClick={saveLook}>Save her look</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ── the reels to make ───────────────────────────────────────────────────────────────────────────────────────────
function ReelPicks({ picks, setPicks }: { picks: Pick[]; setPicks: (f: (p: Pick[]) => Pick[]) => void }) {
  const [open, setOpen] = useState(false);
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [adding, setAdding] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);

  const openMenu = async () => {
    setOpen((o) => !o);
    if (folders) return;
    try {
      const r = await api<{ folders: unknown[] }>("/api/saved/folders");
      setFolders(flat(r.folders ?? []));
    } catch (e) {
      setFolders([]);
      toast({ kind: "err", title: "Saved could not be read", detail: e instanceof Error ? e.message : String(e) });
    }
  };
  const addFolder = async (f: Folder) => {
    setOpen(false);
    setAdding(true);
    try {
      const r = await api<{ entries: { item: { id: string; type: string; author_handle: string; media: { kind: string; poster_url: string | null }[] } }[] }>(
        `/api/saved/items?folder=${encodeURIComponent(f.id)}&recursive=1&type=reel&limit=1000`,
      );
      const add: Pick[] = (r.entries ?? [])
        .filter((e) => e.item?.type === "reel" && e.item.media?.[0]?.kind === "video")
        .map((e) => ({ id: e.item.id, poster: e.item.media[0].poster_url, label: `${e.item.id.split(":").pop()} · ${e.item.author_handle}` }));
      setPicks((p) => {
        const have = new Set(p.map((x) => x.id));
        return [...p, ...add.filter((x) => !have.has(x.id))].slice(0, 100);
      });
      toast({ kind: "ok", title: `${add.length} reels from ${f.name}` });
    } catch (e) {
      toast({ kind: "err", title: "Not added", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="rl-picks">
      <div className="rl-lab">
        Reels {picks.length ? <span className="ct">{picks.length}</span> : null}
        <span className="sp" />
        {picks.length ? <button type="button" className="rl-quiet sm" onClick={() => setPicks(() => [])}>Clear</button> : null}
        <button ref={btn} type="button" className="rl-quiet sm" aria-haspopup="menu" aria-expanded={open} onClick={openMenu} disabled={adding}>
          {adding ? "Adding" : "Add a Saved folder"}
        </button>
      </div>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} align="right" className="rl-menu" label="Saved folders">
        {folders === null ? <div className="rl-note pad">Loading</div> : null}
        {folders?.length === 0 ? <div className="rl-note pad">No Saved folders yet.</div> : null}
        {(folders ?? []).map((f) => (
          <button key={f.id} type="button" role="menuitem" onClick={() => void addFolder(f)} style={{ paddingLeft: 10 + (f.level - 1) * 14 }}>
            <span className="nm">{f.name}</span>
            <span className="ct">{f.total}</span>
          </button>
        ))}
      </AnchoredPop>
      {picks.length ? (
        <div className="rl-strip">
          {picks.map((p) => (
            <div key={p.id} className="rl-ptile" title={p.label}>
              {p.poster ? <img src={thumbUrl(p.poster, 200)} alt="" loading="lazy" onError={thumbFallback} /> : <span className="code">{p.label}</span>}
              <button type="button" className="x" aria-label={`Remove ${p.label}`} title="Remove" onClick={() => setPicks((all) => all.filter((x) => x.id !== p.id))}>×</button>
            </div>
          ))}
        </div>
      ) : (
        <div className="rl-empty-picks">No reels yet</div>
      )}
    </div>
  );
}

// ── one batch: the check, then the videos ───────────────────────────────────────────────────────────────────────
const FILTERS: { key: Filter; label: string; test: (c: ReelCard) => boolean }[] = [
  { key: "check", label: "To check", test: (c) => c.stage === "check" && c.check === null },
  { key: "ok", label: "OK", test: (c) => c.stage === "check" && c.check === "ok" },
  { key: "skip", label: "Skipped", test: (c) => c.stage === "check" && c.check === "skip" },
  { key: "working", label: "Working", test: (c) => c.stage === "waiting" || c.stage === "working" || c.stage === "rendering" },
  { key: "videos", label: "Videos", test: (c) => c.stage === "done" },
  { key: "out", label: "Left out", test: (c) => c.stage === "left-out" || c.stage === "failed" || c.stage === "stopped" },
  { key: "all", label: "All", test: () => true },
];

function BatchView({ batch, prices, onChanged }: { batch: ReelBatch; prices: NonNullable<ReelsAnswer["prices"]>; onChanged: () => Promise<void> }) {
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, batch.cards.filter(f.test).length])) as Record<Filter, number>, [batch.cards]);
  const [filter, setFilter] = useState<Filter | null>(null);
  const shown = filter ?? (counts.check ? "check" : counts.working ? "working" : counts.videos ? "videos" : "all");
  const [res, setRes] = useState<ReelResolution>(() => (store.get(RES_KEY) === "480p" ? "480p" : "720p"));
  const [sending, setSending] = useState(false);
  const ready = readyForVideo(batch.cards);
  const skip = skipped(batch.cards);
  const usd = videoPrice(ready, res, prices, REEL_MAX_SECONDS);
  const cards = batch.cards.filter(FILTERS.find((f) => f.key === shown)!.test);
  const finished = batch.cards.length > 0 && toCheck(batch.cards).length === 0 && !counts.working && !ready.length && !skip.length;

  const make = async () => {
    if (!ready.length && !skip.length) return;
    if (ready.length && res === TEST_RESOLUTION) {
      const a = await ask({
        title: `You're on ${TEST_RESOLUTION}`,
        body: `We use ${TEST_RESOLUTION} for tests and ${FINAL_RESOLUTION} for final Reels. Continue in ${TEST_RESOLUTION}?`,
        confirmLabel: `Continue in ${TEST_RESOLUTION}`,
        altLabel: `Switch to ${FINAL_RESOLUTION}`,
        cancelLabel: null,
        danger: false,
      });
      if (a === "alt") {
        setRes(FINAL_RESOLUTION);
        store.set(RES_KEY, FINAL_RESOLUTION);
        toast({ kind: "ok", title: `Switched to ${FINAL_RESOLUTION}`, detail: "Check the price, then make the videos." });
      }
      if (a !== "confirm") return;
    }
    setSending(true);
    try {
      const r = await api<{ started: number; closed: number; failed: string[] }>("/api/reels/videos", { method: "POST", body: JSON.stringify({ batch: batch.id, resolution: res }) });
      const parts = [r.started ? `${r.started} videos started` : "", r.closed ? `${r.closed} skipped closed` : ""].filter(Boolean);
      toast({ kind: r.failed.length ? "err" : "ok", title: parts.join(" · ") || "Nothing started", ...(r.failed.length ? { detail: r.failed.join(" · ") } : {}) });
      await onChanged();
    } catch (e) {
      toast({ kind: "err", title: "Not started", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="rl-panel rl-batch" aria-label={`Reels of ${when(batch.createdAt)}`}>
      <div className="rl-bhead">
        <div className="rl-sec-h">
          <span className="n">{finished ? "✓" : "2"}</span>
          <h2>{when(batch.createdAt)}</h2>
          <span className="sub">{batch.cards.length} reels · {batchLine(batch.cards)}</span>
        </div>
        <span className="sp" />
        {ready.length || skip.length ? (
          <div className="rl-make">
            {ready.length ? <Seg value={res} options={REEL_RESOLUTIONS} onChange={(v) => { setRes(v); store.set(RES_KEY, v); }} label="Video resolution" /> : null}
            <button type="button" className="rl-main" onClick={make} disabled={sending}>
              {sending ? "Starting" : ready.length ? `Make ${ready.length} video${ready.length === 1 ? "" : "s"}` : `Close ${skip.length} skipped`}
              {ready.length ? <span className="price">{moneyWords(usd)}</span> : null}
            </button>
          </div>
        ) : null}
      </div>
      <div className="rl-filters" role="tablist" aria-label="Show">
        {FILTERS.filter((f) => f.key === "all" || counts[f.key] > 0).map((f) => (
          <button key={f.key} type="button" role="tab" aria-selected={shown === f.key} className={shown === f.key ? "on" : ""} onClick={() => setFilter(f.key)}>
            {f.label} <span className="ct">{counts[f.key]}</span>
          </button>
        ))}
      </div>
      {cards.length ? (
        <div className="rl-grid">
          {cards.map((c) => <CardView key={c.id} card={c} prices={prices} onChanged={onChanged} />)}
        </div>
      ) : (
        <p className="rl-note pad">Nothing here.</p>
      )}
    </section>
  );
}

// ── one reel ────────────────────────────────────────────────────────────────────────────────────────────────────
function CardView({ card, prices, onChanged }: { card: ReelCard; prices: NonNullable<ReelsAnswer["prices"]>; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [outfitOpen, setOutfitOpen] = useState(false);
  const outfitBtn = useRef<HTMLButtonElement>(null);

  const post = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api("/api/reels/check", { method: "POST", body: JSON.stringify({ run: card.id, ...body }) });
      await onChanged();
    } catch (e) {
      toast({ kind: "err", title: "Not saved", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  const making = card.outfits.some((o) => o.status === "queued" || o.status === "running");
  const atCheck = card.stage === "check";
  const cls = `rl-card s-${card.stage}${card.check ? ` v-${card.check}` : ""}`;

  let body: ReactNode;
  if (card.stage === "done" && card.video) {
    body = (
      <div className="rl-pics two">
        <figure className="rl-pic vid">
          <video src={card.video} controls loop playsInline preload="metadata" />
          <figcaption>Video · {card.resolution}</figcaption>
        </figure>
        <Pic url={card.cutout} label="Cut-out" checker />
      </div>
    );
  } else if (card.keyframe || card.swap || card.cutout) {
    body = (
      <div className="rl-pics">
        <Pic url={card.keyframe} label="Reel" />
        <Pic url={card.swap} label={card.use ? "New outfit" : "Swap"} />
        <Pic url={card.cutout} label="Cut-out" checker />
      </div>
    );
  } else {
    body = <div className="rl-wait">{card.stage === "waiting" ? "Waiting to start" : card.stage === "working" ? (card.step ?? "Working") : null}</div>;
  }

  return (
    <article className={cls}>
      <div className="rl-card-h">
        <span className={`dot d-${card.stage}`} aria-hidden="true" />
        <span className="lb" title={card.label}>{card.label}</span>
        <span className="sp" />
        <span className="st">
          {card.stage === "check" ? (card.check === "ok" ? "OK" : card.check === "skip" ? "Skipped" : "Your check")
            : card.stage === "rendering" ? (card.step ?? "Making the video")
            : card.stage === "working" ? (card.step ?? "Working")
            : card.stage === "waiting" ? "Waiting"
            : card.stage === "done" ? "Video"
            : card.stage === "left-out" ? "Left out"
            : card.stage === "failed" ? "Failed"
            : "Closed"}
        </span>
      </div>
      {body}
      {card.error ? <p className="rl-why">{card.error}</p> : null}

      {card.outfits.length && atCheck ? (
        <div className="rl-outfits" aria-label="Outfits">
          <button type="button" className={`o${card.use === null ? " on" : ""}`} onClick={() => void post({ verdict: card.check, use: null })} disabled={busy} title="Her first swap">
            {card.firstCutout ? <img src={thumbUrl(card.firstCutout, 200)} alt="" onError={thumbFallback} /> : null}
            <span>First</span>
          </button>
          {card.outfits.map((o, i) => (
            <button key={o.id} type="button" className={`o${card.use === o.id ? " on" : ""}${o.status !== "done" ? " wait" : ""}`} title={o.error ?? o.outfit}
              disabled={busy || o.status !== "done" || !o.cutout} onClick={() => void post({ verdict: card.check, use: o.id })}>
              {o.cutout ? <img src={thumbUrl(o.cutout, 200)} alt="" onError={thumbFallback} /> : null}
              <span>{o.status === "done" ? `Outfit ${i + 1}` : o.status === "failed" ? "Failed" : "Making"}</span>
            </button>
          ))}
        </div>
      ) : null}

      {atCheck ? (
        <div className="rl-acts">
          {card.check === null ? (
            <>
              <button type="button" className="rl-quiet ok" disabled={busy || making} onClick={() => void post({ verdict: "ok" })}>OK</button>
              <button type="button" className="rl-quiet" disabled={busy} onClick={() => void post({ verdict: "skip" })}>Skip</button>
            </>
          ) : (
            <button type="button" className="rl-quiet" disabled={busy} onClick={() => void post({ verdict: null })}>Undo {card.check === "ok" ? "OK" : "Skip"}</button>
          )}
          <span className="sp" />
          <button ref={outfitBtn} type="button" className="rl-quiet" aria-expanded={outfitOpen} disabled={busy || making} onClick={() => setOutfitOpen((o) => !o)}>
            {making ? "Making outfit" : "Change outfit"}
          </button>
          <AnchoredPop anchor={outfitBtn} open={outfitOpen} onClose={() => setOutfitOpen(false)} align="right" className="rl-outfit-pop" role="dialog" label="Change outfit">
            <OutfitForm card={card} price={prices.outfit} onDone={async () => { setOutfitOpen(false); await onChanged(); }} />
          </AnchoredPop>
        </div>
      ) : null}

      {card.stage === "done" && card.video ? (
        <div className="rl-acts">
          <a className="rl-quiet" href={card.video} target="_blank" rel="noreferrer">Open the video</a>
        </div>
      ) : null}
    </article>
  );
}

function OutfitForm({ card, price, onDone }: { card: ReelCard; price: number; onDone: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [picture, setPicture] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const go = async () => {
    setBusy(true);
    try {
      await api("/api/reels/outfit", { method: "POST", body: JSON.stringify({ run: card.id, outfit: text, ...(picture ? { picture } : {}) }) });
      toast({ kind: "ok", title: "New outfit started", detail: "A new swap and cut-out, about 2 minutes. Pick the one you want on the card." });
      await onDone();
    } catch (e) {
      toast({ kind: "err", title: "Not started", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  const onFile = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    setBusy(true);
    try {
      const [pic] = await uploadPics([f]);
      if (pic) setPicture(pic.url);
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  };
  return (
    <div className="rl-outfit">
      <div className="h">Change outfit</div>
      <label className="rl-lab" htmlFor={`of-${card.id}`}>What she wears</label>
      <textarea id={`of-${card.id}`} rows={3} maxLength={OUTFIT_MAX} value={text} placeholder="a white fitted tank top and light blue low-rise jeans" onChange={(e) => setText(e.target.value)} />
      <div className="row">
        {picture ? (
          <span className="pic">
            <img src={thumbUrl(picture, 200)} alt="Outfit" onError={thumbFallback} />
            <button type="button" className="x" aria-label="Remove the outfit picture" title="Remove" onClick={() => setPicture(null)}>×</button>
          </span>
        ) : (
          <button type="button" className="rl-quiet sm" onClick={() => file.current?.click()} disabled={busy}>Add an outfit picture</button>
        )}
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void onFile(e.target.files)} />
        <span className="sp" />
        <button type="button" className="rl-main sm" disabled={busy || (!text.trim() && !picture)} onClick={go}>
          New swap <span className="price">{moneyWords(price)}</span>
        </button>
      </div>
      <p className="rl-note">The same frame and pose, a real new swap with these clothes, then a new cut-out.</p>
    </div>
  );
}
