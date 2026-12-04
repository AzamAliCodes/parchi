import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { modelChain, readEnv, requireApiKey } from "@/lib/env";
import type { GeminiClient } from "@/lib/gemini/client";
import { AppError, upstreamStatus } from "@/lib/http/errors";
import { createExtractHandler } from "@/lib/http/extractHandler";
import { isAllowedOrigin } from "@/lib/http/origin";
import { preparePdf } from "@/lib/http/pdf";
import { clientIp, createLimiter } from "@/lib/http/rateLimit";
import { createReconcileHandler } from "@/lib/http/reconcileHandler";
import { normaliseMime, sniffMime } from "@/lib/intake/media";

import {
  allFixtures,
  composition,
  docId,
  extraction,
  medication,
  sourceDocument,
  testTable,
} from "../fixtures/builders";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const reply = JSON.stringify({
  documentType: "prescription",
  patientHints: { name: null, ageText: null, sex: null },
  medications: [],
  conditions: [{ text: "Asthma", citation: { snippet: "Asthma", locator: null } }],
  allergies: [],
  labResults: [],
  documentDate: null,
  legibilityNote: null,
});

const working: GeminiClient = { generate: () => Promise.resolve({ text: reply }) };

function extractRoute(client: () => GeminiClient = () => working) {
  return createExtractHandler({
    client,
    models: () => ["primary", "fallback"],
    limiter: createLimiter(30),
    appUrl: () => undefined,
  });
}

interface Fields {
  bytes?: Uint8Array;
  type?: string;
  kind?: string;
  documentId?: string;
  extra?: boolean;
  headers?: Record<string, string>;
}

function upload(fields: Fields = {}): Request {
  const form = new FormData();
  const bytes = new Uint8Array(fields.bytes ?? JPEG);
  form.set("file", new File([bytes], "a.jpg", { type: fields.type ?? "image/jpeg" }));
  form.set("documentId", fields.documentId ?? docId(1));
  form.set("kind", fields.kind ?? "image");
  if (fields.extra) form.set("other", "x");
  return new Request("http://localhost/api/extract", {
    method: "POST",
    body: form,
    headers: { host: "localhost", ...fields.headers },
  });
}

describe("POST /api/extract", () => {
  it("returns an extraction and forbids caching", async () => {
    const response = await extractRoute()(upload());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBeTruthy();
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      meta: { model: "primary", truncatedPages: 0 },
    });
  });

  it.each([
    [{ type: "image/gif" }, 400, "UNSUPPORTED_MEDIA_TYPE"],
    [{ type: "image/png" }, 400, "MIME_MISMATCH"],
    [{ kind: "audio" }, 400, "MIME_MISMATCH"],
    [{ documentId: "nope" }, 400, "INVALID_REQUEST"],
    [{ extra: true }, 400, "INVALID_REQUEST"],
    [{ bytes: new Uint8Array() }, 400, "INVALID_REQUEST"],
    [{ bytes: new Uint8Array(4 * 1024 * 1024 + 1) }, 413, "UPLOAD_TOO_LARGE"],
    [{ headers: { "content-length": "99999999" } }, 413, "UPLOAD_TOO_LARGE"],
    [{ headers: { origin: "https://elsewhere.example" } }, 403, "INVALID_REQUEST"],
  ])("rejects %o", async (fields, status, code) => {
    const response = await extractRoute()(upload(fields));
    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toMatchObject({ ok: false, code });
  });

  it("rejects a body that is not multipart", async () => {
    const request = new Request("http://localhost/api/extract", {
      method: "POST",
      body: "plain",
    });
    expect((await extractRoute()(request)).status).toBe(400);
  });

  it("reports a missing key as 503", async () => {
    const route = extractRoute(() => {
      throw new AppError("API_KEY_MISSING", 503, "no key");
    });
    const response = await route(upload());
    expect(response.status).toBe(503);
  });

  it("maps an unknown failure to INTERNAL without leaking it", async () => {
    const route = extractRoute(() => {
      throw new Error("secret detail");
    });
    const response = await route(upload());
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("secret");
  });

  it("limits a burst and states when to retry", async () => {
    const route = extractRoute();
    for (let i = 0; i < 10; i += 1) await route(upload());
    const response = await route(upload());
    expect(response.status).toBe(429);
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});

function reconcileRoute(
  over: Partial<Parameters<typeof createReconcileHandler>[0]> = {},
) {
  return createReconcileHandler({
    priceTable: testTable,
    defaultModel: () => "primary",
    limiter: createLimiter(10),
    appUrl: () => undefined,
    now: () => new Date("2026-12-05T00:00:00Z"),
    ...over,
  });
}

const documents = allFixtures.map((e, i) => {
  const { id, kind, filename, byteSize, mimeType } = sourceDocument(i + 1);
  return {
    id,
    kind,
    filename,
    byteSize,
    mimeType,
    ...(i === 0 ? { model: "fallback" } : {}),
  };
});
const body = { extractions: allFixtures, documents };

