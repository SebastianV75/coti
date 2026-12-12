import path from "path";
import { defineConfig } from "vitest/config";

// Corrida contra Claude real: `ANTHROPIC_API_KEY=... npm run eval`.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "..") } },
  test: {
    root: path.resolve(import.meta.dirname, ".."),
    environment: "node",
    include: ["evals/**/*.eval.ts"],
    testTimeout: 180_000,
    hookTimeout: 30_000,
    maxConcurrency: 5,
  },
});
