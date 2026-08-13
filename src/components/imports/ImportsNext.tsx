"use client";

// The Library (/imports) — design drop 8 (ADDENDUM-08). Paste a profile URL →
// Apify scrapes it → media streams to R2 → per-account sections of tiles,
// draggable into every generation surface (text/uri-list payload).
//
// Drop 8 moves the verbs out of the chrome: selection enters from a tile's
// hover check (or ⌘A / shift-click), actions live in a contextual bottom bar;
// per-account check-new/account live on header hover and in the inspector
// account panel; accounts are identified by profile picture (Pfp).
//
// Live updates: Realtime on import_items/import_jobs + a 6 s fallback loop
// that calls /api/imports/reconcile (THE dev path — no Apify webhook without
// APP_URL) and /drain while anything is pending.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import RailShell from "@/components/rail/RailShell";
import SpendChip from "@/components/costs/SpendChip";
import Button, { BlockWhy } from "@/components/ui/Button";
import GridTile from "@/components/ui/GridTile";
import MediaLightbox from "@/components/ui/MediaLightbox";
import { Selbar } from "@/components/ui/unified";
import { useRangeSelect } from "@/lib/useRangeSelect";
import { Hint, Input, Label, Select } from "@/components/ui/fields";
import { Chip } from "@/components/ui/chips";
import { ToastHost, toast } from "@/components/ui/feedback";
import { Group } from "@/components/studio/Inspector";
import { createClient } from "@/lib/supabase/client";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { downloadUrl } from "@/lib/download";
import LazyVideo from "@/components/ui/LazyVideo";
import { classifyUrl, type Platform } from "@/lib/import-adapters";
import { sendBulkSeed } from "@/lib/bulk-handoff";
import { Popover, PopoverHeader, PopoverItem } from "@/components/ui/Popover";
import PlatformIcon from "@/components/imports/PlatformIcon";
import Pfp from "@/components/imports/Pfp";

type Account = {
  id: string;
  platform: Platform;
  handle: string;
  profile_url: string;
  avatar_url?: string | null; // null pre-phase-s3 — Pfp falls back to the glyph
  last_synced_at: string | null;
  created_at: string;
};
type Job = {
  id: string;
  account_id: string;
  status: string;
  requested: number;
  found: number;
  error: string | null;
  created_at: string;
};
type Item = {
  id: string;
  account_id: string;
  platform: Platform;
  post_id: string;
  media_idx: number;
  media_type: "image" | "video";
  post_url: string | null;
  caption: string | null;
  posted_at: string | null;
  r2_url: string | null;
  poster_url: string | null;
  status: string;
  error: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  created_at?: string;
};

const PLATFORM_NAME: Record<Platform, string> = { instagram: "Instagram", tiktok: "TikTok", x: "X" };
const LIMITS = [10, 30, 50, 100, 200, 500];
const CONSENT_KEY = "rs.imports.consent";
// per-account tile clamp in the all-accounts view (DOM only — selection,
// zip and the lightbox always work on the full data). 12 = three 4-up rows.
const SECTION_CAP = 12;
// the focused-account view paginates its DOM in steps of this
const FOCUS_PAGE = 100;

const ITEM_COLS =
  "id, account_id, platform, post_id, media_idx, media_type, post_url, caption, posted_at, r2_url, poster_url, status, error, bytes, width, height, created_at";
const JOB_COLS = "id, account_id, status, requested, found, error, created_at";
const ITEMS_PAGE = 1000; // PostgREST hard cap per request
const ITEMS_MAX_PAGES = 10; // 10k-item safety stop

