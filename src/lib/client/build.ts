import type { DocumentMeta } from "@/domain/api";
import type { Extraction } from "@/domain/types";
import {
  allowsStoredReading,
  pickStoredReading,
  STORED_READING_MODEL,
} from "@/lib/intake/storedReadings";

import { requestExtraction, requestRecord } from "./api";
import { runPool } from "./pool";
import type { Action, SessionDocument } from "./session";

// A burst of ten requests risks a free-tier 429 that looks like a product failure.
const CONCURRENCY = 4;

type Dispatch = (action: Action) => void;

interface Read {
  readonly extraction: Extraction;
  readonly meta: DocumentMeta;
}

async function storedReading(document: SessionDocument): Promise<Extraction | null> {
  try {
    const response = await fetch("/samples/readings.json");
    const readings: unknown = await response.json();
    return pickStoredReading(readings, document.file.hash, document.source.id);
  } catch {
    return null;
  }
}

function metaFor(document: SessionDocument, model: string | undefined): DocumentMeta {
  const { id, kind, filename, byteSize, mimeType } = document.source;
  return { id, kind, filename, byteSize, mimeType, ...(model ? { model } : {}) };
}

async function readOne(
  document: SessionDocument,
  dispatch: Dispatch,
): Promise<Read | null> {
  const { id, status } = document.source;
  // A stored reading is tried live again on the next build.
  if (status.phase === "extracted" && !document.stored) {
    return { extraction: status.extraction, meta: metaFor(document, document.model) };
  }
  if (status.phase === "unreadable") return null;
  dispatch({ type: "status", id, status: { phase: "extracting" } });
  const outcome = await requestExtraction(document.file);
  if (outcome.ok) {
    const { extraction, meta } = outcome.data;
    dispatch({
      type: "status",
      id,
      status: { phase: "extracted", extraction },
      model: meta.model,
      truncatedPages: meta.truncatedPages,
    });
    return { extraction, meta: metaFor(document, meta.model) };
  }
  if (outcome.code === "NO_CLINICAL_CONTENT") {
    dispatch({ type: "status", id, status: { phase: "unreadable" } });
    return null;
  }
  if (allowsStoredReading(outcome.code)) {
    const extraction = await storedReading(document);
    if (extraction) {
      dispatch({
        type: "status",
        id,
        status: { phase: "extracted", extraction },
        model: STORED_READING_MODEL,
        stored: true,
      });
      return { extraction, meta: metaFor(document, STORED_READING_MODEL) };
    }
  }
  if (outcome.code === "API_KEY_MISSING") dispatch({ type: "needsKey" });
  dispatch({
    type: "status",
    id,
    status: { phase: "failed", error: outcome.code },
    ...(outcome.retryAfterSeconds
      ? { retryAt: Date.now() + outcome.retryAfterSeconds * 1000 }
      : {}),
  });
  return null;
}

/** Reads every unread document, then reconciles whatever succeeded. */
export async function buildRecord(
  documents: readonly SessionDocument[],
  dispatch: Dispatch,
): Promise<void> {
  dispatch({ type: "building", building: true });
  const read = (
    await runPool(documents, CONCURRENCY, (d) => readOne(d, dispatch))
  ).filter((r) => r !== null);
  if (read.length === 0) {
    dispatch({ type: "building", building: false });
    return;
  }
  const outcome = await requestRecord(
    read.map((r) => r.extraction),
    read.map((r) => r.meta),
  );
  if (outcome.ok) {
    const { record, fhirBundle, meta } = outcome.data;
    dispatch({ type: "built", result: { record, fhirBundle, meta } });
  } else if (outcome.record) {
    dispatch({
      type: "built",
      result: { record: outcome.record, fhirBundle: null, meta: null },
    });
  } else {
    dispatch({ type: "buildFailed", code: outcome.code });
  }
}