const post = (payload: unknown) =>
  new Request("http://localhost/api/reconcile", {
    method: "POST",
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });

describe("POST /api/reconcile", () => {
  it("returns the record, bundle and metadata", async () => {
    const response = await reconcileRoute()(post(body));
    expect(response.status).toBe(200);
    const result: unknown = await response.json();
    expect(result).toMatchObject({
      ok: true,
      record: { generatedAt: "2026-12-05T00:00:00.000Z" },
      fhirBundle: { resourceType: "Bundle" },
      meta: { priceListLoaded: true },
    });
    expect(JSON.stringify(result)).toContain(
      "fallback via Parchi (AI extraction); primary via Parchi",
    );
  });

  it("uses the clock when none is injected", async () => {
    const route = createReconcileHandler({
      priceTable: testTable,
      defaultModel: () => "primary",
      limiter: createLimiter(10),
      appUrl: () => undefined,
    });
    expect((await route(post(body))).status).toBe(200);
  });

  it.each([
    ["bad json", "{", "INVALID_REQUEST"],
    ["no extractions", { extractions: [], documents }, "INVALID_REQUEST"],
    [
      "duplicates",
      { extractions: allFixtures, documents: [documents[0], documents[0]] },
      "INVALID_REQUEST",
    ],
    [
      "orphans",
      { extractions: allFixtures, documents: documents.slice(1) },
      "CITATION_ORPHANED",
    ],
    ["oversize", "x".repeat(3 * 1024 * 1024), "UPLOAD_TOO_LARGE"],
  ])("rejects %s", async (_label, payload, code) => {
    const response = await reconcileRoute()(post(payload));
    await expect(response.json()).resolves.toMatchObject({ ok: false, code });
  });

  it("keeps the record usable when the export fails", async () => {
    const route = reconcileRoute({
      buildBundle: () => {
        throw new Error("bug");
      },
    });
    const response = await route(post(body));
    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      code: "FHIR_BUILD_INVALID",
      record: { generatedAt: "2026-12-05T00:00:00.000Z" },
    });
  });
});

