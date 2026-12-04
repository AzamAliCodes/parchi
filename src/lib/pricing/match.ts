import "server-only";

import type { Composition, PriceListEntry, PriceMatch, PriceTable } from "@/domain/types";
import { canonicalIngredient, compositionKey } from "@/lib/reconcile/normalise";

import { releaseVariant } from "./variant";

interface PriceIndex {
  readonly exact: ReadonlyMap<string, readonly PriceListEntry[]>;
  readonly ingredients: ReadonlySet<string>;
}

const cache = new WeakMap<PriceTable, PriceIndex>();

/** Lookup tables for a price table, built once and cached per table. */
export function priceIndex(table: PriceTable): PriceIndex {
  const cached = cache.get(table);
  if (cached) return cached;
  const exact = new Map<string, PriceListEntry[]>();
  const ingredients = new Set<string>();
  for (const entry of table.entries) {
    const [composition, ...others] = entry.compositions;
    // Combination products are never indexed: an extraction carries one composition,
    // and one ingredient of a combination is a different medicine.
    if (!composition || others.length > 0) continue;
    const key = compositionKey(composition);
    const bucket = exact.get(key);
    if (bucket) bucket.push(entry);
    else exact.set(key, [entry]);
    ingredients.add(canonicalIngredient(composition.ingredient));
  }
  const index = Object.freeze({ exact, ingredients });
  cache.set(table, index);
  return index;
}

function matched(entry: PriceListEntry): PriceMatch {
  // The scheme caps its MRP at 50 percent of the branded average.
  return { kind: "matched", entry, estimatedBrandedPaise: entry.mrpPaise * 2 };
}

/** An exact composition match, or the reason there is none. Never guesses. */
export function matchPrice(c: Composition | null, table: PriceTable): PriceMatch {
  if (!c) return { kind: "no_match", reason: "composition_unknown" };
  const hits = priceIndex(table).exact.get(compositionKey(c)) ?? [];
  const [first, ...rest] = hits;
  if (!first) return { kind: "no_match", reason: "not_in_list" };
  if (rest.length === 0) return matched(first);

  // Only a pack-size difference may be resolved. A prolonged-release tablet and a plain
  // one differ in more than pack size.
  const variants = new Set(hits.map((h) => releaseVariant(h.genericNameAsPublished)));
  const [strip, ...otherStrips] = hits.filter((h) => h.unitCount === 10);
  if (variants.size > 1 || !strip || otherStrips.length > 0) {
    return { kind: "no_match", reason: "ambiguous" };
  }
  return matched(strip);
}

/** Explanatory text only. This path never produces a price. */
export function listedAtOtherStrength(c: Composition, table: PriceTable): boolean {
  const index = priceIndex(table);
  return (
    !index.exact.has(compositionKey(c)) &&
    index.ingredients.has(canonicalIngredient(c.ingredient))
  );
}
