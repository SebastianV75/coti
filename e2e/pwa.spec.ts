import { eq } from "drizzle-orm";
import type { BrowserContext, Page } from "@playwright/test";
import { getDb } from "../lib/db/cliente";
import { suscripcionesPush } from "../lib/db/esquema";
import { codigoPara } from "./codigo";
import { negocioDelDueno } from "./datos";
import { expect, expectNoHorizontalOverflow, test } from "./base";
import { BASE_URL } from "./entorno";

// Avisos al celular e invitación a instalar.
// El Chromium completo: en el headless recortado las notificaciones siempre salen bloqueadas.
test.use({ channel: "chromium" });

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/e2e";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

/**
 * Las pruebas no tienen servicio push: la suscripción del navegador es de mentira (se guarda en
 * localStorage) y el resto es real: permiso, service worker, API y base. También cuenta cuántas
 * veces se pide el permiso.
 */
async function pushDeMentira(context: BrowserContext, endpoint = ENDPOINT) {
  await context.grantPermissions(["notifications"], { origin: BASE_URL });
  await context.addInitScript((endpoint) => {
    const CLAVE = "e2e:push";
    const llave = (n: number) => btoa(String.fromCharCode(4, ...Array(n - 1).fill(1))).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    const sub = () => ({
      endpoint,
      options: {},
      toJSON: () => ({ endpoint, keys: { p256dh: llave(65), auth: llave(16) } }),
      unsubscribe: async () => (localStorage.removeItem(CLAVE), true),
    });
    PushManager.prototype.getSubscription = async () => (localStorage.getItem(CLAVE) ? (sub() as unknown as PushSubscription) : null);
    PushManager.prototype.subscribe = async () => (localStorage.setItem(CLAVE, "1"), sub() as unknown as PushSubscription);

    const w = window as Window & { __permisosPedidos?: number };
    w.__permisosPedidos = 0;
    Notification.requestPermission = async () => ((w.__permisosPedidos! += 1), "granted");
  }, endpoint);
}

const permisosPedidos = (page: Page) => page.evaluate(() => (window as Window & { __permisosPedidos?: number }).__permisosPedidos);
const guardadas = async (endpoint = ENDPOINT) =>
  getDb().select().from(suscripcionesPush).where(eq(suscripcionesPush.endpoint, endpoint));
const tarjeta = (page: Page) => page.locator("#avisos");

// Ninguna prueba deja equipos: las que aceptan cotizaciones no deben intentar mandar nada.
test.afterEach(async () => {
  await getDb().delete(suscripcionesPush);
});

