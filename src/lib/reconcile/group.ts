// Medicines are grouped on the ingredient, and strength and form are compared inside the
// group. Keying on all three would make a strength contradiction undetectable.
import type { ExtractedMedication } from "@/domain/types";

import { canonicalBrand, canonicalIngredient, medicationKey } from "./normalise";

export type Group<T> = [T, ...T[]];

/** Groups items by key, preserving first-seen order. */
export function groupBy<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
): Map<string, Group<T>> {
  const groups = new Map<string, Group<T>>();
  for (const item of items) {
    const key = keyOf(item);
    const existing = groups.get(key);
    if (existing) existing.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

function ingredientKey(m: ExtractedMedication): string | null {
  return m.proposedComposition
    ? `ingredient:${canonicalIngredient(m.proposedComposition.ingredient)}`
    : null;
}

/**
 * Composition-bearing medicines group by canonical ingredient. Ingredient groups that
 * share a brand name are merged, so one brand read as two different drugs surfaces as a
 * contradiction. Medicines without a composition keep the brand fallback key.
 */
export function groupMedications(
  medications: readonly ExtractedMedication[],
): Group<ExtractedMedication>[] {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    const next = parent.get(key);
    return next === undefined ? key : find(next);
  };

  const brandOwner = new Map<string, string>();
  for (const medication of medications) {
    const ingredient = ingredientKey(medication);
    const brand = canonicalBrand(medication.brandNameAsWritten ?? "");
    if (ingredient === null || brand === "") continue;
    const owner = brandOwner.get(brand);
    if (owner === undefined) brandOwner.set(brand, ingredient);
    else if (find(owner) !== find(ingredient)) parent.set(find(ingredient), find(owner));
  }

  const groups = groupBy(medications, (medication) => {
    const ingredient = ingredientKey(medication);
    return ingredient === null ? medicationKey(medication) : find(ingredient);
  });
  return [...groups.values()];
}
