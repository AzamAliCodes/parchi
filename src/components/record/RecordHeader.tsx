import type { ReconciledRecord } from "@/domain/types";
import { patientLines } from "@/lib/present/patient";
import { DISCLAIMER } from "@/domain/safetyCopy";

interface Props {
  readonly record: ReconciledRecord;
  readonly truncated: readonly string[];
}

export function RecordHeader({ record, truncated }: Props) {
  const unique = patientLines(record.patientHints);
  return (
    <header className="border-rule flex flex-col gap-2 border-b pb-4">
      <h1 className="text-display">Patient history</h1>
      <p>
        {unique.length === 0
          ? "No patient details legible in these documents."
          : `Patient details as written: ${unique.join(" / ")}`}
      </p>
      <p className="text-meta text-ink-muted">
        Generated {new Date(record.generatedAt).toLocaleString("en-IN")} from{" "}
        {record.documents.length}{" "}
        {record.documents.length === 1 ? "document" : "documents"}
      </p>
      {truncated.map((filename) => (
        <p key={filename} className="text-meta">
          Only the first 10 pages of {filename} were read.
        </p>
      ))}
      <p className="text-label">{DISCLAIMER}</p>
    </header>
  );
}
