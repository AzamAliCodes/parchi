import type { Disagreement, SourceDocument } from "@/domain/types";
import { sourceNumbers } from "@/lib/present/labels";

interface Props {
  readonly disagreement: Disagreement;
  readonly documents: readonly SourceDocument[];
}

export function DisagreementBlock({ disagreement, documents }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-label">Documents differ on {disagreement.attribute}</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {disagreement.values.map(({ value, citation }) => (
          <li
            key={`${value}-${citation.documentId}`}
            className="border-rule bg-raised rounded-xl border p-3"
          >
            <p>
              {value}
              <sup className="print-only">
                [{sourceNumbers([citation], documents).join(",")}]
              </sup>
            </p>
            <p className="text-meta text-ink-muted">
              {documents.find((d) => d.id === citation.documentId)?.filename}
            </p>
            <pre className="text-mono font-mono whitespace-pre-wrap">
              {citation.snippet}
            </pre>
          </li>
        ))}
      </ul>
    </div>
  );
}
