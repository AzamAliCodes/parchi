// Zod mirrors of src/domain/types.ts. These are the source of truth at every boundary.
import { z } from "zod";

import { APP_ERROR_CODES } from "./errors";
import type * as T from "./types";

export const ULID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{26}$/;

export const DocumentIdSchema = z.string().regex(ULID_PATTERN);
export const SourceKindSchema = z.enum(["image", "pdf", "audio"]);
export const StrengthUnitSchema = z.enum(["mg", "g", "mcg", "ml", "iu", "percent"]);
export const DosageFormSchema = z.enum([
  "tablet",
  "capsule",
  "syrup",
  "injection",
  "cream",
  "drops",
  "inhaler",
  "other",
]);
export const DocumentTypeSchema = z.enum([
  "prescription",
  "lab_report",
  "discharge_summary",
  "medicine_photo",
  "spoken_history",
  "unknown",
]);

export const CitationSchema: z.ZodType<T.Citation> = z.strictObject({
  documentId: DocumentIdSchema,
  snippet: z
    .string()
    .max(200)
    .refine((value) => value.trim().length > 0, "A citation needs a snippet."),
  locator: z.string().max(40).optional(),
});

export const CompositionSchema: z.ZodType<T.Composition> = z.strictObject({
  ingredient: z.string().min(2).max(120),
  strengthValue: z.number().positive(),
  strengthUnit: StrengthUnitSchema,
  form: DosageFormSchema,
});

export const PatientHintsSchema: z.ZodType<T.PatientHints> = z.strictObject({
  name: z.string().max(120).nullable(),
  ageText: z.string().max(40).nullable(),
  sex: z.enum(["male", "female", "other"]).nullable(),
});

const MedicationSchema = z.strictObject({
  brandNameAsWritten: z.string().max(160).nullable(),
  proposedComposition: CompositionSchema.nullable(),
  frequencyAsWritten: z.string().max(80).nullable(),
  durationAsWritten: z.string().max(80).nullable(),
  citation: CitationSchema,
});

const FactSchema = z.strictObject({
  text: z.string().min(2).max(200),
  citation: CitationSchema,
});

const LabResultSchema = z.strictObject({
  analyte: z.string().min(1).max(120),
  valueAsWritten: z.string().min(1).max(60),
  unitAsWritten: z.string().max(40).nullable(),
  referenceRangeAsWritten: z.string().max(60).nullable(),
  citation: CitationSchema,
});

export const ExtractionSchema: z.ZodType<T.Extraction> = z
  .strictObject({
    documentId: DocumentIdSchema,
    documentType: DocumentTypeSchema,
    patientHints: PatientHintsSchema,
    medications: z.array(MedicationSchema).max(40),
    conditions: z.array(FactSchema).max(30),
    allergies: z.array(FactSchema).max(20),
    labResults: z.array(LabResultSchema).max(60),
    documentDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
    legibilityNote: z.string().max(300).nullable(),
  })
  .refine(
    (extraction) =>
      [
        ...extraction.medications,
        ...extraction.conditions,
        ...extraction.allergies,
        ...extraction.labResults,
      ].every((item) => item.citation.documentId === extraction.documentId),
    "Every citation must point at the extraction's own document.",
  );

export const PriceListEntrySchema: z.ZodType<T.PriceListEntry> = z.strictObject({
  drugCode: z.string().min(1),
  genericNameAsPublished: z.string().min(1),
  compositions: z.array(CompositionSchema).min(1),
  unitSize: z.string(),
  unitCount: z.number().int().positive().nullable(),
  mrpPaise: z.number().int().positive(),
  therapeuticGroup: z.string().nullable(),
});

export const PriceTableSchema: z.ZodType<T.PriceTable> = z.strictObject({
  datasetVersion: z.string().min(1),
  sourceAsOf: z.string(),
  entries: z.array(PriceListEntrySchema),
});

export const PriceMatchSchema: z.ZodType<T.PriceMatch> = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("matched"),
    entry: PriceListEntrySchema,
    estimatedBrandedPaise: z.number().int().positive(),
  }),
  z.strictObject({
    kind: z.literal("no_match"),
    reason: z.enum(["not_in_list", "composition_unknown", "ambiguous"]),
  }),
]);

const DisagreementSchema = z.strictObject({
  attribute: z.enum(["strength", "form", "frequency", "ingredient"]),
  values: z.array(z.strictObject({ value: z.string(), citation: CitationSchema })).min(2),
});

const InstructionSchema = z.strictObject({
  frequencyAsWritten: z.string().nullable(),
  durationAsWritten: z.string().nullable(),
  citation: CitationSchema,
});

