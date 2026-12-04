import path from "node:path";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const root = import.meta.dirname;

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(root, "src"),
      "server-only": path.resolve(root, "tests/setup/serverOnly.ts"),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.{ts,tsx}"],
    setupFiles: ["tests/setup/noNetwork.ts"],
    coverage: {
      provider: "v8",
      include: ["src/lib/**", "src/domain/**", "src/components/**"],
      exclude: [
        // Canvas, audio and the React session hook: exercised by the Playwright suite.
        "src/lib/client/browserTools.ts",
        "src/lib/client/useSession.ts",
        "src/lib/image/downscale.worker.ts",
        "src/lib/image/downscaleImage.ts",
        // Types only.
        "src/domain/types.ts",
      ],
      thresholds: {
        "src/lib/reconcile/**": { branches: 95 },
        "src/lib/pricing/**": { branches: 95 },
        "src/lib/fhir/**": { branches: 95 },
        "src/lib/safety/**": { branches: 95 },
        "src/domain/**": { lines: 90 },
        "src/lib/http/**": { lines: 85 },
        "src/components/**": { lines: 70 },
        "src/lib/client/**": { lines: 90 },
      },
    },
  },
});
