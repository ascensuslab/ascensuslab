// CF1: puts workers/small-pictures/worker.js on the storage host. Without --apply it only says what it would do.
//   CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_EMAIL + CLOUDFLARE_GLOBAL_API_KEY, SMALL_PICTURES_SECRET (the same value as Vercel's)
//   node scripts/ops/small-pictures-worker.mjs [--apply]
// Safe to run again: the script is replaced, an existing route is kept. To take it off: delete the route in Cloudflare
// (Workers Routes of ascensuslab.com) after NEXT_PUBLIC_SMALL_PICTURES is off and the site is deployed.
import { readFileSync } from "node:fs";

const NAME = "small-pictures";
const ZONE = "ascensuslab.com";
const BUCKET = "ascensuslab";
const APP_URL = "https://www.ascensuslab.com";
const PATTERN = "storage.ascensuslab.com/small/*";
const API = "https://api.cloudflare.com/client/v4";

const need = (name) => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
};
const account = need("CLOUDFLARE_ACCOUNT_ID");
const auth = { "X-Auth-Email": need("CLOUDFLARE_EMAIL"), "X-Auth-Key": need("CLOUDFLARE_GLOBAL_API_KEY") };

async function call(path, init = {}) {
  const res = await fetch(`${API}${path}`, { ...init, headers: { ...auth, ...init.headers } });
  const body = await res.json();
  if (!body.success) throw new Error(`${init.method ?? "GET"} ${path}: ${JSON.stringify(body.errors)}`);
  return body.result;
}

const [zone] = await call(`/zones?name=${ZONE}`);
const routes = await call(`/zones/${zone.id}/workers/routes`);
const route = routes.find((r) => r.pattern === PATTERN);
console.log(`Worker ${NAME}: bucket ${BUCKET}, app ${APP_URL}`);
console.log(route ? `Route ${PATTERN}: there already (${route.script})` : `Route ${PATTERN}: to be made`);
if (!process.argv.includes("--apply")) {
  console.log("Nothing changed. Run again with --apply.");
  process.exit(0);
}

const form = new FormData();
form.set("metadata", JSON.stringify({
  main_module: "worker.js",
  compatibility_date: "2026-12-01",
  bindings: [
    { type: "r2_bucket", name: "BUCKET", bucket_name: BUCKET },
    { type: "plain_text", name: "APP_URL", text: APP_URL },
    { type: "secret_text", name: "SMALL_PICTURES_SECRET", text: need("SMALL_PICTURES_SECRET") },
  ],
}));
form.set("worker.js", new Blob([readFileSync(new URL("../../workers/small-pictures/worker.js", import.meta.url))], { type: "application/javascript+module" }), "worker.js");
await call(`/accounts/${account}/workers/scripts/${NAME}`, { method: "PUT", body: form });
console.log("Worker uploaded.");
if (!route) {
  // fail open: past the free daily requests the URL is a plain 404 and the page loads the original
  await call(`/zones/${zone.id}/workers/routes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pattern: PATTERN, script: NAME, request_limit_fail_open: true }),
  });
  console.log("Route made.");
}
