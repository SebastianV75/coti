import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

// E2E_PORT permite correr dos suites a la vez en la misma máquina (p. ej. varios worktrees).
const PORT = Number(process.env.E2E_PORT) || 3202;
const BASE_URL = `http://localhost:${PORT}`;

// Carpeta de datos propia de la suite. lib/db.ts hoy lee `<cwd>/data`; si el
// backend ya soporta COTI_DATA_DIR, apunta a esta misma carpeta, así que
// funciona con o sin ese cambio.
export const DATA_DIR = path.join(__dirname, "data");

// Modo dueño (COTI_CLAVE_DUENO): un segundo servidor con la clave definida, su propio
// puerto y su propia carpeta de datos. Así los demás specs siguen corriendo sin clave.
const DUENO_PORT = PORT + 1;
export const DUENO_BASE_URL = `http://localhost:${DUENO_PORT}`;
export const DUENO_DATA_DIR = path.join(DATA_DIR, "dueno");
export const CLAVE_DUENO_E2E = "clave-e2e-del-dueno";

const ENV_PRUEBAS = {
  // Sin llave: la app corre en modo demo (lib/ai.ts demoRead), sin red externa.
  ANTHROPIC_API_KEY: "",
  NEXT_TELEMETRY_DISABLED: "1",
  // La suite hace muchos POST/PATCH seguidos desde localhost: se suben los
  // límites de lib/security solo aquí. Los valores por defecto de producción no cambian.
  COTI_TRUST_PROXY: "false",
  COTI_RATE_CREATE: "1000/60",
  COTI_RATE_WRITE: "1000/60",
  COTI_RATE_READ: "10000/60",
  COTI_RATE_PAGE: "10000/60",
  COTI_RATE_OWNER: "1000/60",
  COTI_MAX_AGENT_RUNS_PER_HOUR: "10000",
  COTI_MAX_AGENT_RUNS_PER_DAY: "10000",
  COTI_AGENT_QUEUE: "50",
};

// Chromium con micrófono falso: permite probar la grabación de la nota de voz
// sin hardware ni permisos interactivos.
const fakeMic = {
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
};

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  // Todos los tests comparten un solo servidor y un solo data/quotes.json.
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
    locale: "es-MX",
    timezoneId: "America/Mexico_City",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    permissions: ["microphone"],
  },
  projects: [
    {
      name: "escritorio",
      testIgnore: /dueno\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: fakeMic,
      },
    },
    {
      // Pixel 7 emulado en Chromium (el uso principal de Coti es el celular).
      name: "celular",
      testIgnore: /dueno\.spec\.ts/,
      use: {
        ...devices["Pixel 7"],
        launchOptions: fakeMic,
      },
    },
    {
      // Arranca después del webServer global (ya con el build hecho) y solo si corre este proyecto.
      name: "dueno",
      testMatch: /dueno\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: DUENO_BASE_URL,
      },
      webServer: {
        command: `npx next start -p ${DUENO_PORT}`,
        url: DUENO_BASE_URL,
        reuseExistingServer: false,
        timeout: 120_000,
        stdout: "ignore",
        stderr: "pipe",
        env: {
          ...ENV_PRUEBAS,
          COTI_DATA_DIR: DUENO_DATA_DIR,
          PORT: String(DUENO_PORT),
          COTI_CLAVE_DUENO: CLAVE_DUENO_E2E,
        },
      },
    },
  ],
  // Build de producción + next start: el build tarda ~1 min una sola vez, pero
  // el servidor responde sin compilar rutas bajo demanda. En dev, la primera
  // visita a cada ruta compila y hace los tests lentos e inestables, y dev
  // además agrega overlays y warnings a la consola.
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 300_000,
    stdout: "ignore",
    stderr: "pipe",
    env: {
      ...ENV_PRUEBAS,
      COTI_DATA_DIR: DATA_DIR,
      PORT: String(PORT),
      // Sin clave de dueño: el resto de los specs prueba el comportamiento de siempre.
      COTI_CLAVE_DUENO: "",
    },
  },
});
