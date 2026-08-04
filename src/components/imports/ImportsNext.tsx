"use client";

// Imports — the per-account social media Library (Phase S). Paste a profile
// URL → Apify scrapes it → media streams to R2 → tiles land here live and
// are draggable into every generation surface (standard text/uri-list
// payload). Re-running an account = incremental sync (server dedupes).
//
// Live updates: Realtime on import_items/import_jobs + a 6 s fallback loop
// that calls /api/imports/reconcile (THE dev path — no Apify webhook without
// APP_URL) and /drain while anything is pending.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import JSZip from "jszip";
import RailShell from "@/components/rail/RailShell";
import SpendChip from "@/components/costs/SpendChip";
import Tabs from "@/components/ui/Tabs";
import Button from "@/components/ui/Button";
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

type Account = {
  id: string;
  platform: Platform;
  handle: string;
  profile_url: string;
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
};

const PLATFORM_TAG: Record<Platform, string> = { instagram: "IG", tiktok: "TT", x: "X" };
const LIMITS = [10, 30, 50, 100, 200];

type TypeFilter = "all" | "images" | "video";

function fmtElapsed(fromIso: string, now: number): string {
  const s = Math.max(0, Math.floor((now - new Date(fromIso).getTime()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export default function ImportsNext() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [filter, setFilter] = useState<string | null>(null); // account id
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [now, setNow] = useState(() => Date.now());
  const [sel, setSel] = useState<Item | null>(null);
  const [url, setUrl] = useState("");
  const [limit, setLimit] = useState(30);
  const [busy, setBusy] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [zipBusy, setZipBusy] = useState(false);
  const [acctOpen, setAcctOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    const db = createClient();
    const [a, j, i] = await Promise.all([
      db.from("import_accounts").select("*").order("created_at", { ascending: true }),
      db.from("import_jobs").select("id, account_id, status, requested, found, error, created_at").order("created_at", { ascending: false }).limit(50),
      db.from("import_items").select("id, account_id, platform, post_id, media_idx, media_type, post_url, caption, posted_at, r2_url, poster_url, status, error, bytes, width, height").order("posted_at", { ascending: false, nullsFirst: false }).limit(1000),
    ]);
    if (a.error?.message.includes("does not exist") || a.error?.code === "PGRST205") {
      setMigrationPending(true);
      setAccounts([]);
      return;
    }
    setMigrationPending(false);
    setAccounts((a.data as Account[]) ?? []);
    setJobs((j.data as Job[]) ?? []);
    setItems((i.data as Item[]) ?? []);
  }, []);

  useEffect(() => {
    queueMicrotask(load);
  }, [load]);

  // Realtime: any change to my import rows → debounced refetch.
  useEffect(() => {
    const db = createClient();
    let t: ReturnType<typeof setTimeout> | null = null;
    const kick = () => {
      if (t) clearTimeout(t);
      t = setTimeout(load, 700);
    };
    const ch = db
      .channel("imports-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "import_items" }, kick)
      .on("postgres_changes", { event: "*", schema: "public", table: "import_jobs" }, kick)
      .subscribe();
    return () => {
      if (t) clearTimeout(t);
      db.removeChannel(ch);
    };
  }, [load]);

  // Fallback loop (and the only dev path): while anything is live, reconcile+drain.
  const live =
    jobs.some((j) => j.status === "running" || j.status === "fetching") ||
    items.some((i) => i.status === "pending" || i.status === "fetching");
  const liveRef = useRef(false);
  useEffect(() => {
    liveRef.current = live;
  }, [live]);
  // Elapsed-timer tick, only while something is live.
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [live]);
  useEffect(() => {
    const id = setInterval(async () => {
      if (!liveRef.current) return;
      try {
        await fetch("/api/imports/reconcile", { method: "POST" });
      } catch {}
      load();
    }, 6000);
    return () => clearInterval(id);
  }, [load]);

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
  const visibleAccounts = (accounts ?? []).filter((a) => !filter || a.id === filter);
  const matchesType = (i: Item) =>
    typeFilter === "all" ||
    (typeFilter === "images" ? i.media_type === "image" : i.media_type === "video");
  const itemsOf = (accountId: string) =>
    items.filter((i) => i.account_id === accountId && matchesType(i));
  const visibleItems = items.filter(
    (i) => (!filter || i.account_id === filter) && matchesType(i),
  );

  // ── selection (Select → Download zip / Use in Bulk) ──
  const selItems = items.filter((i) => selected.has(i.id) && i.r2_url);
  const selKinds = new Set(selItems.map((i) => i.media_type));
  const canBulk = selItems.length > 0 && selKinds.size === 1;
  const toggleSelected = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const exitSelect = () => {
    setSelectMode(false);
    setSelected(new Set());
  };

  async function downloadSelected() {
    if (!selItems.length || zipBusy) return;
    setZipBusy(true);
    try {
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

  const activeAccount = (accounts ?? []).find((a) => a.id === filter) ?? null;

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
      setSel(null);
      load();
    } catch (e) {
      toast({ title: "Remove failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setDeleting(false);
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

  return (
    <div className="rs-app">
      <RailShell active="imports" />
      <main className="rs-main">
        <div className="rs-topbar">
          <span className="rs-crumb">
            Imports {activeAccount && <b>/ @{activeAccount.handle}</b>}
          </span>
          <span style={{ position: "relative" }}>
            <button
              type="button"
              className="rs-chip-template"
              onClick={() => setAcctOpen((o) => !o)}
            >
              {activeAccount ? (
                <>
                  <PlatformIcon platform={activeAccount.platform} />@{activeAccount.handle}
                </>
              ) : (
                `All accounts · ${(accounts ?? []).length}`
              )}
              <span style={{ color: "var(--rs-text-faint)" }}>▾</span>
            </button>
            <Popover open={acctOpen} onClose={() => setAcctOpen(false)} style={{ width: 300 }}>
              <PopoverHeader>
                <span className="rs-sectionhead">Accounts</span>
                <span
                  className="rs-mono"
                  style={{ marginLeft: "auto", fontSize: "var(--rs-t-tag)", color: "var(--rs-text-faint)" }}
                >
                  {(accounts ?? []).length}
                </span>
              </PopoverHeader>
              <PopoverItem
                on={filter === null}
                name="All accounts"
                meta={`${items.filter((i) => i.status === "done").length} items`}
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
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                      <PlatformIcon platform={a.platform} />@{a.handle}
                    </span>
                  }
                  meta={`${items.filter((i) => i.account_id === a.id && i.status === "done").length} items`}
                  onClick={() => {
                    setFilter(a.id);
                    setConfirmDelete(false);
                    setAcctOpen(false);
                  }}
                />
              ))}
              {(accounts ?? []).length === 0 && (
                <div style={{ padding: 12, fontSize: "var(--rs-t-chip)", color: "var(--rs-text-dim)" }}>
                  No accounts yet — paste a profile URL in the rail.
                </div>
              )}
            </Popover>
          </span>
          <span className="rs-spacer" />
          <SpendChip />
        </div>
        <div className="rs-scope">
          {(["images", "video"] as const).map((f) => (
            <Chip
              key={f}
              outline
              on={typeFilter === f}
              onClick={() => setTypeFilter((cur) => (cur === f ? "all" : f))}
            >
              {f[0].toUpperCase() + f.slice(1)}
            </Chip>
          ))}
          <span className="rs-spacer" />
          {selectMode ? (
            <>
              <span className="life">{selItems.length} selected</span>
              <button
                type="button"
                className="rs-btn"
                disabled={!selItems.length || zipBusy}
                onClick={downloadSelected}
              >
                {zipBusy ? "Zipping…" : "Download"}
              </button>
              <button
                type="button"
                className="rs-btn"
                disabled={!canBulk}
                title={
                  canBulk
                    ? selKinds.has("video")
                      ? "stage these videos in Bulk's frame-picker"
                      : "stage these images as Bulk sources"
                    : "select only images or only videos for bulk"
                }
                onClick={useInBulk}
              >
                Use in Bulk
              </button>
              <button type="button" className="rs-btn" onClick={exitSelect}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="rs-btn"
                disabled={!items.some((i) => i.r2_url)}
                onClick={() => setSelectMode(true)}
                title="pick items to download as a zip or send to Bulk"
              >
                Select
              </button>
              <span className="life">
                {visibleItems.filter((i) => i.status === "done").length} items ·{" "}
                {(visibleItems.reduce((s, i) => s + (i.bytes ?? 0), 0) / 1e9).toFixed(2)} GB
              </span>
            </>
          )}
        </div>
        <div className="rs-hlist">
          {accounts === null ? (
            <div className="rs-hempty">
              <div className="t">Loading…</div>
            </div>
          ) : migrationPending ? (
            <div className="rs-hempty">
              <div className="t">Imports needs its database tables.</div>
              <div className="d">run supabase/phase-s-imports.sql in the Supabase SQL editor</div>
            </div>
          ) : accounts.length === 0 ? (
            <div className="rs-hempty">
              <div className="t">No accounts yet — paste a profile URL in the rail to import its media.</div>
              <div className="d">instagram · tiktok · x — media lands here, drag it anywhere</div>
            </div>
          ) : (
            visibleAccounts.map((a) => {
              const job = jobOf(a.id);
              const scraping = job?.status === "running";
              const live = job && (scraping || job.status === "fetching");
              const rows = itemsOf(a.id);
              const done = rows.filter((i) => i.status === "done");
              return (
                <div key={a.id}>
                  <div className="rs-dayh">
                    <h4 style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <PlatformIcon platform={a.platform} size={11} />@{a.handle}
                    </h4>
                    {live && <span className="rs-livedot" aria-hidden />}
                    <span className="n">
                      {live
                        ? scraping
                          ? `scraping · ${job ? fmtElapsed(job.created_at, now) : ""} · usually 1–5 min`
                          : `fetching ${done.length}/${rows.length || job?.found || "?"}`
                        : `${done.length} item${done.length === 1 ? "" : "s"}${
                            a.last_synced_at
                              ? ` · synced ${new Date(a.last_synced_at).toLocaleDateString()}`
                              : ""
                          }`}
                      {job?.status === "failed" && job.error ? ` · failed: ${job.error}` : ""}
                    </span>
                    {live && !scraping && rows.length > 0 && (
                      <span className="rs-impbar" aria-hidden>
                        <i style={{ width: `${Math.round((done.length / rows.length) * 100)}%` }} />
                      </span>
                    )}
                    <span className="rs-spacer" />
                    {selectMode ? (
                      <button
                        type="button"
                        className="rs-btn"
                        onClick={() => {
                          const ids = rows.filter((i) => i.r2_url).map((i) => i.id);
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
                        Select all
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="rs-btn"
                        disabled={busy || !!live}
                        onClick={() => submit({ accountId: a.id })}
                        title={`checks the account's latest ${limit} posts and imports only the ones you don't have yet`}
                      >
                        {live ? "Running…" : "Check new"}
                      </button>
                    )}
                  </div>
                  {rows.length === 0 ? (
                    scraping ? (
                      // The scrape is running server-side — show it, don't look stuck.
                      <div className="rs-hgrid">
                        {Array.from({ length: Math.min(job?.requested ?? 8, 8) }).map((_, i) => (
                          <span key={i} className="rs-hc skel" aria-hidden />
                        ))}
                      </div>
                    ) : (
                      <div className="rs-hempty">
                        <div className="t">
                          {live
                            ? "waiting for the scrape…"
                            : typeFilter !== "all"
                              ? `no ${typeFilter} in this account`
                              : "nothing imported yet"}
                        </div>
                      </div>
                    )
                  ) : (
                    <div className="rs-hgrid">
                      {rows.map((it) => (
                        <ImpTile
                          key={it.id}
                          item={it}
                          sel={selectMode ? selected.has(it.id) : sel?.id === it.id}
                          checked={selectMode && selected.has(it.id)}
                          onSelect={() =>
                            selectMode
                              ? it.r2_url && toggleSelected(it.id)
                              : setSel(it)
                          }
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </main>
      <aside className="rs-inspector">
        <Tabs
          tabs={[{ id: "imports", label: "Imports" }] as const}
          active="imports"
          onSelect={() => {}}
        />
        <div className="rs-insp-body">
          <Group title="Add account" tag={parsed ? PLATFORM_TAG[parsed.platform] : undefined}>
            <Label>Profile URL</Label>
            <Input
              placeholder="instagram.com/…  tiktok.com/@…  x.com/…"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && parsed && !busy) submit({ url });
              }}
            />
            <div style={{ marginTop: 8 }}>
              <Label>Posts to pull (latest)</Label>
              <Select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                {LIMITS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </div>
            <div style={{ marginTop: 8 }}>
              <Button block disabled={!parsed || busy} onClick={() => submit({ url })}>
                {busy ? "Starting…" : parsed ? `Import @${parsed.handle}` : "Import"}
              </Button>
            </div>
            <Hint>
              only import accounts you own or have rights to use — media is
              copied to your private library
            </Hint>
          </Group>
          {activeAccount && (
            <Group title="Account" tag={PLATFORM_TAG[activeAccount.platform]}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <PlatformIcon platform={activeAccount.platform} size={15} />
                <a
                  href={activeAccount.profile_url}
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: "13px", fontWeight: 600, color: "var(--rs-text)", textDecoration: "none" }}
                >
                  @{activeAccount.handle} ↗
                </a>
              </div>
              <table className="rs-kv">
                <tbody>
                  <tr>
                    <td>items</td>
                    <td>
                      {items.filter((i) => i.account_id === activeAccount.id && i.status === "done").length}
                      {" · "}
                      {(
                        items
                          .filter((i) => i.account_id === activeAccount.id)
                          .reduce((s, i) => s + (i.bytes ?? 0), 0) / 1e9
                      ).toFixed(2)}{" "}
                      GB
                    </td>
                  </tr>
                  <tr>
                    <td>last checked</td>
                    <td>
                      {activeAccount.last_synced_at
                        ? new Date(activeAccount.last_synced_at).toLocaleString()
                        : "—"}
                    </td>
                  </tr>
                </tbody>
              </table>
              <div style={{ marginTop: 8 }}>
                <Button
                  block
                  variant="ghost"
                  disabled={busy || jobs.some((j) => j.account_id === activeAccount.id && (j.status === "running" || j.status === "fetching"))}
                  onClick={() => submit({ accountId: activeAccount.id })}
                >
                  Check for new posts
                </Button>
                <Hint>
                  re-scrapes the latest {limit} posts — only ones you don&apos;t
                  already have are added, nothing is duplicated
                </Hint>
              </div>
              <div style={{ marginTop: 8 }}>
                {confirmDelete ? (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
                    <button
                      type="button"
                      className="rs-btn rs-btn-danger"
                      disabled={deleting}
                      onClick={deleteAccount}
                    >
                      {deleting ? "Removing…" : "Yes, remove"}
                    </button>
                    <button
                      type="button"
                      className="rs-btn"
                      disabled={deleting}
                      onClick={() => setConfirmDelete(false)}
                    >
                      Keep it
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="rs-btn rs-btn-danger rs-btn-block"
                    onClick={() => setConfirmDelete(true)}
                  >
                    Remove account…
                  </button>
                )}
                {confirmDelete && (
                  <Hint bad>
                    deletes @{activeAccount.handle} and its{" "}
                    {items.filter((i) => i.account_id === activeAccount.id).length} imported files
                    from storage — the original posts stay on {activeAccount.platform}
                  </Hint>
                )}
              </div>
            </Group>
          )}
          {sel && <SelectedItem item={sel} />}
        </div>
      </aside>
      <ToastHost />
    </div>
  );
}

function ImpTile({
  item,
  sel,
  checked,
  onSelect,
}: {
  item: Item;
  sel: boolean;
  checked?: boolean;
  onSelect: () => void;
}) {
  const url = item.r2_url;
  return (
    <button
      type="button"
      className={`rs-hc ${sel ? "sel" : ""} ${!url && item.status !== "failed" ? "skel" : ""}`}
      onClick={onSelect}
      draggable={!!url}
      onDragStart={(e) => {
        if (!url) return;
        e.dataTransfer.setData("text/uri-list", url);
        e.dataTransfer.setData("text/plain", url);
      }}
    >
      {url ? (
        item.media_type === "video" ? (
          <LazyVideo src={url} poster={item.poster_url} />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(url, 400)} onError={thumbFallback} alt="" loading="lazy" />
        )
      ) : (
        <span
          className="rs-mono"
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: "center",
            fontSize: 10,
            color: "var(--rs-text-faint)",
          }}
        >
          {item.status === "failed" ? "failed" : "fetching…"}
        </span>
      )}
      {checked && (
        <span className="ck" aria-hidden>
          ✓
        </span>
      )}
      <span className="ov">
        <span className="d">
          {item.media_type}
          {item.posted_at ? ` · ${new Date(item.posted_at).toLocaleDateString()}` : ""}
        </span>
      </span>
    </button>
  );
}

function SelectedItem({ item }: { item: Item }) {
  const url = item.r2_url;
  const kv: [string, string][] = [
    ["platform", item.platform],
    ["type", item.media_type],
  ];
  if (item.posted_at) kv.push(["posted", new Date(item.posted_at).toLocaleString()]);
  if (item.width && item.height) kv.push(["size", `${item.width} × ${item.height}`]);
  if (item.bytes) kv.push(["file", `${(item.bytes / 1e6).toFixed(1)} MB`]);
  return (
    <Group title="Selected">
      <div className="rs-selstage">
        {url &&
          (item.media_type === "video" ? (
            <video src={url} autoPlay muted loop playsInline controls preload="metadata" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(url, 800)} onError={thumbFallback} alt="" />
          ))}
      </div>
      {item.caption && (
        <div style={{ fontSize: "12px", lineHeight: 1.45, color: "var(--rs-text-dim)", marginBottom: 8 }}>
          {item.caption.length > 240 ? `${item.caption.slice(0, 240)}…` : item.caption}
        </div>
      )}
      <table className="rs-kv">
        <tbody>
          {kv.map(([k, v]) => (
            <tr key={k}>
              <td>{k}</td>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {item.status === "failed" && item.error && <Hint bad>{item.error}</Hint>}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7, marginTop: 8 }}>
        <button type="button" className="rs-btn" disabled={!url} onClick={() => url && downloadUrl(url)}>
          Download
        </button>
        <button
          type="button"
          className="rs-btn"
          disabled={!item.post_url}
          onClick={() => item.post_url && window.open(item.post_url, "_blank")}
        >
          Open post
        </button>
      </div>
      <Hint>drag any tile into Compose, Faceswap, Video or the pinboard</Hint>
    </Group>
  );
}
