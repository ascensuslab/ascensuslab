// Client zip (browser only) — the one helper every "Download zip" button uses: Studio › Image's
// rail, the carousel lightbox, Trending's selection bar and its highlights. It lived in the
// Board's API client and moved here on 2026-10-06 when the Board and Describe pages were
// removed (Daniel's decision); the code is unchanged.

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
