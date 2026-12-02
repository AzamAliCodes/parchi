import type { Citation, Extraction, ExtractedFact } from "@/domain/types";

import { containsAdvisoryLanguage } from "./denylist";

export interface ScrubResult {
  readonly extraction: Extraction;
  readonly dropped: number;
}

/** Drops every free-text field carrying advisory language. Items whose mandatory field
 *  is dropped are removed whole: a fact without its source text cannot be shown. */
export function scrubAdvisory(extraction: Extraction): ScrubResult {
  let dropped = 0;
  const bad = (text: string | null | undefined): boolean => {
    const hit = typeof text === "string" && containsAdvisoryLanguage(text);
    if (hit) dropped += 1;
    return hit;
  };
  const optional = (text: string | null): string | null => (bad(text) ? null : text);
  const clean = (c: Citation): Citation => ({
    documentId: c.documentId,
    snippet: c.snippet,
    ...(c.locator === undefined || bad(c.locator) ? {} : { locator: c.locator }),
  });

  const medications = extraction.medications
    .filter((m) => !bad(m.citation.snippet))
    .map((m) => ({
      brandNameAsWritten: optional(m.brandNameAsWritten),
      proposedComposition:
        m.proposedComposition && bad(m.proposedComposition.ingredient)
          ? null
          : m.proposedComposition,
      frequencyAsWritten: optional(m.frequencyAsWritten),
      durationAsWritten: optional(m.durationAsWritten),
      citation: clean(m.citation),
    }))
    .filter((m) => m.brandNameAsWritten !== null || m.proposedComposition !== null);

  const facts = (items: readonly ExtractedFact[]) =>
    items
      .filter((f) => !bad(f.text) && !bad(f.citation.snippet))
      .map((f) => ({ text: f.text, citation: clean(f.citation) }));

  const labResults = extraction.labResults
    .filter((l) => !bad(l.analyte) && !bad(l.valueAsWritten) && !bad(l.citation.snippet))
    .map((l) => ({
      analyte: l.analyte,
      valueAsWritten: l.valueAsWritten,
      unitAsWritten: optional(l.unitAsWritten),
      referenceRangeAsWritten: optional(l.referenceRangeAsWritten),
      citation: clean(l.citation),
    }));

  const hints = extraction.patientHints;
  return {
    extraction: {
      documentId: extraction.documentId,
      documentType: extraction.documentType,
      patientHints: {
        name: optional(hints.name),
        ageText: optional(hints.ageText),
        sex: hints.sex,
      },
      medications,
      conditions: facts(extraction.conditions),
      allergies: facts(extraction.allergies),
      labResults,
      documentDate: extraction.documentDate,
      legibilityNote: optional(extraction.legibilityNote),
    },
    dropped,
  };
}
