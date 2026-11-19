/**
 * Trigger.dev — the worker host: the task that advances workflow runs with no clock lives here, off Vercel's request
 * lifetime. This file is NOT part of the Next app (no route, never imported by it).
 *
 * Dev:     `npx trigger.dev@latest dev` (or `npm run trigger:dev`) with TRIGGER_SECRET_KEY in the environment.
 * Deploy:  by the GitHub Action (.github/workflows/deploy.yml) on a push to `main` when worker files changed.
 */
import { defineConfig } from "@trigger.dev/sdk";
import { ffmpeg } from "@trigger.dev/build/extensions/core";

export default defineConfig({
  // a copy names its own Trigger.dev project in TRIGGER_PROJECT_REF (read by the CLI at dev / deploy time; docs/BRAND.md)
  project: process.env.TRIGGER_PROJECT_REF ?? "proj_qrsspcmbaidrfrpulkuu",
  dirs: ["./src/trigger"],
  runtime: "node",
  // The ceiling for one run's compute, in seconds. A run that waits on a provider sleeps with `wait.*`
  // (checkpointed, not counted), so it never holds this.
  maxDuration: 3600,
  retries: {
    enabledInDev: false,
    default: {
      maxAttempts: 3,
      minTimeoutInMs: 1000,
      maxTimeoutInMs: 10000,
      factor: 2,
      randomize: true,
    },
  },
  build: {
    // the engine runs ffmpeg (frames for the llm node, the clip measure, the poster at settle) and sharp inside the task:
    // ffmpeg from the extension (FFMPEG_PATH / FFPROBE_PATH in the image), sharp + ffmpeg-static installed, not bundled (E5)
    external: ["sharp", "ffmpeg-static"],
    extensions: [ffmpeg()],
  },
});
