// Brand golden (BR1, 2026-10-29 — opus5-changes/2026-10-29-brand/BRIEF.md; docs/BRAND.md): the product's name and hosts
// come from ONE module (src/lib/brand.ts), Realstagram's values by default. Offline (fetch stubbed), nothing written.
//   A  the defaults (no brand env): BRAND = Realstagram's values, appOrigins() = www + the apex, userAgent and ATLAS_UA
//      byte for byte as before, the model-id prefix and its legacy accept, the export app; and every reader wired to it
//      gives today's value — crossSite's origins, the MCP server's name + instructions + the tool texts (92 tools), the
//      sign-in domain, the export file and the import's words, the buckets and the storage base, the thumbs, the own-file
//      checks, the model ids the agent / the Playground show, the strip's logo, the wordmark, the stand-in files, the
//      Connect box's `claude mcp add` line, OpenRouter's two headers
//   B  the same probe in a CHILD process with the five Ascensus Lab values set: every value follows, the legacy
//      "realstagram/…" ids and "realstagram" exports are still taken, and the whole MCP tool list never says
//      "realstagram"
//   C  the grep gate: every line of src/**/*.{ts,tsx,css} that says "realstagram" (any case) is in brand.ts, a comment,
//      or on the allowlist below — the offenders are printed
//   D  AN1 (2026-10-29, Daniel: the app has no dependency on that model provider any more — no SDK, no key read, no model
//      id): no line of src/**, scripts/** or package.json — comments included — names the provider, its small model or
//      its key (PROVIDER_RE below), except its models' ids on OpenRouter (the LLM catalog snapshot's entries of that
//      vendor, the curated list, the goldens' fixture ids) — the offenders are printed
//                                                                       npm run brand:golden   (exit 0 = all passed)
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const BRAND_ENV = ["NEXT_PUBLIC_BRAND_NAME", "NEXT_PUBLIC_BRAND_SLUG", "NEXT_PUBLIC_APP_URL", "NEXT_PUBLIC_STORAGE_URL", "NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN"];
const ASCENSUS: Record<string, string> = {
  NEXT_PUBLIC_BRAND_NAME: "Ascensus Lab",
  NEXT_PUBLIC_BRAND_SLUG: "ascensuslab",
  NEXT_PUBLIC_APP_URL: "https://www.ascensuslab.com",
  NEXT_PUBLIC_STORAGE_URL: "https://storage.ascensuslab.com",
  NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN: "clients.ascensuslab.com",
};
// the server-side envs the readers also look at: unset in both runs, so the brand's values are what is measured
const SERVER_ENV = ["CLOUDFLARE_R2_PUBLIC_URL", "R2_BUCKET", "R2_BACKUP_BUCKET", "APP_URL"];
// the parent measures the defaults: no brand env (the child gets the Ascensus Lab values from the parent, below)
if (process.argv[2] !== "--probe") for (const k of BRAND_ENV) delete process.env[k];
for (const k of SERVER_ENV) delete process.env[k];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const headersSeen: Record<string, string>[] = [];
globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
  headersSeen.push({ ...((init?.headers ?? {}) as Record<string, string>) });
  return new Response(JSON.stringify({ choices: [{ message: { content: "ok" }, finish_reason: "stop" }], usage: {} }), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;

/** Every value the brand reaches, read through the real modules (A in-process, B in the child). */
async function probe(): Promise<Record<string, unknown>> {
  const B = await import("@/lib/brand");
  const CS = await import("@/lib/crossSite");
  const T = await import("@/lib/mcp/types");
  const S = await import("@/lib/mcp/server");
  const AU = await import("@/lib/auth");
  const X = await import("@/lib/workflows/exportImport");
  const R2 = await import("@/lib/r2");
  const TH = await import("@/lib/thumb");
  const ME = await import("@/lib/media");
  const SP = await import("@/lib/storagePath");
  const RD = await import("@/lib/mcp/tools/read");
  const CV = await import("@/components/playground/catalogView");
  const DS = await import("@/components/shell/dest");
  const AC = await import("@/components/auth/authCopy");
  const AT = await import("@/lib/atlas");
  const CR = await import("@/lib/trending/copyRun");
  const RM = await import("@/components/trending/recreateModel");
  const RP = await import("@/components/run/RunPopover");
  const CP = await import("@/components/costs/ConnectPanel");
  const OR = await import("@/lib/openrouter");
  const TC = await import("@/lib/reviews/toolCount");
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");

  // the MCP server as a client sees it (the toolCount recipe: a stub context nothing is called on)
  const refuse = async () => {
    throw new Error("brand golden: nothing is called");
  };
  const server = S.buildServer({
    userId: "00000000-0000-0000-0000-000000000000", tokenId: "g", tokenName: "g", admin: {} as Any,
    guard: { assertCanSpend: refuse, assertSlot: refuse, stamp: () => ({ via: { token: "g", tokenName: "g", at: "" } }), budget: refuse },
  } as Any);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "brand-golden", version: "0" });
  await client.connect(b);
  const tools = (await client.listTools()).tools;
  const info = client.getServerVersion();
  const instructions = client.getInstructions();
  await client.close();
  await server.close();
  const desc = (name: string) => tools.find((t) => t.name === name)?.description ?? "";
  const toolsJson = JSON.stringify(tools);

  // OpenRouter's two headers (fetch stubbed; a dummy key, nothing leaves the process)
  // PK1 (2026-10-30): the key is the caller's (the user's own), passed in — the headers are the brand's either way
  await OR.chatText({ key: "brand-golden", model: "google/gemini-3.8-flash", messages: [{ role: "user", content: "x" }] } as Any);
  const orHeaders = headersSeen.at(-1) ?? {};

  // a workflow file round trip and the import's refusal words
  const def = { name: "G", slug: "g", version: 1, inputs: [], steps: [], outputs: [] } as Any;
  const file = X.exportWorkflow(def, new Date("2026-10-29T00:00:00.000Z"));
  const okValidate = () => ({ ok: true, definition: def }) as Any;
  const imp = (app: unknown) => X.importWorkflow({ schema: 1, app, exportedAt: "x", definition: def }, {} as Any, okValidate as Any);
  const refusal = (r: Any) => (r.ok ? "ok" : r.errors.map((e: Any) => `${e.path}: ${e.message}`).join(" | "));
  const notJson = refusal(X.importWorkflow("{not json", {} as Any, okValidate as Any));
  const newer = refusal(X.importWorkflow({ schema: 9, app: X.EXPORT_APP, definition: def }, {} as Any, okValidate as Any));

  const own = `${B.BRAND.storageUrl}/uploads/0b8e2f4c-1111-4111-8111-111111111111/a.png`;
  const box = renderToStaticMarkup(createElement(CP.ConnectBoxView as Any, {
    st: { tokens: [{ id: "t1", name: "Claude", hint: "rs_ab12…wxyz", createdAt: "2026-10-02T10:00:00.000Z", lastUsedAt: null, dailyUsdCap: 5, maxInFlight: 3, paused: false, spentTodayUsd: 1.2 }], inFlight: 0 },
    notSetUp: null, take: () => {},
  }));
  return {
    brand: { ...B.BRAND },
    appOrigins: B.appOrigins(),
    userAgent: B.userAgent,
    ownModelPrefix: B.ownModelPrefix(),
    own: [B.isOwnModelId(`${B.BRAND.slug}/x`), B.isOwnModelId("realstagram/x"), B.isOwnModelId("atlascloud/x"), B.isOwnModelId("other/x")],
    ownRest: [B.ownModelRest(`${B.BRAND.slug}/a/b`), B.ownModelRest("realstagram/a/b"), B.ownModelRest("atlascloud/a")],
    exportApps: [B.isOwnExportApp(B.BRAND.slug), B.isOwnExportApp("realstagram"), B.isOwnExportApp("other"), B.isOwnExportApp(undefined)],
    storageBase: B.storageBase(),
    crossSite: [...CS.APP_ORIGINS],
    crossSiteProd: CS.allowedOrigins({ selfOrigin: "http://localhost:3005", production: true, appUrl: null }),
    mcpName: S.MCP_SERVER_NAME,
    mcpInfo: info,
    instructions: T.MCP_INSTRUCTIONS,
    instructionsSeen: instructions,
    toolCount: tools.length,
    toolCountCached: await TC.mcpToolCount(),
    toolTexts: {
      copy: desc("copy_trending_media").slice(0, 160),
      mark: desc("mark_done").slice(0, 260),
      review: desc("present_review").slice(0, 90),
    },
    toolsMentionRealstagram: /realstagram/i.test(toolsJson),
    toolsMentionStorage: toolsJson.includes(`${B.BRAND.storageUrl}/`),
    clientDomain: AU.CLIENT_EMAIL_DOMAIN,
    login: [AU.resolveLoginEmail("Alice"), AU.resolveLoginEmail("a@b.co")],
    exportApp: X.EXPORT_APP,
    fileApp: file.app,
    imports: [refusal(imp(B.BRAND.slug)), refusal(imp("realstagram")), refusal(imp("other")), refusal(imp(undefined))],
    notJson,
    newer,
    buckets: [R2.R2_BUCKET(), R2.R2_BACKUP_BUCKET()],
    r2Public: R2.R2_PUBLIC(),
    thumb: TH.thumbUrl(`${B.BRAND.storageUrl}/generations/u/a.jpg`, 200),
    thumbOther: TH.thumbUrl("https://storage.realstagram.ai.evil.example/a.jpg", 200),
    ownFile: [ME.isOwnStorageUrl(own), SP.storageKeySegments(own)],
    agentId: [RD.agentModelId("atlascloud/image-upscaler"), RD.catalogModelId(`${B.BRAND.slug}/image-upscaler`), RD.catalogModelId("realstagram/image-upscaler"), RD.noProvider("atlascloud/image-upscaler on Atlas Cloud")],
    displayId: [CV.displayIdOf({ id: "atlascloud/image-upscaler", vendor: "" }), CV.developerOf({ vendor: "" }),
      CV.entryOfDisplayId(`${B.BRAND.slug}/image-upscaler`, [{ id: "atlascloud/image-upscaler", vendor: "" }])?.id ?? null,
      CV.entryOfDisplayId("realstagram/image-upscaler", [{ id: "atlascloud/image-upscaler", vendor: "" }])?.id ?? null],
    logo: DS.STRIP_COPY.logo,
    wordmark: AC.AUTH_COPY.wordmark,
    atlasUa: AT.ATLAS_UA,
    standIns: [CR.STAND_IN_CLIP, RM.STAND_IN_PHOTO, RP.STAND_IN_CLIP],
    connectCmd: /claude mcp add --transport http (\S+) &lt;your connector URL&gt;/.exec(box)?.[1] ?? null,
    openrouter: [orHeaders["HTTP-Referer"], orHeaders["X-Title"]],
  };
}

