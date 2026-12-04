import { ReconcileRequestSchema, type ReconcileRequest } from "@/domain/api";
import type { PriceTable, ReconciledRecord, SourceDocument } from "@/domain/types";
import { buildFhirBundle } from "@/lib/fhir/build";
import { log } from "@/lib/log";
import { listedAtOtherStrength, matchPrice } from "@/lib/pricing/match";
import { reconcile } from "@/lib/reconcile";
import { scrubAdvisory } from "@/lib/safety/scrub";

import { readBodyCapped } from "./body";
import { AppError } from "./errors";
import { errorResponse, handle, json } from "./handle";
import type { Limiter } from "./rateLimit";

export interface ReconcileHandlerDeps {
  readonly priceTable: PriceTable;
  readonly defaultModel: () => string;
  readonly limiter: Limiter;
  readonly appUrl: () => string | undefined;
  readonly now?: () => Date;
  readonly buildBundle?: typeof buildFhirBundle;
}

const MAX_BODY = 2 * 1024 * 1024;

async function readRequest(request: Request): Promise<ReconcileRequest> {
  const body = new TextDecoder().decode(await readBodyCapped(request, MAX_BODY));
  let parsed: ReconcileRequest;
  try {
    const raw: unknown = JSON.parse(body);
    parsed = ReconcileRequestSchema.parse(raw);
  } catch (error) {
    throw new AppError("INVALID_REQUEST", 400, "Malformed request.", error);
  }
  const ids = new Set(parsed.documents.map((d) => d.id));
  const read = new Set(parsed.extractions.map((e) => e.documentId));
  if (ids.size !== parsed.documents.length || read.size !== parsed.extractions.length) {
    throw new AppError("INVALID_REQUEST", 400, "Duplicate document identifiers.");
  }
  // An unknown document means the client is out of sync: refuse, never drop.
  if ([...read].some((id) => !ids.has(id))) {
    throw new AppError("CITATION_ORPHANED", 400, "Citation refers to no document.");
  }
  return parsed;
}

function toSourceDocuments(input: ReconcileRequest): SourceDocument[] {
  const byDocument = new Map(input.extractions.map((e) => [e.documentId, e]));
  return input.documents.map((meta) => {
    const extraction = byDocument.get(meta.id);
    return {
      id: meta.id,
      kind: meta.kind,
      filename: meta.filename,
      byteSize: meta.byteSize,
      mimeType: meta.mimeType,
      previewUrl: "",
      status: extraction ? { phase: "extracted", extraction } : { phase: "unreadable" },
    };
  });
}

function otherStrengths(record: ReconciledRecord, table: PriceTable): string[] {
  return record.medications.flatMap((m) =>
    m.composition && listedAtOtherStrength(m.composition, table) ? [m.key] : [],
  );
}

/** POST /api/reconcile: extractions in, record and FHIR bundle out. No model call. */
export function createReconcileHandler(deps: ReconcileHandlerDeps) {
  const options = {
    route: "reconcile",
    limiter: deps.limiter,
    appUrl: deps.appUrl,
  } as const;
  return (request: Request): Promise<Response> =>
    handle(options, request, async ({ requestId }) => {
      const started = Date.now();
      const input = await readRequest(request);
      // The request comes from the browser, so the safety filter runs again here.
      const scrubbed = input.extractions.map(scrubAdvisory);
      const cleaned = { ...input, extractions: scrubbed.map((s) => s.extraction) };
      const table = deps.priceTable;
      const record = reconcile({
        extractions: cleaned.extractions,
        documents: toSourceDocuments(cleaned),
        generatedAt: (deps.now?.() ?? new Date()).toISOString(),
        priceTable: table,
        matchPrice: (c) => matchPrice(c, table),
      });
      const base = { requestId, route: "reconcile" } as const;
      const models = new Map(input.documents.map((d) => [d.id, d.model]));

      let fhirBundle: unknown;
      try {
        fhirBundle = (deps.buildBundle ?? buildFhirBundle)(record, {
          modelFor: (id) => models.get(id) ?? deps.defaultModel(),
        });
      } catch {
        // Always a bug. The record is still returned so it remains usable.
        log("error", { ...base, event: "fhir.invalid", errorCode: "FHIR_BUILD_INVALID" });
        return errorResponse("FHIR_BUILD_INVALID", 422, requestId, {
          extraBody: { record },
        });
      }

      const reconcileMs = Date.now() - started;
      const total = record.medications.length;
      log("info", {
        ...base,
        event: "reconcile.done",
        latencyMs: reconcileMs,
        documentCount: record.documents.length,
        medicationCount: total,
        corroboratedCount: record.medications.filter(
          (m) => m.verification === "corroborated",
        ).length,
        contradictedCount: record.medications.filter(
          (m) => m.verification === "contradicted",
        ).length,
        priceMatchRate: total === 0 ? 0 : record.savings.matchedCount / total,
        droppedBySafetyFilter: scrubbed.reduce((sum, s) => sum + s.dropped, 0),
      });
      return json(
        {
          ok: true,
          record,
          fhirBundle,
          meta: {
            datasetVersion: table.datasetVersion,
            sourceAsOf: table.sourceAsOf,
            priceListLoaded: table.entries.length > 0,
            listedAtOtherStrengths: otherStrengths(record, table),
            reconcileMs,
          },
        },
        200,
        requestId,
      );
    });
}
