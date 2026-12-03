import { ClayIcon } from "@/components/ui/ClayIcon";
import type { ReconcileMeta } from "@/domain/api";
import { formatPaise } from "@/domain/money";
import { ESTIMATE_RULE, SAVINGS_CAVEAT } from "@/domain/safetyCopy";
import type { ReconciledRecord } from "@/domain/types";
import { savingsRows } from "@/lib/present/savings";

interface Props {
  readonly record: ReconciledRecord;
  readonly meta: ReconcileMeta | null;
}

function Empty({ meta }: { readonly meta: ReconcileMeta | null }) {
  if (meta && !meta.priceListLoaded) {
    return (
      <p>
        The government price list is not loaded in this deployment, so no prices are
        shown.
      </p>
    );
  }
  return (
    <p>
      No medicines matched the government generic list. A price appears only when the
      ingredient, strength and form all match a listed product exactly.
    </p>
  );
}

export function SavingsPanel({ record, meta }: Props) {
  const { savings } = record;
  const rows = savingsRows(record);
  return (
    <section aria-labelledby="savings-title" className="flex flex-col gap-3">
      <h2 id="savings-title" className="text-title flex items-center gap-2">
        <ClayIcon kind="price" /> Government generic prices
      </h2>
      {rows.length === 0 ? (
        <Empty meta={meta} />
      ) : (
        <>
          <table className="w-full">
            <thead>
              <tr className="text-label border-rule border-b text-left">
                <th scope="col">Listed product</th>
                <th scope="col">Pack</th>
                <th scope="col" className="text-right">
                  MRP
                </th>
                <th scope="col" className="text-right">
                  Branded (estimate)
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className="border-rule border-b">
                  <th scope="row" className="py-2 pr-2 text-left font-normal">
                    {row.name}
                    <span className="text-meta text-ink-muted block font-mono">
                      Drug code {row.drugCode}
                    </span>
                  </th>
                  <td>{row.unitSize}</td>
                  <td className="text-right">{formatPaise(row.mrpPaise)}</td>
                  <td className="text-right">{formatPaise(row.brandedPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            Government total {formatPaise(savings.genericTotalPaise)} for one listed pack
            of each. Estimated saving{" "}
            {formatPaise(savings.brandedEstimateTotalPaise - savings.genericTotalPaise)}.
          </p>
          <p className="text-meta text-ink-muted">{ESTIMATE_RULE}</p>
          {savings.unmatchedCount > 0 ? (
            <p className="text-meta">{savings.unmatchedCount} not priced.</p>
          ) : null}
        </>
      )}
      <p className="text-label">{SAVINGS_CAVEAT}</p>
      {meta?.priceListLoaded ? (
        <p className="text-meta text-ink-muted">
          Price list version {meta.datasetVersion}.
        </p>
      ) : null}
    </section>
  );
}
