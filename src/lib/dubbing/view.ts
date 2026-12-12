// DB1 (2026-12-12, docs/changes/2026-12-12-dubbing.md): a dub as the browser gets it — PURE (scripts/dubbing-golden.mts).
// The stored entry plus where its file is played and downloaded (our own route, never ElevenLabs': the key stays here).
import type { DubItem } from "@/lib/dubbing/model";

export type DubView = DubItem & {
  /** the dubbed file to play (null until it is copied) */
  fileUrl: string | null;
  /** the same file as a download */
  downloadUrl: string | null;
};

export function dubView(d: DubItem): DubView {
  const file = d.state === "done" && d.ext ? `/api/voice/dubbing/${encodeURIComponent(d.id)}/file` : null;
  return { ...d, fileUrl: file, downloadUrl: file ? `${file}?download=1` : null };
}
