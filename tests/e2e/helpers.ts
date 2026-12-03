// The extract route is intercepted in the browser with recorded fixtures, so no test
// calls the live model. Reconciliation and the FHIR builder run for real.
import { readFileSync } from "node:fs";

import { expect, type Page, test as base } from "@playwright/test";

export const SAMPLES = [
  "prescription-1",
  "prescription-2",
  "lab-report",
  "discharge-summary",
  "history",
] as const;

type Sample = (typeof SAMPLES)[number];

export const documentPath = (file: string) => `tests/fixtures/documents/${file}`;

function recorded(sample: Sample, documentId: string): string {
  const raw = readFileSync(`tests/fixtures/extractions/${sample}.json`, "utf8");
  const original = /"documentId": "([0-9A-Z]{26})"/.exec(raw)?.[1] ?? "";
  return raw.replaceAll(original, documentId);
}

/** The same document with one byte appended: a user's own file, not a shipped sample. */
export function altered(file: string) {
  const mimeType = file.endsWith(".pdf")
    ? "application/pdf"
    : file.endsWith(".webm")
      ? "audio/webm"
      : "image/jpeg";
  const buffer = Buffer.concat([readFileSync(documentPath(file)), Buffer.from("\n")]);
  return { name: file, mimeType, buffer };
}

export interface Upload {
  readonly filename: string;
  readonly documentId: string;
  readonly body: Buffer;
}

export interface MockOptions {
  readonly fail?: readonly Sample[];
}

export async function mockExtract(page: Page, options: MockOptions = {}) {
  const uploads: Upload[] = [];
  await page.route("**/api/extract", async (route) => {
    const body = route.request().postDataBuffer() ?? Buffer.alloc(0);
    const text = body.toString("latin1");
    const filename = /filename="([^"]+)"/.exec(text)?.[1] ?? "";
    const documentId = /name="documentId"\r\n\r\n([0-9A-Z]{26})/.exec(text)?.[1] ?? "";
    uploads.push({ filename, documentId, body });
    const sample = SAMPLES.find((s) => filename.includes(s));
    if (!sample || options.fail?.includes(sample)) {
      await route.fulfill({
        status: 502,
        json: { ok: false, code: "MODEL_UNAVAILABLE", message: "busy" },
      });
      return;
    }
    const extraction: unknown = JSON.parse(recorded(sample, documentId));
    await route.fulfill({
      json: {
        ok: true,
        extraction,
        meta: { model: "gemini-3.8-flash", latencyMs: 5, truncatedPages: 0 },
      },
    });
  });
  return uploads;
}

let caller = 0;

export const test = base.extend<{ problems: string[] }>({
  // Each test is its own caller, so the rate limiter does not couple them.
  page: async ({ page }, provide, info) => {
    caller += 1;
    await page.setExtraHTTPHeaders({ "x-real-ip": `10.${info.workerIndex}.0.${caller}` });
    await provide(page);
  },
  problems: async ({ page }, provide) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      if (/Content Security Policy/i.test(message.text())) problems.push(message.text());
    });
    await provide(problems);
  },
});

export async function addSamples(page: Page, count = 5) {
  await page.goto("/");
  await page.getByRole("button", { name: "Try with sample documents" }).click();
  await expect(
    page.getByRole("list", { name: "Documents" }).getByRole("listitem"),
  ).toHaveCount(count);
}

export async function build(page: Page) {
  await page.getByRole("button", { name: "Build record" }).click();
  await expect(page.getByRole("heading", { name: "Patient history" })).toBeVisible();
}

export { expect };
