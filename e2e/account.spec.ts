import { expect, expectNoHorizontalOverflow, expectStatus, getQuote, openMoreActions, test } from "./base";
import { ID } from "./seed";
import { codeFor } from "./code";
import { hydrated } from "./hydrated";
import { AUTOCOMPLETE_OFF, ignoreAutocompleteOff } from "./restored-field";
import { mockReading } from "./reading";
import type { Page } from "@playwright/test";

// Walkthrough of someone who does not know Coti: signed out and with an email nobody has used.

let n = 0;
// With --repeat-each two workers start the same test in the same millisecond: the worker goes in the address too.
const newEmail = (project: string) => `nuevo-${project}-${process.env.TEST_PARALLEL_INDEX}-${Date.now()}-${++n}@ejemplo.mx`;

/** The forms this phone keeps without saving. */
const keptForms = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((done, fail) => {
        const open = indexedDB.open("coti", 1);
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const keys = open.result.transaction("captures").objectStore("captures").getAllKeys();
          keys.onerror = () => fail(keys.error);
          keys.onsuccess = () => {
            open.result.close();
            done(keys.result.map(String).filter((key) => key.startsWith("unsaved/")).map((key) => key.split("/").slice(2).join("/")));
          };
        };
      })
  );

async function signIn(page: Page, email: string) {
  await page.getByLabel("Correo").fill(email);
  await page.getByRole("button", { name: "Mandarme el código" }).click();
  await expect(page.getByRole("heading", { name: "Revisa tu correo" })).toBeVisible();
  // With the 6 digits it signs in on its own, without touching the button.
  await page.getByLabel("Código").pressSequentially(await codeFor(email));
}

/** Bad signal: the page is visible but its scripts do not arrive until the returned function is called. */
async function withoutScripts(page: Page, open: () => Promise<unknown>) {
  let arrive = () => {};
  const signal = new Promise<void>((resolve) => (arrive = resolve));
  await page.route("**/_next/static/**/*.js", async (route) => {
    await signal;
    await route.continue();
  });
  await open();
  return arrive;
}

/** Pages loaded from here on: a form sent by the browser on its own loads the page again. */
function pageLoads(page: Page) {
  const urls: string[] = [];
  page.on("request", (r) => {
    if (r.isNavigationRequest()) urls.push(r.url());
  });
  return urls;
}

