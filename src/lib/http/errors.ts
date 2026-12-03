import type { AppErrorCode } from "@/domain/errors";

export type { AppErrorCode };

/** The numeric status of an upstream failure. Its message is never logged. */
export function upstreamStatus(cause: unknown): number | undefined {
  if (typeof cause !== "object" || cause === null || !("status" in cause)) {
    return undefined;
  }
  return typeof cause.status === "number" ? cause.status : undefined;
}

export class AppError extends Error {
  constructor(
    readonly code: AppErrorCode,
    readonly httpStatus: number,
    message: string,
    override readonly cause?: unknown,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "AppError";
  }
}
