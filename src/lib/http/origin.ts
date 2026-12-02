function hostOf(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

/** A missing Origin and Referer is allowed; a mismatched one is always refused. */
export function isAllowedOrigin(headers: Headers, appUrl: string | undefined): boolean {
  const claimed = [headers.get("origin"), headers.get("referer")].filter(
    (value) => value !== null,
  );
  const allowed = new Set(
    [headers.get("host"), appUrl ? hostOf(appUrl) : null].filter(
      (value) => value !== null,
    ),
  );
  return claimed.every((value) => {
    const host = hostOf(value);
    return host !== null && allowed.has(host);
  });
}
