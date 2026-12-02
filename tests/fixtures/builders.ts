// Test data. The price table here is synthetic: its prices are invented for tests and
// are never shipped.
import discharge from "./extractions/discharge-summary.json";
import history from "./extractions/history.json";
import lab from "./extractions/lab-report.json";
import first from "./extractions/prescription-1.json";
import second from "./extractions/prescription-2.json";

import { ExtractionSchema } from "@/domain/schemas";
import type {
  Composition,
  ExtractedMedication,
  Extraction,
  PriceListEntry,
  PriceTable,
  SourceDocument,
} from "@/domain/types";
import { matchPrice } from "@/lib/pricing/match";
import { reconcile } from "@/lib/reconcile";

export const NOW = "2026-12-05T10:00:00.000Z";

export const docId = (n: number) => `01JE000000000000000000000${n}`;

export const fixtures = {
  prescription1: ExtractionSchema.parse(first),
  prescription2: ExtractionSchema.parse(second),
  lab: ExtractionSchema.parse(lab),
  discharge: ExtractionSchema.parse(discharge),
  history: ExtractionSchema.parse(history),
};
export const allFixtures = Object.values(fixtures);

export function composition(
  ingredient: string,
  strengthValue: number,
  over: Partial<Composition> = {},
): Composition {
  return { ingredient, strengthValue, strengthUnit: "mg", form: "tablet", ...over };
}

export function medication(
  n: number,
  over: Partial<Omit<ExtractedMedication, "citation">> = {},
): ExtractedMedication {
  return {
    brandNameAsWritten: "Glycomet",
    proposedComposition: composition("metformin", 500),
    frequencyAsWritten: null,
    durationAsWritten: null,
    citation: { documentId: docId(n), snippet: `snippet ${n}` },
    ...over,
  };
}

export function extraction(n: number, over: Partial<Extraction> = {}): Extraction {
  return {
    documentId: docId(n),
    documentType: "prescription",
    patientHints: { name: null, ageText: null, sex: null },
    medications: [],
    conditions: [],
    allergies: [],
    labResults: [],
    documentDate: null,
    legibilityNote: null,
    ...over,
  };
}

export function sourceDocument(n: number): SourceDocument {
  return {
    id: docId(n),
    kind: "image",
    filename: `document-${n}.jpg`,
    byteSize: 20_480,
    mimeType: "image/jpeg",
    previewUrl: "",
    status: { phase: "queued" },
  };
}

export function entry(
  drugCode: string,
  compositions: Composition[],
  over: Partial<PriceListEntry> = {},
): PriceListEntry {
  return {
    drugCode,
    genericNameAsPublished: `TEST ${drugCode}`,
    compositions,
    unitSize: "10's",
    unitCount: 10,
    mrpPaise: 1250,
    therapeuticGroup: null,
    ...over,
  };
}

export function table(entries: PriceListEntry[]): PriceTable {
  return { datasetVersion: "test", sourceAsOf: "2026-01-01", entries };
}

export const testTable = table([
  entry("T1", [composition("metformin hydrochloride", 500)]),
  entry("T2", [composition("amlodipine", 5)], { mrpPaise: 700 }),
  entry("T3", [composition("atorvastatin", 10)], { mrpPaise: 900 }),
]);

export function run(extractions: Extraction[], prices: PriceTable = testTable) {
  const documents = extractions.map((e) => ({
    ...sourceDocument(Number(e.documentId.slice(-1))),
  }));
  return reconcile({
    extractions,
    documents,
    generatedAt: NOW,
    priceTable: prices,
    matchPrice: (c) => matchPrice(c, prices),
  });
}
