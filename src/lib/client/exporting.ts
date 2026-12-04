import type { ReconciledRecord } from "@/domain/types";

/** Object URLs are client only and never serialised. */
export function recordJson(record: ReconciledRecord): string {
  return JSON.stringify(
    record,
    (key, value: unknown) => (key === "previewUrl" ? undefined : value),
    2,
  );
}

/** Saves `data` as a JSON file in the browser. */
export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/fhir+json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
