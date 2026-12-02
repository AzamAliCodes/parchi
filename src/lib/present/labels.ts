// Wording decisions, kept out of components.
import type { ReconcileMeta } from "@/domain/api";
import { ERROR_COPY, errorMessage } from "@/domain/errors";
import { formatPaise } from "@/domain/money";
import type {
  Citation,
  DocumentStatus,
  ReconciledMedication,
  SourceDocument,
  VerificationState,
} from "@/domain/types";

export function verificationLabel(state: VerificationState, sources: number): string {
  if (state === "contradicted") return "Sources disagree";
  return `${sources} ${sources === 1 ? "source" : "sources"}`;
}

export function announcement(
  subject: string,
  state: VerificationState,
  sources: number,
): string {
  if (state === "contradicted") return `${subject}, sources disagree`;
  if (state === "corroborated") return `${subject}, corroborated by ${sources} sources`;
  return `${subject}, from 1 source`;
}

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

export function instructionText(medication: ReconciledMedication): string {
  const written = medication.instructions.flatMap((i) => {
    const text = [i.frequencyAsWritten, i.durationAsWritten].filter(Boolean).join(", ");
    return text ? [text] : [];
  });
  return [...new Set(written)].join(" | ");
}

/** Reference numbers for print, in document order. */
export function sourceNumbers(
  citations: readonly Citation[],
  documents: readonly SourceDocument[],
): number[] {
  const numbers = citations.map(
    (c) => documents.findIndex((d) => d.id === c.documentId) + 1,
  );
  return [...new Set(numbers.filter((n) => n > 0))].sort((a, b) => a - b);
}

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

export function canRetry(status: DocumentStatus): boolean {
  return status.phase === "failed" && ERROR_COPY[status.error].retryable;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
