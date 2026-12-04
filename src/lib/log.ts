// Structured logging. Clinical content must never reach a log.
import pino from "pino";

import type { AppErrorCode } from "@/domain/errors";
import type { SourceKind } from "@/domain/types";

export interface LogFields {
  requestId: string;
  route: "extract" | "reconcile";
  event: string;
  documentKind?: SourceKind | undefined;
  byteSize?: number | undefined;
  mimeType?: string | undefined;
  model?: string | undefined;
  latencyMs?: number | undefined;
  promptTokens?: number | undefined;
  outputTokens?: number | undefined;
  errorCode?: AppErrorCode | undefined;
  errorName?: string | undefined;
  /** HTTP status from the model service: 429 is quota, 503 is overload. */
  upstreamStatus?: number | undefined;
  documentCount?: number | undefined;
  medicationCount?: number | undefined;
  corroboratedCount?: number | undefined;
  contradictedCount?: number | undefined;
  priceMatchRate?: number | undefined;
  droppedBySafetyFilter?: number | undefined;
}

const FORBIDDEN_KEYS = new Set(["snippet", "filename", "name", "text", "extraction"]);

/** Removes any clinical or identifying key, at any depth. */
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !FORBIDDEN_KEYS.has(key))
      .map(([key, child]) => [key, redact(child)]),
  );
}

const logger = pino({ base: null });

export type LogLevel = "info" | "warn" | "error";

/** Writes one structured log line with clinical content removed. */
export function log(level: LogLevel, fields: LogFields): void {
  logger[level](redact(fields));
}