function distinctDocuments(citations: readonly T.Citation[]): number {
  return new Set(citations.map((citation) => citation.documentId)).size;
}

export const ReconciledMedicationSchema: z.ZodType<T.ReconciledMedication> = z
  .strictObject({
    key: z.string().min(1),
    displayName: z.string().min(1),
    composition: CompositionSchema.nullable(),
    verification: z.enum(["corroborated", "single_source", "contradicted"]),
    citations: z.array(CitationSchema).min(1, "A fact needs at least one citation."),
    disagreements: z.array(DisagreementSchema),
    instructions: z.array(InstructionSchema),
    priceMatch: PriceMatchSchema,
  })
  .superRefine((medication, context) => {
    if (
      medication.verification === "corroborated" &&
      distinctDocuments(medication.citations) < 2
    ) {
      context.addIssue({
        code: "custom",
        message: "Corroborated requires two distinct documents.",
      });
    }
    // Invariants 4 and 5, narrowed to material attributes: a frequency difference is
    // surfaced without changing the state (section 11). See SPEC_DEVIATIONS.md.
    const material = medication.disagreements.some((d) => d.attribute !== "frequency");
    if (material !== (medication.verification === "contradicted")) {
      context.addIssue({
        code: "custom",
        message: "Contradicted if and only if a material attribute disagrees.",
      });
    }
  });

const SettledVerificationSchema = z.enum(["corroborated", "single_source"]);
const SettledCitationsSchema = z.array(CitationSchema).min(1);

function corroborationHolds(fact: {
  verification: string;
  citations: readonly T.Citation[];
}): boolean {
  return fact.verification !== "corroborated" || distinctDocuments(fact.citations) >= 2;
}

export const ReconciledFactSchema: z.ZodType<T.ReconciledFact> = z
  .strictObject({
    key: z.string().min(1),
    text: z.string().min(1),
    verification: SettledVerificationSchema,
    citations: SettledCitationsSchema,
  })
  .refine(corroborationHolds, "Corroborated requires two distinct documents.");

export const ReconciledLabResultSchema: z.ZodType<T.ReconciledLabResult> = z
  .strictObject({
    key: z.string().min(1),
    analyte: z.string().min(1),
    valueAsWritten: z.string().min(1),
    unitAsWritten: z.string().nullable(),
    referenceRangeAsWritten: z.string().nullable(),
    verification: SettledVerificationSchema,
    citations: SettledCitationsSchema,
  })
  .refine(corroborationHolds, "Corroborated requires two distinct documents.");

export const DocumentStatusSchema: z.ZodType<T.DocumentStatus> = z.discriminatedUnion(
  "phase",
  [
    z.strictObject({ phase: z.literal("queued") }),
    z.strictObject({ phase: z.literal("extracting") }),
    z.strictObject({ phase: z.literal("extracted"), extraction: ExtractionSchema }),
    z.strictObject({ phase: z.literal("failed"), error: z.enum(APP_ERROR_CODES) }),
    z.strictObject({ phase: z.literal("unreadable") }),
  ],
);

export const SourceDocumentSchema: z.ZodType<T.SourceDocument> = z.strictObject({
  id: DocumentIdSchema,
  kind: SourceKindSchema,
  filename: z.string().min(1).max(255),
  byteSize: z.number().int().nonnegative(),
  mimeType: z.string().min(1).max(100),
  previewUrl: z.string(),
  status: DocumentStatusSchema,
});

export const ReconciledRecordSchema: z.ZodType<T.ReconciledRecord> = z
  .strictObject({
    generatedAt: z.string(),
    documents: z.array(SourceDocumentSchema),
    patientHints: z.array(PatientHintsSchema),
    medications: z.array(ReconciledMedicationSchema),
    conditions: z.array(ReconciledFactSchema),
    allergies: z.array(ReconciledFactSchema),
    labResults: z.array(ReconciledLabResultSchema),
    openQuestions: z.array(z.string()),
    savings: z.strictObject({
      matchedCount: z.number().int().nonnegative(),
      unmatchedCount: z.number().int().nonnegative(),
      genericTotalPaise: z.number().int().nonnegative(),
      brandedEstimateTotalPaise: z.number().int().nonnegative(),
      isEstimate: z.literal(true),
    }),
  })
  .superRefine((record, context) => {
    // Invariant 1: every citation resolves to a document in the record.
    const known = new Set(record.documents.map((document) => document.id));
    const citations = [
      ...record.medications,
      ...record.conditions,
      ...record.allergies,
      ...record.labResults,
    ].flatMap((fact) => fact.citations);
    if (citations.some((citation) => !known.has(citation.documentId))) {
      context.addIssue({ code: "custom", message: "Citation refers to no document." });
    }
  });
