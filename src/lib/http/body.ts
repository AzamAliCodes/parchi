import { AppError } from "./errors";

const tooLarge = () => new AppError("UPLOAD_TOO_LARGE", 413, "Request body too large.");

/**
 * Reads a request body, refusing it as soon as it passes `limit` bytes. A declared
 * Content-Length is checked first, and the stream is still counted, so a chunked body
 * without a length header cannot exceed the limit either.
 */
export async function readBodyCapped(
  request: Request,
  limit: number,
): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(request.headers.get("content-length") ?? 0) > limit) throw tooLarge();
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}
