import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    globals: true,
    coverage: {
      provider: "v8",
      // The data shapers, loaders and route handlers. Pages and
      // components are covered by render tests but not measured here.
      include: ["lib/**/*.ts", "app/api/**/*.ts"],
      reporter: ["text-summary", "text"],
      // The gate the Python repos hold (90%; 89.6% for branches, half a
      // point under the 90.2% measured when it was set). The suite measures
      // well above it (99.27% of statements and lines, 94.73% of branches,
      // 100% of functions with server-side exceptions paging); the gate catches a
      // large drop, not a small one. A drop below fails the run.
      thresholds: { lines: 90, statements: 90, branches: 89.6, functions: 90 },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
});
