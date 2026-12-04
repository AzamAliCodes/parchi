import { describe, expect, it } from "vitest";

import { groupMedications } from "@/lib/reconcile/group";
import { medicationKey } from "@/lib/reconcile/normalise";
import { openQuestions } from "@/lib/reconcile/questions";
import { findDisagreements } from "@/lib/reconcile/states";

import { composition, docId, extraction, medication, run } from "../fixtures/builders";

describe("reconciliation edges", () => {
  it("keys a medicine with neither brand nor composition", () => {
    const empty = medication(1, { brandNameAsWritten: null, proposedComposition: null });
    expect(medicationKey(empty)).toBe("brand:");
    expect(
      run([extraction(1, { medications: [empty] })]).medications[0]?.displayName,
    ).toBe("Unnamed medicine");
  });

  it("names a merged ingredient conflict even without a brand on the first member", () => {
    const record = run([
      extraction(1, {
        medications: [
          medication(1, { brandNameAsWritten: null }),
          medication(1, { brandNameAsWritten: "Mixo" }),
          medication(1, {
            brandNameAsWritten: "Mixo",
            proposedComposition: composition("aspirin", 500),
          }),
        ],
      }),
    ]);
    expect(record.medications[0]?.displayName).toBe("Metformin");
    expect(record.medications[0]?.verification).toBe("contradicted");
  });

  it("does not merge a group with itself", () => {
    const groups = groupMedications([medication(1), medication(2), medication(3)]);
    expect(groups).toHaveLength(1);
  });

  it("lists each document's value once", () => {
    const disagreements = findDisagreements([
      medication(1),
      medication(1),
      medication(2, { proposedComposition: composition("metformin", 850) }),
    ]);
    expect(disagreements[0]?.values).toHaveLength(2);
  });

  it("still asks about a note whose document is unknown", () => {
    const questions = openQuestions({
      extractions: [extraction(1, { legibilityNote: "smudged" })],
      documents: [],
      medications: [],
      priceListLoaded: true,
    });
    expect(questions).toContain("Part of a document could not be read: smudged");
  });
});

describe("grouping edges", () => {
  it("keeps facts made only of punctuation apart by their text", () => {
    const fact = (n: number, text: string) => ({
      text,
      citation: { documentId: docId(n), snippet: text },
    });
    const record = run([extraction(1, { conditions: [fact(1, "—"), fact(1, "?")] })]);
    expect(record.conditions.map((c) => c.text)).toEqual(["—", "?"]);
  });
});
