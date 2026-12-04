// Normalisation. The grouping key is the only thing that
// decides whether two facts are "the same fact".
import type { Composition, ExtractedMedication, StrengthUnit } from "@/domain/types";

export const SALT_SUFFIXES: readonly string[] = [
  "sodium",
  "potassium",
  "hydrochloride",
  "hcl",
  "sulphate",
  "sulfate",
  "citrate",
  "maleate",
  "tartrate",
  "besylate",
  "mesylate",
  "phosphate",
  "acetate",
  "succinate",
  "fumarate",
];

// When the word before the suffix is a cation, the suffix names the compound itself:
// "ferrous sulphate" and "ferrous fumarate" must never collapse into "ferrous".
const CATIONS: readonly string[] = [
  "sodium",
  "potassium",
  "calcium",
  "magnesium",
  "zinc",
  "ferrous",
  "ferric",
  "aluminium",
  "ammonium",
];

function foldText(raw: string): string {
  // Only Latin combining marks are removed: Devanagari vowel signs carry meaning.
  return raw.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Lowercased, punctuation stripped, whitespace collapsed. No fuzzy matching. */
export function canonicalText(raw: string): string {
  return foldText(raw)
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

/** Canonical text with one allowlisted salt suffix removed. */
export function canonicalIngredient(raw: string): string {
  const words = canonicalText(raw).split(" ");
  const last = words.at(-1);
  const previous = words.at(-2);
  if (
    last !== undefined &&
    previous !== undefined &&
    SALT_SUFFIXES.includes(last) &&
    !CATIONS.includes(previous)
  ) {
    words.pop();
  }
  return words.join(" ");
}

// A written "Tab" prefix is dropped: an unprefixed name is read as a tablet anyway.
// "Cap", "Syp" and "Inj" are kept, so different presentations never merge.
const TABLET_PREFIX = /^(?:tab|tablet)(?:\.\s*|\s+)/;

/** Strips a trailing strength token so "Crocin 500" and "crocin" group together. */
export function canonicalBrand(raw: string): string {
  return foldText(raw)
    .trim()
    .replace(TABLET_PREFIX, "")
    .replace(/[\s-]*\d+(?:\.\d+)?\s*(?:mg|g|mcg|ml|iu|%)?$/u, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
}

export interface BaseStrength {
  readonly value: number;
  readonly unit: Exclude<StrengthUnit, "g" | "mcg">;
}

/** Converts mass units to mg. "iu", "percent" and "ml" only ever match themselves. */
export function toBaseStrength(value: number, unit: StrengthUnit): BaseStrength {
  const round = (n: number) => Number(n.toFixed(9));
  if (unit === "g") return { value: round(value * 1000), unit: "mg" };
  if (unit === "mcg") return { value: round(value / 1000), unit: "mg" };
  return { value, unit };
}

/** The exact-match key: ingredient, strength in a base unit, and form. */
export function compositionKey(c: Composition): string {
  const base = toBaseStrength(c.strengthValue, c.strengthUnit);
  return [canonicalIngredient(c.ingredient), base.value, base.unit, c.form].join("|");
}

/** A key for one medicine: its composition, or its brand when none is known. */
export function medicationKey(m: ExtractedMedication): string {
  if (m.proposedComposition) return compositionKey(m.proposedComposition);
  return `brand:${canonicalBrand(m.brandNameAsWritten ?? "")}`;
}