if (process.argv[2] === "--probe") {
  process.stdout.write(`\nPROBE ${JSON.stringify(await probe())}\n`);
  process.exit(0);
}

let pass = 0;
const fails: string[] = [];
function check(name: string, got: unknown, want: unknown): void {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else fails.push(`${name}\n    got  ${g}\n    want ${w}`);
  console.log(`${g === w ? "PASS" : "FAIL"}  ${name}${g === w ? "" : `\n    got  ${g}\n    want ${w}`}`);
}

// ── A. the defaults ────────────────────────────────────────────────────────────────────────────────────────────────
const OLD_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Realstagram/1.0";
const OLD_INSTRUCTIONS = "You operate Realstagram for its owner through these tools. The owner's chat message is the instruction; ask before anything paid you are unsure about.";
const OLD_IMPORT_OTHER = 'app: This file comes from "other", not Realstagram — only a Realstagram workflow export can be imported.';
const OLD_IMPORT_NONE = "app: This file is not a Realstagram workflow export (it names no app).";
const S = "https://storage.realstagram.ai";
{
  const p = await probe();
  check("A BRAND = Realstagram's values", p.brand, { name: "Realstagram", slug: "realstagram", appUrl: "https://www.realstagram.ai", storageUrl: S, clientEmailDomain: "clients.realstagram.ai" });
  check("A appOrigins() = www + the apex", p.appOrigins, ["https://www.realstagram.ai", "https://realstagram.ai"]);
  check("A userAgent; ATLAS_UA byte for byte as before (upscale:golden pins it too)", [p.userAgent, p.atlasUa], ["Realstagram/1.0", OLD_UA]);
  check("A the model-id prefix; own = slug / legacy, not the provider's / another", [p.ownModelPrefix, p.own, p.ownRest], ["realstagram/", [true, true, false, false], ["a/b", "a/b", null]]);
  check("A export apps taken: the slug (= realstagram), realstagram; not another, not none", p.exportApps, [true, true, false, false]);
  check("A storageBase() = the storage host; R2_PUBLIC the same", [p.storageBase, p.r2Public], [S, S]);
  check("A crossSite APP_ORIGINS and production's allowed origins", [p.crossSite, p.crossSiteProd], [["https://www.realstagram.ai", "https://realstagram.ai"], ["https://www.realstagram.ai", "https://realstagram.ai"]]);
  check("A MCP: the server's name (seen by a client), the instructions (Daniel's two sentences, seen by a client)", [p.mcpName, p.mcpInfo, p.instructions, p.instructionsSeen], ["realstagram", { name: "realstagram", version: "1.0.0" }, OLD_INSTRUCTIONS, OLD_INSTRUCTIONS]);
  check("A MCP: 92 tools (the cached count too)", [p.toolCount, p.toolCountCached], [92, 92]);
  const tt = p.toolTexts as Record<string, string>;
  check("A MCP texts: copy_trending_media / the done mark / present_review say Realstagram", [/needed before any generate: Realstagram only uses its own files\./.test(tt.copy), /One call, kept in Realstagram \(no done\.json/.test(tt.mark), tt.review.startsWith("A page in the app (Realstagram › Reviews")], [true, true, true]);
  check("A MCP texts: the storage host is named (trim / ref_add / the Wan clip)", p.toolsMentionStorage, true);
  check("A sign-in: the client domain; a username → <name>@clients.realstagram.ai, an e-mail as is", [p.clientDomain, p.login], ["clients.realstagram.ai", ["alice@clients.realstagram.ai", "a@b.co"]]);
  check("A export: EXPORT_APP, the file's app", [p.exportApp, p.fileApp], ["realstagram", "realstagram"]);
  check("A import: realstagram taken; another app / none refused in today's words", p.imports, ["ok", "ok", OLD_IMPORT_OTHER, OLD_IMPORT_NONE]);
  check("A import: not JSON / a newer schema in today's words", [p.notJson, p.newer], [": The file is not JSON — import a file made by Export in Realstagram.", "schema: This export is schema 9, from a newer Realstagram — this one reads schema 1."]);
  check("A buckets default to realstagram / realstagram-internal", p.buckets, ["realstagram", "realstagram-internal"]);
  check("A thumbs: our host → the 200 px variant on it; a lookalike passes through", [p.thumb, p.thumbOther], [`${S}/cdn-cgi/image/width=200,quality=78,format=auto/generations/u/a.jpg`, "https://storage.realstagram.ai.evil.example/a.jpg"]);
  check("A own-file checks take a file on the storage host", p.ownFile, [true, ["uploads", "0b8e2f4c-1111-4111-8111-111111111111", "a.png"]]);
  check("A model ids: the agent's, both spellings back, noProvider", p.agentId, ["realstagram/image-upscaler", "atlascloud/image-upscaler", "atlascloud/image-upscaler", "realstagram/image-upscaler"]);
  check("A the Playground: the shown id, the developer crumb, both spellings find the entry", p.displayId, ["realstagram/image-upscaler", "Realstagram", "atlascloud/image-upscaler", "atlascloud/image-upscaler"]);
  check("A the strip's logo, the wordmark", [p.logo, p.wordmark], ["Realstagram", "Realstagram"]);
  check("A the stand-in files (copy run, Recreate, the Run popover)", p.standIns, [`${S}/estimate/stand-in.mp4`, `${S}/estimate/stand-in.jpg`, `${S}/estimate/stand-in.mp4`]);
  check("A the Connect box: claude mcp add … realstagram", p.connectCmd, "realstagram");
  check("A OpenRouter: HTTP-Referer + X-Title", p.openrouter, ["https://www.realstagram.ai", "Realstagram"]);
}

// ── B. the Ascensus Lab values, in a child process ─────────────────────────────────────────────────────────────────
{
  const env: NodeJS.ProcessEnv = { ...process.env, ...ASCENSUS };
  for (const k of SERVER_ENV) delete env[k];
  let out = "";
  try {
    out = execFileSync(join(ROOT, "node_modules/.bin/tsx"), [fileURLToPath(import.meta.url), "--probe"], { cwd: ROOT, env, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  } catch (e) {
    out = String((e as { stdout?: string }).stdout ?? "");
    console.log(String((e as { stderr?: string }).stderr ?? e).slice(0, 2000));
  }
  const line = out.split("\n").find((l) => l.startsWith("PROBE "));
  const p = (line ? JSON.parse(line.slice(6)) : {}) as Record<string, Any>;
  const A = "https://storage.ascensuslab.com";
  check("B the child answered", !!line, true);
  check("B BRAND follows the env", p.brand, { name: "Ascensus Lab", slug: "ascensuslab", appUrl: "https://www.ascensuslab.com", storageUrl: A, clientEmailDomain: "clients.ascensuslab.com" });
  check("B appOrigins(), crossSite's, production's allowed", [p.appOrigins, p.crossSite, p.crossSiteProd], [["https://www.ascensuslab.com", "https://ascensuslab.com"], ["https://www.ascensuslab.com", "https://ascensuslab.com"], ["https://www.ascensuslab.com", "https://ascensuslab.com"]]);
  check("B userAgent (the name without its space); ATLAS_UA keeps its shape", [p.userAgent, p.atlasUa], ["AscensusLab/1.0", OLD_UA.replace("Realstagram/1.0", "AscensusLab/1.0")]);
  check("B the model-id prefix; ascensuslab/x AND realstagram/x are own; the rest of either", [p.ownModelPrefix, p.own, p.ownRest], ["ascensuslab/", [true, true, false, false], ["a/b", "a/b", null]]);
  check("B export apps: ascensuslab and realstagram taken", p.exportApps, [true, true, false, false]);
  check("B storageBase(), R2_PUBLIC", [p.storageBase, p.r2Public], [A, A]);
  check("B MCP: the server's name, the instructions", [p.mcpName, p.mcpInfo, p.instructionsSeen], ["ascensuslab", { name: "ascensuslab", version: "1.0.0" }, OLD_INSTRUCTIONS.replace("Realstagram", "Ascensus Lab")]);
  check("B MCP: still 92 tools", [p.toolCount, p.toolCountCached], [92, 92]);
  check("B MCP texts say Ascensus Lab", [/needed before any generate: Ascensus Lab only uses its own files\./.test(p.toolTexts?.copy ?? ""), /One call, kept in Ascensus Lab \(no done\.json/.test(p.toolTexts?.mark ?? ""), String(p.toolTexts?.review ?? "").startsWith("A page in the app (Ascensus Lab › Reviews")], [true, true, true]);
  check("B the whole MCP tool list: never \"realstagram\"; the storage host is the copy's", [p.toolsMentionRealstagram, p.toolsMentionStorage], [false, true]);
  check("B sign-in: <name>@clients.ascensuslab.com", [p.clientDomain, p.login], ["clients.ascensuslab.com", ["alice@clients.ascensuslab.com", "a@b.co"]]);
  check("B export app = ascensuslab", [p.exportApp, p.fileApp], ["ascensuslab", "ascensuslab"]);
  check("B import: ascensuslab and realstagram taken; another refused in the copy's words", p.imports, ["ok", "ok",
    'app: This file comes from "other", not Ascensus Lab — only a Ascensus Lab workflow export can be imported.', "app: This file is not a Ascensus Lab workflow export (it names no app)."]);
  check("B import: not JSON / newer in the copy's words", [p.notJson, p.newer], [": The file is not JSON — import a file made by Export in Ascensus Lab.", "schema: This export is schema 9, from a newer Ascensus Lab — this one reads schema 1."]);
  check("B buckets default to the slug's", p.buckets, ["ascensuslab", "ascensuslab-internal"]);
  check("B thumbs on the copy's host; Realstagram's host passes through", [p.thumb, p.thumbOther], [`${A}/cdn-cgi/image/width=200,quality=78,format=auto/generations/u/a.jpg`, "https://storage.realstagram.ai.evil.example/a.jpg"]);
  check("B own-file checks take the copy's host", p.ownFile, [true, ["uploads", "0b8e2f4c-1111-4111-8111-111111111111", "a.png"]]);
  check("B model ids: ascensuslab/…; both spellings back", p.agentId, ["ascensuslab/image-upscaler", "atlascloud/image-upscaler", "atlascloud/image-upscaler", "ascensuslab/image-upscaler"]);
  check("B the Playground: ascensuslab/…, Ascensus Lab, both spellings find the entry", p.displayId, ["ascensuslab/image-upscaler", "Ascensus Lab", "atlascloud/image-upscaler", "atlascloud/image-upscaler"]);
  check("B the logo, the wordmark", [p.logo, p.wordmark], ["Ascensus Lab", "Ascensus Lab"]);
  check("B the stand-in files on the copy's host", p.standIns, [`${A}/estimate/stand-in.mp4`, `${A}/estimate/stand-in.jpg`, `${A}/estimate/stand-in.mp4`]);
  check("B the Connect box: claude mcp add … ascensuslab", p.connectCmd, "ascensuslab");
  check("B OpenRouter: HTTP-Referer + X-Title", p.openrouter, ["https://www.ascensuslab.com", "Ascensus Lab"]);
}

// ── C. the grep gate ───────────────────────────────────────────────────────────────────────────────────────────────
// Allowed outside brand.ts and the comments: GEN_DRAG_TYPE (a drag payload's private MIME type, never shown — LEAVE in
// the brief). The rs.* storage keys, the rs: / rs- events and the rs_ token prefix never spell the name; the legacy
// "realstagram/" and "realstagram" accepts live in brand.ts (LEGACY_SLUG).
const ALLOW: { file: string; re: RegExp; why: string }[] = [
  { file: "src/lib/media.ts", re: /^export const GEN_DRAG_TYPE = "application\/x-realstagram-gen";$/, why: "GEN_DRAG_TYPE" },
];
{
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx|css)$/.test(n)) files.push(p);
    }
  };
  walk(join(ROOT, "src"));
  const offenders: string[] = [];
  const used = new Set<string>();
  let comments = 0;
  let brandLines = 0;
  for (const abs of files) {
    const rel = relative(ROOT, abs);
    let inBlock = false;
    readFileSync(abs, "utf8").split("\n").forEach((line, i) => {
      const t = line.trim();
      const wasInBlock = inBlock;
      // the block-comment state at the END of this line (a "/*" opened and not closed on it, or a block still open)
      const opens = t.lastIndexOf("/*");
      const closes = t.lastIndexOf("*/");
      if (inBlock) inBlock = closes === -1 || opens > closes;
      else inBlock = opens !== -1 && opens > closes;
      if (!/realstagram/i.test(line)) return;
      if (rel === "src/lib/brand.ts") {
        brandLines++;
        return;
      }
      const isComment = wasInBlock || t.startsWith("//") || t.startsWith("/*") || t.startsWith("*") || t.startsWith("{/*");
      if (isComment) {
        comments++;
        return;
      }
      const allow = ALLOW.find((x) => x.file === rel && x.re.test(t));
      if (allow) {
        used.add(allow.why);
        return;
      }
      offenders.push(`${rel}:${i + 1}: ${t.slice(0, 200)}`);
    });
  }
  console.log(`  (grep: ${files.length} files; "realstagram" on ${brandLines} brand.ts lines, ${comments} comment lines, ${used.size} allowlisted, ${offenders.length} elsewhere)`);
  for (const o of offenders) console.log(`  OFFENDER ${o}`);
  check("C every \"realstagram\" in src/ is in brand.ts, a comment or the allowlist", offenders, []);
  check("C every allowlist entry is still needed", ALLOW.filter((x) => !used.has(x.why)).map((x) => x.why), []);
}

