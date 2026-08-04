// Full-quality download of a storage URL (moved from Lightbox at the
// history-Download work — shared by the lightbox and the history rail).
export async function downloadUrl(raw: string) {
  try {
    // cache-busting query forces an edge MISS so the copy has CORS headers
    const url = `${raw}${raw.includes("?") ? "&" : "?"}cors=${Date.now()}`;
    const res = await fetch(url, { cache: "reload", mode: "cors" });
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = raw.split("/").pop()?.split("?")[0] || "result";
    a.click();
    URL.revokeObjectURL(a.href);
  } catch {
    window.open(raw, "_blank"); // fallback: at least show it
  }
}
