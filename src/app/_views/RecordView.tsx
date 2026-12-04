"use client";

import { useMemo } from "react";

import { ExportBar } from "@/components/record/ExportBar";
import { OpenQuestions } from "@/components/record/OpenQuestions";
import { RecordHeader } from "@/components/record/RecordHeader";
import { SavingsPanel } from "@/components/record/SavingsPanel";
import { Button } from "@/components/ui/Button";
import { DISCLAIMER } from "@/domain/safetyCopy";
import type { RecordResult, SessionDocument } from "@/lib/client/session";
import { indexDocuments } from "@/lib/present/documents";
import { canRetry, phaseLabel } from "@/lib/present/labels";

import { Facts, Labs, Medications, PrintSources } from "./RecordSections";
import { SectionBoundary } from "./SectionBoundary";

interface Props {
  readonly result: RecordResult;
  readonly documents: readonly SessionDocument[];
  readonly busy: boolean;
  readonly onRetry: () => void;
}

/** A record is never silently built from a subset. */
function Excluded({ documents, busy, onRetry }: Omit<Props, "result">) {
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

/** The finished record: questions first, then medicines, facts, results and export. */
export function RecordView(props: Props) {
  const { result, documents } = props;
  // The server never sees preview URLs; the browser puts its own back.
  const record = useMemo(() => {
    const local = new Map(documents.map((d) => [d.source.id, d.source]));
    return {
      ...result.record,
      documents: result.record.documents.map((d) => local.get(d.id) ?? d),
    };
  }, [result.record, documents]);
  const index = useMemo(() => indexDocuments(record.documents), [record.documents]);
  const truncated = useMemo(
    () => documents.filter((d) => d.truncatedPages > 0).map((d) => d.source.filename),
    [documents],
  );
  return (
    <article className="record column sheet flex flex-col gap-8">
      <p role="status" className="sr-only">
        The record is ready.
      </p>
      <Excluded {...props} />
      <RecordHeader record={record} truncated={truncated} />
      <SectionBoundary>
        <OpenQuestions questions={record.openQuestions} />
      </SectionBoundary>
      <SectionBoundary>
        <Medications record={record} index={index} meta={result.meta} />
      </SectionBoundary>
      <SectionBoundary>
        <Facts
          title="Allergies"
          icon="allergy"
          empty="No allergy information found in these documents."
          facts={record.allergies}
          index={index}
        />
      </SectionBoundary>
      <SectionBoundary>
        <Facts
          title="Conditions"
          icon="heart"
          empty="No conditions found in these documents."
          facts={record.conditions}
          index={index}
        />
      </SectionBoundary>
      <SectionBoundary>
        <Labs record={record} index={index} />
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
