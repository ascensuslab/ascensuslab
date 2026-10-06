import { NextRequest, NextResponse } from "next/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { getCatalogEntry, getModel } from "@/lib/models/catalog";
import { estimateUsd, validateInputs } from "@/lib/models/validate";
import { estimableInputs, type ModelEstimateAnswer } from "@/components/models/modelsView";

// Models — what a run would cost, for the Models page's run column (docs/MODELS.md §5 "As built — F", 2026-10-07). The
// page asks on every change of the form (debounced 300 ms); nothing is written, nothing is sent to the provider.
//   POST { model, inputs } → ModelEstimateAnswer
//     { ok: true, estimate, body }  the inputs pass validateInputs — the estimate on the exact body a run would send
//     { ok: false, errors, estimate? }  every reason a run would be refused (validateInputs' words), and the estimate
//          read off the inputs no error names (so the column shows a price while the form is being filled)
// 401 not signed in · 400 no model · 404 a model the catalog does not hold · 502 its inputs could not be read.
// An input clip's length is not measured here (the run core does it at Run): an input-duration model's estimate
// reads its quoted length and is marked estimated. Never cached.

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const id = body && typeof body.model === "string" ? body.model.trim() : "";
    if (!id) {
      const answer: ModelEstimateAnswer = { ok: false, errors: ["send { model, inputs }"] };
      return NextResponse.json(answer, { status: 400, headers: NO_STORE });
    }
    if (!getCatalogEntry(id)) {
      const answer: ModelEstimateAnswer = { ok: false, errors: ["unknown model"] };
      return NextResponse.json(answer, { status: 404, headers: NO_STORE });
    }
    const model = await getModel(id);
    if (!model) {
      const answer: ModelEstimateAnswer = { ok: false, errors: ["this model's inputs could not be read right now — try again"] };
      return NextResponse.json(answer, { status: 502, headers: NO_STORE });
    }
    const inputs = body?.inputs ?? {};
    const checked = validateInputs(model, inputs, { userId: user.id });
    let answer: ModelEstimateAnswer;
    if (checked.ok) {
      answer = { ok: true, estimate: estimateUsd(model, checked.body), body: checked.body };
    } else {
      let estimate;
      try {
        estimate = estimateUsd(model, estimableInputs(model, inputs, checked.errors));
      } catch {
        estimate = undefined; // a price that cannot be read stays out; the errors still answer
      }
      answer = { ok: false, errors: checked.errors, ...(estimate ? { estimate } : {}) };
    }
    return NextResponse.json(answer, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}
