import "server-only";

import { z } from "zod";

// A Zod schema over the subset of FHIR R4 the builder emits (section 8, tier one).
// It is not a substitute for the NRCeS validator.

const Text = z.strictObject({ text: z.string().min(1) });
const Reference = z.union([
  z.strictObject({ reference: z.string().startsWith("urn:uuid:") }),
  z.strictObject({ display: z.string().min(1) }),
]);
const LocalReference = z.strictObject({ reference: z.string().startsWith("urn:uuid:") });
const Note = z.array(Text).min(1).optional();

function unconfirmed(system: string) {
  return z.strictObject({
    coding: z.tuple([
      z.strictObject({ system: z.literal(system), code: z.literal("unconfirmed") }),
    ]),
  });
}

export const ALLERGY_VERIFICATION_SYSTEM =
  "http://terminology.hl7.org/CodeSystem/allergyintolerance-verification";
export const ALLERGY_CLINICAL_SYSTEM =
  "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical";
export const CONDITION_VERIFICATION_SYSTEM =
  "http://terminology.hl7.org/CodeSystem/condition-ver-status";

const Composition = z.strictObject({
  resourceType: z.literal("Composition"),
  id: z.string(),
  status: z.literal("preliminary"),
  type: Text,
  subject: Reference,
  date: z.string().min(10),
  author: z.array(z.strictObject({ display: z.string() })).min(1),
  title: z.string().min(1),
  section: z
    .array(z.strictObject({ title: z.string(), entry: z.array(LocalReference).min(1) }))
    .min(1),
});

const Patient = z.strictObject({
  resourceType: z.literal("Patient"),
  id: z.string(),
  name: z.array(Text).min(1).optional(),
  gender: z.enum(["male", "female", "other"]).optional(),
});

const MedicationStatement = z.strictObject({
  resourceType: z.literal("MedicationStatement"),
  id: z.string(),
  status: z.literal("unknown"),
  medicationCodeableConcept: Text,
  subject: Reference,
  note: Note,
});

const AllergyIntolerance = z.strictObject({
  resourceType: z.literal("AllergyIntolerance"),
  id: z.string(),
  clinicalStatus: z.strictObject({
    coding: z.tuple([
      z.strictObject({
        system: z.literal(ALLERGY_CLINICAL_SYSTEM),
        code: z.literal("active"),
      }),
    ]),
  }),
  verificationStatus: unconfirmed(ALLERGY_VERIFICATION_SYSTEM),
  code: Text,
  patient: Reference,
  note: Note,
});

const Condition = z.strictObject({
  resourceType: z.literal("Condition"),
  id: z.string(),
  verificationStatus: unconfirmed(CONDITION_VERIFICATION_SYSTEM),
  code: Text,
  subject: Reference,
  note: Note,
});

const Observation = z.strictObject({
  resourceType: z.literal("Observation"),
  id: z.string(),
  status: z.literal("preliminary"),
  code: Text,
  subject: Reference,
  valueString: z.string().min(1),
  referenceRange: z.array(Text).min(1).optional(),
  note: Note,
});

const DocumentReference = z.strictObject({
  resourceType: z.literal("DocumentReference"),
  id: z.string(),
  status: z.literal("current"),
  description: z.string().min(1),
  // Strict, so document bytes ("data") or a "url" cannot appear.
  content: z
    .array(z.strictObject({ attachment: z.strictObject({ contentType: z.string() }) }))
    .min(1),
});

const Flag = z.strictObject({
  resourceType: z.literal("Flag"),
  id: z.string(),
  status: z.literal("active"),
  code: Text,
  subject: Reference,
});

const Provenance = z.strictObject({
  resourceType: z.literal("Provenance"),
  id: z.string(),
  target: z.array(LocalReference).min(1),
  recorded: z.string().min(10),
  agent: z
    .array(
      z.strictObject({
        type: Text,
        who: z.strictObject({ display: z.string().min(1) }),
      }),
    )
    .min(1),
  entity: z
    .array(z.strictObject({ role: z.literal("source"), what: LocalReference }))
    .min(1),
});

const Resource = z.discriminatedUnion("resourceType", [
  Composition,
  Patient,
  MedicationStatement,
  AllergyIntolerance,
  Condition,
  Observation,
  DocumentReference,
  Flag,
  Provenance,
]);

const CLINICAL = new Set([
  "MedicationStatement",
  "AllergyIntolerance",
  "Condition",
  "Observation",
  "Flag",
]);

function referencesIn(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(referencesIn);
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) =>
    key === "reference" && typeof child === "string" ? [child] : referencesIn(child),
  );
}

export const FhirBundleSchema = z
  .strictObject({
    resourceType: z.literal("Bundle"),
    identifier: z.strictObject({ system: z.string(), value: z.string() }),
    type: z.literal("document"),
    timestamp: z.string().min(10),
    entry: z
      .array(
        z.strictObject({
          fullUrl: z.string().startsWith("urn:uuid:"),
          resource: Resource,
        }),
      )
      .min(1),
  })
  .superRefine((bundle, context) => {
    const fail = (message: string) => {
      context.addIssue({ code: "custom", message });
    };
    if (bundle.entry[0]?.resource.resourceType !== "Composition") {
      fail("Composition must be the first entry.");
    }
    const urls = new Set(bundle.entry.map((e) => e.fullUrl));
    if (urls.size !== bundle.entry.length) fail("fullUrl values must be unique.");
    if (referencesIn(bundle.entry).some((reference) => !urls.has(reference))) {
      fail("A reference does not resolve inside the bundle.");
    }
    const targeted = new Set(
      bundle.entry.flatMap((e) =>
        e.resource.resourceType === "Provenance"
          ? e.resource.target.map((t) => t.reference)
          : [],
      ),
    );
    const orphan = bundle.entry.some(
      (e) => CLINICAL.has(e.resource.resourceType) && !targeted.has(e.fullUrl),
    );
    if (orphan) fail("Every clinical resource needs a Provenance.");
  });

export type FhirBundle = z.infer<typeof FhirBundleSchema>;
export type FhirResource = z.infer<typeof Resource>;
