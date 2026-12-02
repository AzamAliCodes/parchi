// Request and response shapes, specification section 9. Safe to import on the client.
import { z } from "zod";

import { APP_ERROR_CODES } from "./errors";
import {
  DocumentIdSchema,
  ExtractionSchema,
  ReconciledRecordSchema,
  SourceKindSchema,
} from "./schemas";

export const ExtractSuccessSchema = z.object({
  ok: z.literal(true),
  extraction: ExtractionSchema,
  meta: z.object({
    model: z.string(),
    latencyMs: z.number(),
    truncatedPages: z.number(),
  }),
});

export const ErrorResponseSchema = z.object({
  ok: z.literal(false),
  code: z.enum(APP_ERROR_CODES),
  message: z.string(),
  // Present only with FHIR_BUILD_INVALID, so a usable record survives a broken export.
  record: ReconciledRecordSchema.optional(),
});

export const DocumentMetaSchema = z.strictObject({
  id: DocumentIdSchema,
  kind: SourceKindSchema,
  filename: z.string().min(1).max(255),
  byteSize: z.number().int().nonnegative(),
  mimeType: z.string().min(1).max(100),
  // ADDED: which model read this document, so Provenance names it accurately.
  model: z
    .string()
    .regex(/^[a-z0-9.-]{1,60}$/)
    .optional(),
});

export const ReconcileRequestSchema = z.strictObject({
  extractions: z.array(ExtractionSchema).min(1).max(10),
  documents: z.array(DocumentMetaSchema).min(1).max(10),
});

export const ReconcileMetaSchema = z.object({
  datasetVersion: z.string(),
  sourceAsOf: z.string(),
  priceListLoaded: z.boolean(),
  listedAtOtherStrengths: z.array(z.string()),
  reconcileMs: z.number(),
});

export const ReconcileSuccessSchema = z.object({
  ok: z.literal(true),
  record: ReconciledRecordSchema,
  fhirBundle: z.record(z.string(), z.unknown()),
  meta: ReconcileMetaSchema,
});

export type DocumentMeta = z.infer<typeof DocumentMetaSchema>;
export type ReconcileRequest = z.infer<typeof ReconcileRequestSchema>;
export type ReconcileMeta = z.infer<typeof ReconcileMetaSchema>;
