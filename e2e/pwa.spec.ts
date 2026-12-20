import { eq } from "drizzle-orm";
import type { BrowserContext, Page } from "@playwright/test";
import { getDb } from "../lib/db/client";
import { pushSubscriptions } from "../lib/db/schema";
import { codeFor } from "./code";
import { ownerBusiness } from "./data";
import { expect, expectNoHorizontalOverflow, test } from "./base";
import { BASE_URL } from "./env";

// Phone notifications and install invitation.
// Full Chromium: in the trimmed-down headless one, notifications always come out blocked.
test.use({ channel: "chromium" });

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/e2e";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

/**
 * The tests have no push service: the browser subscription is fake (it is saved in
 * localStorage) and the rest is real: permission, service worker, API and database. It also counts how
 * many times the permission is requested.
 */
async function fakePush(context: BrowserContext, endpoint = ENDPOINT) {
  await context.grantPermissions(["notifications"], { origin: BASE_URL });
  await context.addInitScript((endpoint) => {
    const KEY = "e2e:push";
    const apiKey = (n: number) => btoa(String.fromCharCode(4, ...Array(n - 1).fill(1))).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    const sub = () => ({
      endpoint,
      options: {},
      toJSON: () => ({ endpoint, keys: { p256dh: apiKey(65), auth: apiKey(16) } }),
      unsubscribe: async () => (localStorage.removeItem(KEY), true),
    });
    PushManager.prototype.getSubscription = async () => (localStorage.getItem(KEY) ? (sub() as unknown as PushSubscription) : null);
    PushManager.prototype.subscribe = async () => (localStorage.setItem(KEY, "1"), sub() as unknown as PushSubscription);

    const w = window as Window & { __permissionRequests?: number };
    w.__permissionRequests = 0;
    Notification.requestPermission = async () => ((w.__permissionRequests! += 1), "granted");
  }, endpoint);
}

/** A new account, with its business and no quotes or prices, signed in on `page`. */
async function signUp(page: Page, email: string) {
  const api = page.request;
  const headers = { Origin: BASE_URL };
  expect((await api.post("/api/acceso/codigo", { data: { email }, headers })).ok()).toBe(true);
  expect((await api.post("/api/acceso/entrar", { data: { email, code: await codeFor(email) }, headers })).ok()).toBe(true);
  const business = { name: "Avisos", phone: "33 1111 2222", city: "Tepic", validityDays: 15, depositPct: 50, paymentTerms: "50%", warranty: "Sin garantía", contactName: "", industry: "", rfc: "", email: "", bank: "", clabe: "", accountHolder: "" };
  expect((await api.put("/api/negocio", { data: business, headers })).ok()).toBe(true);
  expect((await api.post("/api/bienvenida", { data: { concepts: [] }, headers })).ok()).toBe(true);
}

const permissionRequests = (page: Page) => page.evaluate(() => (window as Window & { __permissionRequests?: number }).__permissionRequests);
const savedSubscriptions = async (endpoint = ENDPOINT) =>
  getDb().select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
const card = (page: Page) => page.locator("#avisos");

// No test leaves devices behind: the ones that accept quotes must not try to send anything.
test.afterEach(async () => {
  await getDb().delete(pushSubscriptions);
});

