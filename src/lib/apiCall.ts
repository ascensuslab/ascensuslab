// One JSON call to one of the app's own /api routes, for the client-side fetchers
// (src/lib/characters.ts, src/lib/wardrobe.ts). CLIENT-SAFE.
//
// The body (when given) goes as JSON; the answer is parsed defensively (a platform error page is
// text, not JSON). A non-2xx answer — or one that is not JSON — throws an Error whose message is
// the route's own `error` text, else "the <what> request failed (HTTP <status>)".

export type ApiMethod = "GET" | "POST" | "PATCH" | "DELETE";

export async function apiCall<T>(method: ApiMethod, url: string, body?: unknown, what = "api"): Promise<T> {
  const res = await fetch(url, {
    method,
    cache: "no-store",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: unknown }) | null;
  if (!res.ok || !data) {
    throw new Error(typeof data?.error === "string" ? data.error : `the ${what} request failed (HTTP ${res.status})`);
  }
  return data;
}
