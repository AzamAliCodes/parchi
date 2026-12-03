// Fallback for an exhausted quota (section 22): the shipped sample documents have readings
// recorded from Gemini earlier. They apply only to those exact bytes, never to a user's own file,
// and are always labelled as stored.
import { z } from "zod";

import type { AppErrorCode } from "@/domain/errors";
import { ExtractionSchema } from "@/domain/schemas";
import { STORED_READING_MODEL } from "@/domain/stored";
import type { DocumentId, Extraction } from "@/domain/types";

export { STORED_READING_MODEL };

const ReadingsSchema = z.record(z.string(), z.unknown());

/** Only a service that cannot be reached right now. A missing key shows setup instead. */
export function allowsStoredReading(code: AppErrorCode): boolean {
  return code === "MODEL_UNAVAILABLE" || code === "RATE_LIMITED";
}

function withDocumentId(value: unknown, documentId: DocumentId): unknown {
  if (Array.isArray(value)) return value.map((v) => withDocumentId(v, documentId));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      key === "documentId" ? documentId : withDocumentId(child, documentId),
    ]),
  );
}

/** `readings` maps the SHA-256 of a sample file to its prepared extraction. */
export function pickStoredReading(
  readings: unknown,
  hash: string,
  documentId: DocumentId,
): Extraction | null {
  const table = ReadingsSchema.safeParse(readings);
  if (!table.success || !Object.hasOwn(table.data, hash)) return null;
  const parsed = ExtractionSchema.safeParse(withDocumentId(table.data[hash], documentId));
  return parsed.success ? parsed.data : null;
}