describe("rate limiter", () => {
  it("refills continuously and evicts idle buckets", () => {
    let time = 0;
    const limiter = createLimiter(30, () => time);
    for (let i = 0; i < 10; i += 1) expect(limiter.take("a")).toBe(0);
    expect(limiter.take("a")).toBe(20);
    time += 20_000;
    expect(limiter.take("a")).toBe(0);
    time += 31 * 60 * 1000;
    limiter.take("b");
    expect(limiter.size()).toBe(1);
  });

  it("identifies a caller", () => {
    expect(clientIp(new Headers({ "x-real-ip": "1.1.1.1" }))).toBe("1.1.1.1");
    expect(clientIp(new Headers({ "x-forwarded-for": "2.2.2.2, 3.3.3.3" }))).toBe(
      "2.2.2.2",
    );
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("upstream status", () => {
  it("is read only when it is a number", () => {
    expect(upstreamStatus(Object.assign(new Error("quota"), { status: 429 }))).toBe(429);
    for (const other of [new Error("x"), { status: "429" }, null, "429"]) {
      expect(upstreamStatus(other)).toBeUndefined();
    }
  });
});

describe("origin", () => {
  const check = (headers: Record<string, string>, app?: string) =>
    isAllowedOrigin(new Headers(headers), app);

  it("allows missing or matching headers and refuses the rest", () => {
    expect(check({ host: "a.test" })).toBe(true);
    expect(check({ host: "a.test", origin: "https://a.test" })).toBe(true);
    expect(check({ host: "x", referer: "https://a.test/p" }, "https://a.test")).toBe(
      true,
    );
    expect(check({ host: "a.test", origin: "https://b.test" }, "not a url")).toBe(false);
    expect(check({ host: "a.test", origin: "null" })).toBe(false);
  });
});

describe("media sniffing", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);

  it.each([
    [JPEG, "image/jpeg"],
    [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "image/png"],
    [bytes("RIFF0000WEBP"), "image/webp"],
    [bytes("RIFF0000WAVE"), "audio/wav"],
    [bytes("RIFF0000AVI "), null],
    [bytes("%PDF-1.7"), "application/pdf"],
    [new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]), "audio/webm"],
    [bytes("0000ftypM4A "), "audio/mp4"],
    [bytes("0000ftypheic"), null],
    [bytes("ID3"), "audio/mpeg"],
    [new Uint8Array([0xff, 0xfb]), "audio/mpeg"],
    [bytes("hello"), null],
    [new Uint8Array(), null],
  ])("sniffs %#", (input, expected) => {
    expect(sniffMime(input)).toBe(expected);
  });

  it("normalises aliases", () => {
    expect(normaliseMime("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(normaliseMime("audio/x-m4a")).toBe("audio/mp4");
    expect(normaliseMime("")).toBe("");
  });
});

describe("PDF preparation", () => {
  async function pdf(pages: number) {
    const document = await PDFDocument.create();
    for (let i = 0; i < pages; i += 1) document.addPage();
    return document.save();
  }

  it("keeps short documents untouched", async () => {
    await expect(preparePdf(await pdf(2))).resolves.toMatchObject({ truncatedPages: 0 });
  });

  it("keeps the first ten pages", async () => {
    const result = await preparePdf(await pdf(13));
    expect(result.truncatedPages).toBe(3);
    expect((await PDFDocument.load(result.bytes)).getPageCount()).toBe(10);
  });

  it("rejects an unreadable file", async () => {
    await expect(preparePdf(new TextEncoder().encode("%PDF-junk"))).rejects.toMatchObject(
      {
        code: "INVALID_REQUEST",
      },
    );
  });
});

describe("environment", () => {
  it("retries the first model once, then tries the others", () => {
    const before = process.env["GEMINI_MODEL"];
    delete process.env["GEMINI_MODEL"];
    expect(modelChain()).toEqual([
      "gemini-3.5-flash-lite",
      "gemini-3.5-flash-lite",
      "gemini-3.8-flash",
      "gemini-3.1-flash-lite",
    ]);
    process.env["GEMINI_MODEL"] = "gemini-3.8-flash";
    expect(modelChain()).toEqual([
      "gemini-3.8-flash",
      "gemini-3.8-flash",
      "gemini-3.1-flash-lite",
    ]);
    if (before === undefined) delete process.env["GEMINI_MODEL"];
    else process.env["GEMINI_MODEL"] = before;
  });

  it("reads defaults and requires a key", () => {
    const before = process.env["GEMINI_API_KEY"];
    delete process.env["GEMINI_API_KEY"];
    const model = process.env["GEMINI_MODEL"];
    delete process.env["GEMINI_MODEL"];
    expect(readEnv().primaryModel).toBe("gemini-3.5-flash-lite");
    if (model !== undefined) process.env["GEMINI_MODEL"] = model;
    expect(() => requireApiKey()).toThrow(/GEMINI_API_KEY/);
    process.env["GEMINI_API_KEY"] = " k ";
    expect(requireApiKey()).toBe("k");
    if (before === undefined) delete process.env["GEMINI_API_KEY"];
    else process.env["GEMINI_API_KEY"] = before;
  });
});

describe("route edges", () => {
  async function onePagePdf() {
    const document = await PDFDocument.create();
    document.addPage();
    return document.save();
  }

  it("reads a PDF, notes a model fallback and counts dropped advice", async () => {
    const advice = JSON.stringify({
      ...JSON.parse(reply),
      allergies: [
        { text: "You should take rest", citation: { snippet: "x", locator: null } },
      ],
    });
    let calls = 0;
    const flaky: GeminiClient = {
      generate: () =>
        calls++ === 0
          ? Promise.reject(Object.assign(new Error("busy"), { status: 503 }))
          : Promise.resolve({ text: advice }),
    };
    const response = await extractRoute(() => flaky)(
      upload({ bytes: await onePagePdf(), type: "application/pdf", kind: "pdf" }),
    );
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      meta: { model: "fallback", truncatedPages: 0 },
    });
  });

  it("refuses a request with no content type", async () => {
    const response = await extractRoute()(
      new Request("http://localhost/api/extract", {
        method: "POST",
        headers: { host: "localhost" },
      }),
    );
    await expect(response.json()).resolves.toMatchObject({ code: "INVALID_REQUEST" });
  });

  it("marks a document without an extraction unreadable and flags other strengths", async () => {
    const lone = extraction(1, {
      medications: [
        medication(1, { proposedComposition: composition("amlodipine", 10) }),
      ],
    });
    const [first, second] = documents;
    const response = await reconcileRoute()(
      post({ extractions: [lone], documents: [first, second] }),
    );
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      meta: { listedAtOtherStrengths: [expect.any(String)] },
      record: { documents: [{}, { status: { phase: "unreadable" } }] },
    });
  });

  it("reconciles a record with no medicines", async () => {
    const factsOnly = { ...allFixtures[0], medications: [] };
    const response = await reconcileRoute()(
      post({ extractions: [factsOnly], documents: documents.slice(0, 1) }),
    );
    expect(response.status).toBe(200);
  });

  it("keeps a recent caller's bucket when sweeping idle ones", () => {
    let time = 0;
    const limiter = createLimiter(30, () => time);
    limiter.take("idle");
    time += 25 * 60 * 1000;
    limiter.take("recent");
    time += 10 * 60 * 1000;
    limiter.take("third");
    expect(limiter.size()).toBe(2);
  });

  it("reports a password-protected PDF as locked", async () => {
    const document = await PDFDocument.create();
    document.addPage();
    document.context.trailerInfo.Encrypt = document.context.obj({});
    await expect(preparePdf(await document.save())).rejects.toMatchObject({
      code: "PDF_LOCKED",
    });
  });
});
