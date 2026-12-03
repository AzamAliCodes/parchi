// Draws the documents the browser tests upload, so no binary files live in the repository.
// Their contents do not matter: extraction is answered from the recorded fixtures.
import { mkdirSync, writeFileSync } from "node:fs";

import { chromium, type Page } from "@playwright/test";

import { DOCUMENT_DIR } from "./paths";

const sheet = (title: string, lines: readonly string[]) =>
  `<body style="font:28px sans-serif;margin:48px"><h2>${title}</h2>${lines
    .map((line) => `<p>${line}</p>`)
    .join("")}</body>`;

async function photo(page: Page, name: string, lines: readonly string[]) {
  await page.setContent(sheet("Test prescription", lines));
  await page.screenshot({ path: `${DOCUMENT_DIR}/${name}.jpg`, type: "jpeg" });
}

async function report(page: Page, name: string, lines: readonly string[]) {
  await page.setContent(sheet("Test report", lines));
  await page.pdf({ path: `${DOCUMENT_DIR}/${name}.pdf`, format: "A4" });
}

/** One second of a quiet tone as 16-bit mono WAV. */
function tone(): Buffer {
  const rate = 8000;
  const data = Buffer.alloc(rate * 2);
  for (let i = 0; i < rate; i += 1) {
    data.writeInt16LE(Math.round(Math.sin(i / 4) * 2000), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

export default async function globalSetup(): Promise<void> {
  mkdirSync(DOCUMENT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 1100 } });
  await photo(page, "prescription-1", ["Tab Glycomet 500  1-0-1", "Tab Amlong 5  0-0-1"]);
  await photo(page, "prescription-2", [
    "Tab Glycomet 500  1-0-1",
    "Tab Amlong 10  1-0-0",
  ]);
  await report(page, "lab-report", ["HbA1c 7.8 %"]);
  await report(page, "discharge-summary", ["Allergies: Penicillin"]);
  await browser.close();
  writeFileSync(`${DOCUMENT_DIR}/history.wav`, tone());
}
