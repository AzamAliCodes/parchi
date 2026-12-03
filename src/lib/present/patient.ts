import type { PatientHints } from "@/domain/types";

/** One line per distinct set of details. A line that only repeats part of another, such
 *  as a lone "male", is left out. Differing values are never combined. */
export function patientLines(hints: readonly PatientHints[]): string[] {
  const sets = hints
    .map((h) => [h.name, h.ageText, h.sex].filter((part) => part !== null && part !== ""))
    .filter((parts) => parts.length > 0);
  const lines = [...new Map(sets.map((parts) => [parts.join(", "), parts])).values()];
  return lines
    .filter(
      (parts) =>
        !lines.some(
          (other) =>
            other.length > parts.length && parts.every((part) => other.includes(part)),
        ),
    )
    .map((parts) => parts.join(", "));
}
