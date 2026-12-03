"use client";

import { ExportBar } from "@/components/record/ExportBar";
import { OpenQuestions } from "@/components/record/OpenQuestions";
import { RecordHeader } from "@/components/record/RecordHeader";
import { SavingsPanel } from "@/components/record/SavingsPanel";
import { Button } from "@/components/ui/Button";
import { DISCLAIMER } from "@/domain/safetyCopy";
import type { RecordResult, SessionDocument } from "@/lib/client/session";
import { canRetry, phaseLabel } from "@/lib/present/labels";

import { Facts, Labs, Medications, PrintSources } from "./RecordSections";
import { SectionBoundary } from "./SectionBoundary";

interface Props {
  readonly result: RecordResult;
  readonly documents: readonly SessionDocument[];
  readonly isSample: boolean;
  readonly busy: boolean;
  readonly onRetry: () => void;
}

/** A record is never silently built from a subset. */
function Excluded({ documents, busy, onRetry }: Omit<Props, "result" | "isSample">) {
  const failed = documents.filter((d) => d.source.status.phase === "failed");
  if (failed.length === 0) return null;
  return (
    <div role="alert" className="no-print border-contradicted rounded border p-3">
      <p className="text-label">
        {failed.length} of {documents.length} documents are not in this record.
      </p>
      <ul className="flex flex-col gap-1">
        {failed.map((d) => (
          <li key={d.source.id} className="flex flex-wrap items-center gap-2">
            <span>
              {d.source.filename}: {phaseLabel(d.source.status)}
            </span>
            {canRetry(d.source.status) ? (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={onRetry}
                aria-label={`Retry ${d.source.filename}`}
              >
                Retry
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RecordView(props: Props) {
  const { result, documents } = props;
  // The server never sees preview URLs; the browser puts its own back.
  const record = {
    ...result.record,
    documents: result.record.documents.map(
      (d) => documents.find((s) => s.source.id === d.id)?.source ?? d,
    ),
  };
  const truncated = documents
    .filter((d) => d.truncatedPages > 0)
    .map((d) => d.source.filename);
  const stored = documents.filter((d) => d.stored).map((d) => d.source.filename);
  return (
    <article className="record column flex flex-col gap-8">
      <p role="status" className="sr-only">
        The record is ready.
      </p>
      <Excluded {...props} />
      <RecordHeader
        record={record}
        isSample={props.isSample}
        truncated={truncated}
        stored={stored}
      />
      <SectionBoundary>
        <OpenQuestions questions={record.openQuestions} />
      </SectionBoundary>
      <SectionBoundary>
        <Medications record={record} meta={result.meta} />
      </SectionBoundary>
      <SectionBoundary>
        <Facts
          title="Allergies"
          empty="No allergy information found in these documents."
          facts={record.allergies}
          record={record}
        />
      </SectionBoundary>
      <SectionBoundary>
        <Facts
          title="Conditions"
          empty="No conditions found in these documents."
          facts={record.conditions}
          record={record}
        />
      </SectionBoundary>
      <SectionBoundary>
        <Labs record={record} />
      </SectionBoundary>
      <SectionBoundary>
        <SavingsPanel record={record} meta={result.meta} />
      </SectionBoundary>
      <ExportBar record={record} fhirBundle={result.fhirBundle} />
      <PrintSources record={record} />
      <p className="print-only text-meta">{DISCLAIMER}</p>
    </article>
  );
}
