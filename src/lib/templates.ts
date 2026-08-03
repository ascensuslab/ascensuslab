// Character templates — client-side type + CRUD against /api/templates.
// Extracted from StudioWorkspace (Phase R2 of the redesign): the template
// picker (top bar), detailer LoRA quick-fill, video candidates, faceswap
// character picker and /bulk all consume this shape.

export type TemplateDetailer = {
  prompt?: string;
  loraUrl?: string;
  loraName?: string;
  loraStrength?: number;
  noLora?: boolean;
  steps?: number;
  cfg?: number;
  denoise?: number;
  sampler?: string;
  scheduler?: string;
  expand?: number;
  blurRadius?: number;
  threshold?: number;
  megapixels?: number;
};

export type Template = {
  id: string;
  name: string;
  hf_url: string;
  strength: number;
  trigger: string;
  features: string;
  steps: number;
  cfg: number;
  denoise: number;
  sampler: string;
  scheduler: string;
  turbo_lora_strength: number;
  mp: number;
  detailer: TemplateDetailer | null;
};

/** What a template captures (Daniel's exact list) — the save payload shape. */
export type TemplateFields = {
  hfUrl: string;
  strength: number;
  trigger: string;
  features: string;
  steps: number;
  cfg: number;
  denoise: number;
  sampler: string;
  scheduler: string;
  turboLoraStrength: number;
  mp: number;
  detailer: TemplateDetailer | null;
};

export async function fetchTemplates(): Promise<{
  templates: Template[];
  migrationPending: boolean;
}> {
  const res = await fetch("/api/templates", { cache: "no-store" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "failed to load templates");
  return {
    templates: data.templates ?? [],
    migrationPending: Boolean(data.migrationPending),
  };
}

export async function saveTemplateApi(
  fields: TemplateFields,
  name: string,
  existingId?: string,
): Promise<Template> {
  const res = await fetch("/api/templates", {
    method: existingId ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: existingId,
      name,
      ...fields,
      trigger: fields.trigger || name,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "save failed");
  return data.template as Template;
}

export async function deleteTemplateApi(id: string): Promise<void> {
  await fetch("/api/templates", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
}
