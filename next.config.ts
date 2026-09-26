import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Phase Z7: the board trim route spawns the ffmpeg-static binary — keep it
  // out of the bundler but inside the traced function files (Fluid Compute
  // allows the ~80MB binary). Wan 3.0 (2026-09-24): both video routes spawn it
  // too — analyze measures the clip and re-encodes one over 8 MB for Gemini,
  // generate measures it (the 14 s / 30 s limits and the length default).
  // Bulk Wan (2026-09-25): its per-clip analyze and generate routes do the same.
  // Redesign (2026-09 §6): /api/video/trim cuts an over-long clip (src/lib/trimServer.ts).
  serverExternalPackages: ["ffmpeg-static"],
  outputFileTracingIncludes: {
    "/api/board/trim": ["./node_modules/ffmpeg-static/ffmpeg"],
    "/api/video/trim": ["./node_modules/ffmpeg-static/ffmpeg"],
    "/api/video/analyze": ["./node_modules/ffmpeg-static/ffmpeg"],
    "/api/video": ["./node_modules/ffmpeg-static/ffmpeg"],
    "/api/bulk/analyze-wan": ["./node_modules/ffmpeg-static/ffmpeg"],
    "/api/bulk/generate-wan": ["./node_modules/ffmpeg-static/ffmpeg"],
  },
  // R4 flip: the redesign moved from the /next preview routes to the bare
  // routes. Old bookmarks keep working. (Redirects run before middleware, so
  // the auth gate only ever sees the bare paths.) /next/stone was removed 2026-09-26.
  async redirects() {
    return [
      { source: "/next", destination: "/", permanent: false },
      { source: "/next/bulk", destination: "/bulk", permanent: false },
      { source: "/next/bulk/:batchId", destination: "/bulk/:batchId", permanent: false },
      { source: "/next/describe", destination: "/describe", permanent: false },
      { source: "/next/history", destination: "/history", permanent: false },
      { source: "/next/credits", destination: "/credits", permanent: false },
      { source: "/next/login", destination: "/login", permanent: false },
      { source: "/next/signup", destination: "/signup", permanent: false },
      // Models (2026-08-13), the Library (2026-08-18) and Carousels (2026-09-26,
      // with the image pipeline) were removed — stale links land on the Studio.
      { source: "/models", destination: "/", permanent: false },
      { source: "/imports", destination: "/", permanent: false },
      { source: "/carousels", destination: "/", permanent: false },
      { source: "/carousels/:carouselId", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;
