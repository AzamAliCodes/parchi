import { describe, expect, it } from "vitest";

import { log, redact } from "@/lib/log";
import { ADVISORY_TERMS, containsAdvisoryLanguage } from "@/lib/safety/denylist";
import { scrubAdvisory } from "@/lib/safety/scrub";

import { docId, extraction, medication, run } from "../fixtures/builders";

describe("denylist", () => {
  const terms = [...ADVISORY_TERMS, "consult your", "please consult"];

  it.each(terms)("catches %s alone and in a sentence", (term) => {
    expect(containsAdvisoryLanguage(term)).toBe(true);
    expect(containsAdvisoryLanguage(`Note: ${term.toUpperCase()}  today.`)).toBe(true);
  });

  it("leaves ordinary transcription alone", () => {
    expect(containsAdvisoryLanguage("Tab Glycomet 500 1-0-1 x 30 days")).toBe(false);
    expect(containsAdvisoryLanguage("Consultant physician")).toBe(false);
  });
});

describe("adversarial model output", () => {
  const cite = (snippet: string) => ({ documentId: docId(1), snippet });
  const hostile = extraction(1, {
    patientHints: { name: "You should take rest", ageText: "safe to", sex: null },
    medications: [
      medication(1, {
        brandNameAsWritten: "Switch to Brandex",
        proposedComposition: null,
      }),
      medication(1, {
        frequencyAsWritten: "recommended dose twice",
        durationAsWritten: "instead of the old one",
      }),
      medication(1, {
        proposedComposition: {
          ingredient: "can be replaced",
          strengthValue: 1,
          strengthUnit: "mg",
          form: "tablet",
        },
      }),
    ],
    conditions: [
      { text: "The diagnosis is gout", citation: cite("gout") },
      { text: "Gout", citation: { ...cite("Gout"), locator: "please consult" } },
    ],
    allergies: [{ text: "Sulfa", citation: cite("you have a sulfa allergy") }],
    labResults: [
      {
        analyte: "Urea",
        valueAsWritten: "40",
        unitAsWritten: "treatment for",
        referenceRangeAsWritten: "consult a doctor",
        citation: cite("Urea 40"),
      },
    ],
    legibilityNote: "You have to consult the doctor",
  });

  it("leaves no denylist term anywhere in the record", () => {
    const { extraction: clean, dropped } = scrubAdvisory(hostile);
    expect(dropped).toBeGreaterThan(8);
    const text = JSON.stringify(run([clean]));
    expect(containsAdvisoryLanguage(text)).toBe(false);
  });

  it("keeps the usable remainder", () => {
    const { extraction: clean } = scrubAdvisory(hostile);
    expect(clean.conditions.map((c) => c.text)).toEqual(["Gout"]);
    expect(clean.labResults).toHaveLength(1);
    expect(clean.medications).toHaveLength(2);
  });
});

describe("log redaction", () => {
  it("strips clinical keys at any depth", () => {
    expect(
      redact({
        requestId: "r",
        snippet: "a",
        nested: [{ filename: "b", name: "c", text: "d", extraction: {}, latencyMs: 1 }],
      }),
    ).toEqual({ requestId: "r", nested: [{ latencyMs: 1 }] });
  });

  it("accepts a well-formed line", () => {
    expect(() => {
      log("info", { requestId: "r", route: "extract", event: "test" });
    }).not.toThrow();
  });
});
