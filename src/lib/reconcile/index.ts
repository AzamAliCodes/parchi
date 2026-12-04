// The verification engine. Pure, synchronous and total: no model, I/O, randomness or
// clock. The only time value is passed in.
import { ReconciledRecordSchema } from "@/domain/schemas";
import type {
  Composition,
  ExtractedFact,
  ExtractedLabResult,
  ExtractedMedication,
  Extraction,
  PriceMatch,
  PriceTable,
  ReconciledFact,
  ReconciledLabResult,
  ReconciledMedication,
  ReconciledRecord,
  SavingsSummary,
  SourceDocument,
} from "@/domain/types";

import { type Group, groupBy, groupMedications } from "./group";
import { canonicalIngredient, canonicalText, medicationKey } from "./normalise";
import { openQuestions } from "./questions";
import {
  assignState,
  findDisagreements,
  onePerDocument,
  settledState,
  strengthLabel,
} from "./states";

export type PriceMatcher = (c: Composition | null) => PriceMatch;

export interface ReconcileInput {
  readonly extractions: readonly Extraction[];
  readonly documents: readonly SourceDocument[];
  readonly generatedAt: string;
  readonly priceTable: PriceTable;
  readonly matchPrice: PriceMatcher;
}

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function displayName(members: Group<ExtractedMedication>, contradicted: boolean): string {
  const [first] = members;
  const composition = first.proposedComposition;
  if (!composition) return first.brandNameAsWritten ?? "Unnamed medicine";
  const ingredients = new Set(
    members.flatMap((m) =>
      m.proposedComposition
        ? [canonicalIngredient(m.proposedComposition.ingredient)]
        : [],
    ),
  );
  if (ingredients.size > 1) {
    return first.brandNameAsWritten ?? capitalise(composition.ingredient);
  }
  const name = capitalise(composition.ingredient);
  // A contradicted medicine names no strength or form: that would express a preference.
  if (contradicted) return name;
  return `${name} ${strengthLabel(composition)} ${composition.form}`;
}

function reconcileMedication(
  members: Group<ExtractedMedication>,
  matchPrice: PriceMatcher,
): ReconciledMedication {
  const citations = onePerDocument(members.map((m) => m.citation));
  const disagreements = findDisagreements(members);
  const verification = assignState(disagreements, citations);
  const contradicted = verification === "contradicted";
  const composition = contradicted ? null : members[0].proposedComposition;
  const baseKey = medicationKey(members[0]);
  return {
    key: contradicted ? `${baseKey}|contradicted` : baseKey,
    displayName: displayName(members, contradicted),
    composition,
    verification,
    citations,
    disagreements,
    instructions: members.map((m) => ({
      frequencyAsWritten: m.frequencyAsWritten,
      durationAsWritten: m.durationAsWritten,
      citation: m.citation,
    })),
    priceMatch: contradicted
      ? { kind: "no_match", reason: "ambiguous" }
      : matchPrice(composition),
  };
}

function reconcileFacts(items: readonly ExtractedFact[]): ReconciledFact[] {
  const groups = groupBy(items, (f) => canonicalText(f.text) || f.text);
  return [...groups.entries()].map(([key, members]) => {
    const citations = onePerDocument(members.map((m) => m.citation));
    return {
      key,
      text: members[0].text,
      verification: settledState(citations),
      citations,
    };
  });
}

// Different values over time are legitimate, so only identical results group.
function labKey(l: ExtractedLabResult): string {
  return [
    canonicalText(l.analyte),
    l.valueAsWritten.trim(),
    (l.unitAsWritten ?? "").trim().toLowerCase(),
  ].join("|");
}

function reconcileLabs(items: readonly ExtractedLabResult[]): ReconciledLabResult[] {
  return [...groupBy(items, labKey).entries()].map(([key, members]) => {
    const citations = onePerDocument(members.map((m) => m.citation));
    const [first] = members;
    return {
      key,
      analyte: first.analyte,
      valueAsWritten: first.valueAsWritten,
      unitAsWritten: first.unitAsWritten,
      referenceRangeAsWritten: first.referenceRangeAsWritten,
      verification: settledState(citations),
      citations,
    };
  });
}

/** Totals over the medicines that matched the price list, in integer paise. */
export function summariseSavings(
  medications: readonly ReconciledMedication[],
): SavingsSummary {
  const matches = medications.flatMap((m) =>
    m.priceMatch.kind === "matched" ? [m.priceMatch] : [],
  );
  return {
    matchedCount: matches.length,
    unmatchedCount: medications.length - matches.length,
    genericTotalPaise: matches.reduce((sum, m) => sum + m.entry.mrpPaise, 0),
    brandedEstimateTotalPaise: matches.reduce(
      (sum, m) => sum + m.estimatedBrandedPaise,
      0,
    ),
    isEstimate: true,
  };
}

const STATE_ORDER = { contradicted: 0, corroborated: 1, single_source: 2 } as const;

/**
 * Builds the record from per-document extractions. The result is validated once, as a
 * whole, against the record schema, which enforces every invariant: a citation on every
 * fact, two documents for "corroborated", a disagreement for "contradicted".
 */
export function reconcile(input: ReconcileInput): ReconciledRecord {
  const { extractions, documents } = input;
  const medications = groupMedications(extractions.flatMap((e) => e.medications))
    .map((members) => reconcileMedication(members, input.matchPrice))
    .sort((a, b) => STATE_ORDER[a.verification] - STATE_ORDER[b.verification]);

  return ReconciledRecordSchema.parse({
    generatedAt: input.generatedAt,
    documents,
    patientHints: extractions.map((e) => e.patientHints),
    medications,
    conditions: reconcileFacts(extractions.flatMap((e) => e.conditions)),
    allergies: reconcileFacts(extractions.flatMap((e) => e.allergies)),
    labResults: reconcileLabs(extractions.flatMap((e) => e.labResults)),
    openQuestions: openQuestions({
      extractions,
      documents,
      medications,
      priceListLoaded: input.priceTable.entries.length > 0,
    }),
    savings: summariseSavings(medications),
  });
}