test.describe("Avisos al celular (Mi negocio)", () => {
  test("se activan al tocar el botón, se recuerdan y se desactivan", async ({ page, context }) => {
    await pushDeMentira(context);
    await page.goto("/negocio");
    const activar = tarjeta(page).getByRole("button", { name: "Activar avisos" });
    await expect(activar).toBeVisible();
    expect(await permisosPedidos(page), "nada se pide al cargar").toBe(0);

    await activar.click();
    await expect(tarjeta(page).getByRole("status")).toHaveText("Avisos activados en este equipo");
    expect(await permisosPedidos(page)).toBe(1);
    expect(await guardadas()).toMatchObject([{ negocioId: await negocioDelDueno() }]);
    expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration("/"))?.active?.scriptURL)).toBe(
      `${BASE_URL}/sw.js`
    );
    await expectNoHorizontalOverflow(page);

    await page.reload();
    await expect(tarjeta(page).getByRole("status")).toHaveText("Avisos activados en este equipo");

    await tarjeta(page).getByRole("button", { name: "Desactivar avisos" }).click();
    await expect(activar).toBeVisible();
    await expect.poll(async () => (await guardadas()).length).toBe(0);
  });

  test("al cerrar sesión, el equipo deja de recibir avisos", async ({ cliente: page }, info) => {
    const endpoint = `${ENDPOINT}-salir`;
    await pushDeMentira(page.context(), endpoint);
    // Cuenta aparte: cerrar la sesión de la suite dejaría sin sesión a las demás pruebas.
    const correo = `avisos-${info.project.name}-${Date.now()}@ejemplo.mx`;
    const api = page.request;
    const headers = { Origin: BASE_URL };
    expect((await api.post("/api/acceso/codigo", { data: { correo }, headers })).ok()).toBe(true);
    expect((await api.post("/api/acceso/entrar", { data: { correo, codigo: await codigoPara(correo) }, headers })).ok()).toBe(true);
    const negocio = { nombre: "Avisos", telefono: "33 1111 2222", ciudad: "Tepic", vigenciaDias: 15, anticipoPct: 50, condicionesPago: "50%", garantia: "Sin garantía", responsable: "", giro: "", rfc: "", correo: "", banco: "", clabe: "", titular: "" };
    expect((await api.put("/api/negocio", { data: negocio, headers })).ok()).toBe(true);
    expect((await api.post("/api/bienvenida", { data: { conceptos: [] }, headers })).ok()).toBe(true);

    await page.goto("/negocio");
    await tarjeta(page).getByRole("button", { name: "Activar avisos" }).click();
    await expect(tarjeta(page).getByRole("status")).toHaveText("Avisos activados en este equipo");
    expect(await guardadas(endpoint)).toHaveLength(1);

    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page.getByRole("link", { name: "Crear mi cuenta" }).first()).toBeVisible();
    expect(await guardadas(endpoint)).toHaveLength(0);
  });

  test("si el navegador los tiene bloqueados, lo dice", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(Notification, "permission", { get: () => "denied" }));
    await page.goto("/negocio");
    await expect(tarjeta(page)).toContainText("Tu navegador tiene bloqueados los avisos de Coti");
    await expect(tarjeta(page).getByRole("button")).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
  });

  test("si el navegador no tiene push, lo dice", async ({ page }) => {
    await page.addInitScript(() => delete (window as unknown as { PushManager?: unknown }).PushManager);
    await page.goto("/negocio");
    await expect(tarjeta(page)).toContainText("Este navegador no puede mostrar avisos");
  });

  test("la API solo acepta suscripciones de un servicio push y con sesión", async ({ request, cliente }) => {
    const keys = { p256dh: Buffer.alloc(65, 4).toString("base64url"), auth: Buffer.alloc(16, 1).toString("base64url") };
    const data = { endpoint: "https://127.0.0.1/x", keys };
    expect((await request.post("/api/avisos", { data, headers: { Origin: BASE_URL } })).status()).toBe(400);
    expect((await cliente.request.post("/api/avisos", { data: { endpoint: ENDPOINT, keys } })).status()).toBe(401);
    const ajena = await request.post("/api/avisos", { data: { endpoint: ENDPOINT, keys }, headers: { Origin: "https://otro.ejemplo" } });
    expect(ajena.status()).toBe(403);
  });

  test("el service worker muestra el aviso y al tocarlo abre la cotización", async ({ page, context }) => {
    await context.grantPermissions(["notifications"], { origin: BASE_URL });
    await page.goto("/negocio");
    const cdp = await context.newCDPSession(page);
    let registrationId = "";
    cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      registrationId = registrations.find((r) => r.scopeURL === `${BASE_URL}/`)?.registrationId ?? registrationId;
    });
    await cdp.send("ServiceWorker.enable");
    const listo = context.waitForEvent("serviceworker");
    await page.evaluate(async () => {
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
    });
    const worker = await listo;
    await expect.poll(() => registrationId).not.toBe("");

    // Leer getNotifications() mientras el aviso se guarda hace que Chromium lo descarte:
    // no se lee hasta que el worker termine de mostrarlo.
    await worker.evaluate(() => {
      const sw = self as unknown as { registration: ServiceWorkerRegistration; mostrado: Promise<void> };
      const mostrar = sw.registration.showNotification.bind(sw.registration);
      sw.mostrado = new Promise((listo) => {
        sw.registration.showNotification = (...args) => mostrar(...args).then(listo);
      });
    });

    const aviso = { titulo: "Laura aceptó tu cotización", cuerpo: "COT-2026-0102", url: "/cotizacion/e2e-enviada", tag: "a" };
    await cdp.send("ServiceWorker.deliverPushMessage", { origin: BASE_URL, registrationId, data: JSON.stringify(aviso) });
    await worker.evaluate(() => (self as unknown as { mostrado: Promise<void> }).mostrado);
    const mostradas = () =>
      page.evaluate(async () =>
        (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ titulo: n.title, cuerpo: n.body, url: n.data?.url }))
      );
    await expect.poll(mostradas).toEqual([{ titulo: aviso.titulo, cuerpo: aviso.cuerpo, url: aviso.url }]);

    // Abrir una ventana exige un toque real: se anota qué habría abierto.
    const abrio = await worker.evaluate(async () => {
      const sw = self as unknown as {
        registration: ServiceWorkerRegistration;
        clients: { openWindow: (url: string) => Promise<null> };
        dispatchEvent: (e: Event) => boolean;
      };
      let abierta = "";
      sw.clients.openWindow = async (url) => ((abierta = url), null);
      const [notification] = await sw.registration.getNotifications();
      const Evento = (self as unknown as { NotificationEvent: new (t: string, i: object) => Event }).NotificationEvent;
      sw.dispatchEvent(new Evento("notificationclick", { notification }));
      for (let i = 0; i < 50 && !abierta; i++) await new Promise((r) => setTimeout(r, 20));
      return abierta;
    });
    expect(abrio).toBe(`${BASE_URL}/cotizacion/e2e-enviada`);
    await expect.poll(mostradas).toEqual([]);
  });
});

