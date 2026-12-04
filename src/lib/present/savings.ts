import type { ReconciledRecord } from "@/domain/types";

/** One row per medicine matched to the government price list. */
export function savingsRows(record: ReconciledRecord) {
  return record.medications.flatMap((medication) => {
    if (medication.priceMatch.kind !== "matched") return [];
    const { entry, estimatedBrandedPaise } = medication.priceMatch;
    return [
      {
        key: medication.key,
        name: entry.genericNameAsPublished,
        drugCode: entry.drugCode,
        unitSize: entry.unitSize,
        mrpPaise: entry.mrpPaise,
        brandedPaise: estimatedBrandedPaise,
      },
    ];
  });
}
