// Advisory-language denylist, specification section 16. Applied to every model-produced
// free-text field. Matching is deliberately broad: a dropped transcription is visible to
// the reader as a gap, an advisory sentence in a handoff is not recoverable.
export const ADVISORY_TERMS = [
  "you should take",
  "recommended dose",
  "safe to",
  "instead of",
  "switch to",
  "diagnosis is",
  "you have",
  "treatment for",
  "can be replaced",
] as const;

// "consult" followed by an imperative construction.
const CONSULT_PATTERN =
  /\b(?:please consult|consult (?:a|an|your|the|with|immediately|urgently))\b/;

export function containsAdvisoryLanguage(text: string): boolean {
  const normalised = text.toLowerCase().replace(/\s+/g, " ");
  return (
    ADVISORY_TERMS.some((term) => new RegExp(`\\b${term}\\b`).test(normalised)) ||
    CONSULT_PATTERN.test(normalised)
  );
}
