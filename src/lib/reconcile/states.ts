import type {
  Citation,
  Composition,
  Disagreement,
  ExtractedMedication,
  VerificationState,
} from "@/domain/types";

import { canonicalIngredient, toBaseStrength } from "./normalise";

interface Observed {
  readonly compare: string;
  readonly value: string;
  readonly citation: Citation;
}

const UNIT_LABEL: Record<Composition["strengthUnit"], string> = {
  mg: "mg",
  g: "g",
  mcg: "mcg",
  ml: "ml",
  iu: "IU",
  percent: "%",
};

/** A strength as a reader would write it, such as "5 mg". */
export function strengthLabel(c: Composition): string {
  return `${c.strengthValue} ${UNIT_LABEL[c.strengthUnit]}`;
}

function disagreementFor(
  attribute: Disagreement["attribute"],
  observed: readonly Observed[],
): Disagreement | null {
  if (new Set(observed.map((o) => o.compare)).size < 2) return null;
  const seen = new Set<string>();
  const values = observed
    .filter((o) => {
      const id = `${o.compare}\u0000${o.citation.documentId}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .map((o) => ({ value: o.value, citation: o.citation }));
  return { attribute, values };
}

function observe(
  members: readonly ExtractedMedication[],
  read: (c: Composition) => { compare: string; value: string },
): Observed[] {
  return members.flatMap((m) =>
    m.proposedComposition
      ? [{ ...read(m.proposedComposition), citation: m.citation }]
      : [],
  );
}

/** Every attribute on which the members of a group differ, with each value cited. */
export function findDisagreements(
  members: readonly ExtractedMedication[],
): Disagreement[] {
  // Frequencies are compared as opaque strings. Nothing reads one semantically.
  const frequencies = members.flatMap((m) =>
    m.frequencyAsWritten === null
      ? []
      : [
          {
            compare: m.frequencyAsWritten.trim(),
            value: m.frequencyAsWritten,
            citation: m.citation,
          },
        ],
  );
  return [
    disagreementFor(
      "ingredient",
      observe(members, (c) => ({
        compare: canonicalIngredient(c.ingredient),
        value: c.ingredient,
      })),
    ),
    disagreementFor(
      "strength",
      observe(members, (c) => {
        const base = toBaseStrength(c.strengthValue, c.strengthUnit);
        return { compare: `${base.value} ${base.unit}`, value: strengthLabel(c) };
      }),
    ),
    disagreementFor(
      "form",
      observe(members, (c) => ({ compare: c.form, value: c.form })),
    ),
    disagreementFor("frequency", frequencies),
  ].filter((d) => d !== null);
}

/** Corroborated across two or more documents, otherwise single source. */
export function settledState(
  citations: readonly Citation[],
): Exclude<VerificationState, "contradicted"> {
  // Citations spanning two or more distinct documents corroborate each other.
  if (new Set(citations.map((c) => c.documentId)).size >= 2) return "corroborated";
  // Otherwise the fact rests on a single source.
  return "single_source";
}

/** The verification state of a medicine group. */
export function assignState(
  disagreements: readonly Disagreement[],
  citations: readonly Citation[],
): VerificationState {
  // Disagreement on strength, unit, form or ingredient always wins. A differing
  // frequency is surfaced but never decides the state,
  // because one drug legitimately appears at different frequencies over time.
  if (disagreements.some((d) => d.attribute !== "frequency")) return "contradicted";
  return settledState(citations);
}

/** One citation per contributing document, in first-seen order. */
export function onePerDocument(citations: readonly Citation[]): Citation[] {
  const byDocument = new Map<string, Citation>();
  for (const citation of citations) {
    if (!byDocument.has(citation.documentId)) {
      byDocument.set(citation.documentId, citation);
    }
  }
  return [...byDocument.values()];
}
