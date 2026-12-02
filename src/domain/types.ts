// Domain model, specification section 4. Additions beyond the specification are marked
// "ADDED" and recorded in SPEC_DEVIATIONS.md.
import type { AppErrorCode } from "./errors";

/** A pointer back to where a fact came from. Mandatory on every fact. */
export interface Citation {
  readonly documentId: DocumentId;
  readonly snippet: string;
  readonly locator?: string | undefined;
}

/** Drug composition, normalised. The unit of comparison for price matching. */
export interface Composition {
  readonly ingredient: string;
  readonly strengthValue: number;
  readonly strengthUnit: StrengthUnit;
  readonly form: DosageForm;
}

export type StrengthUnit = "mg" | "g" | "mcg" | "ml" | "iu" | "percent";
export type DosageForm =
  "tablet" | "capsule" | "syrup" | "injection" | "cream" | "drops" | "inhaler" | "other";

export type DocumentId = string;

export type SourceKind = "image" | "pdf" | "audio";

export interface SourceDocument {
  readonly id: DocumentId;
  readonly kind: SourceKind;
  readonly filename: string;
  readonly byteSize: number;
  readonly mimeType: string;
  readonly previewUrl: string;
  status: DocumentStatus;
}

export type DocumentStatus =
  | { phase: "queued" }
  | { phase: "extracting" }
  | { phase: "extracted"; extraction: Extraction }
  | { phase: "failed"; error: AppErrorCode }
  | { phase: "unreadable" };

export interface Extraction {
  readonly documentId: DocumentId;
  readonly documentType: DocumentTypeGuess;
  readonly patientHints: PatientHints;
  readonly medications: readonly ExtractedMedication[];
  readonly conditions: readonly ExtractedFact[];
  readonly allergies: readonly ExtractedFact[];
  readonly labResults: readonly ExtractedLabResult[];
  readonly documentDate: string | null;
  readonly legibilityNote: string | null;
}

export type DocumentTypeGuess =
  | "prescription"
  | "lab_report"
  | "discharge_summary"
  | "medicine_photo"
  | "spoken_history"
  | "unknown";

/** Patient identity is a hint, never an assertion. Never used as a join key. */
export interface PatientHints {
  readonly name: string | null;
  readonly ageText: string | null;
  readonly sex: "male" | "female" | "other" | null;
}

export interface ExtractedMedication {
  readonly brandNameAsWritten: string | null;
  readonly proposedComposition: Composition | null;
  readonly frequencyAsWritten: string | null;
  readonly durationAsWritten: string | null;
  readonly citation: Citation;
}

export interface ExtractedFact {
  readonly text: string;
  readonly citation: Citation;
}

export interface ExtractedLabResult {
  readonly analyte: string;
  readonly valueAsWritten: string;
  readonly unitAsWritten: string | null;
  readonly referenceRangeAsWritten: string | null;
  readonly citation: Citation;
}

export type VerificationState = "corroborated" | "single_source" | "contradicted";

/** ADDED: carries frequency and duration verbatim to the output (invariant 8). */
export interface WrittenInstruction {
  readonly frequencyAsWritten: string | null;
  readonly durationAsWritten: string | null;
  readonly citation: Citation;
}

export interface ReconciledMedication {
  readonly key: string;
  readonly displayName: string;
  readonly composition: Composition | null;
  readonly verification: VerificationState;
  readonly citations: readonly Citation[];
  readonly disagreements: readonly Disagreement[];
  readonly instructions: readonly WrittenInstruction[];
  readonly priceMatch: PriceMatch;
}

export interface Disagreement {
  readonly attribute: "strength" | "form" | "frequency" | "ingredient";
  readonly values: readonly { value: string; citation: Citation }[];
}

/** ADDED: the specification names this type without defining it. */
export interface ReconciledFact {
  readonly key: string;
  readonly text: string;
  readonly verification: Exclude<VerificationState, "contradicted">;
  readonly citations: readonly Citation[];
}

/** ADDED: the specification names this type without defining it. */
export interface ReconciledLabResult {
  readonly key: string;
  readonly analyte: string;
  readonly valueAsWritten: string;
  readonly unitAsWritten: string | null;
  readonly referenceRangeAsWritten: string | null;
  readonly verification: Exclude<VerificationState, "contradicted">;
  readonly citations: readonly Citation[];
}

export interface PriceListEntry {
  readonly drugCode: string;
  readonly genericNameAsPublished: string;
  readonly compositions: readonly Composition[];
  readonly unitSize: string;
  readonly unitCount: number | null;
  readonly mrpPaise: number;
  readonly therapeuticGroup: string | null;
}

export interface PriceTable {
  readonly datasetVersion: string;
  readonly sourceAsOf: string;
  readonly entries: readonly PriceListEntry[];
}

export type PriceMatch =
  | { kind: "matched"; entry: PriceListEntry; estimatedBrandedPaise: number }
  | { kind: "no_match"; reason: "not_in_list" | "composition_unknown" | "ambiguous" };

export interface ReconciledRecord {
  readonly generatedAt: string;
  readonly documents: readonly SourceDocument[];
  readonly patientHints: readonly PatientHints[];
  readonly medications: readonly ReconciledMedication[];
  readonly conditions: readonly ReconciledFact[];
  readonly allergies: readonly ReconciledFact[];
  readonly labResults: readonly ReconciledLabResult[];
  readonly openQuestions: readonly string[];
  readonly savings: SavingsSummary;
}

export interface SavingsSummary {
  readonly matchedCount: number;
  readonly unmatchedCount: number;
  readonly genericTotalPaise: number;
  readonly brandedEstimateTotalPaise: number;
  readonly isEstimate: true;
}
