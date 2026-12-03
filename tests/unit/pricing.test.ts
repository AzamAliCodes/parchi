import { describe, expect, it } from "vitest";

import { formatPaise } from "@/domain/money";
import { listedAtOtherStrength, matchPrice } from "@/lib/pricing/match";
import { releaseVariant } from "@/lib/pricing/variant";
import {
  canonicalBrand,
  canonicalIngredient,
  canonicalText,
  SALT_SUFFIXES,
  toBaseStrength,
} from "@/lib/reconcile/normalise";

import { composition, entry, table, testTable } from "../fixtures/builders";

const noMatch = (reason: string) => ({ kind: "no_match", reason });

describe("price matching", () => {
  it("matches an exact composition and doubles the MRP for the estimate", () => {
    const match = matchPrice(composition("Metformin", 500), testTable);
    expect(match).toMatchObject({ kind: "matched", estimatedBrandedPaise: 2500 });
  });

  it("converts grams and micrograms before lookup", () => {
    const grams = composition("metformin", 0.5, { strengthUnit: "g" });
    expect(matchPrice(grams, testTable).kind).toBe("matched");
    const micro = composition("metformin", 500_000, { strengthUnit: "mcg" });
    expect(matchPrice(micro, testTable).kind).toBe("matched");
  });

  it("never converts international units", () => {
    const iu = composition("metformin", 500, { strengthUnit: "iu" });
    expect(matchPrice(iu, testTable)).toEqual(noMatch("not_in_list"));
  });

  const aspirin = composition("aspirin", 75);

  it("resolves pack sizes to the strip of ten", () => {
    const prices = table([
      entry("A14", [aspirin], { unitCount: 14, unitSize: "14's" }),
      entry("A10", [aspirin]),
    ]);
    expect(matchPrice(aspirin, prices)).toMatchObject({ entry: { drugCode: "A10" } });
  });

  it("returns ambiguous without a strip of ten, or with two", () => {
    const none = table([
      entry("A14", [aspirin], { unitCount: 14 }),
      entry("A15", [aspirin], { unitCount: 15 }),
    ]);
    expect(matchPrice(aspirin, none)).toEqual(noMatch("ambiguous"));
    const two = table([entry("A", [aspirin]), entry("B", [aspirin])]);
    expect(matchPrice(aspirin, two)).toEqual(noMatch("ambiguous"));
  });

  it("returns ambiguous when hits differ by more than pack size", () => {
    const prices = table([
      entry("PR", [aspirin], {
        genericNameAsPublished: "Aspirin Prolonged Release Tablets 75 mg",
      }),
      entry("IR", [aspirin], { unitCount: 14 }),
    ]);
    expect(matchPrice(aspirin, prices)).toEqual(noMatch("ambiguous"));
  });

  it("never prices another strength of a listed ingredient", () => {
    const other = composition("metformin", 850);
    expect(matchPrice(other, testTable)).toEqual(noMatch("not_in_list"));
    expect(listedAtOtherStrength(other, testTable)).toBe(true);
    expect(listedAtOtherStrength(composition("metformin", 500), testTable)).toBe(false);
    expect(listedAtOtherStrength(composition("aspirin", 75), testTable)).toBe(false);
  });

  it("does not index combination products", () => {
    const prices = table([entry("C", [composition("aspirin", 75), composition("x", 1)])]);
    expect(matchPrice(aspirin, prices)).toEqual(noMatch("not_in_list"));
  });

  it("reports an unknown composition", () => {
    expect(matchPrice(null, testTable)).toEqual(noMatch("composition_unknown"));
  });

  it("names release variants", () => {
    expect(releaseVariant("Aspirin Gastro-resistant Tablets")).toBe("enteric");
    expect(releaseVariant("Diclofenac SR Tablets")).toBe("extended");
    expect(releaseVariant("Aspirin Tablets")).toBe("");
  });
});

describe("normalisation", () => {
  it.each(SALT_SUFFIXES)("strips the salt suffix %s", (suffix) => {
    expect(canonicalIngredient(`Amlodipine ${suffix}`)).toBe("amlodipine");
  });

  it("preserves a trailing word outside the allowlist", () => {
    expect(canonicalIngredient("clavulanic acid")).toBe("clavulanic acid");
    expect(canonicalIngredient("sodium")).toBe("sodium");
  });

  it("does not collapse salts of a cation", () => {
    expect(canonicalIngredient("Ferrous Sulphate")).toBe("ferrous sulphate");
    expect(canonicalIngredient("Ferrous Fumarate")).toBe("ferrous fumarate");
  });

  it("normalises diacritics and punctuation", () => {
    expect(canonicalText("  Café-au-lait,  spots! ")).toBe("cafe au lait spots");
  });

  it("keeps Devanagari vowel signs", () => {
    expect(canonicalText("दमा")).not.toBe(canonicalText("दम"));
  });

  it("groups brands with and without strengths", () => {
    for (const written of ["Crocin 500", "crocin", "CROCIN-500mg", "Crocin 500 mg"]) {
      expect(canonicalBrand(written)).toBe("crocin");
    }
  });

  it("drops a tablet prefix but never merges other presentations", () => {
    for (const written of ["Tab Glycomet 500", "Tab. Glycomet", "TABLET GLYCOMET"]) {
      expect(canonicalBrand(written)).toBe("glycomet");
    }
    expect(canonicalBrand("Tab.Dolo 650")).toBe("dolo");
    expect(canonicalBrand("Syp Crocin")).not.toBe(canonicalBrand("Crocin"));
    expect(canonicalBrand("Tabex")).toBe("tabex");
  });

  it("converts only mass units", () => {
    expect(toBaseStrength(3.5, "mcg")).toEqual({ value: 0.0035, unit: "mg" });
    expect(toBaseStrength(5, "ml")).toEqual({ value: 5, unit: "ml" });
    expect(toBaseStrength(1, "percent")).toEqual({ value: 1, unit: "percent" });
  });
});

describe("money", () => {
  it("formats integer paise with Indian grouping", () => {
    expect(formatPaise(5)).toBe("₹0.05");
    expect(formatPaise(1250)).toBe("₹12.50");
    expect(formatPaise(123_456_789)).toBe("₹12,34,567.89");
    expect(formatPaise(-100)).toBe("-₹1.00");
  });

  it("refuses fractional paise", () => {
    expect(() => formatPaise(1.5)).toThrow();
  });
});
