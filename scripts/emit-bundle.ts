// Writes a FHIR bundle built from the recorded test extractions, for offline validation.
// Run: npm run emit:bundle
import { mkdirSync, writeFileSync } from "node:fs";

import { buildFhirBundle } from "../src/lib/fhir/build";
import { allFixtures, run } from "../tests/fixtures/builders";

const bundle = buildFhirBundle(run(allFixtures), { modelFor: () => "gemini-3.8-flash" });
mkdirSync("scripts/output", { recursive: true });
writeFileSync(
  "scripts/output/sample-bundle.json",
  `${JSON.stringify(bundle, null, 2)}\n`,
);
process.stdout.write("Wrote scripts/output/sample-bundle.json\n");
