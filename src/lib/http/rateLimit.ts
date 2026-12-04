// In-process token bucket keyed by IP. Per instance on a serverless host, so
// approximate: adequate for damping abuse.
const TEN_MINUTES = 10 * 60 * 1000;
const EVICT_AFTER = 30 * 60 * 1000;
const BUCKET_SIZE = 10;
// Idle buckets are swept at most this often, so a request costs O(1), not O(callers).
const SWEEP_EVERY = 60 * 1000;

interface Bucket {
  tokens: number;
  updatedAt: number;
}

export interface Limiter {
  /** Returns 0 when allowed, otherwise the seconds to wait. */
  take(key: string): number;
  size(): number;
}

/** A token bucket per caller: `perTenMinutes` requests, bursts of up to ten. */
export function createLimiter(
  perTenMinutes: number,
  now: () => number = Date.now,
): Limiter {
  const buckets = new Map<string, Bucket>();
  const refillPerMs = perTenMinutes / TEN_MINUTES;
  let lastSweep = now();
  const sweep = (at: number) => {
    if (at - lastSweep < SWEEP_EVERY) return;
    lastSweep = at;
    for (const [other, bucket] of buckets) {
      if (at - bucket.updatedAt > EVICT_AFTER) buckets.delete(other);
    }
  };
  return {
    take(key) {
      const at = now();
      sweep(at);
      const bucket = buckets.get(key) ?? { tokens: BUCKET_SIZE, updatedAt: at };
      bucket.tokens = Math.min(
        BUCKET_SIZE,
        bucket.tokens + (at - bucket.updatedAt) * refillPerMs,
      );
      bucket.updatedAt = at;
      buckets.set(key, bucket);
      if (bucket.tokens >= 1) {
        bucket.tokens -= 1;
        return 0;
      }
      return Math.ceil((1 - bucket.tokens) / refillPerMs / 1000);
    },
    size: () => buckets.size,
  };
}

/** The caller's address as reported by the host. */
export function clientIp(headers: Headers): string {
  // x-real-ip is set by the host and cannot be supplied by the caller on Vercel.
  return (
    headers.get("x-real-ip") ??
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}
