import { describe, expect, it } from "vitest";

import { buildFhirBundle } from "@/lib/fhir/build";
import { FhirBundleSchema, type FhirResource } from "@/lib/fhir/schema";

import { allFixtures, extraction, medication, run } from "../fixtures/builders";

const options = { modelFor: () => "gemini-3.8-flash" };
const record = run(allFixtures);
const bundle = buildFhirBundle(record, options);
const of = <T extends FhirResource["resourceType"]>(type: T) =>
  bundle.entry
    .map((e) => e.resource)
    .filter(
      (r): r is Extract<FhirResource, { resourceType: T }> => r.resourceType === type,
    );

describe("FHIR bundle", () => {
  it("is a preliminary document that validates against the subset schema", () => {
    expect(() => FhirBundleSchema.parse(bundle)).not.toThrow();
    expect(bundle.type).toBe("document");
    expect(bundle.entry[0]?.resource.resourceType).toBe("Composition");
    expect(of("Composition")[0]?.status).toBe("preliminary");
  });

  it("is deterministic", () => {
    expect(buildFhirBundle(record, options)).toEqual(bundle);
  });

  it("gives every clinical resource a Provenance naming the model", () => {
    const targets = new Set(
      of("Provenance").flatMap((p) => p.target.map((t) => t.reference)),
    );
    const clinical = bundle.entry.filter((e) =>
      [
        "MedicationStatement",
        "AllergyIntolerance",
        "Condition",
        "Observation",
        "Flag",
      ].includes(e.resource.resourceType),
    );
    expect(clinical.length).toBe(3 + 1 + 2 + 3 + 1);
    expect(clinical.every((e) => targets.has(e.fullUrl))).toBe(true);
    expect(of("Provenance")[0]?.agent[0]?.who.display).toContain("gemini-3.8-flash");
  });

  it("never embeds document bytes", () => {
    for (const reference of of("DocumentReference")) {
      expect(Object.keys(reference.content[0]?.attachment ?? {})).toEqual([
        "contentType",
      ]);
    }
    expect(JSON.stringify(bundle)).not.toContain('"data"');
  });

  it("asserts nothing as clinically confirmed", () => {
    const states = [...of("AllergyIntolerance"), ...of("Condition")].map(
      (r) => r.verificationStatus.coding[0].code,
    );
    expect(new Set<string>(states)).toEqual(new Set(["unconfirmed"]));
    expect(JSON.stringify(bundle)).not.toContain('"confirmed"');
  });

  it("flags a contradicted medicine with both values", () => {
    const [flag] = of("Flag");
    expect(flag?.code.text).toContain("5 mg vs 10 mg");
  });

  it("omits the patient name when sources disagree", () => {
    const named = (n: number, name: string) =>
      extraction(n, {
        patientHints: { name, ageText: null, sex: "male" },
        medications: [medication(n)],
      });
    const built = buildFhirBundle(
      run([named(1, "A Kumar"), named(2, "B Kumar")]),
      options,
    );
    const text = JSON.stringify(
      built.entry.find((e) => e.resource.resourceType === "Patient"),
    );
    expect(text).not.toContain("Kumar");
    expect(text).toContain("male");
  });

  it("omits the patient entirely without hints", () => {
    const built = buildFhirBundle(
      run([extraction(1, { medications: [medication(1)] })]),
      options,
    );
    expect(built.entry.some((e) => e.resource.resourceType === "Patient")).toBe(false);
    expect(JSON.stringify(built)).toContain("Patient not identified");
  });

  it("carries a lab value without unit or range as written", () => {
    const built = buildFhirBundle(
      run([
        extraction(1, {
          labResults: [
            {
              analyte: "Blood group",
              valueAsWritten: "B+",
              unitAsWritten: null,
              referenceRangeAsWritten: null,
              citation: { documentId: "01JE0000000000000000000001", snippet: "B+" },
            },
          ],
        }),
      ]),
      options,
    );
    expect(JSON.stringify(built)).toContain('"valueString":"B+"');
  });

  it("rejects bundles that break its rules", () => {
    const withoutProvenance = {
      ...bundle,
      entry: bundle.entry.filter((e) => e.resource.resourceType !== "Provenance"),
    };
    expect(() => FhirBundleSchema.parse(withoutProvenance)).toThrow(/Provenance/);
    const reordered = { ...bundle, entry: [...bundle.entry].reverse() };
    expect(() => FhirBundleSchema.parse(reordered)).toThrow(/first entry/);
    const doubled = { ...bundle, entry: [...bundle.entry, bundle.entry[1]] };
    expect(() => FhirBundleSchema.parse(doubled)).toThrow(/unique/);
    const dangling = {
      ...bundle,
      entry: bundle.entry.filter((e) => e.resource.resourceType !== "DocumentReference"),
    };
    expect(() => FhirBundleSchema.parse(dangling)).toThrow(/resolve/);
  });

  it("refuses to build from an orphaned citation", () => {
    expect(() =>
      buildFhirBundle({ ...record, documents: record.documents.slice(1) }, options),
    ).toThrow(/no document/);
  });
});

describe("FHIR patient", () => {
  it("carries an agreed name without a sex", () => {
    const built = buildFhirBundle(
      run([
        extraction(1, {
          patientHints: { name: "A Kumar", ageText: null, sex: null },
          medications: [medication(1)],
        }),
      ]),
      options,
    );
    const patient = built.entry.find((e) => e.resource.resourceType === "Patient");
    expect(patient?.resource).toMatchObject({ name: [{ text: "A Kumar" }] });
    expect(patient?.resource).not.toHaveProperty("gender");
  });
});
