export const APP_ERROR_CODES = [
  "INVALID_REQUEST",
  "UNSUPPORTED_MEDIA_TYPE",
  "MIME_MISMATCH",
  "UPLOAD_TOO_LARGE",
  "AUDIO_TOO_LONG",
  "PDF_LOCKED",
  "DUPLICATE_FILE",
  "TOO_MANY_DOCUMENTS",
  "MODEL_OUTPUT_INVALID",
  "NO_CLINICAL_CONTENT",
  "RATE_LIMITED",
  "MODEL_UNAVAILABLE",
  "API_KEY_MISSING",
  "CITATION_ORPHANED",
  "FHIR_BUILD_INVALID",
  "NETWORK",
  "INTERNAL",
] as const;

export type AppErrorCode = (typeof APP_ERROR_CODES)[number];

export type ErrorSeverity = "info" | "warn" | "error" | "fatal";

export interface ErrorCopy {
  readonly severity: ErrorSeverity;
  readonly message: string;
  readonly recovery: string;
  readonly retryable: boolean;
}

function copy(
  severity: ErrorSeverity,
  message: string,
  recovery: string,
  retryable = false,
): ErrorCopy {
  return { severity, message, recovery, retryable };
}

export const ERROR_COPY: Readonly<Record<AppErrorCode, ErrorCopy>> = {
  INVALID_REQUEST: copy(
    "error",
    "Something went wrong with that file. Try adding it again.",
    "Retry",
    true,
  ),
  UNSUPPORTED_MEDIA_TYPE: copy(
    "info",
    "That format isn't supported. Use JPG, PNG, WebP, PDF, or an audio recording.",
    "Pick another file",
  ),
  MIME_MISMATCH: copy(
    "warn",
    "That file doesn't look like what its name suggests.",
    "Pick another file",
  ),
  UPLOAD_TOO_LARGE: copy(
    "info",
    "That file is too large. Images up to 4 MB, PDFs up to 8 MB.",
    "Pick another file",
  ),
  AUDIO_TOO_LONG: copy("info", "Recordings can be up to 2 minutes.", "Re-record"),
  PDF_LOCKED: copy("info", "This PDF is password protected.", "Pick another file"),
  DUPLICATE_FILE: copy("info", "You've already added this file.", "None needed"),
  TOO_MANY_DOCUMENTS: copy("info", "Up to 10 documents at a time.", "Remove one"),
  MODEL_OUTPUT_INVALID: copy(
    "error",
    "We couldn't read that document reliably. Try a clearer photo.",
    "Retry this document",
    true,
  ),
  NO_CLINICAL_CONTENT: copy(
    "info",
    "Nothing medical found in this one.",
    "None needed; excluded from the record",
  ),
  RATE_LIMITED: copy(
    "warn",
    "Too many requests. Try again in {n} seconds.",
    "Wait, then retry",
    true,
  ),
  MODEL_UNAVAILABLE: copy(
    "error",
    "The reading service is busy. Try again in a moment.",
    "Retry",
    true,
  ),
  API_KEY_MISSING: copy(
    "fatal",
    "The Gemini API key is not configured.",
    "Configure the key",
  ),
  CITATION_ORPHANED: copy(
    "error",
    "Something went out of sync. Rebuild the record.",
    "Rebuild",
    true,
  ),
  FHIR_BUILD_INVALID: copy(
    "error",
    "The record built, but the export failed. The record below is still usable.",
    "Export disabled",
  ),
  NETWORK: copy(
    "warn",
    "Connection problem. Check your network and retry.",
    "Retry",
    true,
  ),
  INTERNAL: copy("error", "Something went wrong on our side.", "Retry", true),
};

/** The fixed, user-facing copy for an error, with any wait time filled in. */
export function errorMessage(code: AppErrorCode, retryAfterSeconds?: number): string {
  return ERROR_COPY[code].message.replace("{n}", String(retryAfterSeconds ?? 60));
}
