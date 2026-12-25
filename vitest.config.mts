import { availableParallelism } from "os";
import path from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname) } },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    testTimeout: 15000,
    // Each process takes about 0.5 GB, and by default there is one per core: 7 GB on a 16-core machine.
    maxWorkers: Math.max(1, Math.min(4, availableParallelism() - 1)),
  },
});
