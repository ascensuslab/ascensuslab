import StudioHeader from "@/components/StudioHeader";
import DescribesHistory from "@/components/DescribesHistory";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { reconcileUserGenerations } from "@/lib/generations";
import { reconcileUserDescribes } from "@/lib/describes";

export const dynamic = "force-dynamic";

type Params = {
  seed?: number;
  steps?: number;
  cfg?: number;
  sampler?: string;
  scheduler?: string;
  width?: number;
  height?: number;
} | null;

type Generation = {
  id: string;
  status: string;
  model: string | null;
  mode: string | null;
  sampler_backend: string | null;
  prompt: string | null;
  params: Params;
  image_urls: string[] | null;
  error: string | null;
  created_at: string;
};

export default async function HistoryPage() {
  // RLS scopes this to the signed-in user; middleware guarantees a session.
  const supabase = await createClient();

  // Rescue stuck rows before rendering, so history never shows a phantom
  // "processing" for a job that actually finished (bounded: non-terminal
  // rows only, usually zero).
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    const admin = createAdminClient();
    await Promise.all([
      reconcileUserGenerations(admin, user.id).catch(() => {}),
      reconcileUserDescribes(admin, user.id).catch(() => {}), // absent until the Phase G migration runs
    ]);
  }

  const { data } = await supabase
    .from("generations")
    .select(
      "id, status, model, mode, sampler_backend, prompt, params, image_urls, error, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(200);

  const gens = (data ?? []) as Generation[];

  return (
    <div className="wrap">
      <StudioHeader />

      <DescribesHistory />

      {gens.length === 0 ? (
        <div className="placeholder">
          No generations yet — head back to the studio and make one.
        </div>
      ) : (
        <div className="history-list">
          {gens.map((g) => (
            <div key={g.id} className={`hist-row hist--${g.status}`}>
              <div className="hist-img">
                {g.image_urls?.[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <a href={g.image_urls[0]} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={g.image_urls[0]} alt={g.prompt ?? ""} loading="lazy" />
                  </a>
                ) : (
                  <span className="hist-noimg">
                    {g.status === "failed" ? "failed" : "…"}
                  </span>
                )}
              </div>
              <div className="hist-meta">
                <p className="hist-prompt">{g.prompt || <em>(no prompt)</em>}</p>
                <p className="hist-params">
                  {[
                    g.model,
                    g.mode,
                    g.sampler_backend,
                    g.params?.sampler,
                    g.params?.scheduler,
                    g.params?.steps != null ? `${g.params.steps} steps` : null,
                    g.params?.cfg != null ? `cfg ${g.params.cfg}` : null,
                    g.params?.seed != null ? `seed ${g.params.seed}` : null,
                    g.params?.width && g.params?.height
                      ? `${g.params.width}×${g.params.height}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p className="hist-date">
                  <span className={`hist-status hist-status--${g.status}`}>
                    {g.status}
                  </span>
                  {" · "}
                  {new Date(g.created_at).toLocaleString()}
                  {g.error ? ` · ${g.error}` : ""}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
