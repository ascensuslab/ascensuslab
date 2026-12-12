import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { NextResponse, type NextRequest } from "next/server";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { failed } from "@/lib/apiRoute";
import { R2_BUCKET, R2_PUBLIC, r2Client } from "@/lib/r2";
import { dubContentTypeOf, dubFileKey, dubFilename, dubIndexKey, findDub, isDubId } from "@/lib/dubbing/model";
import { notFound, requireVoiceUser } from "@/lib/voice/routeGate";
import { voiceStore, voiceStoreMode } from "@/lib/voice/store";

// DB1 (2026-12-12, docs/changes/2026-12-12-dubbing.md): one dub's file.
//   GET /api/voice/dubbing/<id>/file[?download=1]
//     R2 store (production): a 302 to the public file; ?download=1 → a 302 to a 10-minute signed URL that answers it
//       as an attachment (a cross-site <a download> is ignored by browsers, the signed Content-Disposition is not)
//     local store (the preview): streamed from the disk, Range answered (206) so the player can seek
// Session auth + the RV gate (404 off it). Only a dub in the SESSION account's own list, once its file is copied.

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { user, refusal } = await requireVoiceUser();
  if (!user) return refusal;
  const { id } = await ctx.params;
  if (!isDubId(id)) return notFound();
  const download = req.nextUrl.searchParams.get("download") === "1";
  try {
    const store = voiceStore();
    const item = findDub(await store.getJson<unknown>(dubIndexKey(user.id), { strict: true }), id);
    if (!item || item.state !== "done" || !item.ext) return notFound();
    const key = dubFileKey(user.id, id, item.ext);
    const filename = dubFilename(item);
    const type = dubContentTypeOf(item.ext);
    if (voiceStoreMode() === "r2") {
      if (!download) return NextResponse.redirect(`${R2_PUBLIC()}/${key}`, 302);
      const signed = await getSignedUrl(r2Client(), new GetObjectCommand({ Bucket: R2_BUCKET(), Key: key, ResponseContentDisposition: `attachment; filename="${filename}"`, ResponseContentType: type }), { expiresIn: 600 });
      return NextResponse.redirect(signed, 302);
    }
    const path = store.locate(key);
    const size = (await stat(path).catch(() => null))?.size;
    if (!size) return notFound();
    const headers: Record<string, string> = {
      "Content-Type": type,
      "Accept-Ranges": "bytes",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename}"`,
      "Cache-Control": "private, max-age=3600",
    };
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
    if (range && !download) {
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2] || 0));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (!(start <= end && start < size)) return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      const body = Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream;
      return new NextResponse(body, { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
    }
    const body = Readable.toWeb(createReadStream(path)) as ReadableStream;
    return new NextResponse(body, { headers: { ...headers, "Content-Length": String(size) } });
  } catch (err) {
    return failed(err);
  }
}
