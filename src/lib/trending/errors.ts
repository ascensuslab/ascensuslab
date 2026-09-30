// Trending (2026-09-30) — the one error the trending routes answer as-is (source.ts, agency.ts,
// copy.ts throw it). `status` is OUR answer's HTTP status — 502 the agency failed or refused us, 504 it
// timed out, 404 the item is gone, 422 nothing to copy — and `message` says what happened in words,
// never a key or a signed URL. `id` (multi-select, 2026-09-30): the item a batch copy failed on, so the page
// can name it and drop it when it is gone.

export class TrendingSourceError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly id?: string,
  ) {
    super(message);
    this.name = "TrendingSourceError";
  }
}
