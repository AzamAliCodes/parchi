import { describe, expect, it } from "vitest";

import { matchPrice } from "@/lib/pricing/match";

import {
  parseCompositions,
  parseCsv,
  parsePaise,
  parsePriceList,
  parseUnitCount,
} from "../../scripts/lib/parsePriceList";
import { allFixtures, run, table } from "../fixtures/builders";
import excerpt from "../fixtures/government-list-excerpt.json";

const summary = (name: string) =>
  parseCompositions(name)?.map(
    (c) => `${c.ingredient} ${c.strengthValue}${c.strengthUnit} ${c.form}`,
  ) ?? null;

describe("published generic names", () => {
  it.each([
    ["Aceclofenac Tablets IP 100 mg", ["aceclofenac 100mg tablet"]],
    ["Terazosin (1Mg) Tab", ["terazosin 1mg tablet"]],
    ["Pregabalin Capsules IP 75 mg", ["pregabalin 75mg capsule"]],
    [
      "Aceclofenac 100mg and Paracetamol 325mg Tablets",
      ["aceclofenac 100mg tablet", "paracetamol 325mg tablet"],
    ],
    [
      "Pantoprazole (40 Mg) + Mosapride (15 Mg) Tablet",
      ["pantoprazole 40mg tablet", "mosapride 15mg tablet"],
    ],
    [
      "Paracetamol Paediatric Oral Suspension IP 125 mg per 5 ml",
      ["paracetamol 125mg syrup"],
    ],
    [
      "Metformin Hydrochloride Prolonged release Tablets IP 500 mg",
      ["metformin hydrochloride 500mg tablet"],
    ],
  ])("reads %s", (name, expected) => {
    expect(summary(name)).toEqual(expected);
  });

  it.each([
    "Amikacin Injection IP 100 mg per 2 ml",
    "Diclofenac Sodium Injection IP 25mg per ml",
    "Vitamin B-Complex Syrup",
    "Janaushadhi Protein Powder 250g",
    "Cough Syrup and Drops 5mg",
    "Amoxycillin and Clavulanate 625mg Tablets",
    "Zero 0mg Tablets",
  ])("refuses to guess at %s", (name) => {
    expect(summary(name)).toBeNull();
  });
});

describe("cells", () => {
  it("reads pack sizes only when unambiguous", () => {
    expect(parseUnitCount("10's")).toBe(10);
    expect(parseUnitCount("100 ml")).toBeNull();
  });

  it("reads rupees into integer paise", () => {
    expect(parsePaise("5.7")).toBe(570);
    expect(parsePaise("Rs. 1,250.05")).toBe(125_005);
    expect(parsePaise("12")).toBe(1200);
    for (const bad of ["", "free", "1.234", "0"]) expect(parsePaise(bad)).toBeNull();
  });

  it("handles quoted CSV", () => {
    expect(parseCsv('﻿a,b\r\n"x, ""y""",2\r\n\r\n')).toEqual([
      ["a", "b"],
      ['x, "y"', "2"],
    ]);
  });
});

describe("the whole list", () => {
  it("keeps confident rows and reports the rest", () => {
    const report = parsePriceList(
      [
        "Sr No,Drug Code,Generic Name,Unit Size,MRP,Group Name",
        "1,T1,Aceclofenac Tablets IP 100 mg,10's,9.90,Analgesic",
        "2,T2,Protein Powder,1's,100,",
      ].join("\n"),
    );
    expect(report.total).toBe(2);
    expect(report.unparsed).toHaveLength(1);
    expect(report.entries[0]).toMatchObject({
      drugCode: "T1",
      mrpPaise: 990,
      unitCount: 10,
      therapeuticGroup: "Analgesic",
    });
  });

  it("names the missing column", () => {
    expect(() => parsePriceList("Drug Code,Generic Name")).toThrow(/required column/);
  });
});

// Real product names from the government annexure. The price is a placeholder, because
// the annexure has none: only which compositions resolve is under test.
describe("the sample documents against real product names", () => {
  const listed = table(
    excerpt.rows.flatMap(([drugCode = "", name = "", unitSize = ""]) => {
      const compositions = parseCompositions(name);
      if (!compositions) return [];
      const unitCount = parseUnitCount(unitSize);
      return [
        {
          drugCode,
          genericNameAsPublished: name,
          compositions,
          unitSize,
          unitCount,
          mrpPaise: 1,
          therapeuticGroup: null,
        },
      ];
    }),
  );

  it("price at least one corroborated medicine, so the demo shows a match", () => {
    const priced = run(allFixtures, listed).medications.filter(
      (m) => m.priceMatch.kind === "matched",
    );
    expect(priced.map((m) => [m.displayName, m.verification])).toEqual([
      ["Atorvastatin 10 mg tablet", "corroborated"],
    ]);
  });

  it("leave metformin 500 mg unpriced: plain and prolonged release are both listed", () => {
    const metformin = {
      ingredient: "metformin",
      strengthValue: 500,
      strengthUnit: "mg",
      form: "tablet",
    } as const;
    expect(matchPrice(metformin, listed)).toEqual({
      kind: "no_match",
      reason: "ambiguous",
    });
  });
});
