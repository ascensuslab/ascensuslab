// A JSON answer as a stream (GET /api/history/read, OP11): a function's buffered body is capped at 4.5 MB on Vercel and
// History's read at scale 8 to 16 is already 3 to 4 MB, so the body goes out in STREAM_PART pieces.

export const STREAM_PART = 256 * 1024;

/** `bytes` (the encoded JSON) as a 200 whose body is a ReadableStream of STREAM_PART pieces; `headers` added */
export function jsonStream(bytes: Uint8Array, headers: Record<string, string>): Response {
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (at >= bytes.byteLength) return c.close();
      c.enqueue(bytes.subarray(at, at + STREAM_PART));
      at += STREAM_PART;
    },
  });
  return new Response(body, { status: 200, headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });
}
