// NODE_ENV alone, apart from env.ts, so the middleware bundle does not carry zod.
// Next.js inlines this value at build time.
export function isDevelopment(): boolean {
  return process.env.NODE_ENV === "development";
}