test.describe("Phone notifications (Mi negocio)", () => {
  test("they are turned on by tapping the button, remembered and turned off", async ({ page, context }) => {
    await fakePush(context);
    await page.goto("/negocio");
    const enable = card(page).getByRole("button", { name: "Activar avisos" });
    await expect(enable).toBeVisible();
    expect(await permissionRequests(page), "nothing is requested on load").toBe(0);

    await enable.click();
    await expect(card(page).getByRole("status")).toHaveText("Avisos activados en este equipo");
    expect(await permissionRequests(page)).toBe(1);
    expect(await savedSubscriptions()).toMatchObject([{ businessId: await ownerBusiness() }]);
    expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration("/"))?.active?.scriptURL)).toBe(
      `${BASE_URL}/sw.js`
    );
    await expectNoHorizontalOverflow(page);

    await page.reload();
    await expect(card(page).getByRole("status")).toHaveText("Avisos activados en este equipo");

    await card(page).getByRole("button", { name: "Desactivar avisos" }).click();
    await expect(enable).toBeVisible();
    await expect.poll(async () => (await savedSubscriptions()).length).toBe(0);
  });

  test("on signing out, the device stops receiving notifications", async ({ client: page }, info) => {
    const endpoint = `${ENDPOINT}-salir`;
    await fakePush(page.context(), endpoint);
    // Separate account: signing out of the suite's session would leave the other tests without a session.
    await signUp(page, `avisos-${info.project.name}-${Date.now()}@ejemplo.mx`);

    await page.goto("/negocio");
    await card(page).getByRole("button", { name: "Activar avisos" }).click();
    await expect(card(page).getByRole("status")).toHaveText("Avisos activados en este equipo");
    expect(await savedSubscriptions(endpoint)).toHaveLength(1);

    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page.getByRole("link", { name: "Crear mi cuenta" }).first()).toBeVisible();
    expect(await savedSubscriptions(endpoint)).toHaveLength(0);
  });

  test("if the browser has them blocked, it says so", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(Notification, "permission", { get: () => "denied" }));
    await page.goto("/negocio");
    await expect(card(page)).toContainText("Tu navegador tiene bloqueados los avisos de Coti");
    await expect(card(page).getByRole("button")).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
  });

  test("if the browser has no push, it says so", async ({ page }) => {
    await page.addInitScript(() => delete (window as unknown as { PushManager?: unknown }).PushManager);
    await page.goto("/negocio");
    await expect(card(page)).toContainText("Este navegador no puede mostrar avisos");
  });

  test("the API only accepts subscriptions from a push service and with a session", async ({ request, client }) => {
    const keys = { p256dh: Buffer.alloc(65, 4).toString("base64url"), auth: Buffer.alloc(16, 1).toString("base64url") };
    const data = { endpoint: "https://127.0.0.1/x", keys };
    expect((await request.post("/api/avisos", { data, headers: { Origin: BASE_URL } })).status()).toBe(400);
    expect((await client.request.post("/api/avisos", { data: { endpoint: ENDPOINT, keys } })).status()).toBe(401);
    const foreign = await request.post("/api/avisos", { data: { endpoint: ENDPOINT, keys }, headers: { Origin: "https://otro.ejemplo" } });
    expect(foreign.status()).toBe(403);
  });

  test("the service worker shows the notification and tapping it opens the quote", async ({ page, context }) => {
    await context.grantPermissions(["notifications"], { origin: BASE_URL });
    await page.goto("/negocio");
    const cdp = await context.newCDPSession(page);
    let registrationId = "";
    cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      registrationId = registrations.find((r) => r.scopeURL === `${BASE_URL}/`)?.registrationId ?? registrationId;
    });
    await cdp.send("ServiceWorker.enable");
    const ready = context.waitForEvent("serviceworker");
    await page.evaluate(async () => {
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
    });
    const worker = await ready;
    await expect.poll(() => registrationId).not.toBe("");

    // Reading getNotifications() while the notification is being saved makes Chromium discard it:
    // it is not read until the worker finishes showing it.
    await worker.evaluate(() => {
      const sw = self as unknown as { registration: ServiceWorkerRegistration; shownItem: Promise<void> };
      const show = sw.registration.showNotification.bind(sw.registration);
      sw.shownItem = new Promise((ready) => {
        sw.registration.showNotification = (...args) => show(...args).then(ready);
      });
    });

    const notice = { title: "Laura aceptó tu cotización", body: "COT-2026-0102", url: "/cotizacion/e2e-enviada", tag: "a" };
    await cdp.send("ServiceWorker.deliverPushMessage", { origin: BASE_URL, registrationId, data: JSON.stringify(notice) });
    await worker.evaluate(() => (self as unknown as { shownItem: Promise<void> }).shownItem);
    const shown = () =>
      page.evaluate(async () =>
        (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, url: n.data?.url }))
      );
    await expect.poll(shown).toEqual([{ title: notice.title, body: notice.body, url: notice.url }]);

    // Opening a window requires a real tap: it is noted what it would have opened.
    const opened = await worker.evaluate(async () => {
      const sw = self as unknown as {
        registration: ServiceWorkerRegistration;
        clients: { openWindow: (url: string) => Promise<null> };
        dispatchEvent: (e: Event) => boolean;
      };
      let open = "";
      sw.clients.openWindow = async (url) => ((open = url), null);
      const [notification] = await sw.registration.getNotifications();
      const Event = (self as unknown as { NotificationEvent: new (t: string, i: object) => Event }).NotificationEvent;
      sw.dispatchEvent(new Event("notificationclick", { notification }));
      for (let i = 0; i < 50 && !open; i++) await new Promise((r) => setTimeout(r, 20));
      return open;
    });
    expect(opened).toBe(`${BASE_URL}/cotizacion/e2e-enviada`);
    await expect.poll(shown).toEqual([]);
  });
});

