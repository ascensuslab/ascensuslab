// The (app) group's loading boundary (OP2, PF-2, 2026-12-07). With it Next prefetches each dynamic page's shell, so a
// click in the Strip or the tab bar paints at once (the shell stays, the page area shows this thin bar) instead of
// waiting for middleware + the page's server pass before anything changes. One file covers every section: the nearest
// boundary above a nested page (history/[run], characters/[id], …) is this one. Nothing reads data here.

import "@/components/shell/pageLoading.css";

export default function Loading() {
  return (
    <div className="pg-loading" role="status" aria-live="polite" aria-label="Loading">
      <span className="pg-loading-bar" />
    </div>
  );
}
