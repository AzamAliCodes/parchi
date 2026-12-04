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
      // One branch stays open: a defensive fallback in reconcile/index.ts that grouping
      // never reaches.
      thresholds: { lines: 100, statements: 100, functions: 100, branches: 99 },
    },
  },
});
