"use client";

import { useEffect, useState } from "react";

import type { SourceDocument } from "@/domain/types";
import { phaseLabel } from "@/lib/present/labels";

interface Props {
  readonly documents: readonly SourceDocument[];
  readonly building: boolean;
}

const settled = (d: SourceDocument) =>
  d.status.phase !== "queued" && d.status.phase !== "extracting";

export function ProgressRail({ documents, building }: Props) {
  const done = documents.filter(settled);
  const summary = done.map((d) => `${d.filename}: ${phaseLabel(d.status)}`).join(". ");
  const [announced, setAnnounced] = useState("");

  // Debounced, so five documents landing together make one announcement.
  useEffect(() => {
    const timer = setTimeout(() => {
      setAnnounced(summary);
    }, 500);
    return () => {
      clearTimeout(timer);
    };
  }, [summary]);

  return (
    <div className="no-print">
      <p aria-live="polite" className="sr-only">
        {announced}
      </p>
      {building ? (
        <div className="flex flex-col gap-2">
          <p className="text-label">
            {done.length === documents.length
              ? "Cross-checking documents"
              : `Read ${done.length} of ${documents.length}`}
          </p>
          <ol className="text-meta text-ink-muted flex flex-col gap-1">
            {documents.map((d) => (
              <li key={d.id} data-phase={d.status.phase} className="chip">
                {d.filename}: {phaseLabel(d.status)}
              </li>
            ))}
          </ol>
          {/* Matches the height of the first record rows, so nothing jumps. */}
          <div aria-hidden="true" className="flex flex-col gap-4 pt-4">
            {documents.map((d) => (
              <div key={d.id} className="bg-sunken h-16 rounded" />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
