import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
      // Models was removed (2026-08-13) — stale links land in the Library.
      { source: "/models", destination: "/imports", permanent: false },
    ];
  },
};

export default nextConfig;
