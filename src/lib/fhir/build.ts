import "server-only";

import { STORED_READING_MODEL } from "@/domain/stored";
import type {
  Citation,
  PatientHints,
  ReconciledMedication,
  ReconciledRecord,
  SourceDocument,
} from "@/domain/types";
import { canonicalText } from "@/lib/reconcile/normalise";

import {
  ALLERGY_CLINICAL_SYSTEM,
  ALLERGY_VERIFICATION_SYSTEM,
  CONDITION_VERIFICATION_SYSTEM,
  type FhirBundle,
  FhirBundleSchema,
  type FhirResource,
} from "./schema";

export interface FhirOptions {
  /** Model identifier per document, for Provenance. */
  readonly modelFor: (documentId: string) => string;
}

interface Entry {
  readonly fullUrl: string;
  readonly resource: FhirResource;
}

type Ref = { reference: string };
type Subject = Ref | { display: string };

// Identifiers are derived from position so that the builder stays pure.
function uuid(index: number): string {
  return `urn:uuid:00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

/** Only values every source agrees on. The system never picks a patient. */
function agreed<T extends string>(values: readonly (T | null)[]): T | null {
  const present = values.flatMap((v) => (v === null ? [] : [v]));
  const [first] = present;
  if (first === undefined) return null;
  return new Set(present.map(canonicalText)).size === 1 ? first : null;
}

function patientResource(
  hints: readonly PatientHints[],
  id: string,
): FhirResource | null {
  const name = agreed(hints.map((h) => h.name));
  const gender = agreed(hints.map((h) => h.sex));
  if (name === null && gender === null) return null;
  return {
    resourceType: "Patient",
    id,
    ...(name === null ? {} : { name: [{ text: name }] }),
    ...(gender === null ? {} : { gender }),
  };
}

function agentName(models: readonly string[]): string {
  const names = models.map((model) =>
    model === STORED_READING_MODEL
      ? "Stored sample reading recorded earlier (not a live AI extraction)"
      : `${model} via Parchi (AI extraction)`,
  );
  return names.join("; ");
}

function sourceNotes(citations: readonly Citation[]): { text: string }[] {
  return citations.map((c) => ({ text: `Source text: ${c.snippet}` }));
}

function describeDocument(document: SourceDocument): string {
  const kb = Math.max(1, Math.round(document.byteSize / 1024));
  return `Uploaded ${document.kind} ${document.filename}, ${kb} KB`;
}

function medicationNotes(medication: ReconciledMedication): { text: string }[] {
  const instructions = medication.instructions.flatMap((i) => [
    ...(i.frequencyAsWritten === null
      ? []
      : [{ text: `Frequency as written: ${i.frequencyAsWritten}` }]),
    ...(i.durationAsWritten === null
      ? []
      : [{ text: `Duration as written: ${i.durationAsWritten}` }]),
  ]);
  return [...instructions, ...sourceNotes(medication.citations)];
}

function flagText(medication: ReconciledMedication): string {
  const parts = medication.disagreements.map(
    (d) => `${d.attribute}: ${d.values.map((v) => v.value).join(" vs ")}`,
  );
  return `Sources disagree on ${medication.displayName}. ${parts.join("; ")}`;
}

export function buildFhirBundle(
  record: ReconciledRecord,
  options: FhirOptions,
): FhirBundle {
  let counter = 1;
  const nextUrl = () => uuid((counter += 1));
  const idOf = (url: string) => url.slice("urn:uuid:".length);
  const at = record.generatedAt;
  const compositionUrl = uuid(1);
  const body: Entry[] = [];

  const add = (make: (id: string) => FhirResource): Ref => {
    const fullUrl = nextUrl();
    body.push({ fullUrl, resource: make(idOf(fullUrl)) });
    return { reference: fullUrl };
  };

  const patientUrl = nextUrl();
  const patient = patientResource(record.patientHints, idOf(patientUrl));
  if (patient) body.push({ fullUrl: patientUrl, resource: patient });
  const subject: Subject = patient
    ? { reference: patientUrl }
    : { display: "Patient not identified in the uploaded documents" };

  const documents = new Map<string, Ref>();
  const documentEntries: Entry[] = record.documents.map((document) => {
    const fullUrl = nextUrl();
    documents.set(document.id, { reference: fullUrl });
    return {
      fullUrl,
      resource: {
        resourceType: "DocumentReference",
        id: idOf(fullUrl),
        status: "current",
        description: describeDocument(document),
        content: [{ attachment: { contentType: document.mimeType } }],
      },
    };
  });

  const provenance: Entry[] = [];
  const trace = (target: Ref, citations: readonly Citation[]) => {
    const fullUrl = nextUrl();
    const models = [...new Set(citations.map((c) => options.modelFor(c.documentId)))];
    provenance.push({
      fullUrl,
      resource: {
        resourceType: "Provenance",
        id: idOf(fullUrl),
        target: [target],
        recorded: at,
        agent: [
          {
            type: { text: "device" },
            who: { display: agentName(models) },
          },
        ],
        entity: citations.map((c) => {
          const what = documents.get(c.documentId);
          if (!what) throw new Error("Citation refers to no document.");
          return { role: "source", what };
        }),
      },
    });
    return target;
  };

  const flags: Ref[] = [];
  const medications = record.medications.map((medication) => {
    if (medication.verification === "contradicted") {
      const flag = add((id) => ({
        resourceType: "Flag",
        id,
        status: "active",
        code: { text: flagText(medication) },
        subject,
      }));
      flags.push(
        trace(
          flag,
          medication.disagreements.flatMap((d) => d.values.map((v) => v.citation)),
        ),
      );
    }
    const ref = add((id) => ({
      resourceType: "MedicationStatement",
      id,
      status: "unknown",
      medicationCodeableConcept: { text: medication.displayName },
      subject,
      note: medicationNotes(medication),
    }));
    return trace(ref, medication.citations);
  });

  const allergies = record.allergies.map((allergy) => {
    const ref = add((id) => ({
      resourceType: "AllergyIntolerance",
      id,
      clinicalStatus: { coding: [{ system: ALLERGY_CLINICAL_SYSTEM, code: "active" }] },
      verificationStatus: {
        coding: [{ system: ALLERGY_VERIFICATION_SYSTEM, code: "unconfirmed" }],
      },
      code: { text: allergy.text },
      patient: subject,
      note: sourceNotes(allergy.citations),
    }));
    return trace(ref, allergy.citations);
  });

  const conditions = record.conditions.map((condition) => {
    const ref = add((id) => ({
      resourceType: "Condition",
      id,
      verificationStatus: {
        coding: [{ system: CONDITION_VERIFICATION_SYSTEM, code: "unconfirmed" }],
      },
      code: { text: condition.text },
      subject,
      note: sourceNotes(condition.citations),
    }));
    return trace(ref, condition.citations);
  });

  const observations = record.labResults.map((lab) => {
    const ref = add((id) => ({
      resourceType: "Observation",
      id,
      status: "preliminary",
      code: { text: lab.analyte },
      subject,
      valueString: [lab.valueAsWritten, lab.unitAsWritten].filter(Boolean).join(" "),
      ...(lab.referenceRangeAsWritten === null
        ? {}
        : { referenceRange: [{ text: lab.referenceRangeAsWritten }] }),
      note: sourceNotes(lab.citations),
    }));
    return trace(ref, lab.citations);
  });

  const section = (title: string, entry: Ref[]) =>
    entry.length === 0 ? [] : [{ title, entry }];

  const composition: Entry = {
    fullUrl: compositionUrl,
    resource: {
      resourceType: "Composition",
      id: idOf(compositionUrl),
      status: "preliminary",
      type: { text: "Health Document Record" },
      subject,
      date: at,
      author: [{ display: "Parchi (AI extraction, not clinically reviewed)" }],
      title: "Patient-supplied history, AI-extracted",
      section: [
        ...section("Medications", medications),
        ...section("Allergies", allergies),
        ...section("Conditions", conditions),
        ...section("Results", observations),
        ...section("Disagreements between sources", flags),
        ...section("Source documents", [...documents.values()]),
      ],
    },
  };

  return FhirBundleSchema.parse({
    resourceType: "Bundle",
    identifier: { system: "urn:ietf:rfc:3986", value: uuid(0) },
    type: "document",
    timestamp: at,
    entry: [composition, ...body, ...documentEntries, ...provenance],
  });
}
