import path from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname) } },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    testTimeout: 15000,
    // Las pruebas de la API cambian el estado de las cotizaciones de ejemplo;
    // tests/unit/security-*.test.ts prueba la protección encendida.
    env: { COTI_PROTECT_SEEDS: "false" },
  },
});
