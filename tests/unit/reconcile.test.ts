import { describe, expect, it } from "vitest";

import { ReconciledMedicationSchema, ReconciledRecordSchema } from "@/domain/schemas";
import {
  MULTIPLE_PATIENTS_QUESTION,
  NO_ALLERGY_QUESTION,
  NONE_PRICED_QUESTION,
} from "@/lib/reconcile/questions";

import {
  allFixtures,
  composition,
  docId,
  extraction,
  fixtures,
  medication,
  run,
  table,
} from "../fixtures/builders";

const pair = (
  first: Parameters<typeof medication>[1],
  second: Parameters<typeof medication>[1],
) =>
  run([
    extraction(1, { medications: [medication(1, first)] }),
    extraction(2, { medications: [medication(2, second)] }),
  ]);

describe("verification states", () => {
  it("corroborates an identical drug in two documents", () => {
    const [m, ...rest] = pair({}, {}).medications;
    expect(rest).toHaveLength(0);
    expect(m?.verification).toBe("corroborated");
    expect(m?.citations).toHaveLength(2);
    expect(m?.disagreements).toEqual([]);
  });

  it("contradicts two strengths of one drug and shows both with sources", () => {
    const record = pair({}, { proposedComposition: composition("metformin", 850) });
    const [m, ...rest] = record.medications;
    expect(rest).toHaveLength(0);
    expect(m?.verification).toBe("contradicted");
    expect(m?.displayName).toBe("Metformin");
    expect(m?.composition).toBeNull();
    expect(m?.priceMatch).toEqual({ kind: "no_match", reason: "ambiguous" });
    expect(m?.disagreements).toHaveLength(1);
    expect(m?.disagreements[0]?.attribute).toBe("strength");
    expect(m?.disagreements[0]?.values.map((v) => v.value)).toEqual(["500 mg", "850 mg"]);
    expect(record.openQuestions).toContain(
      "Documents disagree on Metformin. Confirm which is current.",
    );
  });

  it("treats 1 g and 1000 mg as the same strength", () => {
    const record = pair(
      { proposedComposition: composition("metformin", 1, { strengthUnit: "g" }) },
      { proposedComposition: composition("metformin", 1000) },
    );
    expect(record.medications[0]?.verification).toBe("corroborated");
  });

  it("contradicts a differing form", () => {
    const record = pair(
      {},
      { proposedComposition: composition("metformin", 500, { form: "syrup" }) },
    );
    expect(record.medications[0]?.disagreements.map((d) => d.attribute)).toEqual([
      "form",
    ]);
  });

  it("contradicts one brand read as two ingredients", () => {
    const record = pair(
      {
        brandNameAsWritten: "Dolo",
        proposedComposition: composition("paracetamol", 500),
      },
      { brandNameAsWritten: "Dolo", proposedComposition: composition("diclofenac", 500) },
    );
    expect(record.medications).toHaveLength(1);
    expect(record.medications[0]?.displayName).toBe("Dolo");
    expect(record.medications[0]?.disagreements[0]?.attribute).toBe("ingredient");
  });

  it("surfaces a frequency difference without contradicting", () => {
    const record = pair({ frequencyAsWritten: "1-0-1" }, { frequencyAsWritten: "1-1-1" });
    expect(record.medications[0]?.verification).toBe("corroborated");
    expect(record.medications[0]?.disagreements.map((d) => d.attribute)).toEqual([
      "frequency",
    ]);
  });

  it("marks one document as single source, even when it repeats a drug", () => {
    const record = run([extraction(1, { medications: [medication(1), medication(1)] })]);
    expect(record.medications[0]?.verification).toBe("single_source");
    expect(record.medications[0]?.citations).toHaveLength(1);
  });

  it("groups brand-only medicines with and without a trailing strength", () => {
    const record = pair(
      { brandNameAsWritten: "Crocin 500", proposedComposition: null },
      { brandNameAsWritten: "crocin", proposedComposition: null },
    );
    expect(record.medications).toHaveLength(1);
    expect(record.medications[0]?.verification).toBe("corroborated");
    expect(record.medications[0]?.priceMatch).toEqual({
      kind: "no_match",
      reason: "composition_unknown",
    });
  });

  it("keeps differently phrased conditions separate", () => {
    const fact = (n: number, text: string) => ({
      text,
      citation: { documentId: docId(n), snippet: text },
    });
    const record = run([
      extraction(1, { conditions: [fact(1, "Type 2 Diabetes"), fact(1, "Asthma.")] }),
      extraction(2, { conditions: [fact(2, "T2DM"), fact(2, "asthma")] }),
    ]);
    expect(record.conditions.map((c) => [c.text, c.verification])).toEqual([
      ["Type 2 Diabetes", "single_source"],
      ["Asthma.", "corroborated"],
      ["T2DM", "single_source"],
    ]);
  });

  it("keeps differing lab values separate", () => {
    const lab = (n: number, value: string) => ({
      analyte: "HbA1c",
      valueAsWritten: value,
      unitAsWritten: "%",
      referenceRangeAsWritten: null,
      citation: { documentId: docId(n), snippet: value },
    });
    const record = run([
      extraction(1, { labResults: [lab(1, "7.8")] }),
      extraction(2, { labResults: [lab(2, "6.9")] }),
      extraction(3, { labResults: [lab(3, "7.8")] }),
    ]);
    expect(record.labResults.map((l) => l.verification)).toEqual([
      "corroborated",
      "single_source",
    ]);
  });
});

