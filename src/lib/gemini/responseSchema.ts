import "server-only";

import { z } from "zod";

import {
  DocumentTypeSchema,
  DosageFormSchema,
  StrengthUnitSchema,
} from "@/domain/schemas";

// Declared once; converted to the JSON schema Gemini is given (section 10).
const CitationSchema = z.strictObject({
  snippet: z.string().min(1).max(200).describe("Verbatim text, at most 200 characters."),
  locator: z.string().max(40).nullable(),
});

const CompositionSchema = z.strictObject({
  ingredient: z.string().min(2).max(120),
  strengthValue: z.number().positive(),
  strengthUnit: StrengthUnitSchema,
  form: DosageFormSchema,
});

const FactSchema = z.strictObject({
  text: z.string().min(2).max(200),
  citation: CitationSchema,
});

export const ExtractionResponseSchema = z.strictObject({
  documentType: DocumentTypeSchema,
  patientHints: z.strictObject({
    name: z.string().max(120).nullable(),
    ageText: z.string().max(40).nullable(),
    sex: z.enum(["male", "female", "other"]).nullable(),
  }),
  medications: z
    .array(
      z.strictObject({
        brandNameAsWritten: z.string().max(160).nullable(),
        proposedComposition: CompositionSchema.nullable().describe(
          "Null unless confident. Null if the product has more than one active ingredient.",
        ),
        frequencyAsWritten: z.string().max(80).nullable(),
        durationAsWritten: z.string().max(80).nullable(),
        citation: CitationSchema,
      }),
    )
    .max(40),
  conditions: z
    .array(FactSchema)
    .max(30)
    .describe("Named diseases or disorders. A status word such as stable is not one."),
  allergies: z.array(FactSchema).max(20),
  labResults: z
    .array(
      z.strictObject({
        analyte: z.string().min(1).max(120),
        valueAsWritten: z.string().min(1).max(60),
        unitAsWritten: z.string().max(40).nullable(),
        referenceRangeAsWritten: z.string().max(60).nullable(),
        citation: CitationSchema,
      }),
    )
    .max(60),
  documentDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .describe(
      "ISO date YYYY-MM-DD, or null. Numeric dates on Indian documents are day/month/year.",
    ),
  legibilityNote: z
    .string()
    .max(300)
    .nullable()
    .describe(
      "Name any line or word that is smudged, stained, folded, cut off or otherwise " +
        "unreadable. Null only if every part of the document was fully readable.",
    ),
});

export type ExtractionResponse = z.infer<typeof ExtractionResponseSchema>;

// Constraints Gemini's schema subset does not accept, or that inflate its state space.
// Zod still enforces every one of them on the reply.
const UNSUPPORTED = new Set([
  "$schema",
  "minLength",
  "maxLength",
  "pattern",
  "exclusiveMinimum",
  "maxItems",
]);

function prune(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(prune);
  if (typeof node !== "object" || node === null) return node;
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => !UNSUPPORTED.has(key))
      .map(([key, value]) => [key, prune(value)]),
  );
}

export const responseJsonSchema: unknown = prune(
  z.toJSONSchema(ExtractionResponseSchema),
);
