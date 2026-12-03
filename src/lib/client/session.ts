// Session state lives only in memory: a refresh forgets everything, by design.
import type { ReconcileMeta } from "@/domain/api";
import type { AppErrorCode } from "@/domain/errors";
import type { DocumentStatus, ReconciledRecord, SourceDocument } from "@/domain/types";
import type { PreparedFile } from "@/lib/intake/prepare";

export interface SessionDocument {
  readonly source: SourceDocument;
  readonly file: PreparedFile;
  readonly retryAt?: number | undefined;
  readonly model?: string | undefined;
  readonly truncatedPages: number;
  /** True when the reading was prepared in advance, not read live. */
  readonly stored: boolean;
}

export interface RecordResult {
  readonly record: ReconciledRecord;
  readonly fhirBundle: Record<string, unknown> | null;
  readonly meta: ReconcileMeta | null;
}

export interface SessionState {
  readonly documents: readonly SessionDocument[];
  readonly notices: readonly string[];
  /** Files accepted from the user and not yet added. A record must wait for them. */
  readonly preparing: number;
  readonly building: boolean;
  readonly result: RecordResult | null;
  readonly buildError: AppErrorCode | null;
  readonly isSample: boolean;
  readonly needsKey: boolean;
}

export const initialState: SessionState = {
  documents: [],
  notices: [],
  preparing: 0,
  building: false,
  result: null,
  buildError: null,
  isSample: false,
  needsKey: false,
};

export type Action =
  | { type: "added"; file: PreparedFile; previewUrl: string }
  | { type: "removed"; id: string }
  | { type: "noticed"; message: string }
  | { type: "clearNotices" }
  | { type: "preparing"; by: number }
  | { type: "sample" }
  | {
      type: "status";
      id: string;
      status: DocumentStatus;
      retryAt?: number;
      model?: string;
      truncatedPages?: number;
      stored?: boolean;
    }
  | { type: "building"; building: boolean }
  | { type: "built"; result: RecordResult }
  | { type: "buildFailed"; code: AppErrorCode }
  | { type: "needsKey" };

function added(file: PreparedFile, previewUrl: string): SessionDocument {
  return {
    file,
    truncatedPages: 0,
    stored: false,
    source: {
      id: file.id,
      kind: file.kind,
      filename: file.filename,
      byteSize: file.blob.size,
      mimeType: file.mimeType,
      previewUrl,
      status: { phase: "queued" },
    },
  };
}

export function reducer(state: SessionState, action: Action): SessionState {
  switch (action.type) {
    case "added":
      return {
        ...state,
        result: null,
        buildError: null,
        documents: [...state.documents, added(action.file, action.previewUrl)],
      };
    case "removed": {
      const documents = state.documents.filter((d) => d.source.id !== action.id);
      return {
        ...state,
        documents,
        result: null,
        isSample: documents.length > 0 && state.isSample,
      };
    }
    case "noticed":
      return { ...state, notices: [...state.notices, action.message] };
    case "clearNotices":
      return { ...state, notices: [] };
    case "preparing":
      return { ...state, preparing: state.preparing + action.by };
    case "sample":
      return { ...state, isSample: true };
    case "status":
      return {
        ...state,
        documents: state.documents.map((d) =>
          d.source.id === action.id
            ? {
                ...d,
                retryAt: action.retryAt,
                model: action.model ?? d.model,
                truncatedPages: action.truncatedPages ?? d.truncatedPages,
                stored: action.stored ?? false,
                source: { ...d.source, status: action.status },
              }
            : d,
        ),
      };
    case "building":
      return {
        ...state,
        building: action.building,
        buildError: action.building ? null : state.buildError,
      };
    case "built":
      return { ...state, building: false, result: action.result, buildError: null };
    case "buildFailed":
      return { ...state, building: false, buildError: action.code };
    case "needsKey":
      return { ...state, building: false, needsKey: true };
  }
}
