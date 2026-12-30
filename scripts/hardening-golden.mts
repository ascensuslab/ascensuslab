// H1 lockdown golden (opus5-changes/2026-10-24-hardening/h1) — offline, free, NO network, nothing written anywhere.
//   A  the media allowlist (lib/mediaTypes): pictures / videos / sound taken with the server's extension; SVG, HTML,
//      XML, JS, CSS, octet-stream, no type refused in plain words; the storable set (r2.ts's last guard)
//   B  where it applies: the REST presign route's source, a model run's data: inputs (validateInputs — an "any" slot too),
//      a mirrored provider output (mirrorFileType), r2's storableTypeOrThrow
//   C  the cross-site rule (lib/crossSite) as a pure function: same-origin / none / no header taken; same-site,
//      cross-site, a foreign or "null" Origin refused; GET / HEAD / OPTIONS and the machine paths exempt; the
//      middleware's public list and isMachineApiPath in step; the matcher covers every /api path; LH1's legacy-host
//      redirect (browser paths on an old host → the app's host, 308, first; machine paths served; the app host never);
//      TH2 (2026-11-01): the browser-navigation /api paths (the Trend Hub OAuth start + callback) reach their route without
//      a session — the middleware run offline: start and the callback go on, /api/trending/hub cross-site POST 403, an
//      unlisted /api path 401 — and each route sends a browser without a session to /login itself (302). HA1 (2026-11-28 —
//      the Trend Hub auto-link, hubAuto.ts; the signed-in runs are in hub:golden M): without a session a document load still
//      goes to /login (never the start), start?silent=1 still reaches its route, the cross-site rule still covers it
//   D  the own-file parser (lib/storagePath): the %2e%2e case (and its cousins) refused everywhere it is used —
//      isUnderStoragePrefix, isOwnStorageFile, upscaleStart.ownStoragePathError, media.isOwnStorageUrl (and through it
//      wan/request.readWanJob and the GPU builder), trimClip (the caller's own, before ffmpeg), the routes' sources;
//      OF1 (2026-11-05): the owner may be a SET (the account + its former owners — storageOwners.ts) — a set member's file is
//      taken, the traversal cousins stay refused under a set, the roots still gate, an empty set refuses; the routes' prefix
//      checks run over user.ownerIds (.some) and still parse
//   E  the session gate's shape (apiRoute): failed() answers a SessionRefusal's own status; every session route opens
//      with requireActiveUser (none still calls requireUser + unauthorized); trimServer's -protocol_whitelist
//   F  next.config: the security headers on every path, the tracing entries (/api/characters …)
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
//      gate like /credits; the Trend Hub start / callback send a browser without a session to /login?next=/settings. EM4
//      (2026-11-09 — the box makes a login for an unknown address): the answer's `added` is "new" | "existing", still no
//      password field; in the store the first password goes from createFirstLogin to createUser and to the invitation email
//      ONLY (never into an answer, an error or a log line); the route still never names a password
//   I  (LB3, 2026-11-05) the Library's links route (POST /api/wardrobe/links): no session → 401 before the body is read; a
//      write from another site (a foreign Origin, storage.*) refused, from the app taken; not a machine path; POST its only
//      method, opened with requireActiveUser; the wardrobe GET (it carries the links now) still opens with it
//   LG1 (2026-11-05 — sign in by name; docs/TEAM.md "The logins"): C — the two PUBLIC /api paths (crossSite.isPublicApiPath:
//      POST /api/auth/sign-in, /api/auth/forgot) pass the middleware without a session and nothing else new does; the cross-site
//      rule still refuses a storage-origin POST to them; a legacy host still redirects them. G — the routes' gates through fakes
//      (lib/loginLookup.setLoginDeps — no network): 400 in words for a missing field, 401 "Wrong login or password." for ANY
//      refused grant (a wrong password, a name nobody has, an unknown address — the same body, never "no such user", never the
//      address), 429 / 503 in words, the address only after a correct password; Forgot's neutral 200 whoever it is; POST
//      their only method; no log line names the login, the address or the password. E — the public routes are not session
//      routes (they never call requireActiveUser).
//   J  (LB4, 2026-11-05 — docs/LIBRARY.md "Deleting a folder") DELETE /api/wardrobe { folder }, beside { id }: no session → 401
//      before the body is read; a delete from another site refused; opened with requireActiveUser. The route driven on an
//      in-memory database (the real supabase-js client on a fake host, a fake session): 400 "That folder cannot be deleted." for
//      the top / a kind's top / a character's folder, the folder words for a non-path; 409 "The folder is not empty — move or
//      remove its pictures first." for a picture in it or under it — nothing written; an empty folder → its rows AND those under
//      it removed (each by its exact path: a sibling with a longer name, another account's same-named folder and a "*" lookalike
//      stay); a folder that is only a path → { removed: 0 }; { id } still removes a picture (another account's → 404)
//   LB5 (2026-11-06 — docs/LIBRARY.md "Flat (LB5)"): I — the links route also answers PathsNotSetUp (a path before phase-cc) with
//      its 503; J — a character's folder ("character:<id>/clean/<name>") goes to its own rule (deleteCharacterFolder — the route
//      dispatches by isCharacterPath): another account's character → 404 and nothing deleted; her own folder is refused while a
//      link of hers sits in it (the links golden drives that part)
//   SR2 (2026-12-15 — Settings › Team, docs/TEAM.md "Invites (SR2, 2026-12-15)"): C — POST /api/invites/accept is the third
//      PUBLIC /api path (an invite's join page: no session yet, the token is the key), the cross-site rule still refuses a
//      storage-origin POST, its neighbours stay gated; E — it is not a session route, and teamGate.requireTeamOwner is a gate
//      helper (it opens with requireActiveUser); G — the members routes (GET · PATCH · DELETE, /role, /restore, /reset) and the
//      invite routes (/api/account/invites, /resend, /link): 401 without a session, a write from another site refused, every
//      method opened by requireTeamOwner (writes inTeam), no POST on /api/account/members any more; the accept: POST only,
//      never the session gate, a malformed token refused before anything is read; H — /join/<token> public (noindex,
//      no-referrer), no log line in the team's routes / stores names a password, the token, the address or the username; no
//      answer type carries a password or a token; the first password goes to accessEmail alone (makeLogin)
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
  const route = src("src/app/api/upload/presign/route.ts");
  // AU1 (2026-12-12): sounds joined the allowlist (the Studio's bar on a model with an audio input; unscoped only)
  ok("B REST presign (source): the allowlist (pictures + videos + sounds), the type's extension, the signed Content-Type, no filename read",
    /mediaTypeRefusal\(type, PRESIGN_FAMILIES\)/.test(route) && /PRESIGN_FAMILIES: readonly MediaFamily\[\] = \["image", "video", "audio"\]/.test(route) &&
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
  const machine = ["/api/webhooks/atlas", "/api/webhooks/runpod", "/api/webhooks/nowpayments", "/api/trending/webhook", "/api/mcp", "/api/mcp/tok123", "/api/cron/reconcile", "/api/cron/backup", "/api/workflows/tick", "/api/agency/raw-outfits", "/api/agency/character-costs", "/api/agency/saved-reels", "/api/agency/spoken-reels", "/api/media/small"];
  ok("C the machine paths are exempt (any Origin)", machine.every((p) => CS.isMachineApiPath(p) && r({ pathname: p, origin: "https://evil.example", secFetchSite: "cross-site" }) === null));
  ok("C their neighbours are not (/api/workflows/advance, /api/trending/mark, /api/mcpx)", ["/api/workflows/advance", "/api/trending/mark", "/api/mcpx", "/api/workflows/ticker", "/api/agency/raw-outfitsx", "/api/agency/raw-outfits/x", "/api/agency/character-costsx", "/api/agency/character-costs/x", "/api/agency/saved-reelsx", "/api/agency/saved-reels/x", "/api/agency/spoken-reelsx", "/api/agency/spoken-reels/x", "/api/media/smallx", "/api/media/small/x", "/api/media/poster", "/api/agency/connection"].every((p) => !CS.isMachineApiPath(p) && r({ pathname: p, origin: "https://evil.example" }) === CS.CROSS_SITE_REFUSED));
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
    'pathname.startsWith("/api/cron")', 'pathname === "/api/workflows/tick"', 'pathname === "/api/agency/raw-outfits"', 'pathname === "/api/agency/character-costs"', 'pathname === "/api/agency/saved-reels"', 'pathname === "/api/agency/spoken-reels"', 'pathname === "/api/media/small"',
  ];
  const cs = src("src/lib/crossSite.ts");
  ok("C the middleware's public /api list and crossSite.isMachineApiPath name the same paths", literals.every((l) => mw.includes(l)) &&
    ['pathname.startsWith("/api/webhooks")', 'pathname === "/api/trending/webhook"', 'pathname === "/api/mcp"', 'pathname.startsWith("/api/mcp/")', 'pathname.startsWith("/api/cron")', 'pathname === "/api/workflows/tick"', 'pathname === "/api/agency/raw-outfits"', 'pathname === "/api/agency/character-costs"', 'pathname === "/api/agency/saved-reels"', 'pathname === "/api/agency/spoken-reels"', 'pathname === "/api/media/small"'].every((l) => cs.includes(l)));
  ok("C the middleware: the refusal first (403), getClaims (not getUser), every /api path matched",
    /crossSiteRefusal\(\{/.test(mw) && /status: 403/.test(mw) && /supabase\.auth\.getClaims\(undefined, claimsOptions\(\)\)/.test(mw) && !/auth\.getUser\(\)/.test(mw) && mw.includes('"/api/:path*"') &&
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
  // HA1 (2026-11-28): the auto-link redirect needs a session — none → /login as before; the silent start is still the same
  // browser-navigation path (reaches its route; a cross-site write to it still refused)
  const DOCNAV = { "sec-fetch-dest": "document", "sec-fetch-mode": "navigate", "sec-fetch-site": "none" };
  const feedAnon = await middleware(new NextRequest("https://www.ascensuslab.com/feed", { method: "GET", headers: DOCNAV }));
  const silentAnon = await mwRun("GET", "https://www.ascensuslab.com/api/agency/oauth/start?silent=1&return=%2Ffeed", { ...DOCNAV, "sec-fetch-site": "same-origin" });
  ok("C HA1 no session: a document load of /feed → /login (never the auto-link's start); start?silent=1 reaches its route; a cross-site POST to it → 403",
    feedAnon.status === 307 && new URL(feedAnon.headers.get("location") ?? "x:").pathname === "/login" && silentAnon.status === 200 && silentAnon.next === "1" &&
    r({ pathname: "/api/agency/oauth/start", origin: "https://evil.example" }) === CS.CROSS_SITE_REFUSED, { feed: [feedAnon.status, feedAnon.headers.get("location")], silentAnon });
  const noSession = (p: string) => {
    const t = src(p);
    // ST1 REPIN (2026-11-05): the Trend Hub box is on Settings — no session → /login?next=/settings (was /credits)
    return /requireActiveUser\(\)/.test(t) && /refusal\.status === 401\) return to\("\/login\?next=\/settings"\)/.test(t) && /refusal\.status === 403\) return to\("\/login\?error=deactivated"\)/.test(t) &&
      /NextResponse\.redirect\(`\$\{base\(req\)\}\$\{path\}`, 302\)/.test(t) && !/if \(!user\) return refusal;/.test(t);
  };
  // LG1 REPIN (2026-11-05): the middleware's line also asks isPublicApiPath (the sign-in + Forgot routes)
  ok("C TH2 start and the callback check the session themselves (requireActiveUser): none → 302 /login?next=/settings, never a JSON dead end; the middleware asks isBrowserNavigationApiPath",
    noSession("src/app/api/agency/oauth/start/route.ts") && noSession("src/app/api/agency/oauth/callback/route.ts") &&
    /if \(!userId && !isPublic && !isBrowserNavigationApiPath\(pathname\) && !isPublicApiPath\(pathname\)\)/.test(mw));

  // LG1 (2026-11-05): the two public /api paths — the sign-in by name or email and the Forgot email. SR2 REPIN (2026-12-15):
  // + POST /api/invites/accept (an invite's join page: the person has no session yet — the token is the key)
  const PUB = ["/api/auth/sign-in", "/api/auth/forgot", "/api/invites/accept"];
  ok("C LG1 isPublicApiPath: POST /api/auth/sign-in, /api/auth/forgot and /api/invites/accept only (no neighbour); none a machine path or a browser-navigation path",
    PUB.every((p) => CS.isPublicApiPath(p) && !CS.isMachineApiPath(p) && !CS.isBrowserNavigationApiPath(p)) &&
    ["/api/auth", "/api/auth/", "/api/auth/sign-inx", "/api/auth/sign-in/x", "/api/auth/forgotx", "/api/auth/forgot/x", "/api/auth/sign-out", "/api/auth/callback", "/auth/sign-in", "/api/account/profile",
      "/api/invites", "/api/invites/", "/api/invites/acceptx", "/api/invites/accept/x", "/api/account/invites", "/api/account/invites/resend", "/join/x"].every((p) => !CS.isPublicApiPath(p)) &&
    /import \{ allowedOrigins, crossSiteRefusal, isBrowserNavigationApiPath, isPublicApiPath, legacyHostRedirect \} from "@\/lib\/crossSite";/.test(mw));
  ok("C LG1 the cross-site rule still covers them: a POST from storage.* (same SITE), a foreign Origin, \"null\", Sec-Fetch-Site same-site / cross-site → refused; from the app (Origin or same-origin) and with neither header → taken",
    PUB.every((p) => ["https://storage.realstagram.ai", "https://evil.example", "null"].every((o) => r({ pathname: p, origin: o }) === CS.CROSS_SITE_REFUSED) &&
      r({ pathname: p, secFetchSite: "same-site" }) === CS.CROSS_SITE_REFUSED && r({ pathname: p, secFetchSite: "cross-site" }) === CS.CROSS_SITE_REFUSED &&
      r({ pathname: p, origin: "https://www.realstagram.ai" }) === null && r({ pathname: p, secFetchSite: "same-origin" }) === null && r({ pathname: p }) === null));
  const sIn = await mwRun("POST", "https://www.realstagram.ai/api/auth/sign-in", { "sec-fetch-site": "same-origin", "content-type": "application/json" });
  const fgt = await mwRun("POST", "https://www.realstagram.ai/api/auth/forgot", { origin: "https://www.realstagram.ai", "content-type": "application/json" });
  const sInX = await mwRun("POST", "https://www.realstagram.ai/api/auth/sign-in", { origin: "https://storage.realstagram.ai", "content-type": "application/json" });
  const acc = await mwRun("POST", "https://www.realstagram.ai/api/invites/accept", { origin: "https://www.realstagram.ai", "content-type": "application/json" });
  const accX = await mwRun("POST", "https://www.realstagram.ai/api/invites/accept", { origin: "https://storage.realstagram.ai", "content-type": "application/json" });
  const others = [
    await mwRun("POST", "https://www.realstagram.ai/api/auth/sign-out", { "sec-fetch-site": "same-origin" }),
    await mwRun("POST", "https://www.realstagram.ai/api/auth/sign-in/x", { "sec-fetch-site": "same-origin" }),
    await mwRun("GET", "https://www.realstagram.ai/api/auth"),
    await mwRun("PATCH", "https://www.realstagram.ai/api/account/profile", { "sec-fetch-site": "same-origin" }),
    await mwRun("GET", "https://www.realstagram.ai/api/account/profile"),
    await mwRun("POST", "https://www.realstagram.ai/api/account/invites", { "sec-fetch-site": "same-origin" }),
    await mwRun("POST", "https://www.realstagram.ai/api/invites/accept/x", { "sec-fetch-site": "same-origin" }),
  ];
  ok("C LG1 the middleware with no session: the sign-in and Forgot reach their route; a storage-origin POST to the sign-in → 403; nothing else new passes (/api/auth/sign-out, …/sign-in/x, /api/auth, the profile route, SR2: /api/account/invites, …/accept/x → 401 JSON); SR2: the invite's accept reaches its route, from storage.* → 403",
    sIn.status === 200 && sIn.next === "1" && fgt.status === 200 && fgt.next === "1" && sInX.status === 403 && eq(JSON.parse(sInX.body), { error: "cross-site request refused" }) &&
      acc.status === 200 && acc.next === "1" && accX.status === 403 && eq(JSON.parse(accX.body), { error: "cross-site request refused" }) &&
      others.every((o) => o.status === 401 && eq(JSON.parse(o.body), { error: "not signed in" })), { sIn, fgt, sInX, acc, accX, others });
  ok("C LG1 a legacy host still redirects them (they are browser paths, not machine paths)",
    lh("www.realstagram.ai", "/api/auth/sign-in") === "https://www.ascensuslab.com/api/auth/sign-in" && lh("realstagram.ai", "/api/auth/forgot") === "https://www.ascensuslab.com/api/auth/forgot");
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
    // One storage (2026-11-05): the feed's media under trends/… (≥ 3 segments) is everyone's input too; a bare trends/<file> is not
    SP.isOwnStorageFile(`${S}/trends/media/abc.mp4`, ME) && SP.isOwnStorageFile(`${S}/trends/profiles/instagram_x/posts/D1.mp4`, ME) && !SP.isOwnStorageFile(`${S}/trends/0.mp4`, ME) &&
    !SP.isOwnStorageFile(`${S}/uploads/${THEM}/a.png`, ME) && !SP.isOwnStorageFile(`${S}/test-bench/${ME}/a.png`, ME) &&
    !SP.isOwnStorageFile(`${S}/exports/${ME}/a.zip`, ME));
  // OF1 (2026-11-05): the owner-id SET — a file moved into an account keeps its former account's id in its key
  ok("D OF1 isOwnStorageFile with a set: a set member's file is taken ([ME, THEM] takes uploads/<them>/…); [ME] alone does not; an empty set refuses even the caller's own; case-insensitive",
    SP.isOwnStorageFile(`${S}/uploads/${THEM}/a.png`, [ME, THEM]) && !SP.isOwnStorageFile(`${S}/uploads/${THEM}/a.png`, [ME]) &&
      !SP.isOwnStorageFile(mine, []) && SP.isOwnStorageFile(mine, [THEM, ME.toUpperCase()]) &&
      ["uploads", "generations", "characters", "wardrobe"].every((r) => SP.isOwnStorageFile(`${S}/${r}/${THEM}/a/b.png`, [ME, THEM])));
  ok("D OF1 … every traversal cousin stays refused under a set; the roots still gate (test-bench / exports under a set member: no); the shared trending copies stay everyone's",
    cousins.every((u) => !SP.isOwnStorageFile(u, [ME, THEM])) && !SP.isOwnStorageFile(`${S}/test-bench/${THEM}/a.png`, [ME, THEM]) &&
      !SP.isOwnStorageFile(`${S}/exports/${THEM}/a.zip`, [ME, THEM]) && SP.isOwnStorageFile(`${S}/trends/media/abc.mp4`, [ME]) && SP.isOwnStorageFile(`${S}/trending/ig/123/0.mp4`, [ME]),
    cousins.filter((u) => SP.isOwnStorageFile(u, [ME, THEM])));
  const { ownStoragePathError } = await import("@/lib/upscaleStart");
  ok("D upscaleStart.ownStoragePathError (the server's own-file rule) refuses the %2e%2e case and keeps its words",
    ownStoragePathError(`${S}/uploads/${ME}/%2e%2e/${THEM}/a.mp4`, ME) !== null && ownStoragePathError(`${S}/uploads/${ME}/a.mp4`, ME) === null &&
    ownStoragePathError(`${S}/uploads/${THEM}/a.mp4`, ME) === ownStoragePathError(`${S}/uploads/${ME}/%2e%2e/${THEM}/a.mp4`, ME));
  ok("D OF1 ownStoragePathError with a set: a set member's file → null; the %2e%2e case still refused in the same words; an empty set refuses",
    ownStoragePathError(`${S}/uploads/${THEM}/a.mp4`, [ME, THEM]) === null &&
      ownStoragePathError(`${S}/uploads/${ME}/%2e%2e/${THEM}/a.mp4`, [ME, THEM]) === ownStoragePathError(`${S}/uploads/${THEM}/a.mp4`, ME) &&
      ownStoragePathError(`${S}/uploads/${ME}/a.mp4`, []) === ownStoragePathError(`${S}/uploads/${THEM}/a.mp4`, ME));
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
  // OF1: with ownerIds the set member's clip passes the url check — the RANGE check refuses next (nothing fetched); the
  // %2e%2e case is still refused by the url check under a set
  const trimSet = await thrown(trimClip({ userId: ME, ownerIds: [ME, THEM], url: `${S}/uploads/${THEM}/a.mp4`, start: -1, seconds: 2 }));
  const trimSetDotted = await thrown(trimClip({ userId: ME, ownerIds: [ME, THEM], url: `${S}/uploads/${ME}/%2e%2e/${THEM}/a.mp4`, start: -1, seconds: 2 }));
  const trimEmpty = await thrown(trimClip({ userId: ME, ownerIds: [], url: `${S}/uploads/${ME}/a.mp4`, start: -1, seconds: 2 }));
  ok("D OF1 trimClip({ ownerIds }): a set member's clip passes the url check (the bad range refuses next — nothing fetched); the %2e%2e case and an empty set refused by the url check",
    trimSet === "TrimError: bad trim range" && trimSetDotted === "TrimError: url must be one of your storage files" && trimEmpty === "TrimError: url must be one of your storage files",
    { trimSet, trimSetDotted, trimEmpty });
  void TrimError;
  const wardrobe = src("src/app/api/wardrobe/route.ts");
  const characters = src("src/app/api/characters/route.ts");
  const charServer = src("src/lib/charactersServer.ts");
  // OF1 REPIN (2026-11-05): the three prefix checks run over the account's owner-id set (.some) — still parsed, still no raw startsWith
  ok("D the wardrobe / character avatar / character asset checks parse (isUnderStoragePrefix) over the account's owner-id set, no raw startsWith prefix left",
    /user\.ownerIds\.some\(\(o\) => isUnderStoragePrefix\(url, wardrobePrefix\(o\)\.split\("\/"\)\)\)/.test(wardrobe) &&
    /user\.ownerIds\.some\(\(o\) => isUnderStoragePrefix\(url, \["uploads", o\]\)\)/.test(wardrobe) && !/url\.startsWith\(`\$\{R2_PUBLIC\(\)\}/.test(wardrobe) &&
    /user\.ownerIds\.some\(\(o\) => isUnderStoragePrefix\(url, characterPrefix\(o, id\)\.split\("\/"\)\)\)/.test(characters) && !/url\.startsWith\(folder\)/.test(characters) &&
    /\.some\(\(o\) => isUnderStoragePrefix\(url, characterPrefix\(o, characterId\)\.split\("\/"\)\)\)/.test(charServer) &&
    /characterFolderUrlError\(user\.ownerIds, characterId\)/.test(src("src/app/api/characters/assets/route.ts")));
  // OF1: every session route's READ-side own-file check takes user.ownerIds (the write prefixes stay user.id)
  const routeSrc = (p: string) => src(`src/app/api/${p}/route.ts`);
  ok("D OF1 the session routes hand the own-file checks user.ownerIds: Prepare (the body + the trim), the trim route, the Playground's run + estimate, the poster route + the presign's posterFor; the presign's upload folders stay user.id",
    /readPrepareBody\(raw, user\.ownerIds\)/.test(routeSrc("studio/prepare")) && /prepareStudio\(user\.id, read\.body, read\.m, \{\}, \{ ownerIds: user\.ownerIds \}\)/.test(routeSrc("studio/prepare")) &&
      /ownerIds: user\.ownerIds,/.test(routeSrc("video/trim")) && /userId: user\.id,/.test(routeSrc("video/trim")) &&
      /ownerIds: user\.ownerIds,/.test(routeSrc("models/run")) && /validateInputs\(model, inputs, \{ userId: user\.id, ownerIds: user\.ownerIds \}\)/.test(routeSrc("models/estimate")) &&
      /posterRouteAnswer\(user\.ownerIds,/.test(routeSrc("media/poster")) && /readPosterFor\(posterFor, size, user\.ownerIds\)/.test(routeSrc("upload/presign")) &&
      /uploads\/\$\{user\.id\}/.test(routeSrc("upload/presign")) && !/uploads\/\$\{user\.ownerIds/.test(routeSrc("upload/presign")));
  const { characterFolderUrlError } = await import("@/lib/charactersServer");
  const inFolder = (owner: string | string[], u: string) => characterFolderUrlError(owner, CHAR)(u) === null;
  ok("D OF1 characterFolderUrlError over a set: her folder under a set member's id is taken; under nobody's in the set, or the %2e%2e case, refused",
    inFolder([ME, THEM], `${S}/characters/${THEM}/${CHAR}/refs/1-a.png`) && !inFolder(ME, `${S}/characters/${THEM}/${CHAR}/refs/1-a.png`) &&
      inFolder(ME, `${S}/characters/${ME}/${CHAR}/refs/1-a.png`) && !inFolder([ME, THEM], `${S}/characters/${ME}/${CHAR}/%2e%2e/x/refs/1-a.png`) && !inFolder([], `${S}/characters/${ME}/${CHAR}/refs/1-a.png`));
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
    /auth\.getClaims\(undefined, claimsOptions\(\)\)/.test(lib) && /select\("is_active"\)/.test(lib) && /new SessionRefusal\(503, ACCOUNT_UNCHECKED\)/.test(lib) && /new SessionRefusal\(403, ACCOUNT_MISSING\)/.test(lib) &&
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
  const MACHINE = /\/api\/(webhooks|cron|mcp)\/|\/api\/trending\/webhook\/|\/api\/workflows\/|\/api\/agency\/(raw-outfits|character-costs|saved-reels|spoken-reels)\/|\/api\/media\/small\//; // RI1, CC1, SR1, SP1: an api_tokens bearer; CF1: the storage Worker's
  // LG1 REPIN (2026-11-05): the PUBLIC /api routes (crossSite.isPublicApiPath — the sign-in and Forgot: how a person without a
  // session gets one) are not session routes; they never call requireActiveUser (checked in G)
  // SR2 REPIN (2026-12-15): + the invite's accept (POST /api/invites/accept — G checks it never calls requireActiveUser)
  const PUBLIC_API = /\/api\/auth\/(sign-in|forgot)\/route\.ts$|\/api\/invites\/accept\/route\.ts$/;
  const session = routes.filter((p) => !MACHINE.test(p.slice(ROOT.length - 1)) && !PUBLIC_API.test(p));
  const stale = session.filter((p) => /await requireUser\(\)/.test(readFileSync(p, "utf8")));
  // AU1212 REPIN (2026-12-12): CT1 (ct-export) and RV (voice) gate every route through ONE area helper that opens with
  // requireActiveUser (lib/ctExport/route.ts requireCtUser / exportRoute; lib/voice/routeGate.ts requireVoiceUser) — a route
  // calling one of them is gated, as long as the helper's own file still calls requireActiveUser()
  // OP9 M1 REPIN (2026-12-12, the audit's read): runSystemRoute (workflows/_lib/handlers.ts — the Studio's system engines,
  // e.g. studio/seedance-creative) gates through handlers' session(): d.requireUser() = apiRoute.requireUser, which runs
  // assertActive (a deactivated / removed account throws SessionRefusal → its status). Listed with what must stay true.
  const fileOf = (f: string) => readFileSync(join(ROOT, f), "utf8");
  const between = (code: string, from: string, to: string) => { const i = code.indexOf(from); return i < 0 ? "" : code.slice(i, code.indexOf(to, i + from.length)); };
  const opensActive = (f: string) => () => /requireActiveUser\(\)/.test(fileOf(f));
  const systemRouteGated = () => {
    const h = fileOf("src/app/api/workflows/_lib/handlers.ts");
    const a = fileOf("src/lib/apiRoute.ts");
    return /export function runSystemRoute\(req: Request, workflow: SystemWorkflowRef, engine: string, given\?: Given\): Promise<Response> \{\n  return session\(given, /.test(h) &&
      /async function session\(given: Given, work: Work\): Promise<Response> \{[\s\S]{0,200}?const user = await d\.requireUser\(\);\n    if \(!user\) return json\(\{ error: "not signed in" \}, 401\);/.test(h) &&
      h.includes('requireUser: async () => (await import("@/lib/apiRoute")).requireUser(),') &&
      /const who = await assertActive\(person\.sub\);/.test(between(a, "export async function requireUser()", "export async function currentActor()"));
  };
  const GATE_HELPERS: [RegExp, () => boolean][] = [
    [/\b(?:requireCtUser|exportRoute)\(/, opensActive("src/lib/ctExport/route.ts")],
    [/\brequireVoiceUser\(/, opensActive("src/lib/voice/routeGate.ts")],
    // SR2 (2026-12-15): Settings › Team's routes (members, invites) through teamGate.requireTeamOwner — it opens with
    // requireActiveUser, then the owner role, then (writes) the team
    [/\bawait requireTeamOwner\(\{ inTeam: (?:true|false) \}\)/, opensActive("src/lib/teamGate.ts")],
    // a route hands runSystemRoute only (req, workflow, engine): a 4th argument (deps) would replace requireUser
    [/\breturn runSystemRoute\(req, [^,()]+\([^()]*\), [A-Za-z_]+\);/, systemRouteGated],
  ];
  const viaHelper = (code: string) => GATE_HELPERS.some(([call, gated]) => call.test(code) && gated());
  // the rule itself, planted: a route that calls neither requireActiveUser nor a listed helper stays ungated; one that
  // hands runSystemRoute a 4th argument stays ungated
  ok("E the gate-helper rule: a plain route and runSystemRoute with deps are not counted as gated", !viaHelper("export async function POST(req: Request) { return Response.json({}); }") &&
    !viaHelper("export async function POST(req: Request) { return runSystemRoute(req, systemWorkflow(def), ENGINE, fakeDeps); }") &&
    viaHelper("export async function POST(req: Request) {\n  return runSystemRoute(req, systemWorkflow(scDefinition), SC_ENGINE);\n}"));
  const ungated = session.filter((p) => { const code = readFileSync(p, "utf8"); return !/requireActiveUser\(\)/.test(code) && !viaHelper(code); });
  ok(`E every session route (${session.length}) opens with requireActiveUser; none calls requireUser directly`,
    stale.length === 0 && ungated.length === 0,
    { stale: stale.map((p) => p.slice(ROOT.length)), ungated: ungated.map((p) => p.slice(ROOT.length)) });
  const layout = src("src/app/(app)/layout.tsx");
  ok("E the (app) layout: getClaims, and a deactivated account → /login?error=deactivated", /auth\.getClaims\(undefined, claimsOptions\(\)\)/.test(layout) && !/auth\.getUser\(\)/.test(layout) &&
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
  // SR2 REPIN (2026-12-15 — Settings › Team, docs/TEAM.md "Invites (SR2, 2026-12-15)"): EM4's POST (add by email) is gone;
  // the members routes are GET · PATCH · DELETE + /role · /restore · /reset, the invites /api/account/invites (+ /resend,
  // /link); every method through teamGate.requireTeamOwner (requireActiveUser first)
  const MR = await import("@/app/api/account/members/route");
  const RR = await import("@/app/api/account/members/role/route");
  const RS = await import("@/app/api/account/members/restore/route");
  const RX = await import("@/app/api/account/members/reset/route");
  const RI = await import("@/app/api/account/invites/route");
  const RIR = await import("@/app/api/account/invites/resend/route");
  const RIL = await import("@/app/api/account/invites/link/route");
  const rq = (path: string, method: string) => new NextRequest(`http://localhost${path}`, { method, body: JSON.stringify({ id: ME }), headers: { "content-type": "application/json" } });
  const st = [
    (await MR.GET()).status, (await MR.PATCH(rq("/api/account/members", "PATCH"))).status, (await MR.DELETE(rq("/api/account/members", "DELETE"))).status,
    (await RR.PATCH(rq("/api/account/members/role", "PATCH"))).status, (await RS.POST(rq("/api/account/members/restore", "POST"))).status, (await RX.POST(rq("/api/account/members/reset", "POST"))).status,
    (await RI.GET()).status, (await RI.POST(rq("/api/account/invites", "POST"))).status, (await RI.PATCH(rq("/api/account/invites", "PATCH"))).status, (await RI.DELETE(rq("/api/account/invites", "DELETE"))).status,
    (await RIR.POST(rq("/api/account/invites/resend", "POST"))).status, (await RIL.POST(rq("/api/account/invites/link", "POST"))).status,
  ];
  ok("G every members / invites method without a session → 401 (12: members GET / PATCH / DELETE, role, restore, reset, invites GET / POST / PATCH / DELETE, resend, link)", st.length === 12 && st.every((x) => x === 401), st);
  AR.setSessionDeps(null);
  const PROD = CS.allowedOrigins({ selfOrigin: "https://www.realstagram.ai", production: true, appUrl: null });
  const TEAM_PATHS = ["/api/account/members", "/api/account/members/role", "/api/account/members/restore", "/api/account/members/reset", "/api/account/invites", "/api/account/invites/resend", "/api/account/invites/link"];
  const r = (method: string, origin: string | null, pathname = "/api/account/members") => CS.crossSiteRefusal({ method, pathname, origin, secFetchSite: null, allowed: PROD });
  ok("G a write to the members / invites routes from another site (a foreign Origin, storage.*) → refused; from the app → taken; none is a machine path or public",
    TEAM_PATHS.every((pth) => ["POST", "PATCH", "DELETE"].every((m) => r(m, "https://evil.example", pth) === CS.CROSS_SITE_REFUSED && r(m, "https://storage.realstagram.ai", pth) === CS.CROSS_SITE_REFUSED && r(m, "https://www.realstagram.ai", pth) === null) &&
      !CS.isMachineApiPath(pth) && !CS.isPublicApiPath(pth)));
  const TEAM_FILES = ["src/app/api/account/members/route.ts", "src/app/api/account/members/role/route.ts", "src/app/api/account/members/restore/route.ts", "src/app/api/account/members/reset/route.ts",
    "src/app/api/account/invites/route.ts", "src/app/api/account/invites/resend/route.ts", "src/app/api/account/invites/link/route.ts"];
  const gate = src("src/lib/teamGate.ts");
  const opened = TEAM_FILES.every((f) => {
    const t = src(f);
    const methods = [...t.matchAll(/export async function (GET|POST|PATCH|DELETE)\([^)]*\) \{\n  const g = await requireTeamOwner\(\{ inTeam: (true|false) \}\);\n  if \(g\.refused\) return g\.refused;/g)];
    const all = (t.match(/export async function (GET|POST|PATCH|DELETE)\(/g) ?? []).length;
    return all > 0 && methods.length === all && methods.every((m) => (m[1] === "GET") === (m[2] === "false"));
  });
  ok("G the routes open every method with requireTeamOwner before the body is read — the writes { inTeam: true } (a personal account refused), the reads { inTeam: false }; the gate opens with requireActiveUser, then the OWNER role (a manager → 403 in words)",
    opened && /export async function requireTeamOwner\(opts: \{ inTeam: boolean \}\)[^\n]*\{\n  const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return \{ owner: null, refused: refusal \};\n  if \(user\.role !== "owner"\) return \{ owner: null, refused: answer\(\{ error: TEAM_COPY\.notOwner \}, 403\) \};\n  if \(opts\.inTeam && user\.id === user\.actorId\) return \{ owner: null, refused: answer\(\{ error: TEAM_COPY\.inviteFromTeam \}, 403\) \};/.test(gate));
  ok("G SR2: /api/account/members has no POST — EM4's add by email is gone (an owner invites through /api/account/invites: a join link, never a password)",
    !("POST" in MR) && !/export async function POST/.test(src("src/app/api/account/members/route.ts")) && typeof RI.POST === "function");
  // SR2: the invite's accept — PUBLIC (no session yet), POST only, never the session gate; a malformed token refused before
  // anything is read (the admin client a fake that throws when asked)
  const LLa = await import("@/lib/loginLookup");
  let asked = 0;
  LLa.setLoginDeps({ admin: () => { asked++; return { from: () => { throw new Error("read"); }, auth: { admin: {} } } as Any; }, cookieAuth: async () => { throw new Error("cookie"); }, anonAuth: () => { throw new Error("anon"); } });
  const AC = await import("@/app/api/invites/accept/route");
  const acc = async (body: unknown) => {
    const res = await AC.POST(new NextRequest("http://localhost/api/invites/accept", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));
    return { status: res.status, body: (await res.json().catch(() => null)) as Any, cache: res.headers.get("cache-control") };
  };
  const IV = await import("@/lib/invites");
  const aNo = await acc({});
  const aPw = await acc({ token: "x".repeat(43) });
  const aBad = await acc({ token: "not a token", password: "secret1" });
  LLa.setLoginDeps(null);
  const acSrc = src("src/app/api/invites/accept/route.ts");
  ok("G SR2 the accept route: POST its only method; public (no requireActiveUser / requireUser); no token → 400, no password → 400; a malformed token → 404 \"This invite is no longer valid.\" with nothing read; no-store",
    eq(Object.entries(AC).filter(([, v]) => typeof v === "function").map(([k]) => k), ["POST"]) && !/requireActiveUser|requireUser/.test(acSrc) &&
      aNo.status === 400 && aPw.status === 400 && aBad.status === 404 && aBad.body?.error === IV.INVITE_COPY.invalid && [aNo, aPw, aBad].every((x) => x.cache === "no-store"), { aNo, aPw, aBad, asked });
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

  // ── LG1 (2026-11-05): POST /api/auth/sign-in and /api/auth/forgot — public; the login resolved on the server ──
  // fakes through lib/loginLookup.setLoginDeps (the service role's profiles + admin read, the cookie client's sign-in, the anon
  // client's recovery email) — nothing reaches the network
  const LL = await import("@/lib/loginLookup");
  const { CLIENT_EMAIL_DOMAIN: D } = await import("@/lib/auth");
  const { AUTH_ERRORS: AE } = await import("@/components/auth/authCopy");
  const PEOPLE: Obj[] = [
    { id: ME, username: "andrei" },
    { id: THEM, username: "nina" },
    { id: CHAR, username: "orphan" }, // a profile with no login behind it
  ];
  const EMAIL_OF: Record<string, string> = { [ME]: "andrei.k@gmail.example", [THEM]: "nina@gmail.example" };
  const LOGINS: Record<string, { pw: string; meta?: Obj }> = {
    "andrei.k@gmail.example": { pw: "right-one" },
    "nina@gmail.example": { pw: "first-pw", meta: { first_password: true } },
    [`admin@${D}`]: { pw: "admin-pw" },
  };
  let mode: "ok" | "limit" | "down" | "profiles-down" | "refuse" = "ok";
  const seen: { signIn: string[]; reset: { email: string; redirectTo?: string }[]; profiles: number } = { signIn: [], reset: [], profiles: 0 };
  const fakeAdmin = {
    from: (t: string) => {
      const filters: [string, unknown][] = [];
      const api: Any = {
        select: () => api,
        eq: (k: string, v: unknown) => (filters.push([k, v]), api),
        maybeSingle: async () => {
          seen.profiles++;
          if (mode === "profiles-down") return { data: null, error: { message: "connection refused" } };
          const rows = t === "profiles" ? PEOPLE.filter((row) => filters.every(([k, v]) => row[k] === v)) : [];
          return { data: rows[0] ?? null, error: null };
        },
      };
      return api;
    },
    auth: {
      admin: {
        getUserById: async (id: string) =>
          EMAIL_OF[id] ? { data: { user: { id, email: EMAIL_OF[id] } }, error: null } : { data: { user: null }, error: { status: 404, code: "user_not_found", message: "User not found" } },
      },
    },
  } as unknown as SupabaseClient;
  const fakeCookieAuth = {
    signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
      seen.signIn.push(email);
      if (mode === "limit") return { data: { user: null, session: null }, error: { name: "AuthApiError", status: 429, code: "over_request_rate_limit", message: "Request rate limit reached" } };
      if (mode === "down") return { data: { user: null, session: null }, error: { name: "AuthRetryableFetchError", status: 0, message: "fetch failed" } };
      const l = LOGINS[email];
      if (!l || l.pw !== password) return { data: { user: null, session: null }, error: { name: "AuthApiError", status: 400, code: "invalid_credentials", message: "Invalid login credentials" } };
      return { data: { user: { id: "u", email, user_metadata: l.meta ?? {} }, session: { access_token: "AT" } }, error: null };
    },
  };
  const fakeAnonAuth = {
    resetPasswordForEmail: async (email: string, opts?: { redirectTo?: string }) => {
      seen.reset.push({ email, redirectTo: opts?.redirectTo });
      if (mode === "limit") return { data: null, error: { name: "AuthApiError", status: 429, code: "over_email_send_rate_limit", message: "For security purposes, you can only request this after 42 seconds." } };
      if (mode === "refuse") return { data: null, error: { name: "AuthApiError", status: 400, code: "email_address_invalid", message: "Email address is invalid" } };
      return { data: {}, error: null };
    },
  };
  LL.setLoginDeps({ admin: () => fakeAdmin, cookieAuth: async () => fakeCookieAuth as Any, anonAuth: () => fakeAnonAuth as Any });
  const SI = await import("@/app/api/auth/sign-in/route");
  const FG = await import("@/app/api/auth/forgot/route");
  const call = async (R: { POST: (r: Any) => Promise<Response> }, path: string, body: unknown) => {
    const res = await R.POST(new NextRequest(`http://localhost${path}`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "content-type": "application/json" } }));
    return { status: res.status, body: await res.text(), cache: res.headers.get("cache-control") };
  };
  const signIn = (b: unknown) => call(SI, "/api/auth/sign-in", b);
  const forgot = (b: unknown) => call(FG, "/api/auth/forgot", b);
  const j = (x: { body: string }) => JSON.parse(x.body);
  const bad = [await signIn({}), await signIn({ login: "andrei" }), await signIn("not json"), await signIn({ login: "   ", password: "x" }), await signIn({ login: 7, password: "x" })];
  ok("G LG1 sign-in: a missing login / password → 400 in the page's words (\"Enter your email or name.\" · \"Enter your password.\"), nothing asked of the service",
    eq(bad.map((x) => [x.status, j(x).error]), [[400, AE.needEmail], [400, AE.needPassword], [400, AE.needEmail], [400, AE.needEmail], [400, AE.needEmail]]) && seen.signIn.length === 0 && seen.profiles === 0,
    bad.map((x) => [x.status, x.body]));
  const wrong = await signIn({ login: "andrei", password: "nope" });
  const nobody = await signIn({ login: "nobody", password: "nope" });
  const ghost = await signIn({ login: "ghost@gmail.example", password: "nope" });
  const orphan = await signIn({ login: "orphan", password: "nope" });
  ok("G LG1 sign-in: ANY refused grant → 401 { error: \"Wrong login or password.\" } — a wrong password, a name nobody has, an unknown address, an orphan profile: the SAME body, never the address, never \"no such user\"",
    [wrong, nobody, ghost, orphan].every((x) => x.status === 401 && x.body === JSON.stringify({ error: "Wrong login or password." }) && x.cache === "no-store") &&
      ![wrong, nobody, ghost, orphan].some((x) => /@|no such|not found|exist|unknown/i.test(x.body)) && AE.wrongPassword === "Wrong login or password.",
    [wrong, nobody, ghost, orphan]);
  ok("G LG1 sign-in: the service was asked with the RESOLVED address — a username → its person's auth email; a name nobody has / an orphan profile → <name>@<client domain>; an email as typed",
    eq(seen.signIn, ["andrei.k@gmail.example", `nobody@${D}`, "ghost@gmail.example", `orphan@${D}`]), seen.signIn);
  const okA = await signIn({ login: "  ANDREI ", password: "right-one" });
  const okN = await signIn({ login: "nina", password: "first-pw" });
  const okS = await signIn({ login: "admin", password: "admin-pw" });
  const okE = await signIn({ login: "andrei.k@gmail.example", password: "right-one" });
  ok("G LG1 sign-in: a correct password → 200 { ok: true, email, first } — the name case-folded and trimmed; `first` = the EM2 flag (first_password true); a synthetic login by its name; an email as is",
    eq([okA, okN, okS, okE].map((x) => [x.status, j(x)]), [
      [200, { ok: true, email: "andrei.k@gmail.example", first: false }], [200, { ok: true, email: "nina@gmail.example", first: true }],
      [200, { ok: true, email: `admin@${D}`, first: false }], [200, { ok: true, email: "andrei.k@gmail.example", first: false }],
    ]), [okA, okN, okS, okE].map((x) => x.body));
  mode = "limit";
  const lim = await signIn({ login: "andrei", password: "right-one" });
  mode = "down";
  const down = await signIn({ login: "andrei", password: "right-one" });
  mode = "profiles-down";
  const before = seen.signIn.length;
  const pdown = await signIn({ login: "andrei", password: "right-one" });
  mode = "ok";
  ok("G LG1 sign-in: Supabase's rate limit → 429 \"Too many tries…\"; the service not reached → 503 \"Could not reach the server…\"; the username lookup failing → 503, the sign-in never asked",
    lim.status === 429 && j(lim).error === AE.tooMany && down.status === 503 && j(down).error === AE.offline && pdown.status === 503 && j(pdown).error === AE.offline && seen.signIn.length === before,
    { lim, down, pdown });
  const fbad = [await forgot({}), await forgot({ login: "  " }), await forgot("nope")];
  ok("G LG1 forgot: a missing login → 400 \"Enter your email or name.\", nothing asked", fbad.every((x) => x.status === 400 && j(x).error === AE.needEmail) && seen.reset.length === 0, fbad);
  const fA = await forgot({ login: "Andrei" });
  const fN = await forgot({ login: "nobody" });
  const fE = await forgot({ login: "ghost@gmail.example" });
  mode = "refuse";
  const fR = await forgot({ login: "bad@address" });
  mode = "ok";
  const base = process.env.APP_URL?.replace(/\/$/, "") || "http://localhost";
  ok("G LG1 forgot: the neutral 200 { ok: true } ALWAYS — a known name, a name nobody has, an unknown address, a refusal of the service: byte-for-byte the same answer",
    [fA, fN, fE, fR].every((x) => x.status === 200 && x.body === JSON.stringify({ ok: true }) && x.cache === "no-store"), [fA, fN, fE, fR]);
  ok("G LG1 forgot: the recovery email asked for the RESOLVED address, redirectTo <APP_URL>/auth/callback?next=/reset (the token-hash link — any device)",
    eq(seen.reset, [
      { email: "andrei.k@gmail.example", redirectTo: `${base}/auth/callback?next=/reset` }, { email: `nobody@${D}`, redirectTo: `${base}/auth/callback?next=/reset` },
      { email: "ghost@gmail.example", redirectTo: `${base}/auth/callback?next=/reset` }, { email: "bad@address", redirectTo: `${base}/auth/callback?next=/reset` },
    ]), seen.reset);
  mode = "limit";
  const fL = await forgot({ login: "andrei" });
  mode = "profiles-down";
  const fP = await forgot({ login: "andrei" });
  mode = "ok";
  ok("G LG1 forgot: Supabase's rate limit → 429 \"Too many tries…\"; the lookup failing → 503 in words", fL.status === 429 && j(fL).error === AE.tooMany && fP.status === 503 && j(fP).error === AE.offline, { fL, fP });
  LL.setLoginDeps(null);
  const siSrc = src("src/app/api/auth/sign-in/route.ts");
  const fgSrc = src("src/app/api/auth/forgot/route.ts");
  const llSrc = src("src/lib/loginLookup.ts");
  const methodsOf = (m: Obj) => Object.entries(m).filter(([, v]) => typeof v === "function").map(([k]) => k);
  ok("G LG1 the two routes: POST their only method; public (no requireActiveUser — no session is needed to get one); the sign-in through the COOKIE server client (the session cookies land on its answer), Forgot through an anon client that keeps nothing",
    eq(methodsOf(SI as Obj), ["POST"]) && eq(methodsOf(FG as Obj), ["POST"]) && ![siSrc, fgSrc].some((t) => /requireActiveUser|requireUser/.test(t)) &&
      /loginDeps\(\)\.cookieAuth\(\)/.test(siSrc) && /\.signInWithPassword\(\{ email, password \}\)/.test(siSrc) && /loginDeps\(\)\.anonAuth\(\)\.resetPasswordForEmail\(email, \{ redirectTo: `\$\{appUrl\}\/auth\/callback\?next=\/reset` \}\)/.test(fgSrc) &&
      /cookieAuth: async \(\) => \(await createClient\(\)\)\.auth,/.test(llSrc) && /auth: \{ persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: "implicit" \}/.test(llSrc),
    { si: methodsOf(SI as Obj), fg: methodsOf(FG as Obj) });
  const logLeaks: string[] = [];
  for (const [f, t] of [["sign-in", siSrc], ["forgot", fgSrc], ["loginLookup", llSrc]] as const) {
    for (const m of t.matchAll(/console\.(?:log|info|warn|error|debug)\(([\s\S]*?)\);\n/g)) {
      const interps = [...m[1].matchAll(/\$\{([^}]*)\}/g)].map((x) => x[1]).join(" ");
      if (/password|\blogin\b|\bemail\b|\bbody\b|\bname\b/i.test(interps)) logLeaks.push(`${f}: ${m[0].trim().slice(0, 140)}`);
    }
  }
  ok("G LG1 no log line in the two routes or lib/loginLookup names the login, the address or the password (only the service's own words)", logLeaks.length === 0 && /console\.error\(/.test(siSrc) && /console\.warn\(/.test(fgSrc), logLeaks);
  ok("G LG1 the address leaves the sign-in route only in the 200 answer (after a correct password); the 401 / 429 / 503 answers carry the words alone",
    (siSrc.match(/answer\(\{ error: AUTH_ERRORS\.(wrongPassword|tooMany|offline|needEmail|needPassword) \}, (401|429|503|400)\)/g) ?? []).length === 7 && (siSrc.match(/\bemail\b[^\n]*answer\(|answer\([^\n]*\bemail\b/g) ?? []).length === 0);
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
  ok("H U7's /auth/invite route is gone (SR2: the invite is POST /api/account/invites, owners inside a team; its link /join/<token>)", !existsSync(join(ROOT, "src/app/auth/invite/route.ts")) && !existsSync(join(ROOT, "src/app/auth/invite")));
  ok("H the pages: /welcome and /reset outside the (app) group, each asks for the session itself (none → /login)",
    ["src/app/welcome/page.tsx", "src/app/reset/page.tsx"].every((p) => /const who = await sessionLogin\(\);\n  if \(!who\) redirect\("\/login"\);/.test(src(p))) && /getClaims\(\)/.test(src("src/components/auth/sessionLogin.ts")) &&
      !existsSync(join(ROOT, "src/app/(app)/welcome")) && !existsSync(join(ROOT, "src/app/(app)/reset")));
  // SR2 (2026-12-15): an invite's join page /join/<token> is PUBLIC (the person has no session yet; the token is the key) —
  // /join itself and a neighbour are not; the page is never indexed and sends no Referer (the token is in the path)
  const [joinTok, joinBare, joinX] = [await nav(`/join/${"a".repeat(43)}`), await nav("/join"), await nav("/joinx/abc")];
  const jsrc = src("src/app/join/[token]/page.tsx");
  ok("H SR2 /join/<token> is public (served without a session, never /login); /join and /joinx/… are not; the page: noindex + no-referrer, the invite read on the server by the token alone",
    joinTok.status === 200 && joinTok.next === "1" && [joinBare, joinX].every((x) => (x.status === 307 || x.status === 302) && x.to === "/login") &&
      /robots: \{ index: false, follow: false \},/.test(jsrc) && /referrer: "no-referrer",/.test(jsrc) && /state = await joinStateOf\(createAdminClient\(\), token\);/.test(jsrc) &&
      /SKIP_PREFIXES[^\n]*"\/join\/"/.test(src("src/lib/trending/hubAuto.ts")), { joinTok, joinBare, joinX });
  // EM2 (2026-11-05): /welcome?sent=1 is the same gated page (the query read after the session check)
  const wsrc = src("src/app/welcome/page.tsx");
  ok("H EM2: /welcome?sent=1 is the same signed-in page — the session asked first, `sent` read after it",
    (await nav("/welcome?sent=1")).to === "/login" && wsrc.indexOf("const who = await sessionLogin();") < wsrc.indexOf("searchParams).sent"), wsrc.slice(0, 200));

  // EM2: the first password never reaches a log line or an answer. Every console.* call in the route, the store and the mail
  // module: no interpolation names a password (nor the store's `secret` — the first password's variable), no html / text body
  // SR2 REPIN (2026-12-15): + the members' sub-routes, the invite routes, the accept, the join page, inviteStore and teamGate;
  // the rule widened — no line names the token (or its hash), the email address or the username either ("Never log the
  // token, the password or the email address"); mail.ts logs the subject and the id alone
  const LOGGERS = ["src/app/api/account/members/route.ts", "src/app/api/account/members/role/route.ts", "src/app/api/account/members/restore/route.ts", "src/app/api/account/members/reset/route.ts",
    "src/app/api/account/invites/route.ts", "src/app/api/account/invites/resend/route.ts", "src/app/api/account/invites/link/route.ts", "src/app/api/invites/accept/route.ts", "src/app/join/[token]/page.tsx",
    "src/lib/teamStore.ts", "src/lib/inviteStore.ts", "src/lib/teamGate.ts", "src/lib/mail.ts"];
  const leaks: string[] = [];
  for (const f of LOGGERS) {
    const text = src(f);
    for (const m of text.matchAll(/console\.(?:log|info|warn|error|debug)\(([\s\S]*?)\);\n/g)) {
      const interps = [...m[1].matchAll(/\$\{([^}]*)\}/g)].map((x) => x[1]).join(" ");
      if (/password|secret|token|hash|\bto\b|\bemail\b|username|\bhtml\b|\btext\b|\bmail\.html|\bkey\b/i.test(interps)) leaks.push(`${f}: ${m[0].trim().slice(0, 140)}`);
    }
  }
  ok("H EM2 / SR2: no console.* line in the members and invite routes, the join page, teamStore, inviteStore, teamGate or lib/mail.ts interpolates a password, the first password's variable, the token, the address, the username, a mail body or the key", leaks.length === 0 &&
    ["src/app/api/account/members/route.ts", "src/lib/teamStore.ts", "src/lib/mail.ts", "src/lib/inviteStore.ts"].every((f) => /console\.(info|error)\(/.test(src(f))), leaks);
  const teamTs = src("src/lib/team.ts");
  const membersType = teamTs.slice(teamTs.indexOf("export type MembersAnswer"), teamTs.indexOf("};", teamTs.indexOf("export type MembersAnswer")) + 2);
  const memberView = teamTs.slice(teamTs.indexOf("export type MemberView"), teamTs.indexOf("};", teamTs.indexOf("export type MemberView")) + 2);
  const invTs = src("src/lib/invites.ts");
  const typeOf = (t: string, name: string) => t.slice(t.indexOf(`export type ${name}`), t.indexOf(";\n\n", t.indexOf(`export type ${name}`)) + 1);
  const invTypes = ["InviteView", "InvitesAnswer", "InviteConflict", "InviteLinkAnswer", "AcceptAnswer", "JoinState"].map((n) => typeOf(invTs, n));
  const rsrc = src("src/app/api/account/members/route.ts");
  // EM3 / EM4 REPINs: MemberAddedAnswer's `added`. SR2 REPIN (2026-12-15): MemberAddedAnswer is gone with the POST; the answers
  // are MembersAnswer (the members routes) and invites.ts's types (the invite routes, the accept, the join page) — none
  // carries a password or a token (the link answer is the URL the owner copies, made once)
  ok("H EM2 / SR2: no answer type carries a password — MembersAnswer, MemberView and the invite types; MemberAddedAnswer gone; no token field (InviteLinkAnswer is { url }); the members route never names a password",
    !/MemberAddedAnswer/.test(teamTs) && invTypes.every((t) => t.length > 20) && ![membersType, memberView, ...invTypes].some((t) => /password|token/i.test(t.replace(/\/\*\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""))) &&
      /export type InviteLinkAnswer = \{ url: string \};/.test(invTs) && !/password/i.test(rsrc.replace(/^\s*\/\/.*$/gm, "")), { membersType: membersType.slice(0, 120), inv: invTypes.map((t) => t.slice(0, 60)) });
  // EM4 (2026-11-09): the store's two login makers share createFirstLogin; the first password (its `secret`) goes to createUser
  // and to ONE email per caller — nowhere else: not returned, not in an error, not in a log line (the console check above
  // covers every console.* of the store). SR2 REPIN (2026-12-15): addByEmail → inviteEmail is gone; makeLogin is the one caller
  const storeSrc = src("src/lib/teamStore.ts");
  const secretUses = [...storeSrc.matchAll(/[^\n]*\bsecret\b[^\n]*/g)].map((m) => m[0].trim()).filter((l) => !/^(\/\/|\*|\/\*\*)/.test(l));
  ok("H EM4 / SR2: the first password in teamStore — drawn once (createFirstLogin), handed to createUser and returned to its one caller, then ONLY into accessEmail (makeLogin); it is never returned",
    eq(secretUses, [
      "async function createFirstLogin(admin: SupabaseClient, label: string, email: string, displayName: string): Promise<{ id: string; secret: string } | null> {",
      "const secret = firstPassword();",
      "const { data, error } = await admin.auth.admin.createUser({ email, password: secret, email_confirm: true, user_metadata: { display_name: displayName, first_password: true } });",
      "return { id: raw.toLowerCase(), secret };",
      "const { id, secret } = made;",
      "await sendMail({ to: email, ...accessEmail({ brand: BRAND, name: displayName, email, password: secret, loginUrl: `${appUrl.replace(/\\/+$/, \"\")}/login` }) });",
    ]) && (storeSrc.match(/made\.secret/g) ?? []).length === 0 && !/inviteEmail|addByEmail/.test(storeSrc) &&
      /return \{ id, username \};/.test(storeSrc) && !/throw [^\n]*secret/.test(storeSrc), secretUses);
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
    // SP-W5 9 REPIN: a clock read (the Server-Timing gate part) may come first — it reads no parameter
    /^export async function GET\(req: NextRequest\) \{\n(  const t0 = performance\.now\(\);\n)?  const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;\n/.test(getSrc) && getSrc.indexOf("requireActiveUser()") < getSrc.indexOf("searchParams"));
  ok("I LB5: the links route answers a path written before phase-cc (PathsNotSetUp) with its 503, beside LinksNotSetUp; the folder create for a character path checks her (createCharacterFolder) after requireActiveUser",
    /e instanceof LinksNotSetUp \|\| e instanceof PathsNotSetUp\) return NextResponse\.json\(\{ error: e\.message \}, \{ status: 503 \}\)/.test(ls) &&
      /if \(isCharacterPath\(path\)\) \{[\s\S]*?createCharacterFolder\(createAdminClient\(\), user\.id, path\)/.test(ws) && ws.indexOf("createCharacterFolder(createAdminClient()") > ws.indexOf("export async function POST"));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("J the Library's folder delete (LB4, 2026-11-05 — docs/LIBRARY.md \"Deleting a folder\")");
{
  const AR = await import("@/lib/apiRoute");
  const { NextRequest } = await import("next/server");
  const WR = await import("@/app/api/wardrobe/route");
  const W = await import("@/lib/wardrobe");
  const rq = (body: unknown) => new NextRequest("http://localhost/api/wardrobe", { method: "DELETE", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

  // no session: 401, the body never read
  let bodyRead = false;
  AR.setSessionDeps({ claims: async () => null, admin: () => ({}) as SupabaseClient });
  const anon = rq({ folder: "trips" });
  const realJson = anon.json.bind(anon);
  anon.json = async () => {
    bodyRead = true;
    return realJson();
  };
  const st = (await WR.DELETE(anon)).status;
  AR.setSessionDeps(null);
  ok("J DELETE /api/wardrobe { folder } without a session → 401, the body never read", st === 401 && !bodyRead, { st, bodyRead });
  const PROD = CS.allowedOrigins({ selfOrigin: "https://www.realstagram.ai", production: true, appUrl: null });
  const x = (origin: string) => CS.crossSiteRefusal({ method: "DELETE", pathname: "/api/wardrobe", origin, secFetchSite: null, allowed: PROD });
  ok("J a folder delete from another site (a foreign Origin, storage.*) → refused; from the app → taken; not a machine path",
    x("https://evil.example") === CS.CROSS_SITE_REFUSED && x("https://storage.realstagram.ai") === CS.CROSS_SITE_REFUSED && x("https://www.realstagram.ai") === null && !CS.isMachineApiPath("/api/wardrobe"));
  const ws = src("src/app/api/wardrobe/route.ts");
  const del = ws.slice(ws.indexOf("export async function DELETE"));
  ok("J the DELETE route: requireActiveUser first, then the body; { folder } → the folder core (deleteWardrobeFolder, the account's id), its refusals answered with their own status; { id } as before",
    /^export async function DELETE\(req: NextRequest\) \{\n  const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;\n  const body = await req\.json\(\)/.test(del) &&
      /if \(isObj\(body\) && body\.folder !== undefined\) return deleteFolder\(user\.id, body\.folder\);/.test(del) && /deleteWardrobeFolder\(createAdminClient\(\), userId, raw\)/.test(ws) &&
      /NextResponse\.json\(\{ error: out\.error \}, \{ status: out\.status \}\)/.test(ws) && /readWardrobeId\(isObj\(body\) \? body\.id : undefined\)/.test(del));

  // ── the in-memory database: the real service-role client (supabase-js) on a fake host; eq / like / limit / offset / order,
  //    GET and DELETE (return=representation answers the rows removed); anything else throws ──
  const SB = "https://golden-lb4.supabase.invalid";
  const envBefore = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
  process.env.NEXT_PUBLIC_SUPABASE_URL = SB;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "golden-service-key";
  const { createAdminClient } = await import("@/lib/supabase/server");
  let tables: Record<string, Obj[]> = {};
  const log: string[] = [];
  const likeRe = (p: string) => {
    let re = "";
    for (let i = 0; i < p.length; i++) {
      const c = p[i];
      if (c === "\\" && i + 1 < p.length) re += p[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      else if (c === "%" || c === "*") re += ".*"; // PostgREST reads "*" as "%" in a like pattern
      else if (c === "_") re += ".";
      else re += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
    return new RegExp(`^${re}$`, "s");
  };
  const KEYS = new Set(["select", "order", "limit", "offset"]);
  const hit = (row: Obj, params: [string, string][]) =>
    params.every(([col, f]) => {
      if (KEYS.has(col)) return true;
      if (f.startsWith("eq.")) return String(row[col]) === f.slice(3);
      if (f.startsWith("like.")) return likeRe(f.slice(5)).test(String(row[col]));
      throw new Error(`golden db: the filter ${col}=${f} is not faked`);
    });
  const pick = (row: Obj, select: string | undefined) => (!select || select === "*" ? { ...row } : Object.fromEntries(select.split(",").map((c) => [c, row[c] ?? null])));
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!raw.startsWith(`${SB}/rest/v1/`)) throw new Error(`golden: no network (${raw.slice(0, 80)})`);
    const url = new URL(raw);
    const table = url.pathname.replace(/^\/rest\/v1\//, "");
    const method = (init?.method ?? "GET").toUpperCase();
    const params = [...url.searchParams.entries()];
    const sp = Object.fromEntries(params);
    log.push(`${method} ${table} ${params.filter(([k]) => !KEYS.has(k)).map(([k, v]) => `${k}=${v}`).join("&")}`);
    const t = (tables[table] ??= []);
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (method === "GET") {
      let rows = t.filter((r) => hit(r, params));
      for (const o of (sp.order ?? "").split(",").filter(Boolean).reverse()) {
        const [col, dir] = o.split(".");
        rows = [...rows].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (dir === "desc" ? -1 : 1));
      }
      const from = Number(sp.offset ?? 0);
      return json(200, rows.slice(from, sp.limit ? from + Number(sp.limit) : undefined).map((r) => pick(r, sp.select)));
    }
    if (method === "DELETE") {
      const gone = t.filter((r) => hit(r, params));
      tables[table] = t.filter((r) => !hit(r, params));
      return /return=representation/.test(new Headers(init?.headers).get("prefer") ?? "") ? json(200, gone.map((r) => pick(r, sp.select))) : new Response(null, { status: 204 });
    }
    // TR1 REPIN (2026-11-25 → 2026-12-12): a picture's delete goes into the 30-day Trash — POST rpc/trash_delete (lib/trash/store.ts
    // trashDelete) removes the account's rows of p_table by id and answers them (another account's → [])
    if (method === "POST" && table === "rpc/trash_delete") {
      const a = JSON.parse(String(init?.body ?? "{}")) as { p_user: string; p_table: string; p_ids: string[] };
      const tt = (tables[a.p_table] ??= []);
      const mineGone = (r: Any) => r.user_id === a.p_user && a.p_ids.includes(r.id);
      const gone = tt.filter(mineGone);
      tables[a.p_table] = tt.filter((r) => !mineGone(r));
      return json(200, gone);
    }
    throw new Error(`golden db: ${method} is not faked`);
  }) as typeof fetch;
  AR.setSessionDeps({ claims: async () => ({ sub: ME }), admin: () => createAdminClient() });

  const P1 = "a0000000-0000-4000-8000-000000000001";
  const P2 = "a0000000-0000-4000-8000-000000000002";
  const P3 = "a0000000-0000-4000-8000-000000000003";
  const pic = (id: string, user: string, folder: string) => ({ id, user_id: user, kind: "outfit", folder, url: `${S}/wardrobe/${user}/outfit/${id.slice(-1)}.jpg`, name: null, width: 9, height: 16, sort: 0, created_at: "2026-11-05T10:00:00.000Z" });
  const row = (user: string, path: string) => ({ user_id: user, path, made_by: "user", created_at: "2026-11-05T10:00:00.000Z" });
  const fresh = () => {
    tables = {
      profiles: [{ id: ME, is_active: true, username: "me", account_id: ME }, { id: THEM, is_active: true, username: "them", account_id: THEM }],
      account_file_owners: [], // OF1 REPIN: the session gate reads the account's owner ids (none here)
      wardrobe_items: [pic(P1, ME, "outfits/street"), pic(P2, ME, "clients/anna"), pic(P3, THEM, "trips"), pic("a0000000-0000-4000-8000-000000000004", ME, "aXb/c"), pic("a0000000-0000-4000-8000-000000000005", ME, "s*t/in")],
      wardrobe_folders: [
        row(ME, "trips"), row(ME, "trips/beach"), row(ME, "trips/beach/day 1"), row(ME, "tripsx"), row(ME, "clients"), row(ME, "a*b"), row(ME, "aXb/d"), row(ME, "s*t"), row(THEM, "trips"),
      ],
    };
    log.length = 0;
  };
  const call = async (body: unknown) => {
    const r = await WR.DELETE(rq(body));
    return [r.status, await r.json().catch(() => null)] as [number, Any];
  };
  const paths = (user: string) => tables.wardrobe_folders.filter((r) => r.user_id === user).map((r) => r.path);

  fresh();
  const snapshot = JSON.stringify(tables);
  const fixed = [];
  for (const f of ["", "outfits", "backgrounds", "props", " props/ ", `character:${CHAR}`]) fixed.push(await call({ folder: f }));
  const notPath = [await call({ folder: "a/../b" }), await call({ folder: 5 }), await call({ folder: null })];
  ok("J 400 \"That folder cannot be deleted.\" for the top, a kind's top word (outfits · backgrounds · props, as typed) and a character's folder; the folder words for a non-path — the database never asked",
    fixed.every(([s, b]) => s === 400 && b?.error === "That folder cannot be deleted." && b.error === W.FOLDER_FIXED) &&
      notPath.every(([s, b]) => s === 400 && b?.error === W.WARDROBE_FOLDER_ERROR) && log.every((l) => l.startsWith("GET profiles") || l.startsWith("GET account_file_owners")) && JSON.stringify(tables) === snapshot,
    { fixed, notPath, log });
  log.length = 0;
  const full = [await call({ folder: "clients" }), await call({ folder: "clients/anna" }), await call({ folder: "outfits/street" })];
  ok("J 409 \"The folder is not empty — move or remove its pictures first.\" for a picture under it (clients ← clients/anna) or in it — nothing written (no DELETE asked, the rows as they were)",
    full.every(([s, b]) => s === 409 && b?.error === "The folder is not empty — move or remove its pictures first." && b.error === W.FOLDER_NOT_EMPTY) &&
      !log.some((l) => l.startsWith("DELETE")) && JSON.stringify(tables) === snapshot, { full, log });
  log.length = 0;
  const trips = await call({ folder: "trips" });
  ok("J an EMPTY folder → 200 { ok: true, removed: 3 }: its row and every row under it (trips, trips/beach, trips/beach/day 1); \"tripsx\" and ANOTHER account's \"trips\" (with its picture) stay; no picture touched",
    trips[0] === 200 && eq(trips[1], { ok: true, removed: 3 }) && eq(paths(ME), ["tripsx", "clients", "a*b", "aXb/d", "s*t"]) && eq(paths(THEM), ["trips"]) && tables.wardrobe_items.length === 5,
    { trips, mine: paths(ME), theirs: paths(THEM) });
  ok("J the picture check is the account's (another account's picture in its own \"trips\" never blocks) and asks for one row each (in it · under it); the rows go each by its exact path",
    log.includes(`GET wardrobe_items user_id=eq.${ME}&folder=eq.trips`) && log.includes(`GET wardrobe_items user_id=eq.${ME}&folder=like.trips/%`) &&
      eq(log.filter((l) => l.startsWith("DELETE")), [`DELETE wardrobe_folders user_id=eq.${ME}&path=eq.trips`, `DELETE wardrobe_folders user_id=eq.${ME}&path=eq.trips/beach`, `DELETE wardrobe_folders user_id=eq.${ME}&path=eq.trips/beach/day 1`]),
    log);
  const star = await call({ folder: "a*b" });
  const starFull = await call({ folder: "s*t" });
  ok("J a \"*\" in a name (PostgREST's like wildcard — the matches compared exactly): \"a*b\" is empty though \"aXb/c\" holds a picture → its own row goes, the lookalike \"aXb/d\" row stays; \"s*t\" with a picture under it → 409",
    star[0] === 200 && eq(star[1], { ok: true, removed: 1 }) && starFull[0] === 409 && eq(paths(ME), ["tripsx", "clients", "aXb/d", "s*t"]), { star, starFull, mine: paths(ME) });
  const ghost = await call({ folder: "outfits/ghost" });
  ok("J a folder with no row and no picture (one that only ever existed as its pictures' paths) → 200 { ok: true, removed: 0 }", ghost[0] === 200 && eq(ghost[1], { ok: true, removed: 0 }), ghost);
  // LB5: a character's folder → deleteCharacterFolder (the account's character only)
  fresh();
  tables.characters = [];
  tables.wardrobe_folders.push(row(ME, `character:${CHAR}/clean/gym`));
  const before = JSON.stringify(tables.wardrobe_folders);
  const notHers = await call({ folder: `character:${CHAR}/clean/gym` });
  ok("J LB5 a character's folder of a character that is not the account's → 404 \"character not found\", no row deleted; the route dispatches it to deleteCharacterFolder (isCharacterPath)",
    notHers[0] === 404 && notHers[1]?.error === "character not found" && JSON.stringify(tables.wardrobe_folders) === before && !log.some((l) => l.startsWith("DELETE")) &&
      /isCharacterPath\(raw\) \? await deleteCharacterFolder\(createAdminClient\(\), userId, raw\) : await deleteWardrobeFolder\(createAdminClient\(\), userId, raw\)/.test(ws),
    { notHers, log });
  fresh();
  const mine = await call({ id: P1 });
  const theirs = await call({ id: P3 });
  ok("J { id } as before: the account's picture → { ok: true, trash } (its row gone, into the Trash); another account's → 404 \"wardrobe item not found\"",
    mine[0] === 200 && mine[1]?.ok === true && Array.isArray(mine[1]?.trash) /* TR1: + the Trash receipt */ && !tables.wardrobe_items.some((r) => r.id === P1) && theirs[0] === 404 && theirs[1]?.error === "wardrobe item not found" && tables.wardrobe_items.some((r) => r.id === P3),
    { mine, theirs });

  AR.setSessionDeps(null);
  globalThis.fetch = realFetch;
  if (envBefore.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = envBefore.url;
  if (envBefore.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = envBefore.key;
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
  // (2026-12-20: /api/trending/mark is gone with Done — its entry with it)
  ok("F tracing: /api/characters, /api/search, /api/models/estimate (sharp); no entry for the removed /api/trending/mark",
    !("/api/trending/mark" in inc) && ["/api/characters", "/api/search", "/api/models/estimate"].every(sharpBoth));
  ok("F tracing: the existing entries untouched (/api/workflows, /api/mcp/*, /api/video/trim)", sharpBoth("/api/workflows") && ff("/api/workflows") && sharpBoth("/api/mcp/*") && ff("/api/video/trim"));
}

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
