import type { z } from "zod";

import {
  type DocumentMeta,
  ErrorResponseSchema,
  ExtractSuccessSchema,
  ReconcileSuccessSchema,
} from "@/domain/api";
import type { AppErrorCode } from "@/domain/errors";
import type { Extraction, ReconciledRecord } from "@/domain/types";
import type { PreparedFile } from "@/lib/intake/prepare";

const RETRY_DELAY_MS = 1500;

export interface Failure {
  readonly ok: false;
  readonly code: AppErrorCode;
  readonly retryAfterSeconds?: number | undefined;
  readonly record?: ReconciledRecord | undefined;
}

type Outcome<T> = { ok: true; data: T } | Failure;

/** Retries once on 502 and 503, never on a 4xx. */
async function post<T>(
  url: string,
  init: RequestInit,
  schema: z.ZodType<T>,
  attempt = 0,
): Promise<Outcome<T>> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, method: "POST" });
  } catch {
    return { ok: false, code: "NETWORK" };
  }
  const body: unknown = await response.json().catch(() => null);
  const success = response.ok ? schema.safeParse(body) : null;
  if (success?.success) return { ok: true, data: success.data };

  const error = ErrorResponseSchema.safeParse(body);
  // The host rejects very large bodies itself, without the application's error shape.
  const fallback = response.status === 413 ? "UPLOAD_TOO_LARGE" : "INTERNAL";
  const code = error.success ? error.data.code : fallback;
  const transient = response.status === 502 || response.status === 503;
  if (transient && attempt === 0 && code !== "API_KEY_MISSING") {
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return post(url, init, schema, 1);
  }
  const retryAfter = Number(response.headers.get("retry-after") ?? 0);
  return {
    ok: false,
    code,
    retryAfterSeconds: retryAfter > 0 ? retryAfter : undefined,
    record: error.success ? error.data.record : undefined,
  };
}

/** Uploads one prepared document to be read. */
export function requestExtraction(file: PreparedFile) {
  const form = new FormData();
  form.set("file", new File([file.blob], file.filename, { type: file.mimeType }));
  form.set("documentId", file.id);
  form.set("kind", file.kind);
  return post("/api/extract", { body: form }, ExtractSuccessSchema);
}

/** Sends the extractions to be reconciled into a record and FHIR bundle. */
export function requestRecord(extractions: Extraction[], documents: DocumentMeta[]) {
  return post(
    "/api/reconcile",
    {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ extractions, documents }),
    },
    ReconcileSuccessSchema,
  );
}