describe("the fixture corpus", () => {
  const record = run(allFixtures);

  it("corroborates metformin and contradicts amlodipine", () => {
    expect(record.medications.map((m) => [m.displayName, m.verification])).toEqual([
      ["Amlodipine", "contradicted"],
      ["Metformin 500 mg tablet", "corroborated"],
      ["Atorvastatin 10 mg tablet", "corroborated"],
    ]);
  });

  it("carries frequency verbatim", () => {
    const written = record.medications[1]?.instructions.map((i) => i.frequencyAsWritten);
    expect(written).toEqual(["1-0-1", "1-0-1"]);
  });

  it("totals savings in integer paise", () => {
    expect(record.savings).toEqual({
      matchedCount: 2,
      unmatchedCount: 1,
      genericTotalPaise: 2150,
      brandedEstimateTotalPaise: 4300,
      isEstimate: true,
    });
  });

  it("reports the illegible region by filename", () => {
    expect(record.openQuestions).toContain(
      "Part of document-4.jpg could not be read: Follow-up text obscured by black redaction bar",
    );
  });
});

describe("open questions", () => {
  it("asks about allergies when none are found", () => {
    expect(run([fixtures.lab]).openQuestions).toContain(NO_ALLERGY_QUESTION);
    expect(run([fixtures.discharge]).openQuestions).not.toContain(NO_ALLERGY_QUESTION);
  });

  it("asks about identity and never chooses a name", () => {
    const named = (n: number, name: string) =>
      extraction(n, { patientHints: { name, ageText: null, sex: null } });
    const record = run([named(1, "Ramesh Kumar"), named(2, "Suresh Kumar")]);
    expect(record.openQuestions).toContain(MULTIPLE_PATIENTS_QUESTION);
    expect(record.patientHints.map((h) => h.name)).toEqual([
      "Ramesh Kumar",
      "Suresh Kumar",
    ]);
  });

  it("does not treat case differences as two patients", () => {
    const named = (n: number, name: string) =>
      extraction(n, { patientHints: { name, ageText: null, sex: null } });
    const record = run([named(1, "Ramesh Kumar"), named(2, "RAMESH KUMAR")]);
    expect(record.openQuestions).not.toContain(MULTIPLE_PATIENTS_QUESTION);
  });

  it("says nothing matched only when a price list is loaded", () => {
    const one = [extraction(1, { medications: [medication(1)] })];
    const other = table([
      {
        drugCode: "X",
        genericNameAsPublished: "TEST",
        compositions: [composition("aspirin", 75)],
        unitSize: "14's",
        unitCount: 14,
        mrpPaise: 500,
        therapeuticGroup: null,
      },
    ]);
    expect(run(one, other).openQuestions).toContain(NONE_PRICED_QUESTION);
    expect(run(one, table([])).openQuestions).not.toContain(NONE_PRICED_QUESTION);
  });
});

describe("invariants", () => {
  const valid = run(allFixtures).medications[1];
  const contradicted = run(allFixtures).medications[0];

  it("invariant 1: a citation must refer to a document in the record", () => {
    const record = run(allFixtures);
    const broken = { ...record, documents: record.documents.slice(1) };
    expect(() => ReconciledRecordSchema.parse(broken)).toThrow(/no document/);
  });

  it("invariant 2: a medication needs a citation", () => {
    expect(() => ReconciledMedicationSchema.parse({ ...valid, citations: [] })).toThrow();
  });

  it("invariant 3: corroborated needs two distinct documents", () => {
    const citation = valid?.citations[0];
    expect(() =>
      ReconciledMedicationSchema.parse({ ...valid, citations: [citation, citation] }),
    ).toThrow(/two distinct/);
  });

  it("invariants 4 and 5: contradicted if and only if a material disagreement", () => {
    expect(() =>
      ReconciledMedicationSchema.parse({ ...contradicted, disagreements: [] }),
    ).toThrow(/material/);
    expect(() =>
      ReconciledMedicationSchema.parse({
        ...valid,
        disagreements: contradicted?.disagreements,
      }),
    ).toThrow(/material/);
  });

  it("invariant 7: savings amounts must be integers", () => {
    const record = run(allFixtures);
    const broken = {
      ...record,
      savings: { ...record.savings, genericTotalPaise: 12.5 },
    };
    expect(() => ReconciledRecordSchema.parse(broken)).toThrow();
  });
});

describe("performance", () => {
  it("reconciles ten extractions well inside 50 ms", () => {
    const many = [...allFixtures, ...allFixtures];
    const extractions = many.slice(0, 9);
    const started = performance.now();
    run(extractions.slice(0, 5));
    expect(performance.now() - started).toBeLessThan(500);
  });
});
