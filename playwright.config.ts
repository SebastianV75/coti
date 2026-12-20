import { defineConfig, devices } from "@playwright/test";
import webpush from "web-push";
import { BASE_URL, MAIL_URL, DATABASE_URL, PORT, SESSION, SMTP_PORT } from "./e2e/env";

// Chromium with a fake microphone: lets us test the voice note recording
// without hardware or interactive permissions.
const fakeMic = {
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
};

// Throwaway notification keys: nothing is sent (no test leaves a device subscribed when accepting).
const vapid = webpush.generateVAPIDKeys();

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  // All tests share a single server, a single account and a single database.
  // With one worker, sign-ups and status changes do not collide.
  fullyParallel: false,
  workers: 1,
  // In CI one retry tells a flaky test (it passes the second time and is reported as flaky, with the
  // trace of the first attempt kept) from a broken one. Locally a failure is a failure.
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [
    ["list"],
    ...(process.env.CI ? ([["github"]] as const) : []),
    ["html", { open: "never", outputFolder: "playwright-report" }],
  ],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: BASE_URL,
    // All tests start with the owner's session; the client ones use the `client` fixture.
    storageState: SESSION,
    locale: "es-MX",
    timezoneId: "America/Mexico_City",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    permissions: ["microphone"],
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: fakeMic,
      },
    },
    {
      // Emulated Pixel 7 in Chromium (Coti's main use is on the phone).
      name: "mobile",
      use: {
        ...devices["Pixel 7"],
        launchOptions: fakeMic,
      },
    },
  ],
  // Production build + next start: the build takes ~1 min once, but
  // the server answers without compiling routes on demand. In dev, the first
  // visit to each route compiles and makes the tests slow and unstable, and dev
  // also adds overlays and warnings to the console.
  // E2E_PREBUILT=1 skips the build: e2e.yml builds once and every shard downloads the result.
  webServer: [{
    command: `node e2e/mail-server.mjs ${SMTP_PORT} ${new URL(MAIL_URL).port}`,
    url: MAIL_URL,
    reuseExistingServer: false,
  }, {
    command: `node e2e/create-db.mjs && ${process.env.E2E_PREBUILT ? "" : "pnpm build && "}pnpm exec next start -p ${PORT}`,
    // Answers 503 until the database is ready.
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: false,
    timeout: 300_000,
    stdout: "ignore",
    stderr: "pipe",
    env: {
      DATABASE_URL,
      BETTER_AUTH_SECRET: "only-for-the-e2e-tests-0123456789",
      COTI_URL_PUBLICA: BASE_URL,
      SMTP_URL: `smtp://127.0.0.1:${SMTP_PORT}`,
      COTI_CORREO_DE: "Coti <coti@ejemplo.mx>",
      VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey,
      VAPID_SUBJECT: "mailto:coti@ejemplo.mx",
      // No key and in demo mode: the app reads the note with simple rules (lib/demo.ts), with no external network.
      ANTHROPIC_API_KEY: "",
      COTI_MODO_DEMO: "true",
      NEXT_TELEMETRY_DISABLED: "1",
      // Tests do not send analytics, even if there is a key in .env.
      NEXT_PUBLIC_POSTHOG_KEY: "",
      PORT: String(PORT),
      // The suite makes many POST/PATCH requests in a row from localhost: the
      // lib/security limits are raised only here. The production defaults do not change.
      COTI_TRUST_PROXY: "false",
      COTI_RATE_CREATE: "1000/60",
      COTI_RATE_WRITE: "1000/60",
      COTI_RATE_READ: "10000/60",
      COTI_RATE_PAGE: "10000/60",
      COTI_RATE_ACCESS: "1000/60",
      COTI_MAX_AGENT_RUNS_PER_BUSINESS_DAY: "10000",
      COTI_MAX_AGENT_RUNS_PER_HOUR: "10000",
      COTI_MAX_AGENT_RUNS_PER_DAY: "10000",
      COTI_MAX_AGENT_RUNS_PER_BUSINESS_HOUR: "10000",
      COTI_MAX_AGENT_RUNS_PER_NEW_BUSINESS_DAY: "10000",
      COTI_AGENT_NEW_BUSINESS_PCT: "100",
      COTI_AGENT_PER_BUSINESS: "50",
      COTI_AGENT_QUEUE: "50",
    },
  }],
});
