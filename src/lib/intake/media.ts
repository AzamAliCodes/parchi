// Media types and limits shared by the browser intake and the extract route.
import type { SourceKind } from "@/domain/types";

export const MIME_KINDS = {
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "application/pdf": "pdf",
  "audio/webm": "audio",
  "audio/mpeg": "audio",
  "audio/mp4": "audio",
  "audio/wav": "audio",
} as const satisfies Record<string, SourceKind>;

export type AcceptedMime = keyof typeof MIME_KINDS;

const MEBIBYTE = 1024 * 1024;
export const SIZE_LIMITS: Readonly<Record<SourceKind, number>> = {
  image: 4 * MEBIBYTE,
  pdf: 8 * MEBIBYTE,
  audio: 10 * MEBIBYTE,
};

export const MAX_DOCUMENTS = 10;
export const MAX_AUDIO_SECONDS = 120;
export const MAX_PDF_PAGES = 10;

/** True for the media types the extract route accepts. */
export function isAcceptedMime(mime: string): mime is AcceptedMime {
  return Object.hasOwn(MIME_KINDS, mime);
}

/** Browsers and operating systems report several names for the same container. */
export function normaliseMime(mime: string): string {
  const base = (mime.split(";")[0] ?? "").trim().toLowerCase();
  const aliases: Record<string, string> = {
    "audio/x-wav": "audio/wav",
    "audio/wave": "audio/wav",
    "audio/mp3": "audio/mpeg",
    "audio/x-m4a": "audio/mp4",
    "audio/m4a": "audio/mp4",
    "video/webm": "audio/webm",
    "image/jpg": "image/jpeg",
  };
  return aliases[base] ?? base;
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

/** Identifies a file from its magic bytes. */
export function sniffMime(bytes: Uint8Array): AcceptedMime | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  if (ascii(bytes, 0, 4) === "RIFF") {
    if (ascii(bytes, 8, 4) === "WEBP") return "image/webp";
    if (ascii(bytes, 8, 4) === "WAVE") return "audio/wav";
    return null;
  }
  if (ascii(bytes, 0, 5) === "%PDF-") return "application/pdf";
  if (startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return "audio/webm";
  if (ascii(bytes, 4, 4) === "ftyp") {
    // HEIC shares the ISO container and must not pass as audio.
    return /^(?:hei|hev|mif|msf|avi)/.test(ascii(bytes, 8, 4)) ? null : "audio/mp4";
  }
  if (ascii(bytes, 0, 3) === "ID3") return "audio/mpeg";
  const second = bytes[1] ?? 0;
  if (bytes[0] === 0xff && (second & 0xe0) === 0xe0) return "audio/mpeg";
  return null;
}
