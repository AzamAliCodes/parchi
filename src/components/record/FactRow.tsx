"use client";

import { CircleCheck, Contrast, TriangleAlert } from "lucide-react";
import { memo } from "react";

import type { Citation, Disagreement, VerificationState } from "@/domain/types";
import { type DocumentIndex, sourceNumbers } from "@/lib/present/documents";
import { announcement, verificationLabel } from "@/lib/present/labels";

import { DisagreementBlock } from "./DisagreementBlock";
import { EvidenceDrawer } from "./EvidenceDrawer";

interface Props {
  /** "row" renders table rows (medicines); "item" renders a list item. */
  readonly as: "row" | "item";
  readonly subject: string;
  readonly detail?: string | undefined;
  readonly price?: string | undefined;
  readonly state: VerificationState;
  readonly citations: readonly Citation[];
  readonly index: DocumentIndex;
  readonly disagreements?: readonly Disagreement[] | undefined;
}

// Icon, label and colour together: any two can be lost without losing the meaning.
const STATES = {
  corroborated: {
    Icon: CircleCheck,
    style: "text-corroborated bg-corroborated-bg border-corroborated",
  },
  single_source: { Icon: Contrast, style: "text-single bg-single-bg border-single" },
  contradicted: {
    Icon: TriangleAlert,
    style: "text-contradicted bg-contradicted-bg border-contradicted",
  },
} as const;

function Badge({
  subject,
  state,
  citations,
}: Pick<Props, "subject" | "state" | "citations">) {
  const { Icon, style } = STATES[state];
  return (
    <span
      className={`badge text-label inline-flex items-center gap-1 rounded-full px-3 py-1 ${style}`}
    >
      <Icon aria-hidden="true" size={14} />
      <span aria-hidden="true">{verificationLabel(state, citations.length)}</span>
      <span className="sr-only">{announcement(subject, state, citations.length)}</span>
    </span>
  );
}

function Subject({ subject, detail, citations, index }: Props) {
  return (
    <>
      <EvidenceDrawer subject={subject} citations={citations} index={index}>
        {subject}
      </EvidenceDrawer>
      <sup className="print-only">[{sourceNumbers(citations, index).join(",")}]</sup>
      {detail ? <span className="text-meta text-ink-muted block">{detail}</span> : null}
    </>
  );
}

// Rendered only for a fact whose sources differ.
function Differences({ state, disagreements = [], index }: Props) {
  const blocks = disagreements.map((d) => (
    <DisagreementBlock key={d.attribute} disagreement={d} index={index} />
  ));
  // A conflict the reader must open is a conflict they will miss.
  return (
    <details open={state === "contradicted"} className="flex flex-col gap-2">
      <summary className="text-label min-h-6 cursor-pointer">
        {state === "contradicted" ? "Conflicting values" : "Frequency differs"}
      </summary>
      <div className="flex flex-col gap-3 pt-2">{blocks}</div>
    </details>
  );
}

/** One fact with its verification badge and a link to its evidence. Memoised: a record
 *  re-renders as a whole, but its rows only change when their own data does. */
export const FactRow = memo(function FactRow(props: Props) {
  if (props.as === "item") {
    return (
      <li className="border-rule flex flex-wrap items-start justify-between gap-2 border-b py-2">
        <div>
          <Subject {...props} />
        </div>
        <Badge {...props} />
      </li>
    );
  }
  const differs = (props.disagreements?.length ?? 0) > 0;
  return (
    <>
      <tr
        data-state={props.state}
        className={differs ? "fact" : "fact border-rule border-b"}
      >
        <th scope="row" className="py-2 pr-2 text-left font-normal">
          <Subject {...props} />
        </th>
        <td className="py-2 pr-2">
          <Badge {...props} />
        </td>
        <td className="text-meta py-2">{props.price}</td>
      </tr>
      {differs ? (
        <tr className="differences border-rule border-b">
          <td colSpan={3} className="pb-3">
            <Differences {...props} />
          </td>
        </tr>
      ) : null}
    </>
  );
});
