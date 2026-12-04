// Cross-cutting rules shared by both routes.
import { ulid } from "ulidx";

import { type AppErrorCode, errorMessage } from "@/domain/errors";
import { log, type LogFields } from "@/lib/log";

import { AppError, upstreamStatus } from "./errors";
import { isAllowedOrigin } from "./origin";
import { clientIp, type Limiter } from "./rateLimit";

export interface RouteContext {
  readonly request: Request;
  readonly requestId: string;
}

export interface RouteOptions {
  readonly route: LogFields["route"];
  readonly limiter: Limiter;
  readonly appUrl: () => string | undefined;
}

/** A JSON response that is never cached and carries its request id. */
export function json(
  body: unknown,
  status: number,
  requestId: string,
  extra: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Request-Id": requestId,
      ...extra,
    },
  });
}

/** An error response in the shared shape, with fixed copy for its code. */
export function errorResponse(
  code: AppErrorCode,
  status: number,
  requestId: string,
  options: { retryAfter?: number | undefined; extraBody?: object } = {},
): Response {
  const { retryAfter, extraBody } = options;
  return json(
    { ok: false, code, message: errorMessage(code, retryAfter), ...extraBody },
    status,
    requestId,
    retryAfter === undefined ? {} : { "Retry-After": String(retryAfter) },
  );
}

/** Runs a route behind the origin check and rate limit, mapping failures to codes. */
export async function handle(
  options: RouteOptions,
  request: Request,
  run: (context: RouteContext) => Promise<Response>,
): Promise<Response> {
  const requestId = ulid();
  const { route, limiter } = options;
  try {
    if (!isAllowedOrigin(request.headers, options.appUrl())) {
      return errorResponse("INVALID_REQUEST", 403, requestId);
    }
    const retryAfter = limiter.take(clientIp(request.headers));
    if (retryAfter > 0) {
      log("warn", {
        requestId,
        route,
        event: "request.limited",
        errorCode: "RATE_LIMITED",
      });
      return errorResponse("RATE_LIMITED", 429, requestId, { retryAfter });
    }
    return await run({ request, requestId });
  } catch (error) {
    const known = error instanceof AppError ? error : null;
    const code = known?.code ?? "INTERNAL";
    const status = known?.httpStatus ?? 500;
    log(status >= 500 ? "error" : "warn", {
      requestId,
      route,
      event: "request.failed",
      errorCode: code,
      // The class of the cause only: messages may quote document content.
      errorName: errorClass(known ? known.cause : error),
      upstreamStatus: upstreamStatus(known?.cause),
    });
    return errorResponse(code, status, requestId);
  }
}

function errorClass(cause: unknown): string | undefined {
  return cause instanceof Error ? cause.constructor.name : undefined;
}
