import type { ReconciledRecord } from "@/domain/types";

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
