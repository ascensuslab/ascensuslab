// The one error the trending routes answer as-is. `status` is OUR answer's HTTP status — 502 the agency failed or refused
// us, 504 it timed out, 404 the item is gone, 422 nothing to copy — and `message` says what happened in words, never a key
// or a signed URL. `id`: the item a batch copy failed on, so the page can name it and drop it.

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