test.describe("Notifications on iPhone without installing", () => {
  test.use({ userAgent: IPHONE });

  test("asks to install first, and the dashboard explains how", async ({ page }) => {
    await page.goto("/negocio");
    await expect(card(page)).toContainText("En iPhone, primero instala Coti");
    await expect(card(page).getByRole("button")).toHaveCount(0);

    await page.goto("/");
    const invite = page.getByRole("region", { name: "Instalar Coti" });
    await expect(invite).toContainText("Compartir y luego Agregar a inicio");
    await expectNoHorizontalOverflow(page);
    await invite.getByRole("button", { name: "No mostrar más" }).click();
    await expect(invite).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId("quotes")).toBeVisible();
    await expect(invite).toHaveCount(0);
  });
});

/** What Android/Chrome sends when the app can be installed. */
const offerInstall = (page: Page, outcome: "accepted" | "dismissed") =>
  page.evaluate((outcome) => {
    const w = window as Window & { __installs?: number };
    const e = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(e, {
      prompt: async () => void (w.__installs = (w.__installs ?? 0) + 1),
      userChoice: Promise.resolve({ outcome }),
    });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  }, outcome);

test.describe("Install invitation", () => {
  const invite = (page: Page) => page.getByRole("region", { name: "Instalar Coti" });

  test("with the browser notice it offers the button, even if it arrived on another screen", async ({ page }) => {
    await page.goto("/negocio");
    await page.waitForLoadState("networkidle");
    expect(await offerInstall(page, "accepted"), "without the browser's own bar").toBe(true);
    await page.getByRole("banner").getByRole("link", { name: "Coti, inicio" }).click();

    await expect(invite(page)).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await invite(page).getByRole("button", { name: "Instalar Coti" }).click();
    await expect(invite(page)).toHaveCount(0);
    expect(await page.evaluate(() => (window as Window & { __installs?: number }).__installs)).toBe(1);
  });

  test("if it says no in the dialog, it is not offered again", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await offerInstall(page, "dismissed");
    await invite(page).getByRole("button", { name: "Instalar Coti" }).click();
    await expect(invite(page)).toHaveCount(0);

    await page.reload();
    await page.waitForLoadState("networkidle");
    await offerInstall(page, "accepted");
    await expect(invite(page)).toHaveCount(0);
  });

  test("on the empty first visit it is not offered: first comes the first quote", async ({ client: page }, info) => {
    await signUp(page, `instalar-${info.project.name}-${Date.now()}@ejemplo.mx`);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await offerInstall(page, "accepted");
    await expect(page.getByRole("heading", { name: "Manda tu primera cotización" })).toBeVisible();
    await expect(page.getByTestId("next-step")).toHaveCount(0);
    await expect(invite(page)).toHaveCount(0);
  });

  test("already installed, it is not offered", async ({ page }) => {
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (q) => (q.includes("standalone") ? ({ ...original(q), matches: true } as MediaQueryList) : original(q));
    });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await offerInstall(page, "accepted");
    await expect(page.getByTestId("quotes")).toBeVisible();
    await expect(invite(page)).toHaveCount(0);
  });

  test("the client does not see the invitation in their quote", async ({ client }) => {
    await client.goto("/pagar/e2e-enviada");
    await client.waitForLoadState("networkidle");
    expect(await offerInstall(client, "accepted")).toBe(false);
    await expect(invite(client)).toHaveCount(0);
  });
});
