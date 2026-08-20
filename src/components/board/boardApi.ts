// MotionBoard (Phase Z7) — typed client for the /api/board* routes plus the
// client-side zip used by the board's exports. Shared by BoardPage (deps) and
// SendToBoardChip (batch → board picker).

import {
  BoardConflictError,
  type BoardListing,
  type BoardState,
} from "@/components/board/motionboard";

async function jfetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `HTTP ${res.status}`);
  return data as T;
}

export async function listBoards(): Promise<BoardListing[]> {
  const d = await jfetch<{ boards: { id: string; name: string; cardCount: number }[] }>(
    "/api/board/list",
    { cache: "no-store" },
  );
  return d.boards;
}

export async function loadBoard(id: string): Promise<{ state: BoardState; rev: number }> {
  const d = await jfetch<{ data: BoardState; rev: number }>(`/api/board?id=${id}`, {
    cache: "no-store",
  });
  return { state: d.data, rev: d.rev ?? 0 };
}

/** Optimistic save (Z7b): throws BoardConflictError when another writer
 *  (batch import, second tab) bumped the rev — caller reloads the board. */
export async function saveBoard(id: string, state: BoardState, baseRev: number): Promise<number> {
  const res = await fetch("/api/board", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, data: state, baseRev }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; rev?: number };
  if (res.status === 409) throw new BoardConflictError(data.rev ?? baseRev + 1);
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data.rev ?? baseRev + 1;
}

export function saveBeacon(id: string, state: BoardState, baseRev: number): void {
  try {
    navigator.sendBeacon(
      "/api/board",
      new Blob([JSON.stringify({ id, data: state, baseRev })], { type: "application/json" }),
    );
  } catch {
    /* page is going away — best effort */
  }
}

export async function createBoard(name: string): Promise<string> {
  const d = await jfetch<{ id: string }>("/api/board/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  return d.id;
}

export async function deleteBoard(id: string): Promise<void> {
  await jfetch("/api/board/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
}

export async function importToBoard(
  id: string,
  items: { url: string; kind?: "video" | "image"; name?: string; x?: number; y?: number }[],
): Promise<number> {
  const d = await jfetch<{ added: number }>("/api/board/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, items }),
  });
  return d.added;
}

export async function trimVideo(
  url: string,
  start: number,
  end: number,
): Promise<{ url: string }> {
  return jfetch<{ url: string }>("/api/board/trim", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, start, end }),
  });
}

/** Client zip with the app-wide CORS/cache workaround (unique cache-buster
 *  forces an edge MISS so the copy carries CORS headers), 3 attempts each.
 *  Names are deduped; an optional manifest.json rides along. Unfetchable
 *  files are SKIPPED (returned as a count) — one dead R2 object that lazy
 *  loading never flagged must not abort the whole export. Throws only when
 *  nothing could be fetched. */
export async function zipFiles(
  items: { url: string; name: string }[],
  zipName: string,
  manifest?: unknown,
): Promise<{ skipped: number }> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const used = new Set<string>();
  const dedupe = (name: string) => {
    let cand = name;
    let i = 2;
    while (used.has(cand.toLowerCase())) {
      const dot = name.lastIndexOf(".");
      cand = dot > 0 ? `${name.slice(0, dot)}-${i}${name.slice(dot)}` : `${name}-${i}`;
      i++;
    }
    used.add(cand.toLowerCase());
    return cand;
  };
  const MAX_ZIP_BYTES = 1_200 * 1024 * 1024; // blobs + the zip both live in memory
  let totalBytes = 0;
  let added = 0;
  let skipped = 0;
  for (let i = 0; i < items.length; i++) {
    const raw = items[i].url;
    const url = `${raw}${raw.includes("?") ? "&" : "?"}cors=${Date.now()}-${i}`;
    let blob: Blob | null = null;
    for (let attempt = 1; attempt <= 3 && !blob; attempt++) {
      try {
        const res = await fetch(url, { cache: "reload", mode: "cors" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        blob = await res.blob();
      } catch {
        if (attempt === 3) break; // dead/missing file — skip, don't abort
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
    if (!blob) {
      skipped++;
      continue;
    }
    totalBytes += blob.size;
    if (totalBytes > MAX_ZIP_BYTES) {
      throw new Error("zip would exceed ~1.2GB — export fewer items at a time");
    }
    zip.file(dedupe(items[i].name), blob);
    added++;
  }
  if (added === 0) throw new Error("none of the selected files could be fetched");
  if (manifest !== undefined) zip.file("manifest.json", JSON.stringify(manifest, null, 2));
  const out = await zip.generateAsync({ type: "blob" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(out);
  a.download = `${zipName}-${new Date().toISOString().slice(0, 10)}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
  return { skipped };
}
