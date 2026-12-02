import { type NextRequest, NextResponse } from "next/server";

import { readEnv } from "@/lib/env";

// The App Router emits inline scripts, so "script-src 'self'" alone would stop the page
// hydrating. A per-request nonce keeps inline injection blocked.
function policy(nonce: string, isDevelopment: boolean): string {
  const evaluation = isDevelopment ? " 'unsafe-eval'" : "";
  return [
    "default-src 'self'",
    "img-src 'self' blob: data:",
    "media-src 'self' blob:",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${evaluation}`,
    // "unsafe-inline" for styles is the one accepted relaxation (section 16): Next.js
    // inlines critical CSS.
    "style-src 'self' 'unsafe-inline'",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "font-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

export function middleware(request: NextRequest): NextResponse {
  const nonce = btoa(crypto.randomUUID());
  const value = policy(nonce, readEnv().isDevelopment);
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", value);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", value);
  return response;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|samples).*)"],
};
