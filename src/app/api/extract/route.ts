import { readEnv, requireApiKey } from "@/lib/env";
import { createGeminiClient } from "@/lib/gemini/client";
import { createExtractHandler } from "@/lib/http/extractHandler";
import { createLimiter } from "@/lib/http/rateLimit";

export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = createExtractHandler({
  client: () => createGeminiClient(requireApiKey()),
  models: () => [readEnv().primaryModel, readEnv().fallbackModel],
  limiter: createLimiter(30),
  appUrl: () => readEnv().appUrl,
});
