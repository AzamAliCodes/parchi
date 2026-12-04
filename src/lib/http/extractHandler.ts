import { DocumentIdSchema, SourceKindSchema } from "@/domain/schemas";
import type { SourceKind } from "@/domain/types";
import type { ModelChain } from "@/lib/env";
import type { GeminiClient } from "@/lib/gemini/client";
import { extractDocument } from "@/lib/gemini/extract";
import {
  isAcceptedMime,
  MIME_KINDS,
  normaliseMime,
  SIZE_LIMITS,
  sniffMime,
} from "@/lib/intake/media";
import { log } from "@/lib/log";

import { readBodyCapped } from "./body";
import { AppError, upstreamStatus } from "./errors";
import { handle, json } from "./handle";
import { preparePdf } from "./pdf";
import type { Limiter } from "./rateLimit";

export interface ExtractHandlerDeps {
  /** Throws API_KEY_MISSING when no key is configured. */
  readonly client: () => GeminiClient;
  readonly models: () => ModelChain;
  readonly limiter: Limiter;
  readonly appUrl: () => string | undefined;
}

const MAX_BODY = SIZE_LIMITS.audio + 64 * 1024;

const invalid = (message: string) => new AppError("INVALID_REQUEST", 400, message);

async function readForm(request: Request): Promise<FormData> {
  const body = await readBodyCapped(request, MAX_BODY);
  const type = request.headers.get("content-type") ?? "";
  try {
    return await new Response(body, { headers: { "content-type": type } }).formData();
  } catch (error) {
    throw new AppError("INVALID_REQUEST", 400, "Expected multipart form data.", error);
  }
}

interface Upload {
  readonly documentId: string;
  readonly kind: SourceKind;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
}

/** Validates the multipart upload: fields, declared type, size and magic bytes. */
export async function readUpload(request: Request): Promise<Upload> {
  const form = await readForm(request);
  const names = [...form.keys()].sort().join(",");
  if (names !== "documentId,file,kind") throw invalid("Unexpected form fields.");
  const file = form.get("file");
  const documentId = DocumentIdSchema.safeParse(form.get("documentId"));
  const kind = SourceKindSchema.safeParse(form.get("kind"));
  if (!(file instanceof File) || !documentId.success || !kind.success) {
    throw invalid("Malformed form fields.");
  }
  const mimeType = normaliseMime(file.type);
  if (!isAcceptedMime(mimeType)) {
    throw new AppError("UNSUPPORTED_MEDIA_TYPE", 400, "Unsupported media type.");
  }
  if (file.size > SIZE_LIMITS[MIME_KINDS[mimeType]]) {
    throw new AppError("UPLOAD_TOO_LARGE", 413, "File too large.");
  }
  if (file.size === 0) throw invalid("Empty file.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (sniffMime(bytes) !== mimeType) {
    throw new AppError("MIME_MISMATCH", 400, "Content does not match declared type.");
  }
  if (MIME_KINDS[mimeType] !== kind.data) {
    throw new AppError("MIME_MISMATCH", 400, "Kind does not match content.");
  }
  return { documentId: documentId.data, kind: kind.data, mimeType, bytes };
}

/** POST /api/extract: one document in, one validated extraction out. */
export function createExtractHandler(deps: ExtractHandlerDeps) {
  const options = {
    route: "extract",
    limiter: deps.limiter,
    appUrl: deps.appUrl,
  } as const;
  return (request: Request): Promise<Response> =>
    handle(options, request, async ({ requestId }) => {
      const started = Date.now();
      const client = deps.client();
      const upload = await readUpload(request);
      const base = { requestId, route: "extract" } as const;
      log("info", {
        ...base,
        event: "extract.start",
        documentKind: upload.kind,
        byteSize: upload.bytes.length,
        mimeType: upload.mimeType,
      });
      const media =
        upload.kind === "pdf"
          ? await preparePdf(upload.bytes)
          : { bytes: upload.bytes, truncatedPages: 0 };
      const result = await extractDocument(
        {
          client,
          models: deps.models(),
          onFallback: (cause) => {
            const status = upstreamStatus(cause);
            log("warn", { ...base, event: "model.fallback", upstreamStatus: status });
          },
        },
        { documentId: upload.documentId, mimeType: upload.mimeType, bytes: media.bytes },
      );
      const latencyMs = Date.now() - started;
      log(result.droppedBySafetyFilter > 0 ? "warn" : "info", {
        ...base,
        event: "model.response",
        model: result.model,
        latencyMs,
        promptTokens: result.promptTokens,
        outputTokens: result.outputTokens,
        droppedBySafetyFilter: result.droppedBySafetyFilter,
      });
      return json(
        {
          ok: true,
          extraction: result.extraction,
          meta: {
            model: result.model,
            latencyMs,
            truncatedPages: media.truncatedPages,
          },
        },
        200,
        requestId,
      );
    });
}
