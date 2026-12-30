import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { isSmallWidth } from "@/lib/smallPicture";
import { makeSmallPicture } from "@/lib/smallPictureServer";

// CF1: GET /api/media/small?w=64|200|400&key=<bucket key> — makes a stored picture's small copy, stores it and answers its
// bytes. A MACHINE route: only the storage host's Worker calls it (workers/small-pictures/worker.js), the first time a
// picture is shown at that width; the browser never does. `Authorization: Bearer $SMALL_PICTURES_SECRET` — no secret set
// → every call is 401. The middleware lets this one path through without a session (crossSite.isMachineApiPath).
//   401 · 400 not a width / not a picture's key · 404 no such file · 413 / 502 → the Worker shows the original.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: NextRequest): boolean {
  const secret = process.env.SMALL_PICTURES_SECRET;
  if (!secret) return false;
  const a = Buffer.from(req.headers.get("authorization") ?? "");
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

const no = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(req: NextRequest) {
  if (!authorized(req)) return no(401, "unauthorized");
  const width = Number(req.nextUrl.searchParams.get("w"));
  if (!isSmallWidth(width)) return no(400, "not a width");
  const made = await makeSmallPicture(req.nextUrl.searchParams.get("key") ?? "", width);
  if (!made.ok) return no(made.status, made.error);
  return new NextResponse(new Uint8Array(made.bytes), { headers: { "Content-Type": "image/webp", "Cache-Control": "no-store" } });
}
