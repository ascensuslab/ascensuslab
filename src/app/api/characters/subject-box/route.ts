import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { isOwnStorageUrl } from "@/lib/media";
import { measureSubject } from "@/lib/subjectBoxServer";

// SA1 (2026-12-13): where the person is in a stored picture, for the References sheet's line-up (sheetFit.ts).
//   GET ?u=<our storage URL> → { ar, box: [left, top, right, bottom] } (0–1 of the picture; no alpha = the whole picture)
//   400 not our storage's picture · 502 it could not be read
// Reads only: the 400 px variant of a public picture; nothing is stored, the file is never changed. A stored URL's file
// never changes, so the browser keeps the answer.

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const u = req.nextUrl.searchParams.get("u") ?? "";
  if (!isOwnStorageUrl(u)) return NextResponse.json({ error: "Not a stored picture." }, { status: 400 });
  try {
    const box = await measureSubject(u);
    if (!box) return NextResponse.json({ error: "The picture could not be read." }, { status: 502 });
    return NextResponse.json(box, { headers: { "Cache-Control": "private, max-age=31536000, immutable" } });
  } catch (e) {
    return failed(e);
  }
}
