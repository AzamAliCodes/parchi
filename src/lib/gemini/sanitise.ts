import "server-only";

import type { Citation, Composition, DocumentId, Extraction } from "@/domain/types";
import { canonicalIngredient } from "@/lib/reconcile/normalise";
import { scrubAdvisory } from "@/lib/safety/scrub";

import type { ExtractionResponse } from "./responseSchema";

export class DegenerateResponseError extends Error {}

const COMBINATION = /\+|&|,|\/|\band\b|\bwith\b/i;

/** A combination cannot be priced as one ingredient, so no composition is kept. */
export function normaliseComposition(c: Composition | null): Composition | null {
  if (!c || COMBINATION.test(c.ingredient)) return null;
  const ingredient = canonicalIngredient(c.ingredient);
  return ingredient.length < 2 ? null : { ...c, ingredient };
}

const present = (item: { citation: { snippet: string } }) =>
  item.citation.snippet.trim().length > 0;

function assertNotDegenerate(snippets: readonly string[]): void {
  if (snippets.length < 2) return;
  const counts = new Map<string, number>();
  for (const snippet of snippets) counts.set(snippet, (counts.get(snippet) ?? 0) + 1);
  const largest = Math.max(...counts.values());
  if (largest > 1 && largest / snippets.length > 0.6) {
    throw new DegenerateResponseError("Most snippets are identical.");
  }
}

export interface Sanitised {
  readonly extraction: Extraction;
  readonly droppedBySafetyFilter: number;
}

/** Hardening applied to every parsed model reply. */
export function sanitise(
  response: ExtractionResponse,
  documentId: DocumentId,
): Sanitised {
  const cite = (c: { snippet: string; locator: string | null }): Citation => ({
    documentId,
    snippet: c.snippet,
    ...(c.locator === null ? {} : { locator: c.locator }),
  });

  const medications = response.medications
    .filter(present)
    .map((m) => ({
      ...m,
      proposedComposition: normaliseComposition(m.proposedComposition),
      citation: cite(m.citation),
    }))
    .filter((m) => m.brandNameAsWritten !== null || m.proposedComposition !== null);
  const conditions = response.conditions
    .filter(present)
    .map((f) => ({ text: f.text, citation: cite(f.citation) }));
  const allergies = response.allergies
    .filter(present)
    .map((f) => ({ text: f.text, citation: cite(f.citation) }));
  const labResults = response.labResults
    .filter(present)
    .map((l) => ({ ...l, citation: cite(l.citation) }));

  assertNotDegenerate(
    [...medications, ...conditions, ...allergies, ...labResults].map(
      (item) => item.citation.snippet,
    ),
  );

  const { extraction, dropped } = scrubAdvisory({
    documentId,
    documentType: response.documentType,
    patientHints: response.patientHints,
    medications,
    conditions,
    allergies,
    labResults,
    documentDate: response.documentDate,
    legibilityNote: response.legibilityNote,
  });
  return { extraction, droppedBySafetyFilter: dropped };
}

/** True if the reading found anything clinical at all. */
export function hasClinicalContent(extraction: Extraction): boolean {
  return (
    extraction.medications.length +
      extraction.conditions.length +
      extraction.allergies.length +
      extraction.labResults.length >
    0
  );
}
