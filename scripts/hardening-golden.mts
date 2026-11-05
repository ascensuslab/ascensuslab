// H1 lockdown golden (opus5-changes/2026-10-24-hardening/h1) — offline, free, NO network, nothing written anywhere.
//   A  the media allowlist (lib/mediaTypes): pictures / videos / sound taken with the server's extension; SVG, HTML,
//      XML, JS, CSS, octet-stream, no type refused in plain words; the storable set (r2.ts's last guard)
//   B  where it applies: the MCP presign (refusals, the TYPE's extension whatever the filename, the Content-Type
//      SIGNED), the REST presign route's source, a model run's data: inputs (validateInputs — an "any" slot too),
//      a mirrored provider output (mirrorFileType), r2's storableTypeOrThrow
//   C  the cross-site rule (lib/crossSite) as a pure function: same-origin / none / no header taken; same-site,
//      cross-site, a foreign or "null" Origin refused; GET / HEAD / OPTIONS and the machine paths exempt; the
//      middleware's public list and isMachineApiPath in step; the matcher covers every /api path; LH1's legacy-host
//      redirect (browser paths on an old host → the app's host, 308, first; machine paths served; the app host never);
//      TH2 (2026-11-01): the browser-navigation /api paths (the Trend Hub OAuth start + callback) reach their route without
//      a session — the middleware run offline: start and the callback go on, /api/trending/hub cross-site POST 403, an
//      unlisted /api path 401 — and each route sends a browser without a session to /login itself (302)
//   D  the own-file parser (lib/storagePath): the %2e%2e case (and its cousins) refused everywhere it is used —
//      isUnderStoragePrefix, isOwnStorageFile, upscaleStart.ownStoragePathError, media.isOwnStorageUrl (and through it
//      wan/request.readWanJob and the GPU builder), trimClip (the caller's own, before ffmpeg), the routes' sources
//   E  the session gate's shape (apiRoute): failed() answers a SessionRefusal's own status; every session route opens
//      with requireActiveUser (none still calls requireUser + unauthorized); trimServer's -protocol_whitelist
//   F  next.config: the security headers on every path, the tracing entries (/api/reviews …)
//   G  (TM1, 2026-11-04) the members route: no session → 401 on every method; a write from another site refused (not a
//      machine path); every method opens with requireActiveUser + the owner gate. TM1e (2026-11-04 late): the switch route
//      (POST /api/account/switch) the same way — 401 without a session, a write from another site refused, requireActiveUser
//      first, POST its only method. EM1 (2026-11-05): the members POST (the invite by email) still opens with
//      requireActiveUser + the owner gate, a personal account refused before the body is read; /welcome and /reset behind the
//      sign-in gate (the middleware run offline: no session → /login), /auth/confirm and /auth/callback public; U7's
//      /auth/invite route gone. EM2 (2026-11-05): the members POST (add by email — the app emails a FIRST password) keeps its
//      gates; no console line in the route, the store or lib/mail.ts interpolates a password (or the first password's
//      variable); the route's answer type carries no password; the sending key is server-only. EM3 (2026-11-05): logins are
//      made internally by scripts/make-login.mts — no console.* / process.stdout / process.stderr / io line in it mentions a
//      password or a secret, and its code never holds one (makeLogin answers { id, username }); the route and the store keep
//      the EM2 rule (the same check above, the store's new makeLogin included). ST1 (2026-11-05): /settings behind the sign-in
//      gate like /credits; the Trend Hub start / callback send a browser without a session to /login?next=/settings
//   I  (LB3, 2026-11-05) the Library's links route (POST /api/wardrobe/links): no session → 401 before the body is read; a
//      write from another site (a foreign Origin, storage.*) refused, from the app taken; not a machine path; POST its only
//      method, opened with requireActiveUser; the wardrobe GET (it carries the links now) still opens with it
//   npx tsx scripts/hardening-golden.mts        exit 0 = all passed; otherwise the failures, exit 1

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";

type Obj = Record<string, unknown>;
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
globalThis.fetch = (async (input: unknown) => {
  throw new Error(`the golden tried the network: ${String(input).slice(0, 80)}`);
}) as typeof fetch;
// the presign signs locally: throwaway R2 settings (no request is sent)
process.env.R2_ENDPOINT = "https://golden-account.r2.cloudflarestorage.com";
process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "golden-access-key";
process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "golden-secret-key";
delete process.env.CLOUDFLARE_R2_PUBLIC_URL;
delete process.env.R2_BUCKET;

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
let pass = 0;
let total = 0;
function ok(name: string, cond: boolean, got?: unknown) {
  total++;
  if (cond) pass++;
  else console.log(`  FAIL  ${name}${got === undefined ? "" : `\n        got ${String(JSON.stringify(got)).slice(0, 700)}`}`);
}
const section = (s: string) => console.log(`· ${s}`);
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
async function thrown(p: Promise<unknown> | (() => unknown)): Promise<string> {
  try {
    await (typeof p === "function" ? p() : p);
    return "";
  } catch (e) {
    return e instanceof Error ? `${e.constructor.name}: ${e.message}` : String(e);
  }
}

