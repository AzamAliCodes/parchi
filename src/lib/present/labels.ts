// Wording decisions, kept out of components.
import type { ReconcileMeta } from "@/domain/api";
import { ERROR_COPY, errorMessage } from "@/domain/errors";
import { formatPaise } from "@/domain/money";
import type {
  DocumentStatus,
  ReconciledMedication,
  VerificationState,
} from "@/domain/types";

/** The short badge text for a verification state. */
export function verificationLabel(state: VerificationState, sources: number): string {
  if (state === "contradicted") return "Sources disagree";
  return `${sources} ${sources === 1 ? "source" : "sources"}`;
}

/** What a screen reader announces for a fact and its state. */
export function announcement(
  subject: string,
  state: VerificationState,
  sources: number,
): string {
  if (state === "contradicted") return `${subject}, sources disagree`;
  if (state === "corroborated") return `${subject}, corroborated by ${sources} sources`;
  return `${subject}, from 1 source`;
}

/** The price column: a matched price, or why there is none. */
export function priceStatus(
  medication: ReconciledMedication,
  meta: ReconcileMeta | null,
): string {
  const { priceMatch } = medication;
  if (meta && !meta.priceListLoaded) return "Price list not loaded";
  if (priceMatch.kind === "matched") {
    const { mrpPaise, unitSize } = priceMatch.entry;
    return `Government list: ${formatPaise(mrpPaise)} per ${unitSize}`;
  }
  if (medication.verification === "contradicted") return "Not priced: sources disagree";
  if (priceMatch.reason === "composition_unknown") {
    return "Not priced: composition not identified";
  }
  if (priceMatch.reason === "ambiguous") {
    return "Not priced: several listed products fit";
  }
  const elsewhere = meta?.listedAtOtherStrengths.includes(medication.key);
  return elsewhere
    ? "Not in the government generic list. Listed at other strengths."
    : "Not in the government generic list";
}

/** Frequencies and durations exactly as written, without repeats. */
export function instructionText(medication: ReconciledMedication): string {
  const written = medication.instructions.flatMap((i) => {
    const text = [i.frequencyAsWritten, i.durationAsWritten].filter(Boolean).join(", ");
    return text ? [text] : [];
  });
  return [...new Set(written)].join(" | ");
}

/** The status line shown on a document chip. */
export function phaseLabel(status: DocumentStatus, retryAfterSeconds?: number): string {
  switch (status.phase) {
    case "queued":
      return "Queued";
    case "extracting":
      return "Reading";
    case "extracted":
      return "Read";
    case "unreadable":
      return errorMessage("NO_CLINICAL_CONTENT");
    case "failed":
      return errorMessage(status.error, retryAfterSeconds);
  }
}

/** True if a failed document can be retried. */
export function canRetry(status: DocumentStatus): boolean {
  return status.phase === "failed" && ERROR_COPY[status.error].retryable;
}

/** A file size in KB or MB. */
export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
