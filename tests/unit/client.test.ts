// The browser client against a mocked fetch: retries, error mapping and the build flow.
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppErrorCode } from "@/domain/errors";
import type { DocumentStatus } from "@/domain/types";
import { requestExtraction, requestRecord } from "@/lib/client/api";
import { buildRecord } from "@/lib/client/build";
import type { Action, SessionDocument } from "@/lib/client/session";
import type { PreparedFile } from "@/lib/intake/prepare";

import { allFixtures, docId, fixtures, run, sourceDocument } from "../fixtures/builders";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

type Reply = { status: number; body?: unknown; headers?: Record<string, string> };

/** Stubs fetch with replies keyed by URL; each URL's replies are used in order. */
function stubFetch(replies: Record<string, Reply[]>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", (url: string) => {
    calls.push(url);
    const reply = replies[url]?.shift();
    if (!reply) return Promise.reject(new Error("offline"));
    const text = reply.body === undefined ? "not json" : JSON.stringify(reply.body);
    return Promise.resolve(
      new Response(text, { status: reply.status, headers: reply.headers }),
    );
  });
  return calls;
}

const failure = (code: AppErrorCode, extra: object = {}) => ({
  ok: false,
  code,
  message: "x",
  ...extra,
});

function file(n: number): PreparedFile {
  return {
    id: docId(n),
    kind: "image",
    filename: `f${n}.jpg`,
    mimeType: "image/jpeg",
    blob: new Blob(["x"]),
    hash: `h${n}`,
  };
}

const extracted = (n: number) => ({
  ok: true,
  extraction: allFixtures[n - 1],
  meta: { model: "m", latencyMs: 1, truncatedPages: n === 3 ? 2 : 0 },
});

const record = run(allFixtures);
const built = {
  ok: true,
  record,
  fhirBundle: { resourceType: "Bundle" },
  meta: {
    datasetVersion: "t",
    sourceAsOf: "t",
    priceListLoaded: false,
    listedAtOtherStrengths: [],
    reconcileMs: 1,
  },
};

describe("request helpers", () => {
  it("returns parsed data on success", async () => {
    stubFetch({ "/api/extract": [{ status: 200, body: extracted(1) }] });
    const outcome = await requestExtraction(file(1));
    expect(outcome).toMatchObject({ ok: true, data: { meta: { model: "m" } } });
  });

  it("retries a 502 once, after a pause", async () => {
    vi.useFakeTimers();
    const calls = stubFetch({
      "/api/extract": [
        { status: 502, body: failure("MODEL_UNAVAILABLE") },
        { status: 200, body: extracted(1) },
      ],
    });
    const pending = requestExtraction(file(1));
    await vi.advanceTimersByTimeAsync(1500);
    await expect(pending).resolves.toMatchObject({ ok: true });
    expect(calls).toHaveLength(2);
  });

  it("does not retry a missing key, a 4xx or a second failure", async () => {
    vi.useFakeTimers();
    const calls = stubFetch({
      "/api/extract": [
        { status: 503, body: failure("API_KEY_MISSING") },
        { status: 400, body: failure("MIME_MISMATCH") },
        { status: 503, body: failure("MODEL_UNAVAILABLE") },
        { status: 503, body: failure("MODEL_UNAVAILABLE") },
      ],
    });
    await expect(requestExtraction(file(1))).resolves.toMatchObject({
      code: "API_KEY_MISSING",
    });
    await expect(requestExtraction(file(1))).resolves.toMatchObject({
      code: "MIME_MISMATCH",
    });
    const pending = requestExtraction(file(1));
    await vi.advanceTimersByTimeAsync(1500);
    await expect(pending).resolves.toMatchObject({ code: "MODEL_UNAVAILABLE" });
    expect(calls).toHaveLength(4);
  });

  it("maps a host's bare 413, unknown errors, rate limits and lost connections", async () => {
    stubFetch({
      "/api/extract": [
        { status: 413 },
        { status: 500 },
        { status: 429, body: failure("RATE_LIMITED"), headers: { "retry-after": "12" } },
      ],
    });
    await expect(requestExtraction(file(1))).resolves.toMatchObject({
      code: "UPLOAD_TOO_LARGE",
    });
    await expect(requestExtraction(file(1))).resolves.toMatchObject({ code: "INTERNAL" });
    await expect(requestExtraction(file(1))).resolves.toMatchObject({
      code: "RATE_LIMITED",
      retryAfterSeconds: 12,
    });
    await expect(requestExtraction(file(1))).resolves.toMatchObject({ code: "NETWORK" });
  });

  it("keeps the record that comes with a failed export", async () => {
    stubFetch({
      "/api/reconcile": [
        { status: 422, body: failure("FHIR_BUILD_INVALID", { record }) },
      ],
    });
    const outcome = await requestRecord([], []);
    expect(outcome).toMatchObject({ ok: false, code: "FHIR_BUILD_INVALID" });
    expect(outcome.ok ? null : outcome.record?.generatedAt).toBe(record.generatedAt);
  });
});

