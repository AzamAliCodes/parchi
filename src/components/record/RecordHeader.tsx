import type { ReconciledRecord } from "@/domain/types";
import { DISCLAIMER } from "@/domain/safetyCopy";

interface Props {
  readonly record: ReconciledRecord;
  readonly isSample: boolean;
  readonly truncated: readonly string[];
  readonly stored: readonly string[];
}

export function RecordHeader({ record, isSample, truncated, stored }: Props) {
  const hints = record.patientHints.flatMap((hint, index) => {
    const text = [hint.name, hint.ageText, hint.sex].filter(Boolean).join(", ");
    return text ? [{ text, number: index + 1 }] : [];
  });
  const unique = [...new Set(hints.map((h) => h.text))];
  return (
    <header className="border-ink flex flex-col gap-2 border-b pb-4">
      <h1 className="text-display">Patient history</h1>
      {isSample ? (
        <p className="text-label border-ink self-start border px-2 py-1">
          SAMPLE DATA: fixture documents, not a real patient
        </p>
      ) : null}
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
      {stored.length > 0 ? (
        <p className="text-label border-ink self-start border px-2 py-1">
          The reading service was unavailable. These sample documents show readings
          recorded earlier, not read live by AI: {stored.join(", ")}
        </p>
      ) : null}
      {truncated.map((filename) => (
        <p key={filename} className="text-meta">
          Only the first 10 pages of {filename} were read.
        </p>
      ))}
      <p className="text-label">{DISCLAIMER}</p>
    </header>
  );
}
