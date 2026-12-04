"use client";

import { FileText, Mic, X } from "lucide-react";
import { memo } from "react";

import { Button } from "@/components/ui/Button";
import type { SourceDocument } from "@/domain/types";
import { canRetry, fileSize, phaseLabel } from "@/lib/present/labels";

interface Props {
  readonly document: SourceDocument;
  readonly retryInSeconds: number;
  readonly busy: boolean;
  readonly onRemove: (id: string) => void;
  readonly onRetry: () => void;
}

function Thumbnail({ document }: { readonly document: SourceDocument }) {
  const alt = `${document.filename}, ${document.kind}`;
  if (document.kind === "image") {
    return (
      // A local object URL: there is nothing for an image optimiser to do.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={document.previewUrl}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="size-12 rounded-xl object-cover"
      />
    );
  }
  const Icon = document.kind === "pdf" ? FileText : Mic;
  return (
    <span
      role="img"
      aria-label={alt}
      data-kind={document.kind}
      className="file-tile flex size-12 items-center justify-center rounded-xl"
    >
      <Icon aria-hidden="true" size={20} />
    </span>
  );
}

/** One uploaded document with its reading status. Memoised, so a status change in one
 *  chip does not re-render the others. */
export const DocumentChip = memo(function DocumentChip(props: Props) {
  const { document, retryInSeconds, busy } = props;
  const failed = document.status.phase === "failed";
  return (
    <li
      data-phase={document.status.phase}
      className={`chip clay-card flex min-w-0 items-center gap-3 rounded-2xl border p-2 ${failed ? "border-contradicted" : "border-rule"}`}
    >
      <Thumbnail document={document} />
      <div className="min-w-0 flex-1">
        <p className="text-label truncate">{document.filename}</p>
        <p className="text-meta text-ink-muted">
          {fileSize(document.byteSize)} ·{" "}
          {phaseLabel(document.status, retryInSeconds || undefined)}
        </p>
      </div>
      {canRetry(document.status) ? (
        <Button
          variant="ghost"
          disabled={busy || retryInSeconds > 0}
          onClick={props.onRetry}
          aria-label={`Retry ${document.filename}`}
        >
          Retry
        </Button>
      ) : null}
      <Button
        variant="ghost"
        disabled={busy}
        onClick={() => {
          props.onRemove(document.id);
        }}
        aria-label={`Remove ${document.filename}`}
      >
        <X aria-hidden="true" size={16} />
      </Button>
    </li>
  );
});