function session(n: number, status: DocumentStatus, model?: string): SessionDocument {
  return {
    source: { ...sourceDocument(n), status },
    file: file(n),
    truncatedPages: 0,
    ...(model ? { model } : {}),
  };
}

async function runBuild(documents: SessionDocument[], replies: Record<string, Reply[]>) {
  const actions: Action[] = [];
  const calls = stubFetch(replies);
  await buildRecord(documents, (action) => actions.push(action));
  return { actions, calls };
}

describe("building a record", () => {
  it("reads what is unread, skips what is settled and reports each outcome", async () => {
    const { actions, calls } = await runBuild(
      [
        session(1, { phase: "extracted", extraction: fixtures.prescription1 }, "earlier"),
        session(2, { phase: "unreadable" }),
        session(3, { phase: "queued" }),
        session(4, { phase: "queued" }),
        session(5, { phase: "queued" }),
      ],
      {
        "/api/extract": [
          { status: 200, body: extracted(3) },
          { status: 422, body: failure("NO_CLINICAL_CONTENT") },
          {
            status: 429,
            body: failure("RATE_LIMITED"),
            headers: { "retry-after": "30" },
          },
        ],
        "/api/reconcile": [{ status: 200, body: built }],
      },
    );
    expect(calls.filter((c) => c === "/api/extract")).toHaveLength(3);
    const statuses = actions.flatMap((a) =>
      a.type === "status" ? [a.status.phase] : [],
    );
    expect(statuses.sort()).toEqual(
      [
        "extracted",
        "extracting",
        "extracting",
        "extracting",
        "failed",
        "unreadable",
      ].sort(),
    );
    expect(actions.some((a) => a.type === "status" && a.truncatedPages === 2)).toBe(true);
    expect(actions.some((a) => a.type === "status" && a.retryAt !== undefined)).toBe(
      true,
    );
    expect(actions.at(-1)).toMatchObject({
      type: "built",
      result: { meta: { reconcileMs: 1 } },
    });
  });

  it("asks for a key, and stops when nothing could be read", async () => {
    const { actions, calls } = await runBuild([session(1, { phase: "queued" })], {
      "/api/extract": [{ status: 503, body: failure("API_KEY_MISSING") }],
    });
    expect(actions.map((a) => a.type)).toEqual([
      "building",
      "status",
      "needsKey",
      "status",
      "building",
    ]);
    expect(calls).not.toContain("/api/reconcile");
  });

  it("shows a record whose export failed, and reports a failed reconcile", async () => {
    const ready = [
      session(1, { phase: "extracted", extraction: fixtures.prescription1 }),
    ];
    const partial = await runBuild(ready, {
      "/api/reconcile": [
        { status: 422, body: failure("FHIR_BUILD_INVALID", { record }) },
      ],
    });
    expect(partial.actions.at(-1)).toMatchObject({
      type: "built",
      result: { fhirBundle: null, meta: null },
    });
    const failed = await runBuild(ready, {
      "/api/reconcile": [{ status: 400, body: failure("CITATION_ORPHANED") }],
    });
    expect(failed.actions.at(-1)).toEqual({
      type: "buildFailed",
      code: "CITATION_ORPHANED",
    });
  });
});
