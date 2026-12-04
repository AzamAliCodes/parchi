import "server-only";

import type {
  Citation,
  PatientHints,
  ReconciledFact,
  ReconciledLabResult,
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
  return models.map((model) => `${model} via Parchi (AI extraction)`).join("; ");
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

const idOf = (url: string) => url.slice("urn:uuid:".length);

/** Hands out identifiers in order and collects entries and their Provenance. */
interface Writer {
  readonly nextUrl: () => string;
  readonly add: (make: (id: string) => FhirResource) => Ref;
  readonly trace: (target: Ref, citations: readonly Citation[]) => Ref;
  readonly body: Entry[];
  readonly provenance: Entry[];
  readonly documentRefs: Map<string, Ref>;
}

function createWriter(recorded: string, options: FhirOptions): Writer {
  let counter = 1;
  const body: Entry[] = [];
  const provenance: Entry[] = [];
  const documentRefs = new Map<string, Ref>();
  const nextUrl = () => uuid((counter += 1));
  return {
    nextUrl,
    body,
    provenance,
    documentRefs,
    add(make) {
      const fullUrl = nextUrl();
      body.push({ fullUrl, resource: make(idOf(fullUrl)) });
      return { reference: fullUrl };
    },
    trace(target, citations) {
      const fullUrl = nextUrl();
      const models = [...new Set(citations.map((c) => options.modelFor(c.documentId)))];
      provenance.push({
        fullUrl,
        resource: {
          resourceType: "Provenance",
          id: idOf(fullUrl),
          target: [target],
          recorded,
          agent: [{ type: { text: "device" }, who: { display: agentName(models) } }],
          entity: citations.map((c) => {
            const what = documentRefs.get(c.documentId);
            if (!what) throw new Error("Citation refers to no document.");
            return { role: "source", what };
          }),
        },
      });
      return target;
    },
  };
}

function addPatient(writer: Writer, hints: readonly PatientHints[]): Subject {
  const fullUrl = writer.nextUrl();
  const patient = patientResource(hints, idOf(fullUrl));
  if (!patient) return { display: "Patient not identified in the uploaded documents" };
  writer.body.push({ fullUrl, resource: patient });
  return { reference: fullUrl };
}

function documentEntries(writer: Writer, documents: readonly SourceDocument[]): Entry[] {
  return documents.map((document) => {
    const fullUrl = writer.nextUrl();
    writer.documentRefs.set(document.id, { reference: fullUrl });
    return {
      fullUrl,
      resource: {
        resourceType: "DocumentReference",
        id: idOf(fullUrl),
        status: "current",
        description: describeDocument(document),
        // Metadata only: document bytes never leave the request they arrived in.
        content: [{ attachment: { contentType: document.mimeType } }],
      },
    };
  });
}

function addMedications(
  writer: Writer,
  medications: readonly ReconciledMedication[],
  subject: Subject,
): { statements: Ref[]; flags: Ref[] } {
  const flags: Ref[] = [];
  const statements = medications.map((medication) => {
    if (medication.verification === "contradicted") {
      const flag = writer.add((id) => ({
        resourceType: "Flag",
        id,
        status: "active",
        code: { text: flagText(medication) },
        subject,
      }));
      const cited = medication.disagreements.flatMap((d) =>
        d.values.map((v) => v.citation),
      );
      flags.push(writer.trace(flag, cited));
    }
    const ref = writer.add((id) => ({
      resourceType: "MedicationStatement",
      id,
      status: "unknown",
      medicationCodeableConcept: { text: medication.displayName },
      subject,
      note: medicationNotes(medication),
    }));
    return writer.trace(ref, medication.citations);
  });
  return { statements, flags };
}

function addAllergies(
  writer: Writer,
  allergies: readonly ReconciledFact[],
  subject: Subject,
): Ref[] {
  return allergies.map((allergy) => {
    const ref = writer.add((id) => ({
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
    return writer.trace(ref, allergy.citations);
  });
}

function addConditions(
  writer: Writer,
  conditions: readonly ReconciledFact[],
  subject: Subject,
): Ref[] {
  return conditions.map((condition) => {
    const ref = writer.add((id) => ({
      resourceType: "Condition",
      id,
      verificationStatus: {
        coding: [{ system: CONDITION_VERIFICATION_SYSTEM, code: "unconfirmed" }],
      },
      code: { text: condition.text },
      subject,
      note: sourceNotes(condition.citations),
    }));
    return writer.trace(ref, condition.citations);
  });
}

function addObservations(
  writer: Writer,
  labs: readonly ReconciledLabResult[],
  subject: Subject,
): Ref[] {
  return labs.map((lab) => {
    const ref = writer.add((id) => ({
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
    return writer.trace(ref, lab.citations);
  });
}

const section = (title: string, entry: Ref[]) =>
  entry.length === 0 ? [] : [{ title, entry }];

/**
 * Builds a FHIR R4 document bundle from a record. Every clinical resource gets a
 * Provenance naming its source documents and the model that read them; nothing is marked
 * confirmed, and the bundle is validated against its schema before it is returned.
 */
export function buildFhirBundle(
  record: ReconciledRecord,
  options: FhirOptions,
): FhirBundle {
  const at = record.generatedAt;
  const writer = createWriter(at, options);
  const subject = addPatient(writer, record.patientHints);
  const documents = documentEntries(writer, record.documents);
  const { statements, flags } = addMedications(writer, record.medications, subject);
  const allergies = addAllergies(writer, record.allergies, subject);
  const conditions = addConditions(writer, record.conditions, subject);
  const observations = addObservations(writer, record.labResults, subject);

  const compositionUrl = uuid(1);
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
        ...section("Medications", statements),
        ...section("Allergies", allergies),
        ...section("Conditions", conditions),
        ...section("Results", observations),
        ...section("Disagreements between sources", flags),
        ...section("Source documents", [...writer.documentRefs.values()]),
      ],
    },
  };

  return FhirBundleSchema.parse({
    resourceType: "Bundle",
    identifier: { system: "urn:ietf:rfc:3986", value: uuid(0) },
    type: "document",
    timestamp: at,
    entry: [composition, ...writer.body, ...documents, ...writer.provenance],
  });
}