// Client-side mirror of the items ORDER BY (posted_at desc nulls-last, id asc)
// so Realtime patches keep grid order without a refetch.
function itemOrder(a: Item, b: Item): number {
  const pa = a.posted_at ?? "";
  const pb = b.posted_at ?? "";
  if (pa !== pb) return pa < pb ? 1 : -1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

type TypeFilter = "all" | "images" | "video";

function fmtElapsed(fromIso: string, now: number): string {
  const s = Math.max(0, Math.floor((now - new Date(fromIso).getTime()) / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function fmtAgo(iso: string | null): string {
  if (!iso) return "never checked";
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return "checked just now";
  if (s < 3600) return `checked ${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `checked ${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `checked ${Math.floor(s / 86400)}d ago`;
  return `checked ${new Date(iso).toLocaleDateString()}`;
}

function fmtGB(bytes: number): string {
  return `${(bytes / 1e9).toFixed(bytes >= 1e9 ? 1 : 2)} GB`;
}

export default function ImportsNext() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [filter, setFilter] = useState<string | null>(null); // focused account id
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [now, setNow] = useState(() => Date.now());
  const [cur, setCur] = useState<Item | null>(null); // the inspector's item
  const [url, setUrl] = useState("");
  const [limit, setLimit] = useState(30);
  const [busy, setBusy] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);
  const [zipBusy, setZipBusy] = useState(false);
  const [removeBusy, setRemoveBusy] = useState(false);
  // focused-account DOM pagination — keyed to the account so a focus switch
  // renders the first page without any reset effect
  const [focusPage, setFocusPage] = useState<{ id: string; n: number } | null>(null);
  // two-tier confirm for the selection bar's Remove: armed against ONE
  // selection identity — any pick creates a new Set, which auto-disarms.
  const [removeArmedFor, setRemoveArmedFor] = useState<ReadonlySet<string> | null>(null);
  const [acctOpen, setAcctOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [consent, setConsent] = useState(false);
  // drop 12 §7: click opens THE lightbox (window.open on media is dead)
  const [lbId, setLbId] = useState<string | null>(null);
  const urlRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        if (localStorage.getItem(CONSENT_KEY) === "1") setConsent(true);
      } catch {}
    });
  }, []);
  const toggleConsent = () => {
    setConsent((c) => {
      const next = !c;
      try {
        localStorage.setItem(CONSENT_KEY, next ? "1" : "0");
      } catch {}
      return next;
    });
  };

  // itemsRef mirrors items so async loaders can decide whether a partial
  // paint is safe without subscribing to renders.
  const itemsRef = useRef<Item[]>([]);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const loadGen = useRef(0);

  const load = useCallback(async () => {
    const db = createClient();
    const gen = ++loadGen.current;
    const fresh = () => gen === loadGen.current;
    // Items are paged: PostgREST caps a single request at 1000 rows. Page 0
    // rides with accounts/jobs and carries the exact count, so the remaining
    // pages fetch in PARALLEL — the old serial 10-page walk kept the grid
    // empty for its whole run on big libraries. The id tiebreak keeps pages
    // stable — carousel siblings share posted_at.
    const pageQ = (from: number, opts?: { count: "exact" }) =>
      db
        .from("import_items")
        .select(ITEM_COLS, opts)
        .neq("status", "removed") // tombstones (Library remove) stay out of the UI
        .order("posted_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: true })
        .range(from, from + ITEMS_PAGE - 1);
    const [a, j, first] = await Promise.all([
      db.from("import_accounts").select("*").order("created_at", { ascending: true }),
      db.from("import_jobs").select(JOB_COLS).order("created_at", { ascending: false }).limit(50),
      pageQ(0, { count: "exact" }),
    ]);
    if (!fresh()) return;
    if (a.error?.message.includes("does not exist") || a.error?.code === "PGRST205") {
      setMigrationPending(true);
      setAccounts([]);
      return;
    }
    setMigrationPending(false);
    setAccounts((a.data as Account[]) ?? []);
    setJobs((j.data as Job[]) ?? []);
    const page0 = (first.data as Item[] | null) ?? [];
    const total = Math.min(first.count ?? page0.length, ITEMS_PAGE * ITEMS_MAX_PAGES);
    if (total <= page0.length) {
      setItems(page0);
      return;
    }
    // Cold start paints the first page immediately; a warm reload keeps the
    // current list on screen until the complete set arrives (no shrink flash).
    if (itemsRef.current.length === 0) setItems(page0);
    const rest = await Promise.all(
      Array.from({ length: Math.ceil(total / ITEMS_PAGE) - 1 }, (_, p) =>
        pageQ((p + 1) * ITEMS_PAGE).then((r) => (r.data as Item[] | null) ?? []),
      ),
    );
    if (!fresh()) return;
    setItems([page0, ...rest].flat());
  }, []);

  // Accounts + jobs are a handful of rows — refetching them whole is cheap.
  const refreshMeta = useCallback(async () => {
    const db = createClient();
    const [a, j] = await Promise.all([
      db.from("import_accounts").select("*").order("created_at", { ascending: true }),
      db.from("import_jobs").select(JOB_COLS).order("created_at", { ascending: false }).limit(50),
    ]);
    if (a.data) setAccounts(a.data as Account[]);
    if (j.data) setJobs(j.data as Job[]);
  }, []);

  useEffect(() => {
    queueMicrotask(load);
  }, [load]);

  // Realtime: item events PATCH the list in place — the old full refetch per
  // event re-downloaded the entire library for every status flip during a
  // drain. Patches batch on a 300 ms window so a burst costs one render.
  // Job events refetch the tiny accounts/jobs tables instead (accounts aren't
  // in the realtime publication; their last_synced_at moves with the job).
  useEffect(() => {
    const db = createClient();
    const pending = new Map<string, Item | null>(); // id → row, null = delete
    let it: ReturnType<typeof setTimeout> | null = null;
    let mt: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      it = null;
      const patch = new Map(pending);
      pending.clear();
      setItems((prev) => {
        const byId = new Map(prev.map((i) => [i.id, i] as const));
        for (const [id, row] of patch) {
          if (row && row.status !== "removed") byId.set(id, row);
          else byId.delete(id);
        }
        return [...byId.values()].sort(itemOrder);
      });
    };
    const ch = db
      .channel("imports-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "import_items" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const id = (payload.old as Partial<Item>).id;
          if (id) pending.set(id, null);
        } else {
          const row = payload.new as Item;
          if (row?.id) pending.set(row.id, row);
        }
        if (!it) it = setTimeout(flush, 300);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "import_jobs" }, () => {
        if (mt) clearTimeout(mt);
        mt = setTimeout(refreshMeta, 700);
      })
      .subscribe();
    return () => {
      if (it) clearTimeout(it);
      if (mt) clearTimeout(mt);
      db.removeChannel(ch);
    };
  }, [refreshMeta]);

  // Fallback loop (and the only dev path): while anything is live, reconcile+drain.
  const live =
    jobs.some((j) => j.status === "running" || j.status === "fetching") ||
    items.some((i) => i.status === "pending" || i.status === "fetching");
  const liveRef = useRef(false);
  useEffect(() => {
    liveRef.current = live;
  }, [live]);
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [live]);
  useEffect(() => {
    let ticks = 0;
    const id = setInterval(async () => {
      if (!liveRef.current) return;
      try {
        await fetch("/api/imports/reconcile", { method: "POST" });
      } catch {}
      // Item changes arrive as Realtime patches; every 10th tick still runs a
      // full load as missed-event insurance (warm reloads don't flicker).
      if (++ticks % 10 === 0) load();
      else refreshMeta();
    }, 6000);
    return () => clearInterval(id);
  }, [load, refreshMeta]);

  async function submit(body: { url?: string; accountId?: string }) {
    setBusy(true);
    try {
      const res = await fetch("/api/imports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, limit }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "import failed");
      toast({ kind: "ok", title: "Import started", detail: `pulling the latest ${limit} posts` });
      setUrl("");
      load();
    } catch (e) {
      toast({ title: "Import failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  const parsed = classifyUrl(url);
  const jobOf = (accountId: string) => jobs.find((j) => j.account_id === accountId);
  const liveJobOf = (accountId: string) => {
    const j = jobOf(accountId);
    return j && (j.status === "running" || j.status === "fetching") ? j : undefined;
  };
  const visibleAccounts = (accounts ?? []).filter((a) => !filter || a.id === filter);
  // One pass per [items, typeFilter]: itemsOf used to rescan the full array
  // per account per render — O(accounts × items) with up to 10k items.
  const itemsByAccount = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const i of items) {
      if (typeFilter === "images" && i.media_type !== "image") continue;
      if (typeFilter === "video" && i.media_type !== "video") continue;
      const arr = m.get(i.account_id);
      if (arr) arr.push(i);
      else m.set(i.account_id, [i]);
    }
    return m;
  }, [items, typeFilter]);
  const itemsOf = (accountId: string) => itemsByAccount.get(accountId) ?? [];
  const visibleItems = filter
    ? itemsOf(filter)
    : (accounts ?? []).flatMap((a) => itemsOf(a.id));
  // flat visible order — the shift-click range walks this
  const flatVisible = visibleAccounts.flatMap((a) => itemsOf(a.id));
  // drop 12 §6: THE range hook — the third copy of this logic died with it
  const {
    picked: selected,
    pick: rangePick,
    none: clearSelected,
    setPicked: setSelected,
  } = useRangeSelect(flatVisible.filter((i) => i.r2_url).map((i) => i.id));
  // select mode is not a button — it exists while anything is selected
  const selectMode = selected.size > 0;

  const activeAccount = (accounts ?? []).find((a) => a.id === filter) ?? null;
  const doneItems = items.filter((i) => i.status === "done");
  const totalBytes = items.reduce((s, i) => s + (i.bytes ?? 0), 0);
  const runningCount = (accounts ?? []).filter((a) => liveJobOf(a.id)).length;

  // ── selection ──
  const selItems = items.filter((i) => selected.has(i.id) && i.r2_url);
  const selImages = selItems.filter((i) => i.media_type === "image");
  const selVideos = selItems.filter((i) => i.media_type === "video");
  const mixed = selImages.length > 0 && selVideos.length > 0;
  const canBulk = selItems.length > 0 && !mixed;

  const pick = (item: Item, shift: boolean) => {
    if (!item.r2_url) return;
    rangePick(item.id, shift);
  };
  const exitSelect = useCallback(() => clearSelected(), [clearSelected]);
  const confirmRemove = removeArmedFor !== null && removeArmedFor === selected;

  // ⌘A selects everything visible; esc leaves select mode / drops the item.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
        const ids = flatVisible.filter((i) => i.r2_url).map((i) => i.id);
        if (!ids.length) return;
        e.preventDefault();
        setSelected(new Set(ids));
      } else if (e.key === "Escape") {
        if (selected.size) exitSelect();
        else setCur(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function downloadSelected() {
    if (!selItems.length || zipBusy) return;
    setZipBusy(true);
    try {
      const JSZip = (await import("jszip")).default; // zip code loads on demand
      const zip = new JSZip();
      let failures = 0;
      await Promise.all(
        selItems.map(async (it, idx) => {
          try {
            const raw = it.r2_url!;
            // unique param forces an edge MISS so the copy carries CORS headers
            const u = `${raw}${raw.includes("?") ? "&" : "?"}cors=${Date.now()}-${idx}`;
            const res = await fetch(u, { cache: "reload", mode: "cors" });
            if (!res.ok) throw new Error(String(res.status));
            const ext = it.media_type === "video" ? "mp4" : (raw.match(/\.(png|jpe?g|webp)(\?|$)/i)?.[1] ?? "jpg");
            zip.file(`${it.platform}-${it.post_id}_${it.media_idx}.${ext}`, await res.blob());
          } catch {
            failures++;
          }
        }),
      );
      if (Object.keys(zip.files).length === 0) throw new Error("nothing could be fetched");
      const blob = await zip.generateAsync({ type: "blob" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `imports-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast({
        kind: "ok",
        title: "Zip ready",
        detail: `${selItems.length - failures} file${selItems.length - failures === 1 ? "" : "s"}${failures ? ` · ${failures} failed` : ""}`,
      });
    } catch (e) {
      toast({ title: "Download failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setZipBusy(false);
    }
  }

  function useInBulk() {
    if (!canBulk) return;
    if (selItems[0].media_type === "image") {
      sendBulkSeed({
        sources: selItems.map((i) => ({
          url: i.r2_url!,
          width: i.width ?? undefined,
          height: i.height ?? undefined,
        })),
      });
    } else {
      sendBulkSeed({
        sources: [],
        videoSources: selItems.map((i) => ({
          url: i.r2_url!,
          name: `${i.platform}-${i.post_id}_${i.media_idx}.mp4`,
        })),
      });
    }
    router.push("/bulk");
  }

  async function removeItems(ids: string[]) {
    if (!ids.length || removeBusy) return;
    setRemoveBusy(true);
    try {
      const res = await fetch("/api/imports/items/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "remove failed");
      // Realtime UPDATEs will confirm, but drop locally so the grid reacts now.
      const gone = new Set(ids);
      setItems((prev) => prev.filter((i) => !gone.has(i.id)));
      setCur((c) => (c && gone.has(c.id) ? null : c));
      clearSelected();
      toast({
        kind: "ok",
        title: `Removed ${data.removed} item${data.removed === 1 ? "" : "s"}`,
        detail: data.bytes ? `${fmtGB(data.bytes)} freed from storage` : "stored copies deleted",
      });
    } catch (e) {
      toast({ title: "Remove failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setRemoveBusy(false);
    }
  }

  async function deleteAccount() {
    if (!activeAccount || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch("/api/imports/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: activeAccount.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "remove failed");
      toast({
        kind: "ok",
        title: `Removed @${data.handle}`,
        detail: `${data.files} file${data.files === 1 ? "" : "s"} freed from storage`,
      });
      setFilter(null);
      setConfirmDelete(false);
      setCur(null);
      load();
    } catch (e) {
      toast({ title: "Remove failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setDeleting(false);
    }
  }

  async function cancelImport(jobId: string) {
    if (cancelling) return;
    setCancelling(true);
    try {
      const res = await fetch("/api/imports/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "cancel failed");
      toast({ kind: "ok", title: "Import cancelled", detail: "everything already stored stays" });
      load();
    } catch (e) {
      toast({ title: "Cancel failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setCancelling(false);
    }
  }

  const focusAdd = () => {
    setAcctOpen(false);
    urlRef.current?.focus();
  };

  const accountItemCount = (id: string) =>
    items.filter((i) => i.account_id === id && i.status === "done").length;
  const accountBytes = (id: string) =>
    items.filter((i) => i.account_id === id).reduce((s, i) => s + (i.bytes ?? 0), 0);

  const faces = (accounts ?? []).slice(0, 3);
  const hasAccounts = (accounts ?? []).length > 0;

  return (
    <div className="rs-app">
      <RailShell active="imports" />
      <main className="rs-main">
        <div className="rs-topbar">
          <span className="rs-crumb">
            Library {activeAccount && <b>/ @{activeAccount.handle}</b>}
            {!activeAccount && hasAccounts && <b>/ All accounts</b>}
          </span>
          <span style={{ position: "relative", display: "inline-flex" }}>
            <button
              type="button"
              className="rs-achip"
              style={hasAccounts ? undefined : { color: "var(--rs-text-faint)" }}
              onClick={() => hasAccounts && setAcctOpen((o) => !o)}
            >
              {activeAccount ? (
                <>
                  <Pfp platform={activeAccount.platform} src={activeAccount.avatar_url} size={18} />
                  <span>@{activeAccount.handle}</span>
                  <span className="cnt">{accountItemCount(activeAccount.id)}</span>
                </>
              ) : hasAccounts ? (
                <>
                  <span className="rs-faces">
                    {faces.map((a) => (
                      <Pfp key={a.id} platform={a.platform} src={a.avatar_url} size={18} stack />
                    ))}
                  </span>
                  <span>All accounts</span>
                  <span className="cnt">{doneItems.length}</span>
                </>
              ) : (
                <span>No accounts yet</span>
              )}
              {hasAccounts && <span className="cv">▾</span>}
            </button>
            <Popover open={acctOpen} onClose={() => setAcctOpen(false)} style={{ width: 296 }}>
              <PopoverHeader>
                <span className="rs-sectionhead">Scope</span>
              </PopoverHeader>
              <PopoverItem
                on={filter === null}
                name={
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
                    <span className="rs-faces">
                      {faces.map((a) => (
                        <Pfp key={a.id} platform={a.platform} src={a.avatar_url} size={18} stack />
                      ))}
                    </span>
                    All accounts
                  </span>
                }
                meta={String(doneItems.length)}
                onClick={() => {
                  setFilter(null);
                  setConfirmDelete(false);
                  setAcctOpen(false);
                }}
              />
              {(accounts ?? []).map((a) => (
                <PopoverItem
                  key={a.id}
                  on={filter === a.id}
                  name={
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
                      <Pfp platform={a.platform} src={a.avatar_url} size={18} />
                      @{a.handle}
                    </span>
                  }
                  meta={String(accountItemCount(a.id))}
                  onClick={() => {
                    setFilter(a.id);
                    setConfirmDelete(false);
                    setAcctOpen(false);
                  }}
                >
                  {!liveJobOf(a.id) && (
                    <button
                      type="button"
                      className="re"
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation();
                        setAcctOpen(false);
                        submit({ accountId: a.id });
                      }}
                    >
                      check new
                    </button>
                  )}
                </PopoverItem>
              ))}
              <div className="rs-pop-add" onClick={focusAdd}>
                + Add an account
              </div>
            </Popover>
          </span>
          <span className="rs-spacer" />
          {hasAccounts && (
            <span className="rs-tip" style={{ fontSize: "10.5px" }}>
              {(accounts ?? []).length} account{(accounts ?? []).length === 1 ? "" : "s"} ·{" "}
              {doneItems.length} items · {fmtGB(totalBytes)}
              {runningCount ? ` · ${runningCount} running` : ""}
            </span>
          )}
          <SpendChip />
        </div>
        {accounts === null ? (
          <div className="rs-lib-empty">
            <p>Loading…</p>
          </div>
        ) : migrationPending ? (
          <div className="rs-lib-empty">
            <h1>Imports needs its database tables</h1>
            <p>run supabase/phase-s-imports.sql in the Supabase SQL editor</p>
          </div>
        ) : !hasAccounts ? (
          <div className="rs-lib-empty">
            <h1>Your library is empty</h1>
            <p>
              Paste the URL of a public Instagram, TikTok or X profile. We copy its latest posts
              into your storage, where they stay — ready to drag into Compose, Faceswap, Video or
              Bulk.
            </p>
            <div className="plats">
              <span>
                <PlatformIcon platform="instagram" size={13} /> Instagram
              </span>
              <span>
                <PlatformIcon platform="tiktok" size={13} /> TikTok
              </span>
              <span>
                <PlatformIcon platform="x" size={13} /> X
              </span>
            </div>
            <div className="point">
              <span>Start in the panel</span>
              <i />
              <span>→</span>
            </div>
          </div>
        ) : (
          <>
            <div className="rs-libhd">
              <h2>{activeAccount ? "Account" : "Library"}</h2>
              <span className="n">
                {visibleItems.filter((i) => i.status === "done").length} items ·{" "}
                {fmtGB(visibleItems.reduce((s, i) => s + (i.bytes ?? 0), 0))}
              </span>
              <span className="f">
                <Chip on={typeFilter === "all"} onClick={() => setTypeFilter("all")}>
                  All
                </Chip>
                <Chip on={typeFilter === "images"} onClick={() => setTypeFilter("images")}>
                  Images
                </Chip>
                <Chip on={typeFilter === "video"} onClick={() => setTypeFilter("video")}>
                  Video
                </Chip>
                <span className="sep" />
                <span className="rs-tip">
                  {selectMode ? "shift-click for a range" : "hover a tile to select · ⌘A all"}
                </span>
              </span>
            </div>
            <div className="rs-lib">
              {visibleAccounts.map((a) => {
                const job = jobOf(a.id);
                const liveJob = liveJobOf(a.id);
                const scraping = liveJob?.status === "running";
                const failed = job?.status === "failed";
                const rows = itemsOf(a.id);
                const done = rows.filter((i) => i.status === "done");
                const inFlight = rows.filter((i) => i.status === "fetching").length;
                const eligible = rows.filter((i) => i.r2_url);
                const focused = filter === a.id;
                // All-accounts view clamps each grid (the DOM, not the data —
                // select-all/zip/lightbox still cover every row); focusing the
                // account shows everything.
                const focusN = focusPage?.id === a.id ? focusPage.n : FOCUS_PAGE;
                const shown = focused ? rows.slice(0, focusN) : rows.slice(0, SECTION_CAP);
                return (
                  <div key={a.id} className="sec">
                    <div
                      className={`rs-ash ${focused ? "foc" : ""}`}
                      onClick={() => {
                        setFilter(a.id);
                        setConfirmDelete(false);
                      }}
                    >
                      <Pfp platform={a.platform} src={a.avatar_url} size={22} />
                      <span className="h">@{a.handle}</span>
                      <span className="n">
                        {scraping
                          ? `importing ${liveJob?.requested ?? limit} posts`
                          : liveJob
                            ? `${done.length} / ${rows.length || liveJob.found || "?"} items`
                            : `${done.length} item${done.length === 1 ? "" : "s"} · ${fmtGB(accountBytes(a.id))}`}
                      </span>
                      <span className="sp" />
                      {scraping ? (
                        <span className="run">
                          <i />
                          scraping · {liveJob ? fmtElapsed(liveJob.created_at, now) : ""}
                        </span>
                      ) : liveJob ? (
                        <span className="run">
                          <i />
                          fetching
                        </span>
                      ) : failed ? (
                        <span className="err">
                          <i />
                          scrape failed
                        </span>
                      ) : (
                        <span className="ck">{fmtAgo(a.last_synced_at)}</span>
                      )}
                      {!liveJob && (
                        <span className="a" onClick={(e) => e.stopPropagation()}>
                          {selectMode ? (
                            <Chip
                              outline
                              onClick={() => {
                                const ids = eligible.map((i) => i.id);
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
                              Select all {eligible.length}
                            </Chip>
                          ) : (
                            !focused && (
                              <>
                                <Chip disabled={busy} onClick={() => submit({ accountId: a.id })}>
                                  Check for new
                                </Chip>
                                <Chip
                                  onClick={() => {
                                    setFilter(a.id);
                                    setConfirmDelete(false);
                                  }}
                                >
                                  Account ▸
                                </Chip>
                              </>
                            )
                          )}
                        </span>
                      )}
                    </div>
                    {scraping && (
                      <div className="rs-lnote">
                        <span>
                          Reading the profile, then copying each photo and video. Usually 1–5
                          minutes — you can leave the page.
                        </span>
                      </div>
                    )}
                    {liveJob && !scraping && rows.length > 0 && (
                      <div className="rs-lnote">
                        <span className="bar">
                          <i style={{ width: `${Math.round((done.length / Math.max(1, rows.length)) * 100)}%` }} />
                        </span>
                        <span className="rs-tip" style={{ fontSize: 10 }}>
                          {done.length} of {rows.length}
                          {inFlight ? ` · ${inFlight} in flight` : ""}
                        </span>
                      </div>
                    )}
                    {failed && (
                      <div className="rs-lnote bad">
                        <span>
                          {job?.error
                            ? `Scrape failed — ${job.error}.`
                            : "Couldn't reach the profile — it's private now, or the handle changed."}{" "}
                          Your {done.length} stored item{done.length === 1 ? "" : "s"} are
                          untouched.
                        </span>
                        <Chip outline className="chip-err" disabled={busy} onClick={() => submit({ accountId: a.id })}>
                          Retry
                        </Chip>
                        <Chip
                          onClick={() => {
                            setUrl(a.profile_url);
                            focusAdd();
                          }}
                        >
                          Edit handle
                        </Chip>
                      </div>
                    )}
                    {rows.length === 0 ? (
                      scraping ? (
                        <div className="rs-hgrid">
                          {Array.from({ length: Math.min(liveJob?.requested ?? 8, 8) }).map((_, i) => (
                            <span key={i} className="rs-tile" aria-hidden><span className="rs-skel" /></span>
                          ))}
                        </div>
                      ) : (
                        <div className="rs-hempty">
                          <div className="t">
                            {liveJob
                              ? "waiting for the scrape…"
                              : typeFilter !== "all"
                                ? `no ${typeFilter} in this account`
                                : "nothing imported yet"}
                          </div>
                        </div>
                      )
                    ) : (
                      <div className="rs-hgrid">
                        {shown.map((it) => (
                          <ImpTile
                            key={it.id}
                            item={it}
                            on={selected.has(it.id)}
                            cur={!selectMode && cur?.id === it.id}
                            selectMode={selectMode}
                            onOpen={() => { setCur(it); if (it.r2_url) setLbId(it.id); }}
                            onPick={(shift) => pick(it, shift)}
                          />
                        ))}
                      </div>
                    )}
                    {!focused && rows.length > SECTION_CAP && (
                      <div className="rs-lnote">
                        <span>
                          Showing the latest {SECTION_CAP} of {rows.length} items.
                        </span>
                        <Chip
                          onClick={() => {
                            setFilter(a.id);
                            setConfirmDelete(false);
                          }}
                        >
                          View all {rows.length}
                        </Chip>
                      </div>
                    )}
                    {focused && rows.length > focusN && (
                      <div className="rs-lnote">
                        <span>
                          Showing {focusN} of {rows.length} items.
                        </span>
                        <Chip onClick={() => setFocusPage({ id: a.id, n: focusN + FOCUS_PAGE })}>
                          Show {Math.min(FOCUS_PAGE, rows.length - focusN)} more
                        </Chip>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {selectMode && (
              <Selbar
                count={selItems.length}
                breakdown={`${selImages.length} image${selImages.length === 1 ? "" : "s"} · ${selVideos.length} video${selVideos.length === 1 ? "" : "s"}`}
                why={
                  confirmRemove
                    ? "removing deletes the stored copies — the original posts stay put"
                    : mixed
                      ? "Bulk takes one kind at a time"
                      : undefined
                }
                onDone={exitSelect}
              >
                <Button variant="ghost" size="sm" disabled={!canBulk} onClick={useInBulk}>
                  Use in Bulk
                </Button>
                <Button variant="ghost" size="sm" disabled={!selItems.length || zipBusy} onClick={downloadSelected}>
                  {zipBusy ? "Zipping…" : "Download (zip)"}
                </Button>
                {confirmRemove ? (
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={removeBusy}
                    onClick={() => void removeItems(selItems.map((i) => i.id))}
                  >
                    {removeBusy ? "Removing…" : `Remove ${selItems.length} item${selItems.length === 1 ? "" : "s"}`}
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!selItems.length || removeBusy}
                    onClick={() => setRemoveArmedFor(selected)}
                  >
                    Remove…
                  </Button>
                )}
              </Selbar>
            )}
          </>
        )}
        <MediaLightbox
          items={flatVisible.filter((i) => i.r2_url).map((i) => ({
            id: i.id,
            url: i.r2_url as string,
            video: i.media_type === "video",
          }))}
          openId={lbId}
          onOpen={setLbId}
          topLeft={(it) => it.id.slice(0, 4)}
          topContext="library"
          keysLine="← → prev/next · esc close · space play · i inspector · D download"
        />
      </main>
      <aside className="rs-inspector">
        <div className="rs-captitle"><span className="rs-cap">Library</span></div>
        <div className="rs-insp-body">
          {selectMode && (
            <SelectionGroup
              images={selImages}
              videos={selVideos}
              mixed={mixed}
              accounts={new Set(selItems.map((i) => i.account_id)).size}
              onKeepImages={() => {
                setSelected(new Set(selImages.map((i) => i.id)));
              }}
            />
          )}
          {!selectMode && activeAccount && (
            <AccountPanel
              account={activeAccount}
              liveJob={liveJobOf(activeAccount.id)}
              itemCount={accountItemCount(activeAccount.id)}
              bytes={accountBytes(activeAccount.id)}
              now={now}
              limit={limit}
              busy={busy}
              cancelling={cancelling}
              confirmDelete={confirmDelete}
              deleting={deleting}
              onCheckNew={() => submit({ accountId: activeAccount.id })}
              onCancel={cancelImport}
              onAskRemove={() => setConfirmDelete(true)}
              onKeep={() => setConfirmDelete(false)}
              onRemove={deleteAccount}
            />
          )}
          {!selectMode && !activeAccount && cur && (
            <SelectedItem
              item={cur}
              accounts={accounts ?? []}
              removing={removeBusy}
              onRemove={() => void removeItems([cur.id])}
            />
          )}
          <Group title="Add account" tag={parsed ? PLATFORM_NAME[parsed.platform] : undefined}>
            <Label>Profile URL</Label>
            <div className="rs-url">
              <Input
                ref={urlRef}
                placeholder="instagram.com / tiktok.com / x.com …"
                value={url}
                spellCheck={false}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && parsed && !busy && consent) submit({ url });
                }}
              />
              <span className="det" style={parsed ? undefined : { color: "var(--rs-text-faint)" }}>
                {parsed ? (
                  <>
                    <PlatformIcon platform={parsed.platform} size={10} />{" "}
                    {PLATFORM_NAME[parsed.platform]}
                  </>
                ) : (
                  <>
                    <PlatformIcon platform="instagram" size={10} />
                    <PlatformIcon platform="tiktok" size={10} />
                    <PlatformIcon platform="x" size={10} />
                  </>
                )}
              </span>
            </div>
            {parsed ? (
              <Hint>
                Detected <b>@{parsed.handle}</b> · public profile
              </Hint>
            ) : (
              <Hint>Paste a profile URL. {limit} latest posts by default.</Hint>
            )}
            <div style={{ marginTop: 11 }}>
              <Label>How many of the latest posts</Label>
              <Select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                {LIMITS.map((n) => (
                  <option key={n} value={n}>
                    {n} posts
                  </option>
                ))}
              </Select>
              <Hint>
                Every photo and video is copied to your storage and stays here permanently.
                Re-running later adds only posts you don&apos;t already have.
              </Hint>
            </div>
            <div
              className={`rs-consent ${consent ? "on" : ""}`}
              onClick={toggleConsent}
              role="checkbox"
              aria-checked={consent}
            >
              <i>{consent ? "✓" : ""}</i>
              <span>
                I have the right to use this content. Imported media counts toward your storage.
              </span>
            </div>
            <div style={{ marginTop: 12 }}>
              <Button block disabled={!parsed || busy || !consent} hint="⌘⏎" onClick={() => submit({ url })}>
                {busy ? "Starting…" : `Import ${limit} posts`}
              </Button>
              {!busy && (!parsed || !consent) && (
                <BlockWhy>{!parsed ? "paste a public profile URL first" : "tick the rights confirmation first"}</BlockWhy>
              )}
            </div>
          </Group>
          {!hasAccounts && !migrationPending && (
            <Group title="What lands here">
              <table className="rs-kv">
                <tbody>
                  <tr>
                    <td>photos and videos</td>
                    <td>copied to storage</td>
                  </tr>
                  <tr>
                    <td>captions, post dates</td>
                    <td>kept</td>
                  </tr>
                  <tr>
                    <td>stories, reel covers</td>
                    <td>skipped</td>
                  </tr>
                </tbody>
              </table>
              <Hint>
                A first import of 30 posts usually finishes in 1–5 minutes. You can leave the page.
              </Hint>
            </Group>
          )}
        </div>
        {selectMode ? (
          <div className="rs-insp-foot">
            <Button block disabled={!canBulk} hint={mixed ? "mixed" : undefined} onClick={useInBulk}>
              Use {selItems.length} in Bulk
            </Button>
          </div>
        ) : !activeAccount && cur ? (
          <div className="rs-insp-foot">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
              <Button variant="ghost" disabled={!cur.r2_url} onClick={() => cur.r2_url && downloadUrl(cur.r2_url)}>
                Download
              </Button>
              <Button
                variant="ghost"
                disabled={!cur.post_url}
                onClick={() => cur.post_url && window.open(cur.post_url, "_blank")}
              >
                Open original ↗
              </Button>
            </div>
          </div>
        ) : null}
      </aside>
      <ToastHost />
    </div>
  );
}

// ── the account panel (inspector, when an account is focused) ──

function AccountPanel({
  account,
  liveJob,
  itemCount,
  bytes,
  now,
  limit,
  busy,
  cancelling,
  confirmDelete,
  deleting,
  onCheckNew,
  onCancel,
  onAskRemove,
  onKeep,
  onRemove,
}: {
  account: Account;
  liveJob?: Job;
  itemCount: number;
  bytes: number;
  now: number;
  limit: number;
  busy: boolean;
  cancelling: boolean;
  confirmDelete: boolean;
  deleting: boolean;
  onCheckNew: () => void;
  onCancel: (jobId: string) => void;
  onAskRemove: () => void;
  onKeep: () => void;
  onRemove: () => void;
}) {
  const scraping = liveJob?.status === "running";
  const firstImport = liveJob && itemCount === 0;
  return (
    <>
      <div className="rs-aprof">
        <Pfp platform={account.platform} src={account.avatar_url} size={46} />
        <span className="m">
          <span className="h">@{account.handle}</span>
          <span className="p">
            {PLATFORM_NAME[account.platform]} ·{" "}
            <a href={account.profile_url} target="_blank" rel="noreferrer">
              {account.profile_url.replace(/^https?:\/\/(www\.)?/, "")} ↗
            </a>
          </span>
        </span>
      </div>
      <div className="rs-astats" style={{ marginBottom: 15 }}>
        <div>
          <div className="k">Items</div>
          <div className="v">
            {firstImport ? `0 / ${liveJob?.requested ?? "?"}` : itemCount}
          </div>
        </div>
        <div>
          <div className="k">Stored</div>
          <div className="v">{bytes ? fmtGB(bytes) : "—"}</div>
        </div>
        <div>
          <div className="k">{liveJob ? "Elapsed" : "Checked"}</div>
          <div className="v">
            {liveJob
              ? fmtElapsed(liveJob.created_at, now)
              : account.last_synced_at
                ? fmtAgo(account.last_synced_at).replace(/^checked /, "")
                : "—"}
          </div>
        </div>
      </div>
      {liveJob && (
        <Group title="Import" tag="running">
          <div className="rs-lnote" style={{ padding: "0 0 8px" }}>
            <span className="bar">
              <i style={{ width: scraping ? "22%" : "66%" }} />
            </span>
            <span className="rs-tip" style={{ fontSize: 10 }}>
              {scraping ? "reading profile" : "copying media"}
            </span>
          </div>
          <Hint>
            Posts appear as tiles the moment each file lands. If the profile is large the first
            pass can take up to 5 minutes; nothing is lost if you navigate away.
          </Hint>
          <div style={{ marginTop: 11 }}>
            <Button block variant="ghost" disabled={cancelling} onClick={() => onCancel(liveJob.id)}>
              {cancelling ? "Cancelling…" : "Cancel import"}
            </Button>
          </div>
        </Group>
      )}
      <Group title="Maintain">
        <div className="rs-rowact">
          <span className="t2">Check for new posts</span>
          <span className="s">
            {liveJob
              ? "Available once the running import finishes."
              : `Fetches the latest ${limit} and adds only posts you don't already have. Nothing is re-downloaded, nothing is replaced.`}
          </span>
        </div>
        <Button block variant="ghost" disabled={busy || !!liveJob} onClick={onCheckNew}>
          Check for new posts
        </Button>
      </Group>
      <Group title="Remove">
        {confirmDelete ? (
          <div className="rs-conf">
            <h5>Remove @{account.handle}?</h5>
            <p>
              Deletes all <b>{itemCount} stored files</b>
              {bytes ? ` (${fmtGB(bytes)})` : ""} from your library. The original posts on{" "}
              {PLATFORM_NAME[account.platform]} are untouched. This can&apos;t be undone.
            </p>
            <div className="r">
              <Button variant="ghost" disabled={deleting} onClick={onKeep}>
                Keep
              </Button>
              <Button variant="danger" disabled={deleting} onClick={onRemove}>
                {deleting ? "Removing…" : "Remove account"}
              </Button>
            </div>
          </div>
        ) : (
          <>
            <Button block variant="ghost" disabled={!!liveJob} onClick={onAskRemove}>
              Remove account…
            </Button>
            <Hint>deletes the stored copies, not the original posts</Hint>
          </>
        )}
      </Group>
    </>
  );
}

// ── selection summary (inspector, select mode) ──

function SelectionGroup({
  images,
  videos,
  mixed,
  accounts,
  onKeepImages,
}: {
  images: Item[];
  videos: Item[];
  mixed: boolean;
  accounts: number;
  onKeepImages: () => void;
}) {
  const all = [...images, ...videos];
  const strip = all.slice(0, 6);
  const imgBytes = images.reduce((s, i) => s + (i.bytes ?? 0), 0);
  const vidBytes = videos.reduce((s, i) => s + (i.bytes ?? 0), 0);
  return (
    <Group title="Selection" tag={mixed ? "mixed" : undefined} tagBad={mixed}>
      <div className="rs-selstrip">
        {strip.map((i) => {
          const still = i.media_type === "video" ? i.poster_url : i.r2_url;
          return still ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i.id} src={thumbUrl(still, 200)} onError={thumbFallback} alt="" />
          ) : (
            <span key={i.id} className="more">
              vid
            </span>
          );
        })}
        {all.length > strip.length && <span className="more">+{all.length - strip.length}</span>}
      </div>
      <div style={{ marginTop: 11 }}>
        <table className="rs-kv">
          <tbody>
            <tr>
              <td>images</td>
              <td>
                {images.length}
                {imgBytes ? ` · ${(imgBytes / 1e6).toFixed(1)} MB` : ""}
              </td>
            </tr>
            <tr>
              <td>videos</td>
              <td>
                {videos.length}
                {vidBytes ? ` · ${(vidBytes / 1e6).toFixed(1)} MB` : ""}
              </td>
            </tr>
            <tr>
              <td>accounts</td>
              <td>{accounts}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {mixed ? (
        <Hint>
          A Bulk batch runs one media kind at a time. Drop the {videos.length} video
          {videos.length === 1 ? "" : "s"}, or the {images.length} image
          {images.length === 1 ? "" : "s"}, to send this to Bulk —{" "}
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              onKeepImages();
            }}
          >
            keep images only
          </a>
          .
        </Hint>
      ) : (
        <Hint>Download the selection as a zip, or send it straight to Bulk.</Hint>
      )}
    </Group>
  );
}

// ── one tile ──

function ImpTile({
  item,
  on,
  cur,
  selectMode,
  onOpen,
  onPick,
}: {
  item: Item;
  on: boolean;
  cur: boolean;
  selectMode: boolean;
  onOpen: () => void;
  onPick: (shift: boolean) => void;
}) {
  const url = item.r2_url;
  const failed = item.status === "failed";
  return (
    <GridTile
      url={url ?? undefined}
      selected={on}
      current={cur}
      skel={!url && !failed}
      fail={failed ? {
        word: "failed",
        reason: item.error?.includes("expired") ? "re-sync to retry" : (item.error ?? "re-sync to retry"),
      } : null}
      dragUrl={url ?? undefined}
      thumbWidth={400}
      renderMedia={url && item.media_type === "video"
        ? () => <LazyVideo src={url} poster={item.poster_url} thumbWidth={400} />
        : undefined}
      onOpen={() => {
        if (selectMode) {
          if (url) onPick(false);
        } else onOpen();
      }}
      onPick={url ? onPick : undefined}
      pickVisible={selectMode}
    />
  );
}

// ── selected-item detail (inspector) ──

function SelectedItem({
  item,
  accounts,
  removing,
  onRemove,
}: {
  item: Item;
  accounts: Account[];
  removing: boolean;
  onRemove: () => void;
}) {
  const url = item.r2_url;
  const account = accounts.find((a) => a.id === item.account_id);
  // per-item two-tier confirm — armed against ONE item id, so a different
  // item renders unarmed without any effect
  const [confirmFor, setConfirmFor] = useState<string | null>(null);
  const confirm = confirmFor === item.id;
  return (
    <Group title="Selected">
      <div className="rs-selstage">
        {url &&
          (item.media_type === "video" ? (
            <video src={url} muted loop playsInline controls preload="metadata" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(url, 400)} onError={thumbFallback} alt="" />
          ))}
      </div>
      {item.caption && (
        <div style={{ fontSize: "11.5px", lineHeight: 1.55, color: "var(--rs-text-dim)", marginBottom: 8 }}>
          {item.caption.length > 240 ? `${item.caption.slice(0, 240)}…` : item.caption}
        </div>
      )}
      <table className="rs-kv">
        <tbody>
          <tr>
            <td>account</td>
            <td>{account ? `@${account.handle}` : item.platform}</td>
          </tr>
          <tr>
            <td>type</td>
            <td>{item.media_type}</td>
          </tr>
          {item.posted_at && (
            <tr>
              <td>posted</td>
              <td>{new Date(item.posted_at).toLocaleDateString()}</td>
            </tr>
          )}
          {item.created_at && (
            <tr>
              <td>imported</td>
              <td>{new Date(item.created_at).toLocaleDateString()}</td>
            </tr>
          )}
          {item.width && item.height ? (
            <tr>
              <td>dimensions</td>
              <td>
                {item.width} × {item.height}
              </td>
            </tr>
          ) : null}
          {item.bytes ? (
            <tr>
              <td>size</td>
              <td>{(item.bytes / 1e6).toFixed(1)} MB</td>
            </tr>
          ) : null}
        </tbody>
      </table>
      {item.status === "failed" && item.error && <Hint bad>{item.error}</Hint>}
      <Hint>
        Drag it into Compose, Faceswap or a Video slot — or send it to Bulk from select mode.
      </Hint>
      {confirm ? (
        <div className="rs-conf">
          <h5>Remove this item?</h5>
          <p>
            Deletes the stored file{item.bytes ? ` (${(item.bytes / 1e6).toFixed(1)} MB)` : ""} from
            your library. The original post is untouched, and a re-sync won&apos;t bring it back.
          </p>
          <div className="r">
            <Button variant="ghost" disabled={removing} onClick={() => setConfirmFor(null)}>
              Keep
            </Button>
            <Button variant="danger" disabled={removing} onClick={onRemove}>
              {removing ? "Removing…" : "Remove item"}
            </Button>
          </div>
        </div>
      ) : (
        <Button block variant="ghost" onClick={() => setConfirmFor(item.id)}>
          Remove from library…
        </Button>
      )}
    </Group>
  );
}
