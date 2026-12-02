import "server-only";

const VARIANT_MARKERS: readonly (readonly [string, RegExp])[] = [
  ["extended", /\b(?:prolonged|sustained|extended|controlled|modified)[\s-]*release\b/i],
  ["extended", /\b(?:SR|PR|XR|ER|CR|MR)\b/],
  ["dispersible", /\bdispersible\b/i],
  ["enteric", /\b(?:gastro[\s-]*resistant|enteric[\s-]*coated)\b/i],
  ["chewable", /\bchewable\b/i],
  ["paediatric", /\bpa?ediatric\b/i],
];

/** The release or presentation variant named in a published generic name. */
export function releaseVariant(publishedName: string): string {
  const found = VARIANT_MARKERS.filter(([, pattern]) => pattern.test(publishedName)).map(
    ([name]) => name,
  );
  return [...new Set(found)].join("+");
}
