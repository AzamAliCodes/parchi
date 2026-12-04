"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import { Copy, Download, Printer } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { errorMessage } from "@/domain/errors";
import type { ReconciledRecord } from "@/domain/types";
import { downloadJson, recordJson } from "@/lib/client/exporting";

interface Props {
  readonly record: ReconciledRecord;
  readonly fhirBundle: Record<string, unknown> | null;
}

export function ExportBar({ record, fhirBundle }: Props) {
  const [copied, setCopied] = useState("");
  const disabled = fhirBundle === null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(recordJson(record));
      setCopied("Record JSON copied.");
    } catch {
      setCopied("Copying was blocked by the browser.");
    }
  };
  const exports = (
    <>
      <Button
        disabled={disabled}
        onClick={
          fhirBundle
            ? () => {
                downloadJson("parchi-fhir-bundle.json", fhirBundle);
              }
            : undefined
        }
      >
        <Download aria-hidden="true" size={16} /> Download FHIR
      </Button>
      <Button disabled={disabled} onClick={() => void copy()}>
        <Copy aria-hidden="true" size={16} /> Copy JSON
      </Button>
    </>
  );
  return (
    <div className="no-print flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          onClick={() => {
            window.print();
          }}
        >
          <Printer aria-hidden="true" size={16} /> Print handoff
        </Button>
        {disabled ? (
          <Tooltip.Provider>
            <Tooltip.Root>
              <Tooltip.Trigger asChild>
                <span tabIndex={0} className="flex gap-2">
                  {exports}
                </span>
              </Tooltip.Trigger>
              <Tooltip.Content className="bg-ink text-raised text-meta rounded p-2">
                {errorMessage("FHIR_BUILD_INVALID")}
              </Tooltip.Content>
            </Tooltip.Root>
          </Tooltip.Provider>
        ) : (
          exports
        )}
      </div>
      {disabled ? (
        <p className="text-label">{errorMessage("FHIR_BUILD_INVALID")}</p>
      ) : null}
      <p role="status" className="text-meta">
        {copied}
      </p>
    </div>
  );
}
