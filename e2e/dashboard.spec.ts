import type { Locator } from "@playwright/test";
import { STATUS_LABEL } from "../lib/types";
import { waPhone } from "../lib/whatsapp";
import { ID, SEED } from "./seed";
import { PORT, createQuote, expect, expectNoHorizontalOverflow, expectStatus, getQuote, together, listQuotes, mx2, test, expireFollowUp } from "./base";
import { resetData } from "./data";

const sent = SEED.find((q) => q.id === ID.enviada)!;
const accepted = SEED.find((q) => q.id === ID.aceptada)!;

/** The rows of "Hoy" open on tap; the first one already is. */
async function openRow(row: Locator) {
  const toggle = row.locator("button[aria-expanded]");
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
}

test.describe("Dashboard (/)", () => {
  // The dashboard lists the 50 most recent: with everything the previous tests created
  // (from both projects), the seed ones would fall outside. It goes back to the known data.
  test.beforeAll(async () => {
    await resetData();
  });

  test("loads with quotes and statuses", { tag: "@smoke" }, async ({ page }) => {
    await page.goto("/");

    await expect(page).toHaveTitle(/Coti/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tablero de cotizaciones");
    await expect(page.getByRole("heading", { name: "Cotizaciones", level: 2 })).toBeVisible();

    for (const q of SEED) {
      // There are more quotes with the same client (from other tests): it is located by its destination.
      const row = page.getByTestId("quotes").locator(`a[href="/cotizacion/${q.id}"]`);
      await expect(row, `row for ${q.client.name}`).toBeVisible();
      await expect(row).toHaveAccessibleName(new RegExp(q.client.name));
      await expect(row).toContainText(STATUS_LABEL[q.status]);
    }

    await expectNoHorizontalOverflow(page);
  });

  test("the metrics match the data", async ({ page, request }) => {
    const quotes = await listQuotes(request);
    const validValue = quotes.filter((q) => q.status !== "lost" && !q.overdue);
    const quoted = validValue.reduce((s, q) => s + q.total, 0);
    const collected = quotes.filter((q) => ["deposit_paid", "finished", "closed"].includes(q.status)).reduce((s, q) => s + (q.status === "closed" ? q.total : q.deposit), 0);
    const toCollect = quotes.reduce((s, q) => s + (q.status === "accepted" ? q.deposit : q.status === "finished" ? q.total - q.deposit : 0), 0);
    const decided = quotes.filter((q) => ["accepted", "deposit_paid", "finished", "closed", "lost"].includes(q.status));
    const won = quotes.filter((q) => ["accepted", "deposit_paid", "finished", "closed"].includes(q.status));

    await page.goto("/");
    const summary = page.getByRole("region", { name: "Resumen" });
    await expect(summary).toContainText(together("Por cobrar", mx2(toCollect)));
    await expect(summary).toContainText(together("Cobrado", mx2(collected)));
    // In sight and whole, not only in the page.
    for (const amount of await summary.locator("dd").all()) {
      expect(await amount.evaluate((a) => a.getBoundingClientRect().height > 20 && a.scrollWidth <= a.clientWidth && parseFloat(getComputedStyle(a).fontSize) >= 16)).toBe(true);
    }
    await expect(page.getByTestId("totals")).toHaveText(
      `Total cotizado ${mx2(quoted)} en ${validValue.length} cotizaciones vigentes. Ganaste ${won.length} de ${decided.length} que ya decidieron.`
    );
    await expect(page.getByText(`${quotes.length} en total`)).toBeVisible();
  });

  test("open a quote from the dashboard", { tag: "@smoke" }, async ({ page }) => {
    await page.goto("/");
    // By its destination: the row also carries the WhatsApp shortcut, whose name includes the client.
    await page.getByTestId("quotes").locator(`a[href="/cotizacion/${ID.enviada}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/cotizacion/${ID.enviada}$`));
    await expect(page.getByRole("heading", { level: 1, name: /Roberto Salas/ })).toBeVisible();
  });

  test("main navigation and new quote button", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Principal" });
    await expect(nav.getByRole("link", { name: "Cotizaciones" })).toHaveAttribute("aria-current", "page");

    await nav.getByRole("link", { name: "Mis precios" }).click();
    await expect(page).toHaveURL(/\/precios$/);

    await page.getByRole("link", { name: "Nueva cotización" }).first().click();
    await expect(page).toHaveURL(/\/nueva$/);
    await expect(page.getByRole("heading", { level: 1, name: "Cuéntale el trabajo a Coti." })).toBeVisible();

    // On a phone, /nueva replaces the logo with "volver".
    await page.getByRole("link", { name: "Coti, inicio" }).or(page.getByRole("link", { name: "Todas las cotizaciones" })).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("the search finds by client, folio, job, phone or total, and explains when there is nothing", async ({ page, request }) => {
    // With five there is no need to search; with six they no longer fit on a phone screen.
    await page.goto("/");
    if ((await listQuotes(request)).length <= 5) {
      await expect(page.getByRole("searchbox", { name: "Buscar cotización" })).toHaveCount(0);
      await createQuote(request);
      await page.reload();
    }
    const list = page.getByTestId("quotes");
    const search = list.getByRole("searchbox", { name: "Buscar cotización" });
    const rows = list.getByRole("listitem").filter({ visible: true });

    // Without accents and in any order.
    await search.fill("pintura roberto");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(sent.client.name);
    await expect(list.getByRole("button", { name: /^Todas/ })).toContainText("1");

    await search.fill(accepted.folio);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(accepted.client.name);

    // The phone without its country code and the total as the list shows it.
    await search.fill(sent.client.phone.replace(/\D/g, "").slice(-10));
    await expect(rows.filter({ hasText: sent.client.name }).first()).toBeVisible();
    await search.fill(mx2(accepted.total));
    await expect(rows.filter({ hasText: accepted.client.name }).first()).toBeVisible();

    await search.fill("plomeria");
    await expect(rows.first()).toContainText("Ana Karen Ríos");

    await search.fill("no existe nadie así");
    await expect(rows).toHaveCount(0);
    await expect(list.getByText("Ninguna cotización coincide con «no existe nadie así».")).toBeVisible();
    await list.getByRole("button", { name: "Borrar la búsqueda" }).click();
    await expect(search).toHaveValue("");
    expect(await rows.count()).toBeGreaterThan(5);
    await expectNoHorizontalOverflow(page);
  });

  test.describe("Hoy", () => {
    test("the next step goes first and open, once, and asks before marking the money", { tag: "@mobile" }, async ({ page, request }) => {
      await page.goto("/");
      const today = page.getByTestId("today");
      // The money, what is pending, and then every quote.
      const order = await page.locator('[aria-label="Resumen"], [data-testid="today"], [data-testid="quotes"], [data-testid="totals"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid") ?? "resumen"));
      expect(order).toEqual(["resumen", "today", "quotes", "totals"]);

      const first = today.getByRole("listitem").first();
      await expect(first).toContainText(accepted.client.name);
      await expect(first).toContainText(`Aceptó. Falta el anticipo de ${mx2(accepted.deposit)}.`);
      // Each quote once.
      await expect(today.getByRole("listitem").filter({ hasText: accepted.folio })).toHaveCount(1);
      const wa = first.getByRole("link", { name: "Pedir el anticipo" });
      await expect(wa).toHaveAttribute("href", new RegExp(`^https://wa\\.me/${waPhone(accepted.client.phone)}\\?text=`));
      await expect(first.getByRole("link", { name: "Ver cotización" })).toHaveAttribute("href", `/cotizacion/${accepted.id}`);

      const trigger = first.getByRole("button", { name: "Ya recibí el anticipo" });
      await trigger.click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toContainText(`¿Ya recibiste ${mx2(accepted.deposit)}?`);
      await dialog.getByRole("button", { name: "Todavía no" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(trigger).toBeFocused();
      expect((await getQuote(request, accepted.id)).status).toBe("accepted");
      await expectNoHorizontalOverflow(page);
    });

    test("one row open at a time, and the closed ones are out of the keyboard's way", { tag: "@mobile" }, async ({ page }) => {
      await page.goto("/");
      const today = page.getByTestId("today");
      const rows = today.locator("button[aria-expanded]");
      expect(await rows.count()).toBeGreaterThan(1);
      await expect(rows.nth(0)).toHaveAttribute("aria-expanded", "true");
      await rows.nth(1).focus();
      await page.keyboard.press("Enter");
      await expect(rows.nth(1)).toHaveAttribute("aria-expanded", "true");
      await expect(rows.nth(0)).toHaveAttribute("aria-expanded", "false");
      await expect(today.getByRole("link", { name: /^Ver cotización/ })).toHaveCount(1);
      await page.keyboard.press("Shift+Tab");
      await expect(rows.nth(0)).toBeFocused();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      await expect(today.locator('button[aria-expanded="true"]')).toHaveCount(0);
    });

    test("a row leaves the keyboard's way as soon as it starts closing, not when the animation ends", { tag: "@mobile" }, async ({ page }) => {
      await page.goto("/");
      const today = page.getByTestId("today");
      const rows = today.locator("button[aria-expanded]");
      await expect(rows.nth(0)).toHaveAttribute("aria-expanded", "true");
      // Longer than the test: everything below happens with the first row still closing.
      await page.addStyleTag({ content: '[data-testid="today"] * { transition-duration: 60s !important; }' });
      await rows.nth(1).focus();
      await page.keyboard.press("Enter");
      await expect(rows.nth(0)).toHaveAttribute("aria-expanded", "false");
      await page.keyboard.press("Shift+Tab");
      await expect(rows.nth(0)).toBeFocused();
      // And the one that opens can be used at once.
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await expect(today.getByRole("link", { name: /^Ver cotización/ }).last()).toBeFocused();
    });

    test("on a phone, Nueva goes in the center of the bar, with every name whole", { tag: "@mobile" }, async ({ page, isMobile }) => {
      test.skip(!isMobile, "the bar is for phones");
      await page.goto("/");
      const links = page.getByRole("navigation", { name: "Principal" }).getByRole("link");
      const size = page.viewportSize()!;
      for (const width of [320, size.width]) {
        await page.setViewportSize({ width, height: size.height });
        await expect(links).toHaveText(["Inicio", "Precios", "Nueva", "Negocio", "Ayuda"]);
        for (const link of await links.all()) {
          await expect(link).toBeInViewport({ ratio: 1 });
          expect(await link.evaluate((l) => l.scrollWidth <= l.clientWidth)).toBe(true);
        }
        await expectNoHorizontalOverflow(page);
      }
      await links.nth(2).click();
      await expect(page).toHaveURL(/\/nueva$/);
    });

    test("on desktop the list has visible shortcuts: WhatsApp for whoever is waiting and the deposit with a confirmation", async ({ page, request, isMobile }) => {
      test.skip(isMobile, "on phones they are in Hoy and inside each quote");
      await page.goto("/");
      const list = page.getByTestId("quotes");
      const wa = list.locator(`li[data-id="${sent.id}"]`).getByRole("link", { name: `Mandar recordatorio a ${sent.client.name} por WhatsApp` });
      await expect(wa).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
      expect(new URL((await wa.getAttribute("href"))!).pathname).toBe(`/${waPhone(sent.client.phone)}`);
      // A draft is finished inside; paid and lost ones wait for nothing.
      for (const id of [ID.borrador, ID.pagada, ID.perdida]) {
        await expect(list.locator(`li[data-id="${id}"]`).getByRole("link", { name: /por WhatsApp/ })).toHaveCount(0);
      }

      const q = await createQuote(request);
      for (const status of ["sent", "accepted"]) {
        expect((await request.patch(`/api/quotes/${q.id}`, { data: { status } })).ok()).toBe(true);
      }
      await page.reload();
      const row = list.locator(`li[data-id="${q.id}"]`);
      await row.getByRole("button", { name: /^Ya recibí el anticipo de / }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Sí, ya lo recibí" }).click();
      await expectStatus(request, q.id, "deposit_paid");
      await expect(page.getByText("Anticipo confirmado", { exact: true }).first()).toBeVisible();
      await expect(row).toContainText("Anticipo confirmado");
      await expect(row.getByRole("button", { name: /Ya recibí el anticipo/ })).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
    });
  });

  test.describe("Hoy: follow-ups", () => {
    test("lists the sent and accepted ones with overdue follow-up, with how long ago they were sent", async ({ page }) => {
      await page.goto("/");
      const section = page.getByTestId("today");
      await expect(section.getByRole("heading", { name: "Hoy", level: 2 })).toBeVisible();

      const sentRow = section.getByRole("listitem").filter({ hasText: sent.folio });
      await expect(sentRow).toContainText("Roberto Salas");
      await expect(sentRow).toContainText("Enviada hace 4 días");
      await expect(sentRow).toContainText(mx2(sent.total));

      const acceptedRow = section.getByRole("listitem").filter({ hasText: accepted.folio });
      await expect(acceptedRow).toContainText("Casa Ferretera del Sur");
      await expect(acceptedRow).toContainText("Falta el anticipo");

      // Paid and lost ones wait for nothing from the client.
      for (const id of [ID.pagada, ID.perdida]) {
        const q = SEED.find((x) => x.id === id)!;
        await expect(section.getByText(q.folio)).toHaveCount(0);
      }
      await expectNoHorizontalOverflow(page);
    });

    test("a forgotten draft shows up to finish and send it; a just-made one does not", async ({ page, request }) => {
      const draft = SEED.find((x) => x.id === ID.borrador)!;
      const recent = await createQuote(request);
      await page.goto("/");
      const section = page.getByTestId("today");
      const row = section.getByRole("listitem").filter({ hasText: draft.folio });
      await expect(row).toContainText("Mario Pérez");
      await expect(row).toContainText("La hiciste ayer y no la mandaste");
      // There is no reminder to send or anything to postpone: it is finished in the quote.
      await expect(row.getByRole("link", { name: /Mandar recordatorio/ })).toHaveCount(0);
      await expect(row.getByRole("button", { name: /Posponer/ })).toHaveCount(0);
      await expect(section.getByText(recent.folio)).toHaveCount(0);

      await openRow(row);
      await row.getByRole("link", { name: "Terminar y mandar la cotización de Mario Pérez" }).click();
      await expect(page).toHaveURL(new RegExp(`/cotizacion/${draft.id}$`));
      await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toBeVisible();
    });

    test("a just-sent quote does not show up yet", async ({ page, request }) => {
      const q = await createQuote(request);
      const res = await request.patch(`/api/quotes/${q.id}`, { data: { status: "sent" } });
      expect(res.ok()).toBe(true);
      const sentToday = await getQuote(request, q.id);
      // Follow-up 3 days after it was sent.
      expect(new Date(sentToday.followUpAt).getTime() - new Date(sentToday.sentAt!).getTime()).toBe(3 * 86_400_000);

      await page.goto("/");
      await expect(page.getByTestId("today")).toBeVisible();
      await expect(page.getByTestId("today").getByText(q.folio)).toHaveCount(0);
    });

    test("Mandar recordatorio opens WhatsApp with the phone and the message of the sent quote", async ({
      page,
      externalHits,
    }) => {
      await page.goto("/");
      const row = page.getByTestId("today").getByRole("listitem").filter({ hasText: sent.folio });
      await openRow(row);
      const wa = row.getByRole("link", { name: "Mandar recordatorio a Roberto Salas" });
      // The origin is filled in on mount: it waits for the link to carry the test host.
      await expect(wa).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
      await expect(wa).toHaveAttribute("target", "_blank");
      await expect(wa).toHaveText("Mandar recordatorio");

      const url = new URL((await wa.getAttribute("href"))!);
      expect(url.origin + url.pathname).toBe(`https://wa.me/${waPhone(sent.client.phone)}`);
      const text = url.searchParams.get("text")!;
      expect(text).toContain("Hola Roberto, ¿cómo está?");
      expect(text).toContain(`la cotización ${sent.folio} de pintura de casa completa por dentro`);
      expect(text).toContain(`El total es ${mx2(sent.total)}`);
      expect(text).toContain(`anticipo de ${mx2(sent.deposit)}`);
      expect(text).toContain(`http://localhost:${PORT}/pagar/${sent.id}`);

      const popup = page.waitForEvent("popup");
      await wa.click();
      await popup;
      expect(externalHits.some((u) => u.startsWith(`https://wa.me/${waPhone(sent.client.phone)}?text=`))).toBe(true);
    });

    test("the accepted quote gets a deposit reminder", async ({ page }) => {
      await page.goto("/");
      const row = page.getByTestId("today").getByRole("listitem").filter({ hasText: accepted.folio });
      const wa = row.getByRole("link", { name: /^Pedir el anticipo/ });
      await expect(wa).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
      const url = new URL((await wa.getAttribute("href"))!);
      expect(url.pathname).toBe(`/${waPhone(accepted.client.phone)}`);
      const text = url.searchParams.get("text")!;
      expect(text).toContain("Hola Casa Ferretera del Sur, ¿cómo está?");
      expect(text).toContain("Gracias por aceptar");
      expect(text).toContain(`solo falta el anticipo de ${mx2(accepted.deposit)}`);
      expect(text).toContain(`http://localhost:${PORT}/pagar/${accepted.id}`);
    });

    test("Posponer 2 días moves the follow-up and the row leaves the list", async ({ page, request }) => {
      const q = await createQuote(request);
      await expireFollowUp(q.id, "sent");

      await page.goto("/");
      const section = page.getByTestId("today");
      const row = section.getByRole("listitem").filter({ hasText: q.folio });
      await expect(row).toBeVisible();
      await openRow(row);
      await row.getByRole("button", { name: /Posponer 2 días/ }).click();

      await expect(page.getByText(/Seguimiento de .* pospuesto/)).toBeVisible();
      await expect(section.getByText(q.folio)).toHaveCount(0);

      const after = await getQuote(request, q.id);
      const days = (new Date(after.followUpAt).getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(1.9);
      expect(days).toBeLessThanOrEqual(2);
      expect(after.status).toBe("sent");

      // It stays gone after reloading.
      await page.reload();
      await expect(page.getByTestId("today").getByText(q.folio)).toHaveCount(0);
    });

    test("a deposit is asked for or marked, never postponed, even with its reminder overdue", async ({ page }) => {
      await expireFollowUp(accepted.id, "accepted");
      await page.goto("/");
      const row = page.getByTestId("today").getByRole("listitem").filter({ hasText: accepted.folio });
      await openRow(row);
      await expect(row.getByRole("button", { name: /Ya recibí el anticipo/ })).toBeVisible();
      await expect(row.getByRole("link", { name: /^Pedir el anticipo/ })).toBeVisible();
      await expect(row.getByRole("button", { name: /Posponer/ })).toHaveCount(0);
    });

    test("a postponed quote comes back to Hoy as soon as the client accepts it", async ({ page, request }) => {
      const q = await createQuote(request);
      await expireFollowUp(q.id, "sent");
      await page.goto("/");
      const row = page.getByTestId("today").getByRole("listitem").filter({ hasText: q.folio });
      await openRow(row);
      await row.getByRole("button", { name: /Posponer 2 días/ }).click();
      await expect(row).toHaveCount(0);
      await expireFollowUp(q.id, "accepted");
      // Another postponed one refreshes the list without loading the page again.
      const other = page.getByTestId("today").getByRole("listitem").filter({ hasText: sent.folio });
      await openRow(other);
      await other.getByRole("button", { name: /Posponer 2 días/ }).click();
      await expect(row).toContainText("Falta el anticipo");
    });

    test("if the API rejects postponing, the row stays and the reason is explained", async ({ page, request, allowConsole }) => {
      allowConsole.push(/status of 500/);
      const q = await createQuote(request);
      await expireFollowUp(q.id, "sent");
      await page.route(`**/api/quotes/${q.id}`, (route) =>
        route.request().method() === "PATCH"
          ? route.fulfill({
              status: 500,
              contentType: "application/json",
              body: JSON.stringify({ error: "No pudimos guardar el cambio. Inténtalo otra vez." }),
            })
          : route.continue()
      );
      await page.goto("/");
      const row = page.getByTestId("today").getByRole("listitem").filter({ hasText: q.folio });
      await openRow(row);
      await row.getByRole("button", { name: /Posponer 2 días/ }).click();
      await expect(page.getByText("No se pudo posponer")).toBeVisible();
      await expect(page.getByText("No pudimos guardar el cambio. Inténtalo otra vez.")).toBeVisible();
      await expect(row).toBeVisible();
    });
  });
});
