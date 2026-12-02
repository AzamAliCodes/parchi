// The only module that reads process.env.
import { z } from "zod";

import { AppError } from "@/lib/http/errors";

export const DEFAULT_MODEL = "gemini-3.8-flash";
// The specification names gemini-3.5-flash, which is not a published model ID.
export const FALLBACK_MODEL = "gemini-3.6-flash";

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

export function requireApiKey(): string {
  const key = readEnv().geminiApiKey;
  if (!key) throw new AppError("API_KEY_MISSING", 503, "GEMINI_API_KEY is not set.");
  return key;
}
