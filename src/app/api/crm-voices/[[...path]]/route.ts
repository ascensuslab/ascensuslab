import { NextResponse, type NextRequest } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { BRAND } from "@/lib/brand";
import { isNotConnected } from "@/lib/crmVoices/model";
import { CRM_TIMEOUTS, GET_ROUTES, POST_ROUTES, crmVoicesCall, forwardBody, forwardQuery, type CrmAnswer } from "@/lib/crmVoices/server";
import { isClientEmail } from "@/lib/trending/hubAuto";
import { clientDomains } from "@/lib/voice/gate";

// CV1 (2026-12-20, docs/changes/2026-12-20-crm-shared-voices.md): the character Voice tab's ONE door to the CRM's
// marketing voice studio (the shared database). Server-to-server with CRM_LAB_VOICES_KEY (src/lib/crmVoices/server.ts).
//   GET  /api/crm-voices            → the CRM's models + voices
//   GET  /api/crm-voices/options    → the studio's options
//   GET  /api/crm-voices/line?voice_id=&text=&language=   → the line's default engine
//   GET  /api/crm-voices/history?model=&trash=&limit=&cursor=
//   POST /api/crm-voices/transcribe | voice-note | tts | history   (member = the signed-in person, set HERE)
// Session auth; a client account (the hub's client domains) → 404 like a missing route (client accounts never see the
// agency's voices — the same rule as /api/trending/voices). Never cached.

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
const notFound = () => NextResponse.json({ error: "not_found" }, { status: 404, headers: NO_STORE });

async function gate() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return { user: null, refusal } as const;
  if (isClientEmail(user.email, clientDomains(BRAND.clientEmailDomain))) return { user: null, refusal: notFound() } as const;
  return { user, refusal: null } as const;
}

// Not connected (no key, the CRM not configured, the key refused) is a STATE, not a failure: answered 200 { off: true, code }
// so a Lab without the key shows "Voice studio not connected yet" with no red line in the console (the OP5a rule:
// /api/trending/voices answers VOICES_OFF the same way). The client reads `off` as not connected.
const answer = (out: CrmAnswer, body: Record<string, unknown> = out.body) =>
  isNotConnected(out.body.code)
    ? NextResponse.json({ ...body, off: true }, { status: 200, headers: NO_STORE })
    : NextResponse.json(body, { status: out.status, headers: NO_STORE });

const routeOf = async (ctx: { params: Promise<{ path?: string[] }> }) => ((await ctx.params).path ?? []).join("/");

export async function GET(req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) {
  const { user, refusal } = await gate();
  if (!user) return refusal;
  const name = await routeOf(ctx);
  const r = GET_ROUTES[name];
  if (!r) return notFound();
  try {
    const out = await crmVoicesCall({ method: "GET", path: r.path, query: forwardQuery(req.nextUrl.searchParams, r.params), timeoutMs: CRM_TIMEOUTS.read });
    // the models' answer also says who is signed in (the history's "(you)" and who may trash a row)
    const body = name === "" ? { ...out.body, me: (user.email ?? "").trim().toLowerCase() || null } : out.body;
    return answer(out, body);
  } catch (err) {
    return failed(err);
  }
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) {
  const { user, refusal } = await gate();
  if (!user) return refusal;
  const name = await routeOf(ctx);
  const r = POST_ROUTES[name];
  if (!r) return notFound();
  const email = (user.email ?? "").trim().toLowerCase();
  if (!email) return NextResponse.json({ error: "Your login has no email: the CRM signs every voice with one." }, { status: 403, headers: NO_STORE });
  const raw = await req.json().catch(() => null);
  const body = forwardBody(name, raw, { email, name: user.actorName?.trim() || email });
  if (!body) return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  try {
    const out = await crmVoicesCall({ method: "POST", path: r.path, body, timeoutMs: r.timeoutMs });
    return answer(out);
  } catch (err) {
    return failed(err);
  }
}