// ── D. the provider gate (AN1) ─────────────────────────────────────────────────────────────────────────────────────
// The pattern is the one line allowed to spell the names. Its OpenRouter ids ("<vendor>/claude-…", "~<vendor>/claude-…") are
// stripped from a line before it is tested in the curated list and the goldens; a line of the LLM catalog snapshot is
// allowed when it is one catalog entry whose id is such an id (the vendor's name and model names ride along). PC1 part 2
// (2026-10-31, Daniel: logo-based cards): the vendor's MARK is a label of an OpenRouter model's maker, like the ids — its
// vendored file under scripts/models-pictures/logos/, the ATTRIBUTION.md line naming it, and the generated manifest's one
// slug line ("<vendor>__<family>",) are allowed; nothing else (no code, no table, no key).
const PROVIDER_RE = /anthropic|haiku|ANTHROPIC_API_KEY/i;
{
  // the vendor's id on OpenRouter is the pattern's first word (so no other line spells it)
  const VENDOR = PROVIDER_RE.source.split("|")[0]!;
  const OPENROUTER_ID = new RegExp(`~?${VENDOR}/claude-[a-z0-9.-]+`, "gi");
  const ONE_ID = new RegExp(`^~?${VENDOR}/claude-[a-z0-9.-]+$`, "i");
  const SNAPSHOT = "src/lib/workflows/llm.snapshot.json";
  const STRIPPED = (rel: string) => rel === "src/lib/workflows/llm-curated.json" || /^scripts\/[a-z0-9-]+-golden\.mts$/.test(rel);
  const SELF = (rel: string, t: string) => rel === "scripts/brand-golden.mts" && /^const PROVIDER_RE = /.test(t);
  // PC1 part 2: the vendor's mark (the file, its attribution line, its manifest slug) — the header says why
  const MARK = (rel: string, t: string) =>
    rel === `scripts/models-pictures/logos/${VENDOR}.svg` ||
    rel === "scripts/models-pictures/logos/ATTRIBUTION.md" ||
    (rel === "src/components/playground/modelPictures.ts" && new RegExp(`^"${VENDOR}__[a-z0-9-]+",$`).test(t));
  const BINARY = /\.(png|jpe?g|webp|gif|avif|heic|mp4|mov|webm|mp3|m4a|wav|ico|woff2?|ttf|zip|gz)$/i;
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (!BINARY.test(n)) files.push(p);
    }
  };
  walk(join(ROOT, "src"));
  walk(join(ROOT, "scripts"));
  files.push(join(ROOT, "package.json"));
  const offenders: string[] = [];
  const allowed = { snapshot: 0, ids: 0, self: 0, marks: 0 };
  for (const abs of files) {
    const rel = relative(ROOT, abs);
    readFileSync(abs, "utf8").split("\n").forEach((line, i) => {
      if (!PROVIDER_RE.test(line)) return;
      const t = line.trim();
      if (SELF(rel, t)) return void allowed.self++;
      if (MARK(rel, t)) return void allowed.marks++;
      if (rel === SNAPSHOT) {
        let id = "";
        try {
          id = String((JSON.parse(t.replace(/,$/, "")) as { id?: unknown }).id ?? "");
        } catch {
          // not one catalog entry: tested as any line
        }
        if (ONE_ID.test(id)) return void allowed.snapshot++;
      }
      if (STRIPPED(rel) && !PROVIDER_RE.test(line.replace(OPENROUTER_ID, ""))) return void allowed.ids++;
      offenders.push(`${rel}:${i + 1}: ${t.slice(0, 200)}`);
    });
  }
  console.log(`  (provider gate: ${files.length} files; allowed: ${allowed.snapshot} catalog entries, ${allowed.ids} lines with OpenRouter ids, ${allowed.self} the pattern, ${allowed.marks} the vendor's mark (PC1); ${offenders.length} elsewhere)`);
  for (const o of offenders) console.log(`  OFFENDER ${o}`);
  check("D no line of src/**, scripts/** or package.json names the provider, its small model or its key (OpenRouter's ids aside)", offenders, []);
  check("D the dependency is gone from package.json and the lockfile", [
    Object.keys((JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { dependencies: Record<string, string> }).dependencies).filter((k) => PROVIDER_RE.test(k)),
    PROVIDER_RE.test(readFileSync(join(ROOT, "package-lock.json"), "utf8")),
  ], [[], false]);
}

console.log(`\n${pass}/${pass + fails.length} brand checks${fails.length ? ` — ${fails.length} FAILED:\n  ${fails.join("\n  ")}` : " passed"}`);
process.exit(fails.length ? 1 : 0);
