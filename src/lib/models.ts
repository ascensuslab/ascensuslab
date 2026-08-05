// Models (design drop 9): shared types + pure helpers used by both the API
// routes and the client (picker "already in" computation). A model_items row
// is a denormalized SNAPSHOT — the model page renders from it alone; the soft
// FKs only power live links (Open the run) and the account-removal cascade.

export type ModelSource = "generated" | "ig" | "tt" | "x" | "uploaded";

export type ModelRow = {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
};

export type ModelItemRow = {
  id: string;
  model_id: string;
  source: ModelSource;
  ref_key: string;
  generation_id: string | null;
  media_idx: number;
  import_item_id: string | null;
  source_account_id: string | null;
  upload_id: string | null;
  media_type: "image" | "video";
  media_url: string;
  poster_url: string | null;
  post_url: string | null;
  caption: string | null;
  posted_at: string | null;
  source_platform: string | null;
  source_handle: string | null;
  source_avatar_url: string | null;
  bytes: number;
  width: number | null;
  height: number | null;
  created_at: string;
};

/** platform column value (imports) → model_items.source */
export const SOURCE_OF_PLATFORM: Record<string, Exclude<ModelSource, "generated" | "uploaded">> = {
  instagram: "ig",
  tiktok: "tt",
  x: "x",
};

export const refKeyOfImport = (importItemId: string) => `imp:${importItemId}`;
export const refKeyOfGeneration = (generationId: string, mediaIdx: number) =>
  `gen:${generationId}:${mediaIdx}`;
export const refKeyOfUpload = (uploadId: string) => `upl:${uploadId}`;

export const isSourceBucket = (s: ModelSource) => s !== "generated";

/** "source account removed" — the callout/tag state on imported items. */
export const sourceRemoved = (it: Pick<ModelItemRow, "source" | "import_item_id">) =>
  (it.source === "ig" || it.source === "tt" || it.source === "x") && !it.import_item_id;

export function fmtGb(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  return bytes > 0 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : "0 MB";
}
