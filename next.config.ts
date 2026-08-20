import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Phase Z7: the board trim route spawns the ffmpeg-static binary — keep it
  // out of the bundler but inside the traced function files (Fluid Compute
  // allows the ~80MB binary).
  serverExternalPackages: ["ffmpeg-static"],
  outputFileTracingIncludes: {
    "/api/board/trim": ["./node_modules/ffmpeg-static/ffmpeg"],
  },
  // R4 flip: the redesign moved from the /next preview routes to the bare
  // routes. Old bookmarks keep working. (Redirects run before middleware, so
  // the auth gate only ever sees the bare paths.) /next/sheet stays real.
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
      // Models (2026-08-13) and the Library (2026-08-18) were removed —
      // stale links land on the Studio.
      { source: "/models", destination: "/", permanent: false },
      { source: "/imports", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;
