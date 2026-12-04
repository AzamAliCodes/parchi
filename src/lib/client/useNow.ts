"use client";

import { useEffect, useState } from "react";

import type { SessionDocument } from "./session";

/** The current time, ticking once a second only while a document waits out a rate
 *  limit. Otherwise it never re-renders. */
export function useNow(documents: readonly SessionDocument[]): number {
  const [now, setNow] = useState(() => Date.now());
  const until = Math.max(0, ...documents.map((d) => d.retryAt ?? 0));
  useEffect(() => {
    if (until <= Date.now()) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= until) clearInterval(timer);
    }, 1000);
    setNow(Date.now());
    return () => {
      clearInterval(timer);
    };
  }, [until]);
  return now;
}
