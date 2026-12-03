// The extract route is intercepted in the browser with recorded fixtures, so no test
// calls the live model. Reconciliation and the FHIR builder run for real.
import { readFileSync } from "node:fs";

import { expect, type Page, test as base } from "@playwright/test";

import { ALL_FILES, documentPath } from "./paths";

const STEMS = [
  "prescription-1",
  "prescription-2",
  "lab-report",
  "discharge-summary",
  "history",
] as const;

type Stem = (typeof STEMS)[number];

export const ALL_STEMS: readonly Stem[] = STEMS;

function recorded(sample: Stem, documentId: string): string {
  const raw = readFileSync(`tests/fixtures/extractions/${sample}.json`, "utf8");
  const original = /"documentId": "([0-9A-Z]{26})"/.exec(raw)?.[1] ?? "";
  return raw.replaceAll(original, documentId);
}

export interface Upload {
  readonly filename: string;
  readonly documentId: string;
  readonly body: Buffer;
}

export interface MockOptions {
  readonly fail?: readonly Stem[];
}

export async function mockExtract(page: Page, options: MockOptions = {}) {
  const uploads: Upload[] = [];
  await page.route("**/api/extract", async (route) => {
    const body = route.request().postDataBuffer() ?? Buffer.alloc(0);
    const text = body.toString("latin1");
    const filename = /filename="([^"]+)"/.exec(text)?.[1] ?? "";
    const documentId = /name="documentId"\r\n\r\n([0-9A-Z]{26})/.exec(text)?.[1] ?? "";
    uploads.push({ filename, documentId, body });
    const sample = STEMS.find((s) => filename.includes(s));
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

export async function addDocuments(page: Page) {
  await page.goto("/");
  await page
    .getByLabel("Add files", { exact: true })
    .setInputFiles(ALL_FILES.map(documentPath));
  await expect(
    page.getByRole("list", { name: "Documents" }).getByRole("listitem"),
  ).toHaveCount(ALL_FILES.length);
}

export async function build(page: Page) {
  await page.getByRole("button", { name: "Build record" }).click();
  await expect(page.getByRole("heading", { name: "Patient history" })).toBeVisible();
}

export { expect };
