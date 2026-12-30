import type { NextConfig } from "next";

// sharp's prebuilt Linux binaries: the addon and the libvips shared library it loads at runtime.
const SHARP_LINUX = [
  "./node_modules/@img/sharp-linux-x64/**",
  "./node_modules/@img/sharp-libvips-linux-x64/**",
];

const nextConfig: NextConfig = {
  // OP2 (2026-12-07, audit PF-2): the client router keeps a page it rendered, so Back / a tab seen moments ago returns
  // without a server round trip. OP9 (vii) (2026-12-13, Daniel's yes 04:43Z on "Let pages you opened in the last 3
  // minutes reopen without a server trip?"): 180 s for every page (dynamic was 30), so a return within 3 min skips the
  // trip to the function in Frankfurt and the Studio paints its kept tries at once (studio/play/openKept.ts).
  // Safe because no (app) page holds data that a write changes in its server render: every list (Feed, Library, Saved,
  // Trending, History, the Studio) reads in the browser on mount, and a page is remounted on every visit, so its hooks
  // read fresh anyway. The server passes that a page does are stable or a redirect: feed's trashReady,
  // o/[labId] and playground (the audit's read of main, 12-13). router.refresh() (account name, sign-in, sign-out) still
  // drops the cache.
  // The lock window: a cached return makes no server request, so the middleware's account check (lib/mwLock.ts) runs at
  // the next page the router has to fetch — a locked account may move between pages it saw in the last 3 min (was 30 s);
  // every /api route still refuses it at once (requireActiveUser), so those pages read nothing new.
  experimental: { staleTimes: { dynamic: 180, static: 180 } },
  // Every route that SPAWNS the ffmpeg-static binary lists it here — keep it out of the bundler but
  // inside the traced function files (Fluid Compute allows the ~80MB binary; first used by the Board's
  // trim, Phase Z7). Wan 3.0 (2026-09-24): both video routes spawn it — analyze measures the clip and
  // re-encodes one over 8 MB for Gemini, generate measures it (the 14 s / 30 s limits and the length
  // default). Bulk Wan (2026-09-25): its per-clip analyze and generate routes do the same.
  // Redesign (2026-09 §6): /api/video/trim cuts an over-long clip (src/lib/trimServer.ts).
  // 2026-09-26, first production deploy of the Wan routes: every route that imports sharp
  // (src/lib/wan/media.ts) answered 500 on Vercel — "Could not load the sharp module using the
  // linux-x64 runtime … libvips-cpp.so.8.18.3: cannot open shared object file". The .node addon was
  // traced, the libvips .so it dlopens (a linker dependency the tracer cannot see) was not. So: sharp
  // stays external and BOTH Linux packages ship with those functions.
  // 2026-10-06 (docs/INSTANT.md, "everything instant"): posters — src/lib/posterServer.ts spawns ffmpeg
  // for a video's still in the settle (the Atlas webhook, /api/reconcile and its cron; the MCP routes
  // already ship it), the trending copy and the on-demand GET /api/media/poster. The settle routes ship
  // sharp too: a carousel slide the content filter blocked is sent again from the settle
  // (carousel/retry.ts → wan/media.ts, which loads sharp). The Board and Describe were removed that day
  // (their /api/board/trim and /api/describe/prepare entries and the /next/describe redirect with them;
  // /board and /describe now redirect to the Studio, below).
  // Workflows (2026-10-07, docs/WORKFLOWS.md EC): every /api/workflows route can start any node (the measure node and
  // the cores spawn ffmpeg; the cores and the llm node load sharp), and since the settle hook every route that
  // SETTLES can too: the RunPod webhook and the swap status poll now load the nodes when a workflow step's row settles.
  // Hairline U8 (2026-10-13): the Studio's bar routes (/api/video, /api/video/analyze, /api/upscale, /api/carousel,
  // /api/carousel/retry) and Bulk's /api/bulk/* went with the Studio and Bulk — their entries with them; the cores they
  // called still run inside the MCP's, the workflows' and the settle routes' functions listed here.
  serverExternalPackages: ["ffmpeg-static", "sharp"],
  outputFileTracingIncludes: {
    "/api/video/trim": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX],
    "/api/mcp/*": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX],
    // Models (2026-10-06, docs/MODELS.md): the generic run measures input clips with ffmpeg and reads pictures with sharp
    "/api/models/run": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX],
    // Posters (2026-10-06): the on-demand route, the settle's three callers, the trending copy
    "/api/media/poster": ["./node_modules/ffmpeg-static/ffmpeg"],
    // CF1 (2026-12-30): a grid's small picture is made with sharp
    "/api/media/small": [...SHARP_LINUX],
    "/api/webhooks/atlas": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX],
    "/api/reconcile": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX],
    "/api/cron/reconcile": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX],
    "/api/trending/copy": ["./node_modules/ffmpeg-static/ffmpeg"],
    // (H2's Queue route, POST /api/trending/copy-run, and its ffmpeg + sharp went with the Copy sheet: CR2, 2026-12-13)
    // Studio: trace ffmpeg + sharp only into routes that actually run workflows/media (keeps /api/studio/live,
    // /api/studio/sessions, /api/studio/templates, /api/studio/helper-templates, /api/studio/carousel-templates lean).
    "/api/studio/clip": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX],
    "/api/studio/cutout": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX],
    "/api/studio/describe": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX],
    "/api/studio/krea2": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX],
    "/api/studio/prepare": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX],
    "/api/studio/swap": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX],
    // Workflows: covers /api/workflows, /[id], /[id]/run, /run-definition, /runs, /runs/[id], /runs/[id]/continue, /tick
    "/api/workflows": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX],
    "/api/webhooks/runpod": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX],
    "/api/swap/status": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX],
    // H1 lockdown (2026-10-24, scaling P10): routes whose module graph reaches sharp (statically: wan/media.ts,
    // swapPrompt.ts) or runs the workflow engine, and had no entry (/api/trending/mark had one — the route is gone with
    // Done, 2026-12-20). /api/characters (every route under it: assets → nodes/character → … → wan/media; uses →
    // runpodWorkers → swapStart → swapPrompt), /api/search (search/deps → runpodWorkers → swapStart → swapPrompt),
    // /api/models/estimate (models/validate → upscaleStart → wan/media) — sharp only (none spawns ffmpeg).
    "/api/characters": [...SHARP_LINUX],
    // SA1: the sheet's line-up reads a picture's alpha with sharp (lib/subjectBoxServer.ts)
    "/api/characters/subject-box": [...SHARP_LINUX],
    "/api/search": [...SHARP_LINUX],
    "/api/models/estimate": [...SHARP_LINUX],
    // RV1a (2026-12-05, docs/VOICE.md): RealVoice mixes the voice note with ffmpeg (src/lib/voice/mixer.ts) and measures
    // the MP3 — every route under /api/voice (say spawns it; the others share its module graph).
    "/api/voice": ["./node_modules/ffmpeg-static/ffmpeg"],
    // VE1 (2026-12-12): a Voice run's step (the worker's signed call) says her line and takes a dub's audio out
    // KS1 (2026-12-27): "The reel's own" sound is taken out of the reel by the press itself
    "/api/studio/voice": ["./node_modules/ffmpeg-static/ffmpeg"],
    // SP1 (2026-12-30): a spoken reel's size and length are read, a MOV is put in an MP4 (copied, never re-encoded)
    "/api/agency/spoken-reels": ["./node_modules/ffmpeg-static/ffmpeg"],
    "/api/webhooks/voice-step": ["./node_modules/ffmpeg-static/ffmpeg"],
  },
  // H1 lockdown (2026-10-24, security audit S6): the non-breaking header set, on every path. No frames (the app is
  // never framed: clickjacking of the spend buttons), no plugins, no <base> hijack, no MIME sniffing, the referrer cut to
  // the origin across sites, and no camera / microphone / location (the app uses none — the voice sample is a file).
  // NOT a script-src CSP yet: Next's inline bootstrap scripts and THEME_BOOT (layout.tsx) need a nonce first — a
  // follow-up (opus5-changes/2026-10-24-hardening/h1/NOTES.md).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  // R4 flip: the redesign moved from the /next preview routes to the bare
  // routes. Old bookmarks keep working. (Redirects run before middleware, so
  // the auth gate only ever sees the bare paths.) /next/stone was removed 2026-09-26.
  // Hairline U8 (2026-10-13 — HAIRLINE_PLAN D10, "one redirect each"; the git tag stone-final keeps the old app): the
  // Studio (`/`) is a page that redirects to the Feed (and turns the old `/?reuse=<id>` into the workflow's Run popover
  // — src/app/(app)/page.tsx); Bulk → History, a batch's monitor → its History row (?run=<batch> opens it expanded); the old Models page →
  // the Playground (Next keeps the query: /models?run=<id> → /playground?run=<id> → /playground/<model>?run=<id>). Every
  // stale link below that landed on the Studio lands on the Feed.
  async redirects() {
    return [
      { source: "/next", destination: "/feed", permanent: false },
      { source: "/next/bulk", destination: "/history", permanent: false },
      { source: "/next/bulk/:batchId", destination: "/history?run=:batchId", permanent: false },
      { source: "/next/history", destination: "/history", permanent: false },
      { source: "/next/credits", destination: "/credits", permanent: false },
      { source: "/next/login", destination: "/login", permanent: false },
      { source: "/next/signup", destination: "/signup", permanent: false },
      { source: "/bulk", destination: "/history", permanent: false },
      { source: "/bulk/:batchId", destination: "/history?run=:batchId", permanent: false },
      { source: "/models", destination: "/playground", permanent: false },
      // ST1 (2026-10-17): M1's "Do manually" hand-off into the Playground (/playground/<model>?clip=<reel>&character=<id>)
      // opens the Studio instead — the Playground is the raw catalogue again (round 10 README global change 2)
      {
        source: "/playground/:model*",
        has: [
          { type: "query", key: "clip", value: "(?<clip>.+)" },
          { type: "query", key: "character", value: "(?<character>.+)" },
        ],
        // round 11 (SR1, 2026-10-31): the mode's path — Video is Wan 3.0 at /studio/wan
        destination: "/studio/wan?reel=:clip&for=:character",
        permanent: false,
      },
      // The Library (2026-08-18) and the old Carousels (2026-09-26, with the image pipeline) were removed.
      { source: "/imports", destination: "/feed", permanent: false },
      { source: "/carousels", destination: "/feed", permanent: false },
      { source: "/carousels/:carouselId", destination: "/feed", permanent: false },
      // Board and Describe were removed 2026-10-06.
      { source: "/board", destination: "/feed", permanent: false },
      { source: "/describe", destination: "/feed", permanent: false },
      // The in-app agent (removed 2026-10-15) and its Reviews board (removed 2026-11-19): old links land on History.
      { source: "/agent", destination: "/history", permanent: false },
      { source: "/agent/:path*", destination: "/history", permanent: false },
      { source: "/reviews", destination: "/history", permanent: false },
      { source: "/reviews/:path*", destination: "/history", permanent: false },
      // DB4: the Dubbing page (removed 2026-12-14) → the Video Studio, whose Dubbing + Lip-sync engine replaces it.
      { source: "/dubbing", destination: "/studio?kind=video", permanent: false },
      // The workflow editor is gone (content runs are recipes, docs/RECIPES.md): its addresses land on the Studio (308).
      { source: "/workflows", destination: "/studio", permanent: true },
      { source: "/workflows/:path*", destination: "/studio", permanent: true },
      // OP8 (2026-12-07, D0): the pages that only redirect answer HERE, before any render. Since OP2a's
      // (app)/loading.tsx, a redirect() inside a page runs after the shell has started streaming, so Next can no longer
      // send a 307: it sends the whole shell (200) and the browser loads the target as a SECOND document (seen on the
      // live site: every cold /, /studio/images, /runs… paid two page loads, the Studio's reads twice). The pages stay
      // as they are for what these rules do not take (`/?reuse=`, a `kind` already in the query). The query is passed
      // on (Next adds the incoming query to the destination). `/` = HOME_HREF (src/components/shell/dest.ts).
      { source: "/", missing: [{ type: "query", key: "reuse" }], destination: "/trending", permanent: false },
      { source: "/studio/images", missing: [{ type: "query", key: "kind" }], destination: "/studio?kind=image", permanent: false },
      { source: "/studio/videos", missing: [{ type: "query", key: "kind" }], destination: "/studio?kind=video", permanent: false },
      { source: "/runs", destination: "/history", permanent: false },
      // TU3 (2026-12-15): no /tutorials rule any more: Tutorials is a page again (the fifth top tab).
    ];
  },
};

export default nextConfig;
