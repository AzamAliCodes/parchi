import type { AppErrorCode } from "@/domain/errors";

export type { AppErrorCode };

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
