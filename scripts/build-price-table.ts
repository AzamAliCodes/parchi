// Run once: npm run build:prices -- 2025-12-31
// The date is the "as of" date of the downloaded list. --accept-partial ships a table
// below the 85 percent parse rate and states its coverage (section 24).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { PriceTableSchema } from "../src/domain/schemas";
import type { PriceTable } from "../src/domain/types";

import { parsePriceList } from "./lib/parsePriceList";

const SOURCE = "scripts/source/janaushadhi-raw.csv";
const TARGET = "src/data/janaushadhi.json";
const MINIMUM_RATE = 0.85;
const MAXIMUM_BYTES = 600 * 1024;

function serialise(table: PriceTable): string {
  return `${JSON.stringify(table)}\n`;
}

function main(): void {
  const sourceAsOf = process.argv[2] ?? "";
  const acceptPartial = process.argv.includes("--accept-partial");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sourceAsOf)) {
    throw new Error("Pass the list's date: npm run build:prices -- YYYY-MM-DD");
  }
  const report = parsePriceList(readFileSync(SOURCE, "utf8"));
  mkdirSync("scripts/output", { recursive: true });
  writeFileSync("scripts/output/unparsed.txt", `${report.unparsed.join("\n")}\n`);
  const rate = report.total === 0 ? 0 : report.entries.length / report.total;
  process.stdout.write(
    `Parsed ${report.entries.length} of ${report.total} rows (${(rate * 100).toFixed(1)}%).\n`,
  );
  if (rate < MINIMUM_RATE && !acceptPartial) {
    throw new Error("Parse rate is below 85 percent. See scripts/output/unparsed.txt.");
  }
  let table = PriceTableSchema.parse({
    datasetVersion:
      rate < MINIMUM_RATE
        ? `${sourceAsOf}, ${Math.floor(rate * 100)}% of rows`
        : sourceAsOf,
    sourceAsOf,
    entries: report.entries,
  });
  if (Buffer.byteLength(serialise(table)) > MAXIMUM_BYTES) {
    // Drop the therapeutic group before ever dropping rows.
    table = {
      ...table,
      entries: table.entries.map((e) => ({ ...e, therapeuticGroup: null })),
    };
  }
  const output = serialise(table);
  if (Buffer.byteLength(output) > MAXIMUM_BYTES) {
    throw new Error("The table exceeds 600 KB.");
  }
  writeFileSync(TARGET, output);
  process.stdout.write(`Wrote ${TARGET}.\n`);
}

main();
