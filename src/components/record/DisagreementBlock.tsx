import type { Disagreement } from "@/domain/types";
import { type DocumentIndex, sourceNumbers } from "@/lib/present/documents";

interface Props {
  readonly disagreement: Disagreement;
  readonly index: DocumentIndex;
}

/** Every value the documents give for one attribute, side by side with its source. */
export function DisagreementBlock({ disagreement, index }: Props) {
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
                [{sourceNumbers([citation], index).join(",")}]
              </sup>
            </p>
            <p className="text-meta text-ink-muted">
              {index.byId.get(citation.documentId)?.filename}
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