test.describe("New account", () => {
  test("from the landing page to the first sent quote, and signing back in", { tag: "@smoke" }, async ({ client: page, externalHits }, info) => {
    test.setTimeout(90_000);
    const email = newEmail(info.project.name);

    await page.goto("/");
    await page.getByRole("link", { name: "Crear mi cuenta" }).first().click();
    await expect(page).toHaveURL(/\/entrar$/);
    await signIn(page, email);

    // Step 1: the business details. It does not advance without the required ones.
    await expect(page).toHaveURL(/\/bienvenida$/);
    await expect(page.getByRole("heading", { name: "¿Quién cotiza?" })).toBeVisible();
    // Signing in loads the page anew: the button is in sight before it answers.
    const next = page.getByRole("button", { name: "Continuar" });
    await hydrated(next);
    await next.click();
    await expect(page.getByLabel("Nombre del negocio")).toHaveAttribute("aria-invalid", "true");
    await page.getByLabel("Nombre del negocio").fill("Azoteas del Valle");
    await page.getByLabel("WhatsApp del negocio").fill("33 1111 2222");
    await page.getByLabel("Ciudad").fill("Guadalajara");
    // The conditions come filled in and folded: they say what is being promised.
    await expect(page.getByText(/Anticipo del 50 %/)).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.getByRole("button", { name: "Continuar" }).click();

    // Step 2: if they close and come back, it continues where they left off.
    await expect(page.getByRole("heading", { name: "Pon tus precios" })).toBeVisible();
    await page.goto("/");
    await expect(page).toHaveURL(/\/bienvenida$/);
    await expect(page.getByRole("heading", { name: "Pon tus precios" })).toBeVisible();

    // A starter price list, which can be corrected right there.
    await page.getByRole("button", { name: "Impermeabilización", exact: true }).click();
    await page.getByRole("textbox", { name: /Impermeabilizante acrílico 5 años/ }).fill("48");
    await expectNoHorizontalOverflow(page);
    await page.getByRole("button", { name: "Guardar y cotizar" }).click();

    // It goes straight to the first quote. If they leave, the empty dashboard guides them back.
    await expect(page).toHaveURL(/\/nueva$/);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Manda tu primera cotización" })).toBeVisible();
    await expect(page.getByText("1 de 3 pasos listos")).toBeVisible();
    await page.getByRole("link", { name: "Hacer una cotización" }).click();

    await page.getByRole("button", { name: "Usar el ejemplo" }).click();
    await expect(page.getByRole("heading", { name: "Ejemplo cargado" })).toBeVisible();
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await page.getByRole("link", { name: /Ver la cotización completa/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\/[0-9a-f-]{36}$/);

    // It comes out with the price just typed and the business's first folio.
    const id = page.url().split("/").pop()!;
    const q = await getQuote(page.request, id);
    expect(q.folio).toMatch(/^COT-\d{4}-0001$/);
    expect(q.items.find((i) => i.description === "Impermeabilizante acrílico 5 años (3 capas)")?.unitPrice).toBe(48);
    expect(q.total).toBeGreaterThan(0);

    const popup = page.waitForEvent("popup");
    await page.getByRole("link", { name: "Enviar por WhatsApp" }).click();
    await popup;
    await expect.poll(() => externalHits.some((u) => u.startsWith("https://wa.me/523312345678?text="))).toBe(true);
    await expect(page.getByRole("link", { name: "Mandar seguimiento" })).toBeVisible();

    // With the three steps done, the guide goes away. The screen says "sent" before it is saved.
    await expectStatus(page.request, id, "sent");
    await page.goto("/");
    await expect(page.getByTestId("quotes")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Manda tu primera cotización" })).toHaveCount(0);

    // Signing out ends the session; on signing back in, everything is still there.
    await page.goto("/negocio");
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page.getByRole("link", { name: "Crear mi cuenta" }).first()).toBeVisible();
    await page.goto("/precios");
    await expect(page).toHaveURL(/\/entrar/);
    await signIn(page, email);
    // By its destination: the row also carries the WhatsApp shortcut, whose name includes the client.
    await expect(page.getByTestId("quotes").locator(`a[href="/cotizacion/${q.id}"]`)).toContainText(q.client.name);
  });

  test("what is typed before the page finishes loading is not erased", async ({ client: page }, info) => {
    await page.goto("/entrar");
    await signIn(page, newEmail(info.project.name));
    await expect(page).toHaveURL(/\/bienvenida$/);

    const arrive = await withoutScripts(page, () => page.reload({ waitUntil: "commit" }));
    await page.getByLabel("Nombre del negocio").fill("Azoteas del Valle");
    arrive();

    // The scripts have just arrived: a tap can still land before the page responds.
    await expect(async () => {
      await page.getByRole("button", { name: /Cambiar las condiciones/ }).click({ timeout: 1000 });
      await expect(page.getByRole("button", { name: /Cerrar las condiciones/ })).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.getByLabel("Ciudad").fill("Guadalajara");
    await expect(page.getByLabel("Nombre del negocio")).toHaveValue("Azoteas del Valle");
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByLabel("WhatsApp del negocio")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Nombre del negocio")).not.toHaveAttribute("aria-invalid", "true");
  });

  for (const how of ["tap", "Enter"] as const) {
    test(`continuing before the page finishes loading keeps the data and goes on (${how})`, { tag: "@mobile" }, async ({ client: page }, info) => {
      await page.goto("/entrar");
      await signIn(page, newEmail(info.project.name));
      await expect(page).toHaveURL(/\/bienvenida$/);

      const arrive = await withoutScripts(page, () => page.reload({ waitUntil: "commit" }));
      const loads = pageLoads(page);
      await page.getByLabel("Nombre del negocio").fill("Azoteas del Valle");
      await page.getByLabel("WhatsApp del negocio").fill("33 1111 2222");
      await page.getByLabel("Ciudad").fill("Guadalajara");
      const next = page.getByRole("button", { name: "Continuar" });
      // noWaitAfter: with the defect, the tap starts a page load that never ends.
      if (how === "tap") await next.click({ noWaitAfter: true });
      else await page.getByLabel("Ciudad").press("Enter", { noWaitAfter: true });

      // The tap counted, and the screen says so while the scripts arrive.
      await expect(page.getByRole("status", { name: "Cargando" })).toBeVisible();
      await expect(page.getByLabel("Ciudad")).toHaveValue("Guadalajara");
      arrive();

      await expect(page.getByRole("heading", { name: "Pon tus precios" })).toBeVisible();
      await expect(page.getByRole("status", { name: "Cargando" })).toHaveCount(0);
      expect(loads).toEqual([]);
      await page.getByRole("button", { name: "Atrás" }).click();
      await expect(page.getByLabel("Nombre del negocio")).toHaveValue("Azoteas del Valle");
      await expect(page.getByLabel("WhatsApp del negocio")).toHaveValue("33 1111 2222");
      await expect(page.getByLabel("Ciudad")).toHaveValue("Guadalajara");
    });
  }

  test("skipping the prices before the page finishes loading goes on to the dashboard", async ({ client: page }, info) => {
    await page.goto("/entrar");
    await signIn(page, newEmail(info.project.name));
    await expect(page).toHaveURL(/\/bienvenida$/);
    const business = { name: "Azoteas del Valle", phone: "33 1111 2222", city: "Tepic", validityDays: 15, depositPct: 50, paymentTerms: "50%", warranty: "Sin garantía", contactName: "", industry: "", rfc: "", email: "", bank: "", clabe: "", accountHolder: "" };
    expect((await page.request.put("/api/negocio", { data: business })).ok()).toBe(true);

    const arrive = await withoutScripts(page, () => page.reload({ waitUntil: "commit" }));
    await page.getByRole("button", { name: "Entrar sin precios" }).click({ noWaitAfter: true });
    await expect(page.getByRole("status", { name: "Cargando" })).toBeVisible();
    arrive();
    await expect(page.getByRole("heading", { name: "Manda tu primera cotización" })).toBeVisible();
  });

  test("asking for the code before the page finishes loading sends it to the email typed", { tag: "@mobile" }, async ({ client: page }, info) => {
    const arrive = await withoutScripts(page, () => page.goto("/entrar", { waitUntil: "commit" }));
    const loads = pageLoads(page);
    const email = newEmail(info.project.name);
    await page.getByLabel("Correo").fill(email);
    await page.getByRole("button", { name: "Mandarme el código" }).click({ noWaitAfter: true });
    await expect(page.getByRole("status", { name: "Cargando" })).toBeVisible();
    arrive();
    await expect(page.getByRole("heading", { name: "Revisa tu correo" })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
    expect(loads).toEqual([]);
  });

  test("an email typed before the page finishes loading is the one used", async ({ client: page }, info) => {
    const arrive = await withoutScripts(page, () => page.goto("/entrar", { waitUntil: "commit" }));
    const email = newEmail(info.project.name);
    await page.getByLabel("Correo").fill(email);
    arrive();
    const send = page.getByRole("button", { name: "Mandarme el código" });
    await hydrated(send);
    await send.click();
    await expect(page.getByText(email)).toBeVisible();
  });

  test("in the onboarding, the prices read from a photo are saved with the sample ones", async ({ client: page, allowConsole }, info) => {
    allowConsole.push(/status of 503/);
    await page.goto("/entrar");
    await signIn(page, newEmail(info.project.name));
    await page.getByLabel("Nombre del negocio").fill("Azoteas del Valle");
    await page.getByLabel("WhatsApp del negocio").fill("33 1111 2222");
    await page.getByLabel("Ciudad").fill("Guadalajara");
    // An error inside the folded conditions opens them.
    await page.getByRole("button", { name: /Cambiar las condiciones/ }).click();
    await page.getByLabel(/Anticipo/).fill("500");
    await page.getByRole("button", { name: /Cerrar las condiciones/ }).click();
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByLabel(/Anticipo/)).toHaveAttribute("aria-invalid", "true");
    await page.getByLabel(/Anticipo/).fill("40");
    await page.getByRole("button", { name: "Continuar" }).click();

    // Without AI (the E2E server has no key), the notice offers what can be done right here.
    const reader = page.getByTestId("price-reader");
    await reader.locator('input[type="file"][multiple]').setInputFiles("e2e/fixtures/price-list.jpg");
    await expect(reader.getByRole("alert")).toContainText("elige tu oficio aquí abajo");
    await mockReading(page);
    await reader.getByRole("button", { name: "Intentar de nuevo" }).click();
    await expect(page.getByTestId("read-row")).toHaveCount(2);
    await page.getByRole("button", { name: "Pintura", exact: true }).click();

    // A row without a price stops the save and takes the person to it.
    await page.getByRole("button", { name: "Guardar y cotizar" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Completa o quita la fila marcada." })).toBeVisible();
    // A missing price is never shown as $0 in the client's preview.
    await expect(page.locator("figure")).not.toContainText("$0");
    const price = page.getByLabel("Precio de Sellado de domo");
    await expect(price).toBeFocused();
    await price.fill("850");

    // A sample price out of range says why, not just that it is wrong.
    const sample = page.getByRole("list", { name: "Conceptos y precios" }).getByRole("textbox").first();
    const before = await sample.inputValue();
    await sample.fill("99999999");
    await page.getByRole("button", { name: "Guardar y cotizar" }).click();
    await expect(page.getByText("Revisa el precio marcado. El precio no puede pasar de $1,000,000.")).toBeVisible();
    await expect(sample).toBeFocused();
    await sample.fill(before);
    await expectNoHorizontalOverflow(page);
    await page.getByRole("button", { name: "Guardar y cotizar" }).click();
    await expect(page).toHaveURL(/\/nueva$/);

    const { concepts } = (await (await page.request.get("/api/catalogo")).json()) as { concepts: { concept: string; price: number }[] };
    expect(concepts.find((p) => p.concept === "Impermeabilizante acrílico")?.price).toBe(185);
    expect(concepts.find((p) => p.concept === "Sellado de domo")?.price).toBe(850);
    expect(concepts.length).toBeGreaterThan(2);
  });

  test("a wrong code is flagged and the field is ready for another attempt", async ({ client: page, allowConsole }, info) => {
    allowConsole.push(/status of 400/);
    const email = newEmail(info.project.name);
    await page.goto("/entrar");
    await page.getByLabel("Correo").fill("no-es-un-correo");
    await page.getByRole("button", { name: "Mandarme el código" }).click();
    await expect(page.getByLabel("Correo")).toHaveAttribute("aria-invalid", "true");

    await page.getByLabel("Correo").fill(email);
    await page.getByRole("button", { name: "Mandarme el código" }).click();
    const code = await codeFor(email);
    const field = page.getByLabel("Código");
    await field.pressSequentially(code === "111111" ? "222222" : "111111");
    await expect(page.getByRole("alert").filter({ hasText: "no es correcto" })).toBeVisible();
    await expect(field).toHaveValue("");
    await expect(field).toBeFocused();
    await field.pressSequentially(code);
    await expect(page).toHaveURL(/\/bienvenida$/);
  });
});

test("saving the business details before the page finishes loading saves them", { tag: "@mobile" }, async ({ page }) => {
  const arrive = await withoutScripts(page, () => page.goto("/negocio", { waitUntil: "commit" }));
  const loads = pageLoads(page);
  await page.getByLabel("Ciudad").fill("Tepic");
  await page.getByRole("button", { name: "Guardar datos" }).click({ noWaitAfter: true });
  await expect(page.getByRole("status", { name: "Cargando" })).toBeVisible();
  arrive();
  await expect(page.getByText("Datos del negocio guardados.")).toBeVisible();
  await expect(page.getByLabel("Ciudad")).toHaveValue("Tepic");
  expect(loads).toEqual([]);
});

test.describe("Each business sees only its own", () => {
  test("another account cannot open or change someone else's quote", async ({ client: page, allowConsole }, info) => {
    allowConsole.push(/status of 404/);
    await page.goto("/entrar");
    await signIn(page, newEmail(info.project.name));
    await expect(page).toHaveURL(/\/bienvenida$/);
    const business = { name: "Otro negocio", phone: "33 1111 2222", city: "Tepic", validityDays: 15, depositPct: 50, paymentTerms: "50%", warranty: "Sin garantía", contactName: "", industry: "", rfc: "", email: "", bank: "", clabe: "", accountHolder: "" };
    expect((await page.request.put("/api/negocio", { data: business })).ok()).toBe(true);
    expect((await page.request.post("/api/bienvenida", { data: { concepts: [] } })).ok()).toBe(true);

    // The API rules (404 on read, change and delete; empty list) are in tests/unit/api.test.ts.
    expect((await page.goto(`/cotizacion/${ID.enviada}`))?.status()).toBe(404);
  });

  test("signing out with a quote waiting: it is kept for its account, out of sight of another, or deleted", async ({ client: page, allowConsole }, info) => {
    test.setTimeout(90_000);
    allowConsole.push(/ERR_FAILED/);
    const note = "Pintura de portón para Beatriz, 9 metros";
    const [mine, theirs] = [newEmail(info.project.name), newEmail(info.project.name)];
    const business = { name: "Pinturas Bravo", phone: "33 1111 2222", city: "Tepic", validityDays: 15, depositPct: 50, paymentTerms: "50%", warranty: "Sin garantía", contactName: "", industry: "", rfc: "", email: "", bank: "", clabe: "", accountHolder: "" };
    const concepts = [{ concept: "Pintura de portón", category: "Pintura", unit: "m²", price: 120 }];
    const enter = async (email: string, isNew: boolean) => {
      await page.goto("/entrar");
      await signIn(page, email);
      if (isNew) {
        await expect(page).toHaveURL(/\/bienvenida$/);
        expect((await page.request.put("/api/negocio", { data: business })).ok()).toBe(true);
        expect((await page.request.post("/api/bienvenida", { data: { concepts } })).ok()).toBe(true);
      } else await expect(page).not.toHaveURL(/entrar/);
    };
    const signOut = () => page.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
    const signedOut = () => expect(page.getByRole("link", { name: "Crear mi cuenta" }).first()).toBeVisible();
    const field = page.getByLabel("O escríbelo");

    await enter(mine, true);
    await page.route("**/api/quotes", (route) => (route.request().method() === "POST" ? route.abort("failed") : route.continue()));
    await page.goto("/nueva");
    await field.fill(note);
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await expect(page.getByRole("region", { name: "Cotizaciones por mandar" })).toBeVisible();
    await page.goto("/negocio");
    await signOut();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("hay 1 cotización por mandar");
    await expectNoHorizontalOverflow(page);
    await dialog.getByRole("button", { name: "Guardar y cerrar sesión" }).click();
    await signedOut();
    await page.unroute("**/api/quotes");

    // Another account on the same phone: it does not see it, and with nothing of its own it signs out without questions.
    await enter(theirs, true);
    await page.goto("/nueva");
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("region", { name: "Cotizaciones por mandar" })).toHaveCount(0);
    expect(((await (await page.request.get("/api/quotes")).json()) as { quotes: unknown[] }).quotes).toHaveLength(0);
    // Its draft, on the other hand, is deleted on request.
    await field.fill("Borrador en un teléfono prestado");
    await page.goto("/negocio");
    await signOut();
    await expect(dialog).toContainText("hay un borrador sin generar");
    await dialog.getByRole("button", { name: "Borrar y cerrar sesión" }).click();
    await signedOut();

    // Back in its account it goes out on its own, once.
    await enter(mine, false);
    await expect(page.getByText("Tu cotización está lista")).toBeVisible();
    expect(((await (await page.request.get("/api/quotes")).json()) as { quotes: unknown[] }).quotes).toHaveLength(1);
    await page.goto("/negocio");
    await signOut();
    await signedOut();

    await enter(theirs, false);
    await page.goto("/nueva");
    await page.waitForLoadState("networkidle");
    await expect(field).toHaveValue("");
  });

  test("what is typed in the first steps and in a quote waits for its account, and another one does not see it", { tag: "@mobile" }, async ({ client: page }, info) => {
    test.setTimeout(90_000);
    const [mine, theirs] = [newEmail(info.project.name), newEmail(info.project.name)];
    const enter = async (email: string) => {
      await page.goto("/entrar");
      await signIn(page, email);
      await expect(page).not.toHaveURL(/entrar/);
    };
    const signOut = async (how?: string) => {
      await page.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
      if (how) await page.getByRole("alertdialog").getByRole("button", { name: how }).click();
      await expect(page.getByRole("link", { name: "Crear mi cuenta" }).first()).toBeVisible();
    };
    const name = page.getByLabel("Nombre del negocio");
    const price = page.getByRole("textbox", { name: /Impermeabilizante acrílico 5 años/ });
    const recovered = page.getByText("Recuperamos lo que llenaste.");

    // The business: it survives a reload and signing out.
    await enter(mine);
    await hydrated(page.getByRole("button", { name: "Continuar" }));
    await name.fill("Azoteas del Valle");
    await page.reload();
    await expect(recovered).toBeVisible();
    await expect(name).toHaveValue("Azoteas del Valle");
    await page.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toContainText("hay datos sin guardar");
    await page.getByRole("alertdialog").getByRole("button", { name: "Guardar y cerrar sesión" }).click();
    await expect(page.getByRole("link", { name: "Crear mi cuenta" }).first()).toBeVisible();

    // Another account: it sees nothing, and deletes its own.
    await enter(theirs);
    await page.waitForLoadState("networkidle");
    await expect(name).toHaveValue("");
    await expect(recovered).toHaveCount(0);
    await name.fill("Pinturas Bravo");
    await signOut("Borrar y cerrar sesión");
    await enter(theirs);
    await page.waitForLoadState("networkidle");
    await expect(name).toHaveValue("");
    await signOut();

    // The prices, which come back until they are saved.
    await enter(mine);
    await expect(name).toHaveValue("Azoteas del Valle");
    await page.getByLabel("WhatsApp del negocio").fill("33 1111 2222");
    await page.getByLabel("Ciudad").fill("Guadalajara");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("button", { name: "Impermeabilización", exact: true }).click();
    await price.fill("48");
    await page.reload();
    await expect(recovered).toBeVisible();
    await expect(price).toHaveValue("48");
    await page.getByRole("button", { name: "Guardar y cotizar" }).click();
    await expect(page).toHaveURL(/\/nueva$/);
    const { concepts } = (await (await page.request.get("/api/catalogo")).json()) as { concepts: { price: number }[] };
    expect(concepts.some((c) => c.price === 48)).toBe(true);

    // The editor of a quote, deleted on signing out.
    const { quote } = (await (await page.request.post("/api/quotes", { multipart: { note: "Impermeabilizar la azotea" } })).json()) as { quote: { id: string } };
    const editor = page.getByRole("form", { name: "Editar cotización" });
    await page.goto(`/cotizacion/${quote.id}`);
    await page.getByRole("button", { name: "Editar cotización" }).click();
    await editor.getByLabel("Nombre del cliente").fill("Beatriz");
    await expect.poll(() => keptForms(page)).toContain(`quote/${quote.id}`);
    // And an extra of the same one, once it was accepted: it is still one quote.
    for (const status of ["sent", "accepted"]) expect((await page.request.patch(`/api/quotes/${quote.id}`, { data: { status } })).ok()).toBe(true);
    await page.goto(`/cotizacion/${quote.id}`);
    await openMoreActions(page);
    await page.getByRole("button", { name: "Cobrar un extra" }).click();
    await page.getByLabel("Qué es").fill("Muro del patio");
    await expect.poll(async () => (await keptForms(page)).sort()).toEqual([`quote/${quote.id}`, `quote/${quote.id}/extra`]);
    await page.goto("/negocio");
    // Back to one that can be edited, for what is checked after signing out.
    expect((await page.request.patch(`/api/quotes/${quote.id}`, { data: { undo: "accepted" } })).ok()).toBe(true);
    await page.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toContainText("hay cambios sin guardar en 1 cotización.");
    await expectNoHorizontalOverflow(page);
    await page.getByRole("alertdialog").getByRole("button", { name: "Borrar y cerrar sesión" }).click();
    await expect(page.getByRole("link", { name: "Crear mi cuenta" }).first()).toBeVisible();
    await enter(mine);
    await page.goto(`/cotizacion/${quote.id}`);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("button", { name: "Editar cotización" })).toBeVisible();
    await expect(editor).toHaveCount(0);
  });

  for (const off of AUTOCOMPLETE_OFF) {
    test(`the note of an account does not reach the next one by going back, with autocomplete="off" ${off}`, { tag: "@mobile" }, async ({ client: page }, info) => {
      test.setTimeout(60_000);
      if (off === "ignored") await ignoreAutocompleteOff(page);
      const business = { name: "Pinturas Bravo", phone: "33 1111 2222", city: "Tepic", validityDays: 15, depositPct: 50, paymentTerms: "50%", warranty: "Sin garantía", contactName: "", industry: "", rfc: "", email: "", bank: "", clabe: "", accountHolder: "" };
      const concepts = [{ concept: "Pintura de portón", category: "Pintura", unit: "m²", price: 120 }];
      const enter = async () => {
        await page.goto("/entrar");
        await signIn(page, newEmail(info.project.name));
        await expect(page).toHaveURL(/\/bienvenida$/);
        expect((await page.request.put("/api/negocio", { data: business })).ok()).toBe(true);
        expect((await page.request.post("/api/bienvenida", { data: { concepts } })).ok()).toBe(true);
      };
      const field = page.getByLabel("O escríbelo");

      await enter();
      await page.goto("/nueva");
      await field.fill("Reja de Celia, cel 33 9999 0000");
      const visit = await page.evaluate(() => history.length);
      await page.goto("/negocio");
      await page.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Borrar y cerrar sesión" }).click();
      await expect(page.getByRole("link", { name: "Crear mi cuenta" }).first()).toBeVisible();

      await enter();
      await page.goto("/precios");
      // Straight to that visit, as with a long press on "back": the screens in between load and navigate on their own.
      await page.evaluate((entry) => history.go(entry - history.length), visit);
      await expect(page).toHaveURL(/\/nueva$/);
      await hydrated(field);
      await page.waitForLoadState("networkidle");
      await expect(field).toHaveValue("");
      // Nothing of the other account goes along with what this one writes, nor stays in its draft.
      await field.pressSequentially("Lo mío");
      await expect(field).toHaveValue("Lo mío");
      await field.fill("");
      await page.goto("/nueva");
      await page.waitForLoadState("networkidle");
      await expect(field).toHaveValue("");
      await expect(page.getByText("Borrador recuperado.")).toHaveCount(0);
    });
  }

  test("signed out, pages redirect to sign in and the API responds 401", { tag: "@smoke" }, async ({ client: page }) => {
    for (const route of ["/nueva", "/precios", "/negocio", `/cotizacion/${ID.enviada}`]) {
      await page.goto(route);
      await expect(page, route).toHaveURL(/\/entrar/);
    }
    for (const route of ["/api/quotes", `/api/quotes/${ID.enviada}`, "/api/catalogo"]) {
      const res = await page.request.get(route);
      expect(res.status(), route).toBe(401);
      expect(res.headers()["access-control-allow-origin"], route).toBeUndefined();
    }
    expect((await page.request.put("/api/negocio", { data: {} })).status()).toBe(401);
    expect((await page.request.post("/api/quotes", { multipart: { note: "Pintar una sala" } })).status()).toBe(401);
  });
});
