"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { type ReactNode, useState } from "react";

import { Button } from "@/components/ui/Button";
import type { Citation, SourceDocument } from "@/domain/types";
import type { DocumentIndex } from "@/lib/present/documents";

interface Props {
  readonly subject: string;
  readonly citations: readonly Citation[];
  readonly index: DocumentIndex;
  readonly children: ReactNode;
}

function Preview({ document }: { readonly document: SourceDocument | undefined }) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const unavailable = <p className="text-meta">Source preview unavailable.</p>;
  if (!document?.previewUrl || state === "failed") return unavailable;
  if (document.kind === "audio") {
    return <audio controls src={document.previewUrl} className="w-full" />;
  }
  // PDFs are never rendered inline (object-src 'none').
  if (document.kind !== "image") return unavailable;
  return (
    <>
      {state === "loading" ? (
        <p role="status" className="spinner text-meta">
          Loading source
        </p>
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={document.previewUrl}
        alt={`The original document ${document.filename}`}
        decoding="async"
        className="border-rule w-full rounded border"
        onLoad={() => {
          setState("ready");
        }}
        onError={() => {
          setState("failed");
        }}
      />
    </>
  );
}

/** The source text and original document behind a fact, in a side drawer. */
export function EvidenceDrawer({ subject, citations, index, children }: Props) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="fact-link text-ink min-h-6 text-left font-medium underline underline-offset-4"
        >
          {children}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay no-print fixed inset-0" />
        <Dialog.Content
          aria-describedby={undefined}
          className="drawer no-print bg-raised border-rule fixed inset-y-0 right-0 flex w-full flex-col gap-4 overflow-y-auto border-l p-4 md:w-1/2"
        >
          <div className="flex items-start justify-between gap-4">
            <Dialog.Title className="text-title">Evidence for {subject}</Dialog.Title>
            <Dialog.Close asChild>
              <Button aria-label="Close evidence">
                <X aria-hidden="true" size={16} />
              </Button>
            </Dialog.Close>
          </div>
          {citations.map((citation) => {
            const document = index.byId.get(citation.documentId);
            return (
              <section key={citation.documentId} className="flex flex-col gap-2">
                <h3 className="text-label">
                  {document?.filename ?? "Unknown document"}
                  {citation.locator ? `, at ${citation.locator}` : ""}
                </h3>
                <pre className="text-mono bg-sunken rounded p-3 font-mono whitespace-pre-wrap">
                  {citation.snippet}
                </pre>
                <Preview document={document} />
              </section>
            );
          })}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
