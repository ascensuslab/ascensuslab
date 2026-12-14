// DB1 → DB4 (2026-12-14, docs/changes/2026-12-14-dubbing-page-out.md): ElevenLabs Dubbing's answers read — PURE
// (scripts/dubbing-golden.mts). The client is the voice engine's (lib/voiceEngine/dubV2.ts); the Dubbing page's own
// client was here and went with the page.

/** ElevenLabs' refusal body → "[code]: message" (its JSON `detail.status` / `detail.message`, a 422's `msg` list). */
export function elRefusalText(body: string): { code: string | null; message: string } {
  try {
    const j = JSON.parse(body) as { detail?: unknown };
    const d = j?.detail;
    if (typeof d === "string") return { code: null, message: d.slice(0, 300) };
    if (Array.isArray(d)) return { code: null, message: d.map((x) => (x && typeof x === "object" ? String((x as { msg?: unknown }).msg ?? "") : "")).filter(Boolean).join("; ").slice(0, 300) };
    if (d && typeof d === "object") {
      const o = d as { status?: unknown; message?: unknown };
      return { code: typeof o.status === "string" ? o.status : null, message: typeof o.message === "string" ? o.message.slice(0, 300) : "" };
    }
  } catch {
    /* plain text */
  }
  return { code: null, message: body.slice(0, 300) };
}

export type ElError = { code: string; message: string } | null;
export type ElProject = {
  project_id: string;
  status: string;
  source_language: string | null;
  media: { duration_s: number | null; has_video: boolean | null } | null;
  language_ids: string[];
  error: ElError;
};

const errOf = (v: unknown): ElError => {
  const o = v as { code?: unknown; message?: unknown } | null;
  return o && typeof o === "object" ? { code: typeof o.code === "string" ? o.code : "", message: typeof o.message === "string" ? o.message : "" } : null;
};
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);

/** A project as ElevenLabs answers it → the fields Lab reads. */
export function elProjectOf(j: Record<string, unknown>, id: string): ElProject {
  const m = j.media as { duration_s?: unknown; has_video?: unknown } | null | undefined;
  return {
    project_id: typeof j.project_id === "string" && j.project_id ? j.project_id : id,
    status: typeof j.status === "string" ? j.status : "",
    source_language: typeof j.source_language === "string" && j.source_language ? j.source_language : null,
    media: m && typeof m === "object" ? { duration_s: typeof m.duration_s === "number" && m.duration_s > 0 ? m.duration_s : null, has_video: typeof m.has_video === "boolean" ? m.has_video : null } : null,
    language_ids: strs(j.language_ids),
    error: errOf(j.error),
  };
}
