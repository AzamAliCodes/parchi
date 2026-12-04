"use client";

import { FactRow } from "@/components/record/FactRow";
import { ClayIcon, type ClayKind } from "@/components/ui/ClayIcon";
import type { ReconcileMeta } from "@/domain/api";
import type { ReconciledFact, ReconciledRecord } from "@/domain/types";
import type { DocumentIndex } from "@/lib/present/documents";
import { instructionText, priceStatus } from "@/lib/present/labels";

export function Medications({
  record,
  index,
  meta,
}: {
  readonly record: ReconciledRecord;
  readonly index: DocumentIndex;
  readonly meta: ReconcileMeta | null;
}) {
  return (
    <section aria-labelledby="medications-title" className="flex flex-col gap-2">
      <h2 id="medications-title" className="text-title flex items-center gap-2">
        <ClayIcon kind="pill" /> Medicines
      </h2>
      {record.medications.length === 0 ? (
        <p>No medicines found in these documents.</p>
      ) : (
        <table className="medications w-full">
          <thead>
            <tr className="text-label text-ink-muted border-rule border-b text-left">
              <th scope="col">Medicine and instructions as written</th>
              <th scope="col">Verification</th>
              <th scope="col">Price list</th>
            </tr>
          </thead>
          <tbody>
            {record.medications.map((m) => (
              <FactRow
                key={m.key}
                as="row"
                subject={m.displayName}
                detail={instructionText(m)}
                price={priceStatus(m, meta)}
                state={m.verification}
                citations={m.citations}
                index={index}
                disagreements={m.disagreements}
              />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function Facts({
  title,
  icon,
  empty,
  facts,
  index,
}: {
  readonly title: string;
  readonly icon: ClayKind;
  readonly empty: string;
  readonly facts: readonly ReconciledFact[];
  readonly index: DocumentIndex;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-title flex items-center gap-2">
        <ClayIcon kind={icon} /> {title}
      </h2>
      {facts.length === 0 ? (
        <p>{empty}</p>
      ) : (
        <ul>
          {facts.map((fact) => (
            <FactRow
              key={fact.key}
              as="item"
              subject={fact.text}
              state={fact.verification}
              citations={fact.citations}
              index={index}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

export function Labs({
  record,
  index,
}: {
  readonly record: ReconciledRecord;
  readonly index: DocumentIndex;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-title flex items-center gap-2">
        <ClayIcon kind="flask" /> Lab results
      </h2>
      {record.labResults.length === 0 ? (
        <p>No lab results found in these documents.</p>
      ) : (
        <ul>
          {record.labResults.map((lab) => (
            <FactRow
              key={lab.key}
              as="item"
              subject={`${lab.analyte}: ${[lab.valueAsWritten, lab.unitAsWritten].filter(Boolean).join(" ")}`}
              detail={
                lab.referenceRangeAsWritten
                  ? `Reference range as written: ${lab.referenceRangeAsWritten}`
                  : undefined
              }
              state={lab.verification}
              citations={lab.citations}
              index={index}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

export function PrintSources({ record }: { readonly record: ReconciledRecord }) {
  return (
    <footer className="print-only">
      <h2 className="text-label">Sources</h2>
      <ol className="text-meta list-decimal pl-6">
        {record.documents.map((d) => (
          <li key={d.id}>{d.filename}</li>
        ))}
      </ol>
    </footer>
  );
}
