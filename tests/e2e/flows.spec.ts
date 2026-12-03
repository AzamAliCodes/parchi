import { readFileSync } from "node:fs";

import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import {
  addSamples,
  altered,
  build,
  documentPath,
  expect,
  mockExtract,
  SAMPLES,
  test,
} from "./helpers";

const chips = (page: Page) =>
  page.getByRole("list", { name: "Documents" }).getByRole("listitem");

async function violations(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  return result.violations.map((v) => `${v.id}: ${v.nodes[0]?.html ?? ""}`);
}

test("happy path: mixed files to a verified record", async ({ page, problems }) => {
  const uploads = await mockExtract(page);
  await page.goto("/");
  await page
    .getByLabel("Add files", { exact: true })
    .setInputFiles(
      ["prescription-1.jpg", "prescription-2.jpg", "lab-report.pdf", "history.webm"].map(
        documentPath,
      ),
    );
  await expect(chips(page)).toHaveCount(4);
  await expect(
    page.getByRole("img", { name: "prescription-1.jpg, image" }),
  ).toBeVisible();
  await build(page);

  const metformin = page.getByRole("row", { name: /Metformin 500 mg tablet/ });
  await expect(metformin.getByText("2 sources", { exact: true })).toBeVisible();
  await expect(metformin).toContainText("Price list not loaded");
  await expect(page.getByText(/Not a medical record/).first()).toBeVisible();
  await expect(page.getByText("SAMPLE DATA", { exact: false })).toHaveCount(0);

  // Images are redrawn before upload, so no EXIF block can survive.
  const image = uploads.find((u) => u.filename === "prescription-1.jpg");
  expect(image?.body.includes("Exif")).toBe(false);
  expect(image?.body.length).toBeGreaterThan(1000);
  expect(problems).toEqual([]);
});

test("a planted contradiction is expanded on load with both values", async ({ page }) => {
  await mockExtract(page);
  await addSamples(page);
  await build(page);
  await expect(page.getByText("SAMPLE DATA", { exact: false })).toBeVisible();
  await expect(page.getByText("Sources disagree", { exact: true })).toBeVisible();
  const block = page.locator("tr.differences").first();
  await expect(block.getByText("Documents differ on strength")).toBeVisible();
  await expect(block).toContainText("5 mg");
  await expect(block).toContainText("10 mg");
  await expect(block).toContainText("sample-prescription-2.jpg");
  await expect(
    page.getByText("Documents disagree on Amlodipine. Confirm which is current."),
  ).toBeVisible();
});

const ALL_FILES = [
  "prescription-1.jpg",
  "prescription-2.jpg",
  "lab-report.pdf",
  "discharge-summary.pdf",
  "history.webm",
];

async function addOwnFiles(page: Page) {
  await page.goto("/");
  await page
    .getByLabel("Add files", { exact: true })
    .setInputFiles(ALL_FILES.map(altered));
  await expect(chips(page)).toHaveCount(ALL_FILES.length);
}

test("partial failure keeps the rest and says what is missing", async ({ page }) => {
  await mockExtract(page, { fail: ["lab-report"] });
  await addOwnFiles(page);
  await build(page);
  await expect(page.getByText("1 of 5 documents are not in this record.")).toBeVisible();
  await expect(page.getByRole("row", { name: /Metformin/ })).toBeVisible();
});

test("total failure builds nothing and offers a retry on each", async ({ page }) => {
  await mockExtract(page, { fail: [...SAMPLES] });
  await addOwnFiles(page);
  await page.getByRole("button", { name: "Build record" }).click();
  await expect(page.getByRole("button", { name: /^Retry / })).toHaveCount(5, {
    timeout: 15_000,
  });
  await expect(page.getByRole("heading", { name: "Patient history" })).toHaveCount(0);
});

