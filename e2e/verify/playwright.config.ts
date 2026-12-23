import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";
import { EVIDENCE } from "./base";

// Walkthroughs against the app that `scripts/verify.sh up` left running. Phone only: it is Coti's main use.
export default defineConfig({
  ...base,
  testDir: ".",
  testIgnore: [],
  outputDir: `${EVIDENCE}/failures`,
  webServer: undefined,
  // Each worker has its own business (e2e/base.ts), so the walkthroughs do not get in each other's way.
  workers: 3,
  retries: 0,
  reporter: [["list"]],
  projects: base.projects!.filter((p) => p.name === "mobile").map((p) => ({ ...p, grep: undefined })),
});
