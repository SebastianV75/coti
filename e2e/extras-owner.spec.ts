import AxeBuilder from "@axe-core/playwright";
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { createQuote, expect, expectNoHorizontalOverflow, expectStatus, expireFollowUp, getQuote, mx2, openMoreActions, settled, test, together, whatsAppText } from "./base";
import { acceptExtraByClient, listExtras } from "../lib/extras-store";
import { addExtra, changeFromElsewhere, ownerBusiness, setClient } from "./data";
import { pdfText } from "./pdf-text";
import { ID } from "./seed";

// The rules (statuses, amounts, another business) are in tests/unit/extras-owner.test.ts: here what the owner sees and taps.

const TOTAL = 10440;
const DEPOSIT = 5220;

/** The quote of the example: $10,440 with half as deposit, moved up to `statuses`. */
async function quoteAt(request: APIRequestContext, ...statuses: string[]) {
  const quote = await createQuote(request);
  for (const data of [{ discount: { type: "total", value: TOTAL } }, ...["sent", "accepted", ...statuses].map((status) => ({ status }))])
    expect((await request.patch(`/api/quotes/${quote.id}`, { data })).ok(), JSON.stringify(data)).toBe(true);
  return getQuote(request, quote.id);
}

const row = (page: Page, n: number) => page.getByRole("listitem", { name: `Extra ${n}`, exact: true });

async function openForm(page: Page) {
  await openMoreActions(page);
  await page.getByRole("button", { name: "Cobrar un extra" }).click();
  const form = page.getByRole("dialog", { name: "Cobrar un extra" });
  await expect(form).toBeVisible();
  return form;
}

async function write(form: Locator, concept: string, amount: string) {
  await form.getByLabel("Qué es").fill(concept);
  await form.getByLabel("Lo que paga tu cliente, con IVA").fill(amount);
}

/** The extra is saved but its answer does not arrive. Gives back its id. */
async function loseAnswer(page: Page, form: Locator) {
  let id = "";
  await page.route("**/api/quotes/*/extras", async (r) => {
    id = (r.request().postDataJSON() as { id: string }).id;
    await r.fetch();
    await r.fulfill({ status: 502, body: "" });
  });
  await form.getByRole("button", { name: "Mandar por WhatsApp" }).click();
  await expect(form.getByRole("alert")).toContainText("No se pudo guardar. Inténtalo otra vez.");
  await page.unroute("**/api/quotes/*/extras");
  return id;
}

/** The client accepts it in their link while the page of the owner is open. */
async function acceptInLink(extra: string, quoteId: string) {
  const business = await ownerBusiness();
  const saved = (await listExtras(business, quoteId)).find((e) => e.id === extra)!;
  expect((await acceptExtraByClient(business, quoteId, extra, saved.total)).ok).toBe(true);
}

/** Creates one from the app; gives back the message that WhatsApp opened with. */
async function charge(page: Page, externalHits: string[], concept: string, amount: string) {
  const form = await openForm(page);
  await write(form, concept, amount);
  const before = externalHits.length;
  await form.getByRole("button", { name: "Mandar por WhatsApp" }).click();
  await expect(form).toHaveCount(0);
  await expect.poll(() => externalHits.length).toBeGreaterThan(before);
  return new URL(externalHits.at(-1)!).searchParams.get("text")!;
}

/** Taps a button and says yes to its question, which has to say `text`. */
async function confirm(page: Page, button: Locator, text: string | RegExp, action: string) {
  await button.click();
  const question = page.getByRole("alertdialog");
  await expect(question).toContainText(text);
  await question.getByRole("button", { name: action }).click();
  await expect(question).toHaveCount(0);
}

async function noSeriousViolations(page: Page, scope: string) {
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).include(scope).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

