import type { Citation, SourceDocument } from "@/domain/types";

/** Documents by id, with their 1-based print reference numbers. Built once per record so
 *  that rows look documents up in constant time instead of scanning the list. */
export interface DocumentIndex {
  readonly byId: ReadonlyMap<string, SourceDocument>;
  readonly numberOf: ReadonlyMap<string, number>;
}

/** Builds the lookup once per record. */
export function indexDocuments(documents: readonly SourceDocument[]): DocumentIndex {
  return {
    byId: new Map(documents.map((d) => [d.id, d])),
    numberOf: new Map(documents.map((d, i) => [d.id, i + 1])),
  };
}

/** Print reference numbers for the cited documents, ascending and without repeats. */
export function sourceNumbers(
  citations: readonly Citation[],
  index: DocumentIndex,
): number[] {
  const numbers = new Set<number>();
  for (const citation of citations) {
    const number = index.numberOf.get(citation.documentId);
    if (number !== undefined) numbers.add(number);
  }
  return [...numbers].sort((a, b) => a - b);
}