test.describe("Avisos en iPhone sin instalar", () => {
  test.use({ userAgent: IPHONE });

  test("pide instalar primero, y el tablero explica cómo", async ({ page }) => {
    await page.goto("/negocio");
    await expect(tarjeta(page)).toContainText("En iPhone, primero instala Coti");
    await expect(tarjeta(page).getByRole("button")).toHaveCount(0);

    await page.goto("/");
    const invitacion = page.getByRole("region", { name: "Instalar Coti" });
    await expect(invitacion).toContainText("Compartir y luego Agregar a inicio");
    await expectNoHorizontalOverflow(page);
    await invitacion.getByRole("button", { name: "No mostrar más" }).click();
    await expect(invitacion).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId("cotizaciones")).toBeVisible();
    await expect(invitacion).toHaveCount(0);
  });
});

/** Lo que manda Android/Chrome cuando la app se puede instalar. */
const ofrecerInstalar = (page: Page, outcome: "accepted" | "dismissed") =>
  page.evaluate((outcome) => {
    const w = window as Window & { __instalaciones?: number };
    const e = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(e, {
      prompt: async () => void (w.__instalaciones = (w.__instalaciones ?? 0) + 1),
      userChoice: Promise.resolve({ outcome }),
    });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  }, outcome);

test.describe("Invitación a instalar", () => {
  const invitacion = (page: Page) => page.getByRole("region", { name: "Instalar Coti" });

  test("con el aviso del navegador ofrece el botón, aunque haya llegado en otra pantalla", async ({ page }) => {
    await page.goto("/negocio");
    await page.waitForLoadState("networkidle");
    expect(await ofrecerInstalar(page, "accepted"), "sin la barra propia del navegador").toBe(true);
    await page.getByRole("banner").getByRole("link", { name: "Coti, inicio" }).click();

    await expect(invitacion(page)).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await invitacion(page).getByRole("button", { name: "Instalar Coti" }).click();
    await expect(invitacion(page)).toHaveCount(0);
    expect(await page.evaluate(() => (window as Window & { __instalaciones?: number }).__instalaciones)).toBe(1);
  });

  test("si dice que no en el diálogo, no se vuelve a ofrecer", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await ofrecerInstalar(page, "dismissed");
    await invitacion(page).getByRole("button", { name: "Instalar Coti" }).click();
    await expect(invitacion(page)).toHaveCount(0);

    await page.reload();
    await page.waitForLoadState("networkidle");
    await ofrecerInstalar(page, "accepted");
    await expect(invitacion(page)).toHaveCount(0);
  });

  test("ya instalada no se ofrece", async ({ page }) => {
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (q) => (q.includes("standalone") ? ({ ...original(q), matches: true } as MediaQueryList) : original(q));
    });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await ofrecerInstalar(page, "accepted");
    await expect(page.getByTestId("cotizaciones")).toBeVisible();
    await expect(invitacion(page)).toHaveCount(0);
  });

  test("el cliente no ve la invitación en su cotización", async ({ cliente }) => {
    await cliente.goto("/pagar/e2e-enviada");
    await cliente.waitForLoadState("networkidle");
    expect(await ofrecerInstalar(cliente, "accepted")).toBe(false);
    await expect(invitacion(cliente)).toHaveCount(0);
  });
});