test.describe("Charging an extra", () => {
  test("from the phone of the contractor to the balance received, with the same figures everywhere", { tag: "@smoke" }, async ({ page, client, request, externalHits }) => {
    test.setTimeout(90_000);
    const { id } = await quoteAt(request, "deposit_paid");
    await page.goto(`/cotizacion/${id}`);
    await expect(page.getByRole("region", { name: "Extras" })).toHaveCount(0);

    const form = await openForm(page);
    await write(form, "Muro del patio", "1500");
    await expect(form).toContainText(`Extra ${mx2(1500)} con IVA. El saldo pasaría de ${mx2(5220)} a ${mx2(6720)}`);
    const posts: string[] = [];
    page.on("request", (r) => void (r.method() === "POST" && r.url().includes("/extras") && posts.push(r.url())));
    await form.getByRole("button", { name: "Mandar por WhatsApp" }).dblclick();
    await expect(form).toHaveCount(0);
    await expect.poll(() => externalHits.filter((u) => u.startsWith("https://wa.me/")).length).toBe(1);
    expect(posts).toHaveLength(1);
    const message = new URL(externalHits.find((u) => u.startsWith("https://wa.me/"))!).searchParams.get("text")!;
    expect(message).toContain("Muro del patio: $1,500.00, ya con IVA.");
    expect(message).toContain(`/pagar/${id}`);

    await expect(row(page, 1)).toContainText("Extra 1, esperando respuesta");
    expect(await whatsAppText(page, "Reenviar el extra 1 por WhatsApp")).toBe(message);
    expect((await getQuote(request, id)).extrasTotal).toBe(0);

    // The client accepts it in the link they already had.
    await client.goto(`/pagar/${id}`);
    await expect(client.getByRole("region", { name: "Muro del patio" })).toContainText(together("Saldo nuevo", mx2(6720)));
    await client.getByRole("button", { name: "Acepto este extra" }).click();
    await expect(client.getByText(/^Usted aceptó este extra/)).toBeVisible();

    await page.reload();
    await expect(row(page, 1)).toContainText(/Tu cliente lo aceptó en su link el \d+ de \w+/);
    await expect(page.getByRole("region", { name: "Extras" })).toContainText(together("Saldo con lo aceptado", mx2(6720)));
    await openMoreActions(page);
    await confirm(page, page.getByRole("button", { name: "Ya terminé el trabajo" }), `Sigue cobrar el saldo de ${mx2(6720)}`, "Sí, ya terminé");
    await expect(page.getByText(`Cobra el saldo de ${mx2(6720)} y márcalo cuando llegue.`)).toBeVisible();
    expect(await whatsAppText(page, "Cobrar el saldo por WhatsApp")).toContain("Falta el saldo de $6,720.00: el total es $11,940.00 y ya recibí $5,220.00 de anticipo.");
    await client.goto(`/pagar/${id}`);
    await expect(client.getByRole("main")).toContainText(together("Saldo por pagar", mx2(6720)));
    const pdf = await pdfText(await (await request.get(`/api/quotes/${id}/pdf`)).body());
    for (const amount of ["$1,500.00", "$11,940.00", "$6,720.00"]) expect(pdf).toContain(amount);
    await page.goto("/");
    // With what the sample already had to collect: the deposit of its accepted quote.
    const { deposit } = await getQuote(request, ID.aceptada);
    await expect(page.getByRole("main")).toContainText(together("Por cobrar", mx2(deposit + 6720)));

    await page.goto(`/cotizacion/${id}`);
    await confirm(page, page.getByRole("button", { name: "Ya recibí el saldo" }), "", "Sí, ya lo recibí");
    await expect(page.getByText("Trabajo terminado y pagado.")).toBeVisible();
    await expectStatus(request, id, "closed");
    // Paid in full: it stays on record, and there is nothing left to change or add.
    await expect(row(page, 1).getByRole("button")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Cobrar un extra" })).toHaveCount(0);
  });

  test("'Me dijo que sí' says who marked it, and cancelling it takes it off the balance", { tag: "@mobile" }, async ({ page, client, request, externalHits }) => {
    const { id } = await quoteAt(request, "deposit_paid", "finished");
    await page.goto(`/cotizacion/${id}`);
    await charge(page, externalHits, "Muro del patio", "1,500");
    await charge(page, externalHits, "Dos contactos", "800");

    await confirm(page, page.getByRole("button", { name: "Me dijo que sí al extra 1" }), `El saldo pasa de ${mx2(5220)} a ${mx2(6720)}`, "Sí, me dijo que sí");
    await expect(row(page, 1)).toContainText(/Aceptado de palabra, lo marcaste tú el \d+ de \w+/);
    await expect(row(page, 1)).not.toContainText("Tu cliente lo aceptó");
    await client.goto(`/pagar/${id}`);
    await expect(client.getByText(/Aceptado de palabra, lo marcó .+ el \d+ de \w+/)).toBeVisible();

    // The other one has no answer: it is said where the balance is asked for, and before closing.
    const warning = "El extra 2 sigue sin respuesta y no se suma.";
    await expect(page.getByRole("main")).toContainText(warning);
    await page.getByRole("button", { name: "Ya recibí el saldo" }).click();
    await expect(page.getByRole("alertdialog")).toContainText(`${warning} Después tu cliente ya no lo podrá aceptar.`);
    await page.getByRole("alertdialog").getByRole("button", { name: "Todavía no" }).click();

    // The same from the dashboard, where the balance is also marked.
    await expireFollowUp(id, "finished");
    await page.goto("/");
    const today = page.getByRole("listitem").filter({ hasText: `Falta el saldo de ${mx2(6720)}. ${warning}` });
    await expect(today).toBeVisible();
    const received = today.getByRole("button", { name: /^Ya recibí el saldo/ });
    if (!(await received.isVisible())) await today.getByRole("button").first().click();
    await received.click();
    await expect(page.getByRole("alertdialog")).toContainText(`${warning} Después tu cliente ya no lo podrá aceptar.`);
    await page.getByRole("alertdialog").getByRole("button", { name: "Todavía no" }).click();
    await page.goto(`/cotizacion/${id}`);

    await confirm(page, page.getByRole("button", { name: "Quitar el extra 2" }), "¿Quitar el extra 2?", "Sí, quitar");
    await expect(row(page, 2)).toHaveCount(0);
    await expect(page.getByRole("main")).not.toContainText(warning);

    await confirm(page, page.getByRole("button", { name: "Cancelar extra 1" }), `El saldo baja de ${mx2(6720)} a ${mx2(5220)}`, "Sí, cancelar extra");
    await expect(row(page, 1)).toContainText(/Cancelado el \d+ de \w+ de \d+\. No se cobra\./);
    await expect(page.getByText(`Cobra el saldo de ${mx2(5220)} y márcalo cuando llegue.`)).toBeVisible();
    await client.reload();
    await expect(client.getByText(/^Cancelado el \d+ de \w+/)).toBeVisible();
    await page.getByRole("button", { name: "Historial" }).click();
    await expect(page.getByText("Marcaste que te dijo que sí al extra 1")).toBeVisible();
  });

  test("with a server error what was written stays, and trying again saves one", { tag: "@mobile" }, async ({ page, request, externalHits, allowConsole }) => {
    allowConsole.push(/Failed to load resource/);
    const { id } = await quoteAt(request);
    await page.goto(`/cotizacion/${id}`);
    const form = await openForm(page);
    const send = form.getByRole("button", { name: "Mandar por WhatsApp" });
    await send.click();
    await expect(form.getByRole("alert")).toHaveText("Escribe qué es el extra.");
    await write(form, "Muro del patio", "0");
    await send.click();
    await expect(form.getByRole("alert")).toHaveText("El monto debe ser mayor que cero.");
    await write(form, "Muro del patio", "1500");

    // It does get saved, but the answer is lost on the way.
    let answer = () => {};
    const waiting = new Promise<void>((done) => (answer = done));
    await page.route("**/api/quotes/*/extras", async (r) => {
      await r.fetch();
      await waiting;
      await r.fulfill({ status: 502, body: "" });
    });
    await send.click();
    // Nothing can be written that the answer would clear.
    await expect(form.getByLabel("Qué es")).not.toBeEditable();
    answer();
    await expect(form.getByRole("alert")).toContainText("No se pudo guardar. Inténtalo otra vez.");
    await expect(form.getByLabel("Qué es")).toHaveValue("Muro del patio");
    expect(externalHits).toEqual([]);
    await page.unroute("**/api/quotes/*/extras");
    await send.click();
    await expect(form).toHaveCount(0);
    await expect(page.getByRole("listitem", { name: /^Extra \d+$/ })).toHaveCount(1);

    // An error when changing it says so and leaves it as it was.
    await page.route("**/extras/*", (r) => r.fulfill({ status: 500, body: "" }));
    await confirm(page, page.getByRole("button", { name: "Quitar el extra 1" }), "Muro del patio", "Sí, quitar");
    await expect(page.getByText("No se pudo guardar el cambio")).toBeVisible();
    await expect(row(page, 1)).toContainText("esperando respuesta");
    await page.unroute("**/extras/*");
    await confirm(page, page.getByRole("button", { name: "Quitar el extra 1" }), "Muro del patio", "Sí, quitar");
    await expect(row(page, 1)).toHaveCount(0);
  });

  test("closed without signal, the form comes back after a reload", async ({ page, request, allowConsole }) => {
    allowConsole.push(/Failed to load resource/);
    const { id } = await quoteAt(request);
    await page.goto(`/cotizacion/${id}`);
    const form = await openForm(page);
    await write(form, "Muro del patio", "1500");
    await page.route("**/api/quotes/*/extras", (r) => r.abort());
    await form.getByRole("button", { name: "Mandar por WhatsApp" }).click();
    await expect(form.getByRole("alert")).toContainText("Sin conexión");
    await form.getByRole("button", { name: "Cerrar", exact: true }).first().click();
    await page.unroute("**/api/quotes/*/extras");
    await page.reload();
    const again = await openForm(page);
    await expect(again.getByText("Extra recuperado.")).toBeVisible();
    await expect(again.getByLabel("Qué es")).toHaveValue("Muro del patio");
    await expect(again).toContainText(`El saldo pasaría de ${mx2(TOTAL - DEPOSIT)} a ${mx2(TOTAL - DEPOSIT + 1500)}`);
  });

  test("changed after it was saved without an answer, it says that there is already one", { tag: "@mobile" }, async ({ page, request, externalHits, allowConsole }) => {
    allowConsole.push(/Failed to load resource/);
    const { id } = await quoteAt(request);
    await page.goto(`/cotizacion/${id}`);
    const form = await openForm(page);
    await write(form, "Muro del patio", "1000");
    await loseAnswer(page, form);
    await form.getByLabel("Lo que paga tu cliente, con IVA").fill("1500");
    // It is said until it is saved or thrown away, not only the first time the page is opened.
    for (let times = 0; times < 2; times++) {
      await page.reload();
      const again = await openForm(page);
      await expect(again.getByRole("status")).toHaveText("Extra recuperado. Ya habías guardado uno de $1,000.00. Este sería otro.");
      await expect(again.getByLabel("Lo que paga tu cliente, con IVA")).toHaveValue("1500");
    }
    // Written from the start, there is nothing to say.
    await form.getByRole("button", { name: "Cancelar" }).click();
    await page.getByRole("button", { name: "Cobrar un extra" }).click();
    await expect(form.getByLabel("Qué es")).toHaveValue("");
    await expect(form.getByRole("status")).toHaveCount(0);
    expect(externalHits).toEqual([]);
  });

  test("what is written while an earlier one is still being saved is not deleted with it", { tag: "@mobile" }, async ({ page, request, isMobile }) => {
    test.skip(!isMobile, "“Más acciones” only closes the form on phones");
    const { id } = await quoteAt(request);
    await page.goto(`/cotizacion/${id}`);
    const form = await openForm(page);
    await write(form, "Muro del patio", "1000");
    let answer = () => {};
    const waiting = new Promise<void>((done) => (answer = done));
    await page.route("**/api/quotes/*/extras", async (r) => {
      const response = await r.fetch();
      await waiting;
      await r.fulfill({ response });
    });
    await form.getByRole("button", { name: "Mandar por WhatsApp" }).click();
    await form.getByRole("button", { name: "Cerrar", exact: true }).first().click();
    await expect(form).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await openForm(page);
    await expect(form.getByText("Extra recuperado.")).toBeVisible();
    await write(form, "Dos contactos", "800");
    answer();
    await expect(page.getByText("Guardaste el extra 1")).toBeVisible();
    await page.reload();
    await openForm(page);
    await expect(form.getByLabel("Qué es")).toHaveValue("Dos contactos");
    await expect(form.getByRole("status")).toContainText("Ya habías guardado uno de $1,000.00.");
  });

  for (const { how, answer, says } of [
    { how: "accepted by the client", answer: acceptInLink, says: "Tu cliente ya lo aceptó en su link." },
    { how: "on a job already paid", answer: (_: string, id: string) => changeFromElsewhere(id, "closed"), says: "Quedó sin respuesta y la cotización ya no admite extras." },
  ])
    test(`trying again with one ${how} does not open WhatsApp, and says how it is`, { tag: "@mobile" }, async ({ page, request, externalHits, allowConsole }) => {
      allowConsole.push(/Failed to load resource/);
      const { id } = await quoteAt(request, "deposit_paid", "finished");
      await page.goto(`/cotizacion/${id}`);
      const form = await openForm(page);
      await write(form, "Muro del patio", "1500");
      await answer(await loseAnswer(page, form), id);
      await form.getByRole("button", { name: "Mandar por WhatsApp" }).click();
      await expect(form).toHaveCount(0);
      await expect(page.getByText("El extra 1 ya estaba guardado")).toBeVisible();
      await expect(page.getByText(says)).toBeVisible();
      expect(externalHits).toEqual([]);
    });

  for (const how of ["from the list", "from another window"])
    test(`coming back ${how}, one the client already answered is no longer sent again`, async ({ page, request }) => {
      const { id } = await quoteAt(request);
      const extra = crypto.randomUUID();
      await addExtra(id, extra, "Muro del patio", 1500);
      await page.goto(`/cotizacion/${id}`);
      await expect(page.getByRole("link", { name: "Reenviar el extra 1 por WhatsApp" })).toBeVisible();
      await page.waitForLoadState("networkidle");
      if (how === "from the list") {
        await page.getByRole("link", { name: "Todas las cotizaciones" }).click();
        await expect(page.getByTestId("quotes")).toBeVisible();
      }
      await acceptInLink(extra, id);
      if (how === "from the list") await page.getByTestId("quotes").locator(`a[href="/cotizacion/${id}"]`).click();
      else await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expect(row(page, 1)).toContainText(/Tu cliente lo aceptó en su link el \d+ de \w+/);
      await expect(page.getByRole("link", { name: "Reenviar el extra 1 por WhatsApp" })).toHaveCount(0);
    });

  test("on a page opened before, the answer of the client is what counts and is told as theirs", { tag: "@mobile" }, async ({ page, request }) => {
    const { id } = await quoteAt(request);
    const extra = crypto.randomUUID();
    await addExtra(id, extra, "Muro del patio", 1500);
    await page.goto(`/cotizacion/${id}`);
    // Nothing is still being read: the page stays as it was before the client answered.
    await page.waitForLoadState("networkidle");
    await acceptInLink(extra, id);
    await confirm(page, page.getByRole("button", { name: "Me dijo que sí al extra 1" }), "Muro del patio", "Sí, me dijo que sí");
    await expect(page.getByText("Tu cliente ya lo aceptó en su link", { exact: true })).toBeVisible();
    await expect(page.getByText("Quedó aceptado de palabra")).toHaveCount(0);
    await expect(row(page, 1)).toContainText(/Tu cliente lo aceptó en su link el \d+ de \w+/);
  });

  test("without the client's phone it is saved, and its message is copied", async ({ page, request, externalHits }) => {
    const { id } = await quoteAt(request);
    await setClient(id, { name: "Laura Ríos", phone: "", address: "" });
    await page.goto(`/cotizacion/${id}`);
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const form = await openForm(page);
    await expect(form).toContainText("Falta el teléfono de tu cliente.");
    await write(form, "Muro del patio", "1500");
    await form.getByRole("button", { name: "Guardar extra" }).click();
    await expect(form).toHaveCount(0);
    await row(page, 1).getByRole("button", { name: "Copiar el mensaje del extra 1" }).click();
    await expect(page.getByText("Mensaje copiado")).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain("Muro del patio: $1,500.00, ya con IVA.");
    expect(copied).toContain(`/pagar/${id}`);
    expect(externalHits).toEqual([]);
  });

  test("if the browser does not let WhatsApp open, one more tap does it", async ({ page, request }) => {
    const { id } = await quoteAt(request);
    await page.addInitScript(() => void (window.open = () => null));
    await page.goto(`/cotizacion/${id}`);
    const form = await openForm(page);
    await write(form, "Muro del patio", "1500");
    await form.getByRole("button", { name: "Mandar por WhatsApp" }).click();
    const saved = page.getByRole("dialog", { name: "Extra 1 guardado" });
    await expect(saved).toBeVisible();
    expect(await whatsAppText(page, "Mandar por WhatsApp")).toContain("Muro del patio: $1,500.00");
  });

  test("everything fits with large text, and has no serious accessibility violations", { tag: "@mobile" }, async ({ page, request, externalHits }) => {
    test.setTimeout(90_000);
    const { id } = await quoteAt(request, "deposit_paid");
    await page.goto(`/cotizacion/${id}`);
    await charge(page, externalHits, "Levantar el muro del patio con block de 15, castillos, cadena y aplanado fino por las dos caras", "1000000");
    await charge(page, externalHits, "Impermeabilizante".repeat(6), "800");
    await confirm(page, page.getByRole("button", { name: "Me dijo que sí al extra 1" }), "", "Sí, me dijo que sí");
    await expect(row(page, 1)).toContainText("Aceptado de palabra");
    await noSeriousViolations(page, "main");
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      for (const size of [100, 200]) {
        await page.evaluate((s) => void (document.documentElement.style.fontSize = `${s}%`), size);
        await settled(page);
        await expectNoHorizontalOverflow(page);
        const wide = await page.getByRole("region", { name: "Extras" }).evaluate((card) => {
          const limit = card.getBoundingClientRect();
          return [...card.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > limit.right + 0.5 || e.getBoundingClientRect().left < limit.left - 0.5).map((e) => e.textContent);
        });
        expect(wide, `outside the card at ${width} px and ${size} %`).toEqual([]);
      }
    }
    await page.evaluate(() => void (document.documentElement.style.fontSize = ""));
    const form = await openForm(page);
    await write(form, "Contactos", "1500");
    await noSeriousViolations(page, "[role=dialog]");
  });
});
