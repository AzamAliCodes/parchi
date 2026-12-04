// Intake validation. Anything rejected here never leaves the browser.
import { ulid } from "ulidx";

import { errorMessage } from "@/domain/errors";
import type { SourceKind } from "@/domain/types";

import {
  MAX_AUDIO_SECONDS,
  MAX_DOCUMENTS,
  MIME_KINDS,
  SIZE_LIMITS,
  sniffMime,
} from "./media";

// A phone photo above the upload limit is fine: it is shrunk before upload.
const MAX_ORIGINAL_IMAGE = 30 * 1024 * 1024;

export interface PreparedFile {
  readonly id: string;
  readonly kind: SourceKind;
  readonly filename: string;
  readonly mimeType: string;
  readonly blob: Blob;
  readonly hash: string;
}

export type PrepareResult =
  { ok: true; file: PreparedFile } | { ok: false; message: string };

export interface IntakeTools {
  downscale(source: Blob): Promise<Blob>;
  audioSeconds(source: Blob): Promise<number>;
}

export interface Existing {
  readonly count: number;
  readonly hashes: ReadonlySet<string>;
}

/** Hex SHA-256 of the file, used to refuse a duplicate upload. */
export async function contentHash(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
}

const ENCRYPT_MARKER = new TextEncoder().encode("/Encrypt");

/** True if the bytes contain `needle`. Scans in place, with no decoded copy. */
export function containsBytes(haystack: Uint8Array, needle: Uint8Array): boolean {
  const [first] = needle;
  if (first === undefined) return true;
  const last = haystack.length - needle.length;
  for (let at = haystack.indexOf(first); at !== -1 && at <= last;) {
    let offset = 1;
    while (offset < needle.length && haystack[at + offset] === needle[offset])
      offset += 1;
    if (offset === needle.length) return true;
    at = haystack.indexOf(first, at + 1);
  }
  return false;
}

function isEncryptedPdf(bytes: Uint8Array): boolean {
  return containsBytes(bytes, ENCRYPT_MARKER);
}

function isHeic(file: File): boolean {
  return /\.(?:heic|heif)$/i.test(file.name) || /hei[cf]/.test(file.type);
}

/** Validates, shrinks and identifies one file before upload. */
export async function prepareFile(
  file: File,
  existing: Existing,
  tools: IntakeTools,
): Promise<PrepareResult> {
  const reject = (message: string): PrepareResult => ({
    ok: false,
    message: `${file.name}: ${message}`,
  });
  if (existing.count >= MAX_DOCUMENTS) return reject(errorMessage("TOO_MANY_DOCUMENTS"));
  if (file.size === 0) return reject("That file is empty. Pick another file.");
  if (isHeic(file)) {
    return reject(`HEIC isn't supported. ${errorMessage("UNSUPPORTED_MEDIA_TYPE")}`);
  }
  if (file.size > MAX_ORIGINAL_IMAGE) return reject(errorMessage("UPLOAD_TOO_LARGE"));

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const sniffed = sniffMime(bytes);
  if (!sniffed) return reject(errorMessage("UNSUPPORTED_MEDIA_TYPE"));
  const hash = await contentHash(buffer);
  // A duplicate would corroborate itself, the worst failure this product can have.
  if (existing.hashes.has(hash)) return reject(errorMessage("DUPLICATE_FILE"));

  const kind = MIME_KINDS[sniffed];
  let blob: Blob = new Blob([buffer], { type: sniffed });
  let mimeType: string = sniffed;
  if (kind === "image") {
    try {
      blob = await tools.downscale(blob);
    } catch {
      return reject("That image could not be opened. Pick another file.");
    }
    mimeType = "image/jpeg";
  }
  if (kind === "pdf" && isEncryptedPdf(bytes)) return reject(errorMessage("PDF_LOCKED"));
  if (kind === "audio") {
    let seconds: number;
    try {
      seconds = await tools.audioSeconds(blob);
    } catch {
      return reject("That recording could not be opened. Pick another file.");
    }
    // Recorders stop at the limit, give or take a frame.
    if (seconds > MAX_AUDIO_SECONDS + 1) return reject(errorMessage("AUDIO_TOO_LONG"));
  }
  if (blob.size > SIZE_LIMITS[kind]) return reject(errorMessage("UPLOAD_TOO_LARGE"));

  return {
    ok: true,
    file: { id: ulid(), kind, filename: file.name, mimeType, blob, hash },
  };
}
