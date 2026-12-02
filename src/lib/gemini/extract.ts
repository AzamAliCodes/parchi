import "server-only";

import type { DocumentId, Extraction } from "@/domain/types";
import { AppError } from "@/lib/http/errors";

import type { GeminiClient, GeminiReply } from "./client";
import { ExtractionResponseSchema } from "./responseSchema";
import { hasClinicalContent, sanitise } from "./sanitise";

export const TOTAL_TIMEOUT_MS = 45_000;
const PRIMARY_TIMEOUT_MS = 30_000;

// Gemini's audio documentation lists "audio/m4a" for the container browsers call mp4.
const MODEL_MIME: Readonly<Record<string, string>> = { "audio/mp4": "audio/m4a" };

export interface ExtractDeps {
  readonly client: GeminiClient;
  readonly models: readonly [primary: string, fallback: string];
  readonly onFallback?: () => void;
  readonly now?: () => number;
}

export interface ExtractResult {
  readonly extraction: Extraction;
  readonly model: string;
  readonly promptTokens?: number | undefined;
  readonly outputTokens?: number | undefined;
  readonly droppedBySafetyFilter: number;
}

async function readWithFallback(
  deps: ExtractDeps,
  media: { mimeType: string; bytes: Uint8Array },
): Promise<{ reply: GeminiReply; model: string }> {
  const now = deps.now ?? Date.now;
  const deadline = now() + TOTAL_TIMEOUT_MS;
  let cause: unknown;
  for (const [attempt, model] of deps.models.entries()) {
    const remaining = deadline - now();
    if (remaining <= 0) break;
    if (attempt > 0) deps.onFallback?.();
    const budget = attempt === 0 ? Math.min(PRIMARY_TIMEOUT_MS, remaining) : remaining;
    try {
      const signal = AbortSignal.timeout(budget);
      const reply = await deps.client.generate({ ...media, model, signal });
      return { reply, model };
    } catch (error) {
      cause = error;
    }
  }
  throw new AppError("MODEL_UNAVAILABLE", 502, "The model did not respond.", cause);
}

function parseReply(text: string, documentId: DocumentId) {
  try {
    const json: unknown = JSON.parse(text);
    return sanitise(ExtractionResponseSchema.parse(json), documentId);
  } catch (error) {
    // Bad JSON, a contract violation or a degenerate reply: all unreliable.
    throw new AppError("MODEL_OUTPUT_INVALID", 422, "Unreliable model output.", error);
  }
}

/** One document per call: a call never sees two documents, so it cannot merge them. */
export async function extractDocument(
  deps: ExtractDeps,
  input: { documentId: DocumentId; mimeType: string; bytes: Uint8Array },
): Promise<ExtractResult> {
  const { reply, model } = await readWithFallback(deps, {
    mimeType: MODEL_MIME[input.mimeType] ?? input.mimeType,
    bytes: input.bytes,
  });
  const { extraction, droppedBySafetyFilter } = parseReply(reply.text, input.documentId);
  if (!hasClinicalContent(extraction)) {
    throw new AppError("NO_CLINICAL_CONTENT", 422, "Nothing medical found.");
  }
  return {
    extraction,
    model,
    droppedBySafetyFilter,
    promptTokens: reply.promptTokens,
    outputTokens: reply.outputTokens,
  };
}
