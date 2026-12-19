import { defineConfig, devices } from "@playwright/test";
import webpush from "web-push";
import { BASE_URL, CORREO_URL, DATABASE_URL, PORT, SESION, SMTP_PORT } from "./e2e/entorno";

// Chromium con micrófono falso: permite probar la grabación de la nota de voz
// sin hardware ni permisos interactivos.
const fakeMic = {
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
};

// Llaves de avisos de usar y tirar: nada se manda (ninguna prueba deja un equipo suscrito al aceptar).
const vapid = webpush.generateVAPIDKeys();

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  // Todos los tests comparten un solo servidor, una sola cuenta y una sola base.
  // Con un worker las altas y los cambios de estado no se pisan.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: BASE_URL,
    // Todas las pruebas empiezan con la sesión del dueño; las del cliente usan el fixture `cliente`.
    storageState: SESION,
    locale: "es-MX",
    timezoneId: "America/Mexico_City",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    permissions: ["microphone"],
  },
  projects: [
    {
      name: "escritorio",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: fakeMic,
      },
    },
    {
      // Pixel 7 emulado en Chromium (el uso principal de Coti es el celular).
      name: "celular",
      use: {
        ...devices["Pixel 7"],
        launchOptions: fakeMic,
      },
    },
  ],
  // Build de producción + next start: el build tarda ~1 min una sola vez, pero
  // el servidor responde sin compilar rutas bajo demanda. En dev, la primera
  // visita a cada ruta compila y hace los tests lentos e inestables, y dev
  // además agrega overlays y warnings a la consola.
  webServer: [{
    command: `node e2e/correo.mjs ${SMTP_PORT} ${new URL(CORREO_URL).port}`,
    url: CORREO_URL,
    reuseExistingServer: false,
  }, {
    command: `node e2e/crear-base.mjs && pnpm build && pnpm exec next start -p ${PORT}`,
    // Responde 503 hasta que la base está lista.
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: false,
    timeout: 300_000,
    stdout: "ignore",
    stderr: "pipe",
    env: {
      DATABASE_URL,
      BETTER_AUTH_SECRET: "solo-para-las-pruebas-e2e-0123456789",
      COTI_URL_PUBLICA: BASE_URL,
      SMTP_URL: `smtp://127.0.0.1:${SMTP_PORT}`,
      COTI_CORREO_DE: "Coti <coti@ejemplo.mx>",
      VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey,
      VAPID_SUBJECT: "mailto:coti@ejemplo.mx",
      // Sin llave y en modo demo: la app lee la nota con reglas simples (lib/demo.ts), sin red externa.
      ANTHROPIC_API_KEY: "",
      COTI_MODO_DEMO: "true",
      NEXT_TELEMETRY_DISABLED: "1",
      // Las pruebas no mandan analítica, aunque haya una llave en .env.
      NEXT_PUBLIC_POSTHOG_KEY: "",
      PORT: String(PORT),
      // La suite hace muchos POST/PATCH seguidos desde localhost: se suben los
      // límites de lib/security solo aquí. Los valores por defecto de producción no cambian.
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
