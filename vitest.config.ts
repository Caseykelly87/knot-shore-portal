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
      // At or just under the measured figures, and no higher than the 90%
      // the Python repos hold. A drop below fails the run.
      thresholds: { lines: 90, statements: 90, branches: 90, functions: 90 },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
});