test("samples fall back to stored readings, and say so", async ({ page }) => {
  await mockExtract(page, { fail: [...SAMPLES] });
  await addSamples(page);
  await build(page);
  await expect(page.getByText("not read live by AI", { exact: false })).toBeVisible();
  await expect(page.getByText("Sources disagree", { exact: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download FHIR" }).click();
  const bundle = readFileSync(await (await download).path(), "utf8");
  expect(bundle).toContain("not a live AI extraction");
  expect(bundle).not.toContain("gemini");
});

test("a missing API key shows the setup view", async ({ page }) => {
  // Answered here, so a key in .env.local can never turn this into a live call. The
  // route's own 503 is covered by the unit tests.
  await page.route("**/api/extract", (route) =>
    route.fulfill({
      status: 503,
      json: { ok: false, code: "API_KEY_MISSING", message: "no key" },
    }),
  );
  await addSamples(page);
  await page.getByRole("button", { name: "Build record" }).click();
  await expect(
    page.getByRole("heading", { name: "Parchi needs a Gemini API key" }),
  ).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test("a record cannot be built while files are still being added", async ({ page }) => {
  await mockExtract(page);
  // The last sample arrives late, as a slow file would.
  await page.route("**/samples/history.webm", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 100));
    await route.continue();
  });
  await page.addInitScript(() => {
    // Always invoked with its context, through "call" below.
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const decode = AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData = async function slow(data) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return decode.call(this, data);
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Try with sample documents" }).click();
  // Clicked at the first opportunity: Playwright waits only until it is enabled.
  await page.getByRole("button", { name: "Build record" }).click();
  await expect(page.getByText("from 5 documents", { exact: false })).toBeVisible();
});

test("a duplicate file is rejected before it can reach the server", async ({ page }) => {
  const uploads = await mockExtract(page);
  await page.goto("/");
  const input = page.getByLabel("Add files", { exact: true });
  await input.setInputFiles(documentPath("lab-report.pdf"));
  await expect(chips(page)).toHaveCount(1);
  await input.setInputFiles(documentPath("lab-report.pdf"));
  await expect(
    page.getByText("You've already added this file.", { exact: false }),
  ).toBeVisible();
  await expect(chips(page)).toHaveCount(1);
  expect(uploads).toHaveLength(0);
});

test("the evidence drawer shows the snippet and returns focus", async ({ page }) => {
  await mockExtract(page);
  await addSamples(page);
  await build(page);
  const trigger = page.getByRole("button", { name: "Metformin 500 mg tablet" });
  await trigger.click();
  const drawer = page.getByRole("dialog");
  await expect(
    drawer.getByText("Tab Glycomet 500 1-0-1", { exact: false }).first(),
  ).toBeVisible();
  await expect(drawer.getByRole("img").first()).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

async function tabTo(page: Page, name: string) {
  const target = page.getByRole("button", { name, exact: true });
  for (let i = 0; i < 40; i += 1) {
    if (await target.evaluate((node) => node === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Could not reach ${name} by keyboard.`);
}

test("the whole flow completes by keyboard", async ({ page }) => {
  await mockExtract(page);
  await page.goto("/");
  await tabTo(page, "Add files");
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (
    await chooser
  ).setFiles(["prescription-1.jpg", "prescription-2.jpg"].map(documentPath));
  await expect(chips(page)).toHaveCount(2);
  await tabTo(page, "Build record");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Patient history" })).toBeVisible();
  await tabTo(page, "Metformin 500 mg tablet");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await tabTo(page, "Download FHIR");
  const download = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  await download;
});

test("the FHIR download is a Bundle", async ({ page }) => {
  await mockExtract(page);
  await addSamples(page);
  await build(page);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download FHIR" }).click();
  const bundle: unknown = JSON.parse(readFileSync(await (await download).path(), "utf8"));
  expect(bundle).toMatchObject({ resourceType: "Bundle", type: "document" });
});

test("a failed export leaves a usable record", async ({ page }) => {
  await mockExtract(page);
  await page.route("**/api/reconcile", async (route) => {
    const response = await route.fetch();
    const body: unknown = await response.json();
    const record =
      typeof body === "object" && body && "record" in body ? body.record : null;
    await route.fulfill({
      status: 422,
      json: { ok: false, code: "FHIR_BUILD_INVALID", message: "x", record },
    });
  });
  await addSamples(page);
  await build(page);
  await expect(page.getByRole("button", { name: "Download FHIR" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Print handoff" })).toBeEnabled();
});

test("print produces one page with no chrome and numbered sources", async ({ page }) => {
  await mockExtract(page);
  await addSamples(page);
  await build(page);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Print handoff" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Add files" })).toBeHidden();
  await expect(page.getByRole("heading", { name: "Sources" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Metformin 500 mg tablet" }),
  ).toBeVisible();
  const pdf = await page.pdf({ preferCSSPageSize: true });
  await test.info().attach("handoff.pdf", { body: pdf, contentType: "application/pdf" });
  if (process.env["PRINT_OUT"]) {
    const { writeFileSync } = await import("node:fs");
    writeFileSync(process.env["PRINT_OUT"], pdf);
  }
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});

test("no horizontal scrolling at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await mockExtract(page);
  const overflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  await addSamples(page);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await build(page);
  expect(await overflow()).toBeLessThanOrEqual(0);
  if (process.env["SHOT_MOBILE"]) {
    await page.screenshot({ path: process.env["SHOT_MOBILE"], fullPage: true });
  }
});

test("axe finds nothing on the three views", async ({ page }) => {
  await mockExtract(page);
  await page.goto("/");
  expect(await violations(page)).toEqual([]);
  await addSamples(page);
  expect(await violations(page)).toEqual([]);
  await build(page);
  if (process.env["SHOT_DESKTOP"]) {
    await page.screenshot({ path: process.env["SHOT_DESKTOP"], fullPage: true });
  }
  expect(await violations(page)).toEqual([]);
});

test("security headers are set", async ({ page }) => {
  const response = await page.goto("/");
  const headers = response?.headers() ?? {};
  expect(headers["content-security-policy"]).toContain("object-src 'none'");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("no-referrer");
});
