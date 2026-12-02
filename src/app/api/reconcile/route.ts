import { readEnv } from "@/lib/env";
import { createLimiter } from "@/lib/http/rateLimit";
import { createReconcileHandler } from "@/lib/http/reconcileHandler";
import { priceTable } from "@/lib/pricing";

export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = createReconcileHandler({
  priceTable,
  defaultModel: () => readEnv().primaryModel,
  limiter: createLimiter(10),
  appUrl: () => readEnv().appUrl,
});
