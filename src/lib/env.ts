// The only module that reads process.env.
import { z } from "zod";

import { AppError } from "@/lib/http/errors";

// On the free tier only the lite model answered reliably, so it leads. Each model has
// its own allowance.
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
export const FALLBACK_MODEL = "gemini-3.8-flash";
export const LAST_RESORT_MODEL = "gemini-3.1-flash-lite";

export type ModelChain = readonly [primary: string, ...fallbacks: string[]];

const optional = z
  .string()
  .optional()
  .transform((value) => (value?.trim() ? value.trim() : undefined));

const EnvSchema = z.object({
  GEMINI_API_KEY: optional,
  GEMINI_MODEL: optional,
  NEXT_PUBLIC_APP_URL: optional,
  NODE_ENV: optional,
});

// Parsed on call, not at module load: a load-time throw would break `next build`.
export function readEnv() {
  const env = EnvSchema.parse(process.env);
  return {
    geminiApiKey: env.GEMINI_API_KEY,
    primaryModel: env.GEMINI_MODEL ?? DEFAULT_MODEL,
    fallbackModel: FALLBACK_MODEL,
    appUrl: env.NEXT_PUBLIC_APP_URL,
    isDevelopment: env.NODE_ENV === "development",
  };
}

/** The models to try, in order. The first is tried twice: its overload errors are
 *  usually momentary. */
export function modelChain(): ModelChain {
  const { primaryModel, fallbackModel } = readEnv();
  const rest = [fallbackModel, LAST_RESORT_MODEL].filter((m) => m !== primaryModel);
  return [primaryModel, primaryModel, ...rest];
}

/** The Gemini key, or an API_KEY_MISSING error the client turns into setup steps. */
export function requireApiKey(): string {
  const key = readEnv().geminiApiKey;
  if (!key) throw new AppError("API_KEY_MISSING", 503, "GEMINI_API_KEY is not set.");
  return key;
}