const S = "https://storage.realstagram.ai";
const ME = "11111111-1111-4111-8111-111111111111";
const THEM = "22222222-2222-4222-8222-222222222222";
const CHAR = "33333333-3333-4333-8333-333333333333";

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("A the media allowlist");
const MT = await import("@/lib/mediaTypes");
{
  const taken: [string, string][] = [
    ["image/png", "png"], ["image/jpeg", "jpg"], ["image/webp", "webp"], ["image/gif", "gif"], ["image/avif", "avif"], ["image/heic", "heic"],
    ["video/mp4", "mp4"], ["video/quicktime", "mov"], ["video/webm", "webm"], ["audio/mpeg", "mp3"], ["audio/wav", "wav"], ["audio/x-m4a", "m4a"],
  ];
  ok("A taken, each with the server's extension", taken.every(([t, e]) => MT.mediaType(t) === t && MT.mediaExt(t) === e && MT.mediaTypeRefusal(t) === null),
    taken.map(([t]) => [t, MT.mediaExt(t)]));
  ok("A a type's parameters and case do not matter (\"Image/PNG; charset=binary\" → image/png)", MT.mediaType("Image/PNG; charset=binary") === "image/png");
  const refused = ["image/svg+xml", "text/html", "application/xhtml+xml", "text/xml", "application/xml", "application/javascript", "text/javascript",
    "text/css", "application/octet-stream", "", "image/bmp", "image/tiff", "image/x-icon", "application/pdf", "text/plain", "video/x-msvideo"];
  ok("A refused: SVG, HTML, XHTML, XML, JS, CSS, octet-stream, no type, BMP, TIFF, ICO, PDF, text, AVI", refused.every((t) => MT.mediaType(t) === null && !!MT.mediaTypeRefusal(t)),
    refused.filter((t) => MT.mediaType(t) !== null || !MT.mediaTypeRefusal(t)));
  ok("A the words: SVG", MT.mediaTypeRefusal("image/svg+xml", ["image", "video"]) === "SVG files are not taken — upload a PNG, JPEG or WebP.", MT.mediaTypeRefusal("image/svg+xml", ["image", "video"]));
  ok("A the words: HTML (names every family the slot takes)", MT.mediaTypeRefusal("text/html", ["image", "video"]) ===
    "HTML files are not taken — upload a picture (PNG, JPEG or WebP) or a video (MP4, MOV or WebM).", MT.mediaTypeRefusal("text/html", ["image", "video"]));
  ok("A the words: no type / octet-stream", MT.mediaTypeRefusal("application/octet-stream") ===
    "The file's type is unknown — upload a picture (PNG, JPEG or WebP), a video (MP4, MOV or WebM) or a sound (MP3, WAV or M4A).", MT.mediaTypeRefusal("application/octet-stream"));
  ok("A the words: an AVI → the video formats", MT.mediaTypeRefusal("video/x-msvideo") === "AVI files are not taken — upload an MP4, MOV or WebM.", MT.mediaTypeRefusal("video/x-msvideo"));
  ok("A a family the slot does not take is refused (an mp3 where pictures / videos go)", MT.mediaType("audio/mpeg", ["image", "video"]) === null &&
    MT.mediaTypeRefusal("audio/mpeg", ["image", "video"]) === "MP3 files are not taken — upload a picture (PNG, JPEG or WebP) or a video (MP4, MOV or WebM).");
  ok("A storable (r2's last guard): the media + the app's zip / JSON / glb; never HTML / SVG / octet-stream",
    ["image/png", "video/mp4", "audio/mpeg", "application/zip", "application/json", "model/gltf-binary"].every(MT.isStorableType) &&
    !["text/html", "image/svg+xml", "application/octet-stream", "", "text/plain", "application/javascript"].some(MT.isStorableType));
  ok("A typeOfExt: jpg / jpeg → image/jpeg, mp4 → video/mp4, an unknown one → null",
    MT.typeOfExt("jpg") === "image/jpeg" && MT.typeOfExt("JPEG") === "image/jpeg" && MT.typeOfExt("mp4") === "video/mp4" && MT.typeOfExt("html") === null);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("B where the allowlist applies");
{
  const { presignUpload } = await import("@/lib/mcp/presign");
  const admin = {} as SupabaseClient;
  const sign = async (input: Any) => {
    try {
      return await presignUpload(admin, ME, input);
    } catch (e) {
      return `ERR ${e instanceof Error ? e.message : String(e)}`;
    }
  };
  ok("B MCP presign: an SVG refused in words", (await sign({ filename: "x.svg", contentType: "image/svg+xml", sizeBytes: 500 })) ===
    "ERR SVG files are not taken — upload a PNG, JPEG or WebP.");
  ok("B MCP presign: text/html refused", String(await sign({ filename: "x.html", contentType: "text/html", sizeBytes: 500 })).startsWith("ERR HTML files are not taken"));
  const png = (await sign({ filename: "evil.html", contentType: "image/png", sizeBytes: 500 })) as Any;
  ok("B MCP presign: a png named evil.html → key ends .png (the TYPE's extension, never the filename's)",
    typeof png === "object" && new RegExp(`^uploads/${ME}/\\d{13}-[0-9a-f]{8}\\.png$`).test(png.key), png);
  const signed = typeof png === "object" ? new URL(png.uploadUrl) : null;
  ok("B MCP presign: the Content-Type is a SIGNED header (with content-length and host)",
    !!signed && /(^|;)content-type(;|$)/.test(signed.searchParams.get("X-Amz-SignedHeaders") ?? "") && /content-length/.test(signed.searchParams.get("X-Amz-SignedHeaders") ?? ""),
    signed?.searchParams.get("X-Amz-SignedHeaders"));
  const mp4 = (await sign({ filename: "clip", contentType: "video/mp4", sizeBytes: 9 })) as Any;
  const wav = (await sign({ filename: "take.mp3", contentType: "audio/wav", sizeBytes: 9 })) as Any;
  ok("B MCP presign: mp4 → .mp4, a wav named take.mp3 → .wav", mp4.key?.endsWith(".mp4") && wav.key?.endsWith(".wav"), [mp4.key, wav.key]);

  const route = src("src/app/api/upload/presign/route.ts");
  ok("B REST presign (source): the allowlist (pictures + videos), the type's extension, the signed Content-Type, no filename read",
    /mediaTypeRefusal\(type, PRESIGN_FAMILIES\)/.test(route) && /PRESIGN_FAMILIES: readonly MediaFamily\[\] = \["image", "video"\]/.test(route) &&
    /\.\$\{mediaExt\(contentType\)\}/.test(route) && /presignSigning\(\)/.test(route) && !/filename\?\.match/.test(route));

  const { validateInputs } = await import("@/lib/models/validate");
  const F = (name: string, accept: "image" | "video" | "audio" | "any") => ({ name, label: name, description: "", kind: "upload", required: false, accept });
  const model = { id: "golden/model", name: "Golden", kind: "image", fields: [F("image", "image"), F("file", "any"), F("audio", "audio")] } as Any;
  const b64 = (t: string) => `data:${t};base64,${Buffer.from("<svg onload=alert(1)>").toString("base64")}`;
  const v = (inputs: Obj) => validateInputs(model, inputs, { userId: ME });
  const html = v({ file: b64("text/html") });
  ok("B data: text/html in an \"any\" slot → refused in words (stored on our storage before the provider: never)",
    !html.ok && html.errors.some((e) => e === '"file": HTML files are not taken — upload a picture (PNG, JPEG or WebP), a video (MP4, MOV or WebM) or a sound (MP3, WAV or M4A).'), html);
  const svg = v({ image: b64("image/svg+xml") });
  ok("B data: image/svg+xml in a picture slot → refused", !svg.ok && svg.errors.some((e) => e === '"image": SVG files are not taken — upload a PNG, JPEG or WebP.'), svg);
  const none = v({ file: `data:;base64,${Buffer.from("x").toString("base64")}` });
  ok("B data: no type → refused", !none.ok && none.errors.some((e) => /type is unknown/.test(e)), none);
  const good = v({ image: b64("image/png"), file: b64("video/mp4"), audio: b64("audio/mpeg") });
  ok("B data: png / mp4 (any) / mp3 taken", good.ok, good);
  const kind = v({ image: b64("video/mp4") });
  ok("B data: a video in a picture slot keeps its old words", !kind.ok && kind.errors.some((e) => e === '"image" takes an image (got video/mp4)'), kind);

  const R2 = await import("@/lib/r2");
  ok("B mirrorFileType: a provider's SVG answer is stored as the extension's picture type (never image/svg+xml)",
    eq(R2.mirrorFileType("image/svg+xml", "https://x/y.svg", "image"), { ext: "png", contentType: "image/png" }) &&
    eq(R2.mirrorFileType("text/html; charset=utf-8", "https://x/out.mp4", "video"), { ext: "mp4", contentType: "video/mp4" }));
  ok("B mirrorFileType: a known media type and the glb stay as they were", eq(R2.mirrorFileType("video/mp4", "https://x/y.bin", "video"), { ext: "mp4", contentType: "video/mp4" }) &&
    eq(R2.mirrorFileType("model/gltf-binary", "https://x/a", "image"), { ext: "glb", contentType: "model/gltf-binary" }));
  ok("B storableTypeOrThrow: text/html throws, image/jpeg → itself, application/zip → itself",
    /not stored: text\/html is not taken/.test(await thrown(() => R2.storableTypeOrThrow("text/html", "generations/u/g/input_0.html"))) &&
    R2.storableTypeOrThrow("image/jpeg", "k") === "image/jpeg" && R2.storableTypeOrThrow("application/zip", "k") === "application/zip");
  ok("B putBytesToR2 refuses before any request (no storage call for text/html)",
    /not stored: text\/html/.test(await thrown(R2.putBytesToR2("generations/u/g/input_0.html", Buffer.from("<b>"), "text/html"))));
  const copy = src("src/lib/trending/copy.ts");
  ok("B trending copy (source): the stored type is a media type, else the key's extension's", /mediaType\(declared, \["image", "video"\]\) \?\? typeOfExt\(/.test(copy));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("C the cross-site rule");
const CS = await import("@/lib/crossSite");
{
  const PROD = CS.allowedOrigins({ selfOrigin: "https://www.realstagram.ai", production: true, appUrl: null });
  const DEV = CS.allowedOrigins({ selfOrigin: "http://localhost:3005", production: false, appUrl: null });
  const r = (o: Partial<Parameters<typeof CS.crossSiteRefusal>[0]>) =>
    CS.crossSiteRefusal({ method: "POST", pathname: "/api/workflows/abc/run", origin: null, secFetchSite: null, allowed: PROD, ...o });
  ok("C production: exactly www + the apex; dev adds the request's own origin", eq(PROD, ["https://www.realstagram.ai", "https://realstagram.ai"]) &&
    DEV.includes("http://localhost:3005") && !PROD.includes("http://localhost:3005"), { PROD, DEV });
  ok("C APP_URL's origin is added (a malformed one adds nothing)", CS.allowedOrigins({ selfOrigin: "", production: true, appUrl: "https://app.example.com/x" }).includes("https://app.example.com") &&
    CS.allowedOrigins({ selfOrigin: "", production: true, appUrl: "not a url" }).length === 2);
  ok("C Origin = www / the apex → taken", r({ origin: "https://www.realstagram.ai" }) === null && r({ origin: "https://realstagram.ai" }) === null);
  ok("C Origin = storage.realstagram.ai (same SITE) → refused", r({ origin: "https://storage.realstagram.ai" }) === "cross-site request refused");
  ok("C a foreign Origin, \"null\", http:// www → refused", ["https://evil.example", "null", "http://www.realstagram.ai", "https://www.realstagram.ai.evil.example"].every((o) => r({ origin: o }) === CS.CROSS_SITE_REFUSED));
  ok("C Origin wins over Sec-Fetch-Site (a foreign Origin with same-origin is still refused)", r({ origin: "https://evil.example", secFetchSite: "same-origin" }) === CS.CROSS_SITE_REFUSED);
  ok("C no Origin, Sec-Fetch-Site same-origin / none → taken", r({ secFetchSite: "same-origin" }) === null && r({ secFetchSite: "none" }) === null);
  ok("C no Origin, Sec-Fetch-Site same-site / cross-site → refused (storage.* is same-site)", r({ secFetchSite: "same-site" }) === CS.CROSS_SITE_REFUSED && r({ secFetchSite: "cross-site" }) === CS.CROSS_SITE_REFUSED);
  ok("C neither header (node scripts, curl) → taken", r({}) === null);
  ok("C GET / HEAD / OPTIONS are never refused", ["GET", "HEAD", "OPTIONS", "get"].every((m) => r({ method: m, origin: "https://evil.example" }) === null));
  ok("C PUT / PATCH / DELETE are checked like POST", ["PUT", "PATCH", "DELETE"].every((m) => r({ method: m, origin: "https://evil.example" }) === CS.CROSS_SITE_REFUSED));
  const machine = ["/api/webhooks/atlas", "/api/webhooks/runpod", "/api/webhooks/nowpayments", "/api/trending/webhook", "/api/mcp", "/api/mcp/tok123", "/api/cron/reconcile", "/api/cron/backup", "/api/workflows/tick"];
  ok("C the machine paths are exempt (any Origin)", machine.every((p) => CS.isMachineApiPath(p) && r({ pathname: p, origin: "https://evil.example", secFetchSite: "cross-site" }) === null));
  ok("C their neighbours are not (/api/workflows/advance, /api/trending/mark, /api/mcpx)", ["/api/workflows/advance", "/api/trending/mark", "/api/mcpx", "/api/workflows/ticker"].every((p) => !CS.isMachineApiPath(p) && r({ pathname: p, origin: "https://evil.example" }) === CS.CROSS_SITE_REFUSED));
  ok("C a page path is never checked (only /api)", r({ pathname: "/login", origin: "https://evil.example" }) === null && r({ pathname: "/auth/callback", origin: "https://evil.example" }) === null);
  ok("C dev: the request's own origin is taken", CS.crossSiteRefusal({ method: "POST", pathname: "/api/x", origin: "http://localhost:3005", secFetchSite: "same-origin", allowed: DEV }) === null);
  // LH1 (2026-10-30): the legacy-host redirect — browser paths on an old host go to the app's host, machine paths stay
  const LEGACY = ["www.realstagram.ai", "realstagram.ai"];
  const APP = "https://www.ascensuslab.com";
  const reqUrl = (path: string) => {
    const [p, q] = path.split("?");
    const u = new URL("https://whatever.example");
    u.pathname = p; // as a request carries it ("//evil.example/x" stays a path)
    u.search = q ? `?${q}` : "";
    return u;
  };
  const lh = (host: string | null, path: string, legacy: readonly string[] = LEGACY) => CS.legacyHostRedirect(host, reqUrl(path), legacy, APP)?.href ?? null;
  const mwLh = src("src/middleware.ts");
  ok("C LH1 a legacy host + a browser path → the same path + query on the app's host (any case / port; a //path stays a path); the middleware asks first and answers 308",
    eq([lh("www.realstagram.ai", "/feed?tab=all&x=1"), lh("RealStagram.ai:443", "/"), lh("realstagram.ai", "/login"), lh("www.realstagram.ai", "/api/workflows"), lh("www.realstagram.ai", "//evil.example/x")],
      ["https://www.ascensuslab.com/feed?tab=all&x=1", "https://www.ascensuslab.com/", "https://www.ascensuslab.com/login", "https://www.ascensuslab.com/api/workflows", "https://www.ascensuslab.com//evil.example/x"]) &&
    /legacyHostRedirect\(request\.headers\.get\("host"\), request\.nextUrl, legacyHosts, BRAND\.appUrl\)/.test(mwLh) && /NextResponse\.redirect\(legacy, 308\)/.test(mwLh) &&
    mwLh.indexOf("legacyHostRedirect(") < mwLh.indexOf("crossSiteRefusal(") && mwLh.indexOf("legacyHostRedirect(") < mwLh.indexOf("createServerClient("),
    [lh("www.realstagram.ai", "/feed?tab=all&x=1"), lh("RealStagram.ai:443", "/"), lh("www.realstagram.ai", "//evil.example/x")]);
  ok("C LH1 a legacy host + a machine path (/api/webhooks/atlas, the push, the MCP, the crons, the tick) → null (the old host keeps serving it)",
    lh("www.realstagram.ai", "/api/webhooks/atlas") === null && machine.every((p) => lh("www.realstagram.ai", p) === null && lh("realstagram.ai", p) === null));
  ok("C LH1 the app's own host, another host, no Host, no legacy list → null (an app host listed by mistake never loops)",
    lh("www.ascensuslab.com", "/feed") === null && lh("storage.realstagram.ai", "/feed") === null && lh(null, "/feed") === null &&
    lh("www.realstagram.ai", "/feed", []) === null && lh("www.ascensuslab.com", "/feed", ["www.ascensuslab.com"]) === null &&
    CS.legacyHostRedirect("www.realstagram.ai", new URL("https://x.example/feed"), LEGACY, "not a url") === null);

  const mw = src("src/middleware.ts");
  const literals = [
    'pathname.startsWith("/api/webhooks")', 'pathname === "/api/trending/webhook"', 'pathname === "/api/mcp" || pathname.startsWith("/api/mcp/")',
    'pathname.startsWith("/api/cron")', 'pathname === "/api/workflows/tick"',
  ];
  const cs = src("src/lib/crossSite.ts");
  ok("C the middleware's public /api list and crossSite.isMachineApiPath name the same paths", literals.every((l) => mw.includes(l)) &&
    ['pathname.startsWith("/api/webhooks")', 'pathname === "/api/trending/webhook"', 'pathname === "/api/mcp"', 'pathname.startsWith("/api/mcp/")', 'pathname.startsWith("/api/cron")', 'pathname === "/api/workflows/tick"'].every((l) => cs.includes(l)));
  ok("C the middleware: the refusal first (403), getClaims (not getUser), every /api path matched",
    /crossSiteRefusal\(\{/.test(mw) && /status: 403/.test(mw) && /supabase\.auth\.getClaims\(\)/.test(mw) && !/auth\.getUser\(\)/.test(mw) && mw.includes('"/api/:path*"') &&
    mw.indexOf("crossSiteRefusal(") < mw.indexOf("createServerClient("));

  // TH2 (2026-11-01): the browser-navigation /api paths — the Trend Hub OAuth start (Settings' link — ST1; Costs' before) and
  // callback (the CRM's way back)
  ok("C TH2 isBrowserNavigationApiPath: the Trend Hub OAuth start + callback only (no neighbour), and neither is a machine path",
    CS.isBrowserNavigationApiPath("/api/agency/oauth/start") && CS.isBrowserNavigationApiPath("/api/agency/oauth/callback") &&
    ["/api/agency/oauth/startx", "/api/agency/oauth/start/x", "/api/agency/oauth/callbackx", "/api/agency/oauth/callback/x", "/api/agency/oauth", "/api/agency/oauth/disconnect", "/api/agency/connection", "/api/trending/hub"].every((p) => !CS.isBrowserNavigationApiPath(p)) &&
    !CS.isMachineApiPath("/api/agency/oauth/start") && !CS.isMachineApiPath("/api/agency/oauth/callback"));
  ok("C TH2 the cross-site rule still covers them: a cross-site POST to start, the callback or /api/trending/hub → refused; same-origin taken; their GET never checked",
    r({ pathname: "/api/agency/oauth/start", origin: "https://evil.example" }) === CS.CROSS_SITE_REFUSED &&
    r({ pathname: "/api/agency/oauth/callback", origin: "https://evil.example" }) === CS.CROSS_SITE_REFUSED && r({ pathname: "/api/trending/hub", origin: "https://evil.example" }) === CS.CROSS_SITE_REFUSED &&
    r({ pathname: "/api/trending/hub", secFetchSite: "cross-site" }) === CS.CROSS_SITE_REFUSED && r({ pathname: "/api/trending/hub", secFetchSite: "same-site" }) === CS.CROSS_SITE_REFUSED &&
    r({ pathname: "/api/trending/hub", origin: "https://www.realstagram.ai" }) === null &&
    r({ method: "GET", pathname: "/api/agency/oauth/callback", origin: "https://evil.example", secFetchSite: "cross-site" }) === null);
  // the middleware itself, run offline (no cookie = no session; fetch is blocked above)
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://golden-project.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "golden-anon-key";
  const { NextRequest } = await import("next/server");
  const { middleware } = await import("@/middleware");
  const mwRun = async (method: string, url: string, headers: Record<string, string> = {}) => {
    const res = await middleware(new NextRequest(url, { method, headers }));
    return { status: res.status, next: res.headers.get("x-middleware-next"), body: res.status === 200 ? "" : await res.text() };
  };
  const cbNav = await mwRun("GET", "https://www.realstagram.ai/api/agency/oauth/callback?code=c&state=s&iss=https%3A%2F%2Fascensusagency.com", { "sec-fetch-site": "cross-site" });
  const hubX = await mwRun("POST", "https://www.realstagram.ai/api/trending/hub", { origin: "https://evil.example", "content-type": "application/json" });
  const conn = await mwRun("GET", "https://www.realstagram.ai/api/agency/connection");
  const disc = await mwRun("POST", "https://www.realstagram.ai/api/agency/oauth/disconnect", { "sec-fetch-site": "same-origin" });
  const startNav = await mwRun("GET", "https://www.realstagram.ai/api/agency/oauth/start?return=/settings%23hub", { "sec-fetch-site": "same-origin" });
  ok("C TH2 the middleware with no session: start and the callback reach their route; /api/trending/hub cross-site POST → 403; an unlisted /api path (connection, disconnect) → 401 JSON",
    cbNav.status === 200 && cbNav.next === "1" && startNav.status === 200 && startNav.next === "1" && hubX.status === 403 && eq(JSON.parse(hubX.body), { error: "cross-site request refused" }) &&
    conn.status === 401 && eq(JSON.parse(conn.body), { error: "not signed in" }) && disc.status === 401 && eq(JSON.parse(disc.body), { error: "not signed in" }),
    { cbNav, startNav, hubX, conn, disc });
  const noSession = (p: string) => {
    const t = src(p);
    // ST1 REPIN (2026-11-05): the Trend Hub box is on Settings — no session → /login?next=/settings (was /credits)
    return /requireActiveUser\(\)/.test(t) && /refusal\.status === 401\) return to\("\/login\?next=\/settings"\)/.test(t) && /refusal\.status === 403\) return to\("\/login\?error=deactivated"\)/.test(t) &&
      /NextResponse\.redirect\(`\$\{base\(req\)\}\$\{path\}`, 302\)/.test(t) && !/if \(!user\) return refusal;/.test(t);
  };
  ok("C TH2 start and the callback check the session themselves (requireActiveUser): none → 302 /login?next=/settings, never a JSON dead end; the middleware asks isBrowserNavigationApiPath",
    noSession("src/app/api/agency/oauth/start/route.ts") && noSession("src/app/api/agency/oauth/callback/route.ts") &&
    /if \(!userId && !isPublic && !isBrowserNavigationApiPath\(pathname\)\)/.test(mw));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("D the own-file parser");
const SP = await import("@/lib/storagePath");
{
  const mine = `${S}/wardrobe/${ME}/outfit/1-aaaaaaaa.png`;
  const dots = `${S}/wardrobe/${ME}/%2e%2e/${THEM}/outfit/x.png`;
  ok("D the audit's case: …/wardrobe/<me>/%2e%2e/<them>/… is NOT under wardrobe/<me>", !SP.isUnderStoragePrefix(dots, ["wardrobe", ME]) && SP.storageKeySegments(dots) === null);
  ok("D …while the old raw-prefix compare would have taken it (why this exists)", dots.startsWith(`${S}/wardrobe/${ME}/`) && new URL(dots).pathname === `/wardrobe/${THEM}/outfit/x.png`);
  const cousins = [
    `${S}/wardrobe/${ME}/%2E%2E/${THEM}/x.png`, `${S}/wardrobe/${ME}/.%2e/${THEM}/x.png`, `${S}/wardrobe/${ME}/%2e./${THEM}/x.png`,
    `${S}/wardrobe/${ME}/../${THEM}/x.png`, `${S}/wardrobe/${ME}/%2e/x.png`, `${S}/wardrobe/${ME}/%252e%252e/${THEM}/x.png`,
    `${S}/wardrobe/${ME}%2f..%2f${THEM}/x.png`, `${S}/wardrobe/${ME}/a%5c..%5c/x.png`, `${S}/wardrobe/${ME}\\..\\${THEM}/x.png`,
    `${S}/wardrobe/${ME}/.\t./${THEM}/x.png`, `${S}/wardrobe/${ME}//x.png`, `${S}/wardrobe/${ME}/x.png?a=1`, `${S}/wardrobe/${ME}/x.png#f`,
    `https://user:pw@storage.realstagram.ai/wardrobe/${ME}/x.png`, `https://storage.realstagram.ai.evil.example/wardrobe/${ME}/x.png`,
    `https://evil.example/wardrobe/${ME}/x.png`, `${S}/wardrobe/${ME}/%zz.png`,
  ];
  ok("D its cousins refused: %2E%2E, .%2e, %2e., .., %2e, %252e (double encoding), %2f, %5c, a backslash, a tab, //, a query, a fragment, credentials, a look-alike host, a foreign host, a bad escape",
    cousins.every((u) => !SP.isUnderStoragePrefix(u, ["wardrobe", ME]) && !SP.isOwnStorageFile(u, ME)), cousins.filter((u) => SP.isUnderStoragePrefix(u, ["wardrobe", ME]) || SP.isOwnStorageFile(u, ME)));
  ok("D the user's own file is taken; the prefix needs a file below it", SP.isUnderStoragePrefix(mine, ["wardrobe", ME]) && !SP.isUnderStoragePrefix(`${S}/wardrobe/${ME}`, ["wardrobe", ME]) &&
    SP.isUnderStoragePrefix(`${S}/wardrobe/${ME.toUpperCase()}/outfit/x.png`, ["wardrobe", ME]));
  ok("D another user's folder is not", !SP.isUnderStoragePrefix(`${S}/wardrobe/${THEM}/outfit/x.png`, ["wardrobe", ME]));
  ok("D a character's folder: …/characters/<me>/<char>/… only",
    SP.isUnderStoragePrefix(`${S}/characters/${ME}/${CHAR}/refs/1-a.png`, ["characters", ME, CHAR]) &&
    !SP.isUnderStoragePrefix(`${S}/characters/${ME}/${CHAR}/%2e%2e/${THEM}/refs/1-a.png`, ["characters", ME, CHAR]) &&
    !SP.isUnderStoragePrefix(`${S}/characters/${ME}/${CHAR}x/refs/1-a.png`, ["characters", ME, CHAR]));
  ok("D isOwnStorageFile: own roots + the user, the shared trending copies (≥ 4 segments); nothing else",
    ["uploads", "generations", "characters", "wardrobe"].every((r) => SP.isOwnStorageFile(`${S}/${r}/${ME}/a/b.png`, ME)) &&
    SP.isOwnStorageFile(`${S}/trending/ig/123/0.mp4`, ME) && !SP.isOwnStorageFile(`${S}/trending/ig/0.mp4`, ME) &&
    !SP.isOwnStorageFile(`${S}/uploads/${THEM}/a.png`, ME) && !SP.isOwnStorageFile(`${S}/test-bench/${ME}/a.png`, ME) &&
    !SP.isOwnStorageFile(`${S}/exports/${ME}/a.zip`, ME));
  const { ownStoragePathError } = await import("@/lib/upscaleStart");
  ok("D upscaleStart.ownStoragePathError (the server's own-file rule) refuses the %2e%2e case and keeps its words",
    ownStoragePathError(`${S}/uploads/${ME}/%2e%2e/${THEM}/a.mp4`, ME) !== null && ownStoragePathError(`${S}/uploads/${ME}/a.mp4`, ME) === null &&
    ownStoragePathError(`${S}/uploads/${THEM}/a.mp4`, ME) === ownStoragePathError(`${S}/uploads/${ME}/%2e%2e/${THEM}/a.mp4`, ME));
  const { isOwnStorageUrl } = await import("@/lib/media");
  ok("D media.isOwnStorageUrl (on our storage at all) refuses an encoded dot / slash / backslash in the path, keeps a query",
    !isOwnStorageUrl(`${S}/uploads/${ME}/%2e%2e/${THEM}/a.mp4`) && !isOwnStorageUrl(`${S}/uploads/${ME}%2fa.mp4`) && !isOwnStorageUrl(`${S}/uploads/${ME}/a%5Cb.mp4`) &&
    isOwnStorageUrl(`${S}/uploads/${THEM}/a.mp4`) && isOwnStorageUrl(`${S}/uploads/${ME}/a.png?v=%2e`));

  // the consumers (a Wan job, the GPU worker) also read URLs from the user's own DB rows (assets, wardrobe), which may sit
  // outside their folders (the test bench — the nodes golden's Vlada) — they stay "on our storage", where the hardened
  // isOwnStorageUrl now refuses the traversal itself; "the caller's own" is checked where a URL ENTERS (the routes above)
  const { readWanJob } = await import("@/lib/wan/request");
  const job = (face: string) => ({ characters: [{ gender: "woman", face }], clip: `${S}/uploads/${ME}/clip.mp4` });
  const dotted = readWanJob(job(`${S}/characters/${ME}/%2e%2e/${THEM}/${CHAR}/refs/f.png`));
  const bench = readWanJob(job(`${S}/test-bench/qwen21-lut/inputs/Frame%2045%20%281%29.png`));
  ok("D readWanJob: the %2e%2e face refused (the old words); a test-bench picture of the user's own rows still taken",
    !dotted.ok && dotted.error === "Subject 1's face picture must be one of your uploaded files." && bench.ok, { dotted, bench });
  const { getRunpodBuilder, RUNPOD_WORKERS } = await import("@/lib/workflows/runpodWorkers");
  const builder = getRunpodBuilder(RUNPOD_WORKERS["qwen21-bfs"])!;
  const gpuDotted = builder.build({ prompt: "p", canvas: `${S}/uploads/${ME}/%2e%2e/${THEM}/c.png`, head: `${S}/characters/${ME}/${CHAR}/refs/f.png` });
  const gpuSlash = builder.build({ prompt: "p", canvas: `${S}/uploads/${ME}/c.png`, head: `${S}/characters/${ME}%2f..%2f${THEM}/f.png` });
  ok("D the GPU builder: the %2e%2e canvas / an encoded-slash face refused in its words",
    !gpuDotted.ok && gpuDotted.error === "The canvas picture is not in our storage." && !gpuSlash.ok && gpuSlash.error === "The face picture is not in our storage.", { gpuDotted, gpuSlash });

  const { trimClip, TrimError } = await import("@/lib/trimServer");
  const trimTheirs = await thrown(trimClip({ userId: ME, url: `${S}/uploads/${THEM}/a.mp4`, start: 0, seconds: 2 }));
  const trimDotted = await thrown(trimClip({ userId: ME, url: `${S}/uploads/${ME}/%2e%2e/${THEM}/a.mp4`, start: 0, seconds: 2 }));
  ok("D trimClip: another user's clip, or the %2e%2e case → TrimError 400 before ffmpeg (the old words)",
    trimTheirs === "TrimError: url must be one of your storage files" && trimDotted === "TrimError: url must be one of your storage files", { trimTheirs, trimDotted });
  void TrimError;
  const wardrobe = src("src/app/api/wardrobe/route.ts");
  const characters = src("src/app/api/characters/route.ts");
  const charServer = src("src/lib/charactersServer.ts");
  ok("D the wardrobe / character avatar / character asset checks parse (isUnderStoragePrefix), no raw startsWith prefix left",
    /isUnderStoragePrefix\(url, wardrobePrefix\(user\.id\)\.split\("\/"\)\)/.test(wardrobe) && !/url\.startsWith\(`\$\{R2_PUBLIC\(\)\}/.test(wardrobe) &&
    /isUnderStoragePrefix\(url, characterPrefix\(user\.id, id\)\.split\("\/"\)\)/.test(characters) && !/url\.startsWith\(folder\)/.test(characters) &&
    /isUnderStoragePrefix\(url, characterPrefix\(userId, characterId\)\.split\("\/"\)\)/.test(charServer));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("E the session gate");
{
  const AR = await import("@/lib/apiRoute");
  const deact = AR.failed(new AR.SessionRefusal(403, AR.ACCOUNT_DEACTIVATED));
  const unchecked = AR.failed(new AR.SessionRefusal(503, AR.ACCOUNT_UNCHECKED), 400);
  ok("E failed(): a SessionRefusal answers its own status and words (403 account deactivated · 503), whatever status is given",
    deact.status === 403 && eq(await deact.json(), { error: "account deactivated" }) && unchecked.status === 503, [deact.status, unchecked.status]);
  ok("E failed(): any other error stays 500 / the given status", AR.failed(new Error("x")).status === 500 && AR.failed(new Error("x"), 400).status === 400);
  ok("E a SessionRefusal carries `status` (the workflow handlers' failure() reads err.status)", (new AR.SessionRefusal(403, "x") as unknown as { status: number }).status === 403);
  const lib = src("src/lib/apiRoute.ts");
  ok("E requireUser reads the session with getClaims and checks profiles.is_active (fails closed: a read error → 503, no row → 403)",
    /auth\.getClaims\(\)/.test(lib) && /select\("is_active"\)/.test(lib) && /new SessionRefusal\(503, ACCOUNT_UNCHECKED\)/.test(lib) && /new SessionRefusal\(403, ACCOUNT_MISSING\)/.test(lib) &&
    /new SessionRefusal\(403, ACCOUNT_DEACTIVATED\)/.test(lib));
  // every session route opens with requireActiveUser; none still pairs requireUser with unauthorized()
  const routes: string[] = [];
  const walk = (dir: string) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (n === "route.ts" || n === "_lib.ts") routes.push(p);
    }
  };
  walk(join(ROOT, "src/app/api"));
  const MACHINE = /\/api\/(webhooks|cron|mcp)\/|\/api\/trending\/webhook\/|\/api\/workflows\//;
  const session = routes.filter((p) => !MACHINE.test(p.slice(ROOT.length - 1)));
  const stale = session.filter((p) => /await requireUser\(\)/.test(readFileSync(p, "utf8")));
  // the reviews routes open with their _lib's withUser, which opens with requireActiveUser (checked in the same list)
  const ungated = session.filter((p) => !/requireActiveUser\(\)/.test(readFileSync(p, "utf8")) && !/return withUser\(/.test(readFileSync(p, "utf8")));
  ok(`E every session route (${session.length}) opens with requireActiveUser (the reviews' through withUser); none calls requireUser directly`,
    stale.length === 0 && ungated.length === 0 && /requireActiveUser\(\)/.test(src("src/app/api/reviews/_lib.ts")),
    { stale: stale.map((p) => p.slice(ROOT.length)), ungated: ungated.map((p) => p.slice(ROOT.length)) });
  const layout = src("src/app/(app)/layout.tsx");
  ok("E the (app) layout: getClaims, and a deactivated account → /login?error=deactivated", /auth\.getClaims\(\)/.test(layout) && !/auth\.getUser\(\)/.test(layout) &&
    /redirect\("\/login\?error=deactivated"\)/.test(layout));
  const trim = src("src/lib/trimServer.ts");
  ok("E trimServer: ffmpeg opens http(s) only (-protocol_whitelist before -i)", /"-protocol_whitelist", "http,https,tcp,tls"/.test(trim) &&
    trim.indexOf('"-protocol_whitelist"') < trim.indexOf('"-i", url'));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("G the members route (TM1, 2026-11-04 — docs/TEAM.md)");
{
  // the members route needs a session (a fake one through apiRoute.setSessionDeps — no claims = none); a write from
  // another site is refused by the middleware's rule (it is not a machine path)
  const AR = await import("@/lib/apiRoute");
  AR.setSessionDeps({ claims: async () => null, admin: () => ({}) as SupabaseClient });
  const { NextRequest } = await import("next/server");
  const MR = await import("@/app/api/account/members/route");
  const rq = (method: string) => new NextRequest("http://localhost/api/account/members", { method, body: JSON.stringify({ id: ME }), headers: { "content-type": "application/json" } });
  const st = [(await MR.GET()).status, (await MR.POST(rq("POST"))).status, (await MR.PATCH(rq("PATCH"))).status, (await MR.DELETE(rq("DELETE"))).status];
  ok("G GET / POST / PATCH / DELETE /api/account/members without a session → 401 each", eq(st, [401, 401, 401, 401]), st);
  AR.setSessionDeps(null);
  const PROD = CS.allowedOrigins({ selfOrigin: "https://www.realstagram.ai", production: true, appUrl: null });
  const r = (method: string, origin: string | null) => CS.crossSiteRefusal({ method, pathname: "/api/account/members", origin, secFetchSite: null, allowed: PROD });
  ok("G a write to /api/account/members from another site (a foreign Origin, storage.*) → refused; from the app → taken; it is not a machine path",
    ["POST", "PATCH", "DELETE"].every((m) => r(m, "https://evil.example") === CS.CROSS_SITE_REFUSED && r(m, "https://storage.realstagram.ai") === CS.CROSS_SITE_REFUSED && r(m, "https://www.realstagram.ai") === null) &&
      !CS.isMachineApiPath("/api/account/members"));
  const rs = src("src/app/api/account/members/route.ts");
  // EM1 REPIN (2026-11-05): the gate's answer carries the person too (actorId — the inviter; = the account in a personal one)
  ok("G the route opens every method with requireActiveUser and the OWNER gate (a member → 403 in words)", /const \{ user, refusal \} = await requireActiveUser\(\);/.test(rs) &&
    /if \(user\.role !== "owner"\) return \{ accountId: null, actorId: null, refused: answer\(\{ error: TEAM_COPY\.notOwner \}, 403\) \};/.test(rs) && // TM1c: the role alone (an owner seat is an owner)
   
    (rs.match(/const o = await owner\(\);/g) ?? []).length === 4);
  const postSrc = rs.slice(rs.indexOf("export async function POST"), rs.indexOf("export async function PATCH"));
  // EM2 REPIN (2026-11-05): the store call is addByEmail (the app emails the login + a first password itself)
  ok("G EM1/EM2 POST (add by email) opens with the owner gate (requireActiveUser inside owner()) before the body is read; a personal account is refused before anything else; then addByEmail",
    /^export async function POST\(req: NextRequest\) \{\n  const o = await owner\(\);\n  if \(o\.refused\) return o\.refused;\n/.test(postSrc) && postSrc.indexOf("TEAM_COPY.inviteFromTeam") > 0 &&
      postSrc.indexOf("TEAM_COPY.inviteFromTeam") < postSrc.indexOf("readBody(req)") && postSrc.indexOf("readBody(req)") < postSrc.indexOf("addByEmail(") && !/inviteMember\(/.test(postSrc), postSrc.slice(0, 400));

  // TM1e (2026-11-04 late — personal / team): POST /api/account/switch writes the person's profiles.account_id
  AR.setSessionDeps({ claims: async () => null, admin: () => ({}) as SupabaseClient });
  const SW = await import("@/app/api/account/switch/route");
  const sw = await SW.POST(new NextRequest("http://localhost/api/account/switch", { method: "POST", body: JSON.stringify({ account: "personal" }), headers: { "content-type": "application/json" } }));
  ok("G POST /api/account/switch without a session → 401", sw.status === 401, sw.status);
  AR.setSessionDeps(null);
  const rw = (method: string, origin: string | null) => CS.crossSiteRefusal({ method, pathname: "/api/account/switch", origin, secFetchSite: null, allowed: PROD });
  ok("G a switch from another site (a foreign Origin, storage.*) → refused; from the app → taken; it is not a machine path",
    rw("POST", "https://evil.example") === CS.CROSS_SITE_REFUSED && rw("POST", "https://storage.realstagram.ai") === CS.CROSS_SITE_REFUSED && rw("POST", "https://www.realstagram.ai") === null &&
      !CS.isMachineApiPath("/api/account/switch"));
  const ss = src("src/app/api/account/switch/route.ts");
  const methods = Object.entries(SW).filter(([, v]) => typeof v === "function").map(([k]) => k);
  ok("G the switch route: POST its only method (GET … → Next's 405), opened with requireActiveUser before the body is read",
    eq(methods, ["POST"]) && /export async function POST\(req: NextRequest\) \{\n  const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;/.test(ss) &&
      ss.indexOf("requireActiveUser()") < ss.indexOf("req.json()"), methods);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("H the e-mail pages (EM1, 2026-11-05 — docs/TEAM.md \"Emails (EM1)\")");
{
  const { existsSync } = await import("node:fs");
  // the middleware run offline (no cookie = no session): the signed-in pages send a browser to /login; the link's landings
  // (they MAKE the session) go on
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://golden-project.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "golden-anon-key";
  const { NextRequest } = await import("next/server");
  const { middleware } = await import("@/middleware");
  const nav = async (path: string) => {
    const res = await middleware(new NextRequest(`https://www.ascensuslab.com${path}`, { method: "GET" }));
    const loc = res.headers.get("location");
    return { status: res.status, to: loc ? new URL(loc).pathname : null, next: res.headers.get("x-middleware-next") };
  };
  const [welcome, reset, confirm, callback, login] = [await nav("/welcome"), await nav("/reset"), await nav("/auth/confirm?next=/welcome"), await nav("/auth/callback?next=/welcome"), await nav("/login?view=forgot")];
  ok("H /welcome and /reset are behind the sign-in gate: no session → a redirect to /login (never served)",
    [welcome, reset].every((x) => (x.status === 307 || x.status === 302) && x.to === "/login" && x.next === null), { welcome, reset });
  // ST1 (2026-11-05): Settings (the keys, the connectors, the team) is a signed-in page like Costs — no session → /login
  const [settingsNav, settingsHash, creditsNav] = [await nav("/settings"), await nav("/settings?hub=connected"), await nav("/credits")];
  ok("H ST1 /settings is behind the sign-in gate like /credits: no session → a redirect to /login (never served)",
    [settingsNav, settingsHash, creditsNav].every((x) => (x.status === 307 || x.status === 302) && x.to === "/login" && x.next === null) &&
      existsSync(join(ROOT, "src/app/(app)/settings/page.tsx")), { settingsNav, settingsHash, creditsNav });
  ok("H /auth/confirm, /auth/callback and /login?view=forgot are public (the link's landings make the session)", [confirm, callback, login].every((x) => x.status === 200 && x.next === "1"), { confirm, callback, login });
  ok("H U7's /auth/invite route is gone (the invite is POST /api/account/members, owners inside a team)", !existsSync(join(ROOT, "src/app/auth/invite/route.ts")) && !existsSync(join(ROOT, "src/app/auth/invite")));
  ok("H the pages: /welcome and /reset outside the (app) group, each asks for the session itself (none → /login)",
    ["src/app/welcome/page.tsx", "src/app/reset/page.tsx"].every((p) => /const who = await sessionLogin\(\);\n  if \(!who\) redirect\("\/login"\);/.test(src(p))) && /getClaims\(\)/.test(src("src/components/auth/sessionLogin.ts")) &&
      !existsSync(join(ROOT, "src/app/(app)/welcome")) && !existsSync(join(ROOT, "src/app/(app)/reset")));
  // EM2 (2026-11-05): /welcome?sent=1 is the same gated page (the query read after the session check)
  const wsrc = src("src/app/welcome/page.tsx");
  ok("H EM2: /welcome?sent=1 is the same signed-in page — the session asked first, `sent` read after it",
    (await nav("/welcome?sent=1")).to === "/login" && wsrc.indexOf("const who = await sessionLogin();") < wsrc.indexOf("searchParams).sent"), wsrc.slice(0, 200));

  // EM2: the first password never reaches a log line or an answer. Every console.* call in the route, the store and the mail
  // module: no interpolation names a password (nor the store's `secret` — the first password's variable), no html / text body
  const LOGGERS = ["src/app/api/account/members/route.ts", "src/lib/teamStore.ts", "src/lib/mail.ts"];
  const leaks: string[] = [];
  for (const f of LOGGERS) {
    const text = src(f);
    for (const m of text.matchAll(/console\.(?:log|info|warn|error|debug)\(([\s\S]*?)\);\n/g)) {
      const interps = [...m[1].matchAll(/\$\{([^}]*)\}/g)].map((x) => x[1]).join(" ");
      if (/password|secret|\bhtml\b|\btext\b|\bmail\.html|\bkey\b/i.test(interps)) leaks.push(`${f}: ${m[0].trim().slice(0, 140)}`);
    }
  }
  ok("H EM2: no console.* line in the members route, teamStore or lib/mail.ts interpolates a password, the first password's variable, a mail body or the key", leaks.length === 0 &&
    LOGGERS.every((f) => /console\.(info|error)\(/.test(src(f))), leaks);
  const teamTs = src("src/lib/team.ts");
  const answerType = teamTs.slice(teamTs.indexOf("export type MemberAddedAnswer"), teamTs.indexOf(";", teamTs.indexOf("export type MemberAddedAnswer")) + 1);
  const membersType = teamTs.slice(teamTs.indexOf("export type MembersAnswer"), teamTs.indexOf("};", teamTs.indexOf("export type MembersAnswer")) + 2);
  const memberView = teamTs.slice(teamTs.indexOf("export type MemberView"), teamTs.indexOf("};", teamTs.indexOf("export type MemberView")) + 2);
  const rsrc = src("src/app/api/account/members/route.ts");
  // EM3 REPIN (2026-11-05): `added` is "existing" only (the box seats a login that exists; makeLogin makes logins)
  ok("H EM2: the members POST answers MemberAddedAnswer (MembersAnswer + added) — no password field in any of the three types; the route never names a password",
    /export type MemberAddedAnswer = MembersAnswer & \{ added: "existing" \};/.test(answerType) && ![answerType, membersType, memberView].some((t) => /password/i.test(t.replace(/\/\*\*[\s\S]*?\*\//g, ""))) &&
      /satisfies MemberAddedAnswer\);/.test(rsrc) && !/password/i.test(rsrc), { answerType, membersType: membersType.slice(0, 120) });
  // EM3 (2026-11-05): the login is made internally by scripts/make-login.mts (Fable, on Daniel's word) — it never prints a
  // password: no output line (console.*, process.stdout / process.stderr, the io's out / err) mentions one or a secret, and
  // its code (the comments and the usage text aside) never names one — makeLogin's answer is read as { id, username } only
  const mkSrc = src("scripts/make-login.mts");
  const outLines = mkSrc.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*\*)/.test(l) && /console\.|process\.(stdout|stderr)|\bio\.(out|err)\(|\b(out|err): \(/.test(l));
  const usageAt = mkSrc.indexOf("export const USAGE = [");
  const mkCode = (mkSrc.slice(0, usageAt) + mkSrc.slice(mkSrc.indexOf('].join("\\n");', usageAt)))
    .replace(/\/\*\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*\/\//.test(l))
    .join("\n");
  ok("H EM3: scripts/make-login.mts never prints a password — no console.* / process.stdout / process.stderr / io.out / io.err line mentions a password or a secret; its code never names one; makeLogin's answer read as { id, username }",
    usageAt > 0 && outLines.length >= 8 && !outLines.some((l) => /password|secret/i.test(l)) && !/password|secret/i.test(mkCode) && /const \{ id, username \} = await makeLogin\(/.test(mkSrc) &&
      /io\.out\(`login made: \$\{args\.email\.trim\(\)\.toLowerCase\(\)\} → \$\{username \?\? "no username"\} \(\$\{id\}\) — the email is on its way`\);/.test(mkSrc), { outLines: outLines.filter((l) => /password|secret/i.test(l)), n: outLines.length });
  const mailSrc = src("src/lib/mail.ts");
  ok("H EM2: the sending key is read in lib/mail.ts only, as a server env (never NEXT_PUBLIC_), and only into the Authorization header",
    (mailSrc.match(/process\.env\.RESEND_API_KEY/g) ?? []).length === 1 && !/NEXT_PUBLIC_RESEND/.test(mailSrc) && /Authorization: `Bearer \$\{key\}`/.test(mailSrc) &&
      !/MailError\([^)]*(\$\{key\}|,\s*key\b)/.test(mailSrc) && (mailSrc.match(/\$\{key\}/g) ?? []).length === 1);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("I the Library's links route (LB3, 2026-11-05 — docs/LIBRARY.md)");
{
  const AR = await import("@/lib/apiRoute");
  const { NextRequest } = await import("next/server");
  let bodyRead = false;
  AR.setSessionDeps({ claims: async () => null, admin: () => ({}) as SupabaseClient });
  const LR = await import("@/app/api/wardrobe/links/route");
  const rq = new NextRequest("http://localhost/api/wardrobe/links", { method: "POST", body: JSON.stringify({ item_ids: [ME], character_id: ME, on: true }), headers: { "content-type": "application/json" } });
  const realJson = rq.json.bind(rq);
  rq.json = async () => {
    bodyRead = true;
    return realJson();
  };
  const st = (await LR.POST(rq)).status;
  AR.setSessionDeps(null);
  ok("I POST /api/wardrobe/links without a session → 401, the body never read", st === 401 && !bodyRead, { st, bodyRead });
  const PROD = CS.allowedOrigins({ selfOrigin: "https://www.realstagram.ai", production: true, appUrl: null });
  const r = (origin: string | null, secFetchSite: string | null = null) => CS.crossSiteRefusal({ method: "POST", pathname: "/api/wardrobe/links", origin, secFetchSite, allowed: PROD });
  ok("I a link write from another site (a foreign Origin, storage.* — same SITE, \"null\", Sec-Fetch-Site same-site) → refused; from the app → taken; it is not a machine path",
    r("https://evil.example") === CS.CROSS_SITE_REFUSED && r("https://storage.realstagram.ai") === CS.CROSS_SITE_REFUSED && r("null") === CS.CROSS_SITE_REFUSED &&
      r(null, "same-site") === CS.CROSS_SITE_REFUSED && r("https://www.realstagram.ai") === null && !CS.isMachineApiPath("/api/wardrobe/links"));
  const ls = src("src/app/api/wardrobe/links/route.ts");
  const methods = Object.entries(LR).filter(([, v]) => typeof v === "function").map(([k]) => k);
  ok("I the links route: POST its only method, opened with requireActiveUser before the body is read; the account's id (user.id) and the person (actorOf(user))",
    eq(methods, ["POST"]) && /export async function POST\(req: NextRequest\) \{\n  const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;/.test(ls) &&
      ls.indexOf("requireActiveUser()") < ls.indexOf("req.json()") && /writeCharacterLinks\(createAdminClient\(\), user\.id, actorOf\(user\), /.test(ls), methods);
  const ws = src("src/app/api/wardrobe/route.ts");
  const getSrc = ws.slice(ws.indexOf("export async function GET"), ws.indexOf("export async function POST"));
  ok("I the wardrobe GET (it carries the links now — ?character=) still opens with requireActiveUser, before any parameter is read",
    /^export async function GET\(req: NextRequest\) \{\n  const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;\n/.test(getSrc) && getSrc.indexOf("requireActiveUser()") < getSrc.indexOf("searchParams"));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("F next.config");
{
  const cfg = ((await import("../next.config")) as { default: Any }).default;
  const rules = (await cfg.headers()) as { source: string; headers: { key: string; value: string }[] }[];
  const all = rules.find((r) => r.source === "/:path*");
  const h = Object.fromEntries((all?.headers ?? []).map((x) => [x.key, x.value]));
  ok("F every path: X-Frame-Options DENY, CSP frame-ancestors 'none' + object-src 'none' + base-uri 'self' (no script-src), nosniff, the referrer policy, no camera / mic / location",
    h["X-Frame-Options"] === "DENY" && h["Content-Security-Policy"] === "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" &&
    h["X-Content-Type-Options"] === "nosniff" && h["Referrer-Policy"] === "strict-origin-when-cross-origin" &&
    h["Permissions-Policy"] === "camera=(), microphone=(), geolocation=()", h);
  const inc = cfg.outputFileTracingIncludes as Record<string, string[]>;
  const sharpBoth = (k: string) => (inc[k] ?? []).some((x) => x.includes("sharp-linux-x64")) && (inc[k] ?? []).some((x) => x.includes("sharp-libvips-linux-x64"));
  const ff = (k: string) => (inc[k] ?? []).includes("./node_modules/ffmpeg-static/ffmpeg");
  ok("F tracing: /api/reviews ships sharp + ffmpeg (Queue runs the workflow handlers — P10)", sharpBoth("/api/reviews") && ff("/api/reviews"));
  ok("F tracing: /api/trending/mark (sharp + ffmpeg), /api/characters, /api/search, /api/models/estimate (sharp)",
    sharpBoth("/api/trending/mark") && ff("/api/trending/mark") && ["/api/characters", "/api/search", "/api/models/estimate"].every(sharpBoth));
  ok("F tracing: the existing entries untouched (/api/workflows, /api/mcp/*, /api/video/trim)", sharpBoth("/api/workflows") && ff("/api/workflows") && sharpBoth("/api/mcp/*") && ff("/api/video/trim"));
}

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
