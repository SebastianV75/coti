import type { Locator } from "@playwright/test";
import { STATUS_LABEL } from "../lib/types";
import { waPhone } from "../lib/whatsapp";
import { ID, SEED } from "./seed";
import { PORT, createQuote, expect, expectNoHorizontalOverflow, expectStatus, getQuote, together, listQuotes, mx2, test, expireFollowUp } from "./base";
import { addAcceptedExtra, age, resetData, seedManyQuotes } from "./data";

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

    // Small accounts have every quote in memory: searching and filtering never hit the server.
    let apiCalls = 0;
    page.on("request", (req) => {
      if (req.method() === "GET" && new URL(req.url()).pathname === "/api/quotes") apiCalls++;
    });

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
    expect(apiCalls).toBe(0);
    await expectNoHorizontalOverflow(page);
  });

  test("shows and finds a quote with an accepted extra by its total with extra", async ({ page, request }) => {
    const q = await createQuote(request);
    for (const status of ["sent", "accepted", "deposit_paid"]) {
      expect((await request.patch(`/api/quotes/${q.id}`, { data: { status } })).ok()).toBe(true);
    }
    const extraAmount = 8765;
    await addAcceptedExtra(q.id, `ex-${Date.now()}`, "Trabajo adicional", extraAmount);
    const totalWithExtra = q.total + extraAmount;

    await page.goto("/");
    const list = page.getByTestId("quotes");
    const row = list.locator(`li[data-id="${q.id}"]`);
    await expect(row).toContainText(mx2(totalWithExtra));

    // Found in the initial client-side list by total with extra.
    const search = list.getByRole("searchbox", { name: "Buscar cotización" });
    await search.fill(mx2(totalWithExtra));
    await expect(list.locator("li[data-id]")).toHaveCount(1);
    await expect(row).toBeVisible();

    // And found via GET /api/quotes?q= with extrasTotal preserved.
    const apiRes = await request.get(`/api/quotes?q=${encodeURIComponent(mx2(totalWithExtra))}&limit=50`);
    expect(apiRes.ok()).toBe(true);
    const apiBody = (await apiRes.json()) as { quotes: Array<{ id: string; extrasTotal: number }> };
    expect(apiBody.quotes.find((x) => x.id === q.id)).toMatchObject({ id: q.id, extrasTotal: extraAmount });
  });

  test("small accounts keep search and filter on both ways back with zero API requests and fresh status", { tag: "@mobile" }, async ({ page, request }) => {
    const q = await createQuote(request);
    for (const status of ["sent", "accepted"]) {
      expect((await request.patch(`/api/quotes/${q.id}`, { data: { status } })).ok()).toBe(true);
    }

    await page.goto("/");
    const list = page.getByTestId("quotes");
    const search = list.getByRole("searchbox", { name: "Buscar cotización" });
    const rows = list.locator("li[data-id]");

    let apiCalls = 0;
    page.on("request", (req) => {
      if (req.method() === "GET" && new URL(req.url()).pathname === "/api/quotes") apiCalls++;
    });

    // Filter by Aceptada and search by folio -> open quote -> return via link -> kept with 0 API calls.
    await list.getByRole("button", { name: /^Aceptada/ }).click();
    await search.fill(q.folio);
    await expect(rows).toHaveCount(1);

    await rows.first().locator("a").first().click();
    await expect(page).toHaveURL(new RegExp(`/cotizacion/${q.id}$`));

    await page.getByRole("link", { name: "Todas las cotizaciones" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(search).toHaveValue(q.folio);
    await expect(list.getByRole("button", { name: /^Aceptada/ })).toHaveAttribute("aria-pressed", "true");
    await expect(rows).toHaveCount(1);
    expect(apiCalls).toBe(0);

    // Open again, mark deposit paid inside the quote, return via phone Back: status is fresh and row leaves "Aceptada".
    await rows.first().locator("a").first().click();
    await expect(page).toHaveURL(new RegExp(`/cotizacion/${q.id}$`));
    await page.getByRole("button", { name: "Ya recibí el anticipo" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Sí, ya lo recibí" }).click();
    await expect(page.getByText("Anticipo confirmado", { exact: true }).first()).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(search).toHaveValue(q.folio);
    await expect(list.getByRole("button", { name: /^Aceptada/ })).toHaveAttribute("aria-pressed", "true");
    await expect(rows).toHaveCount(0);
    await list.getByRole("button", { name: /^Todas/ }).click();
    await expect(list.locator(`li[data-id="${q.id}"]`)).toHaveAttribute("data-status", "deposit_paid");
    expect(apiCalls).toBe(0);

    // Direct entry to a quote and clicking back goes to a clean dashboard.
    await page.goto(`/cotizacion/${q.id}`);
    await page.getByRole("link", { name: "Todas las cotizaciones" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(search).toHaveValue("");
    await expect(list.getByRole("button", { name: /^Todas/ })).toHaveAttribute("aria-pressed", "true");

    // Clicking "Inicio" in the bar or going via "Nueva cotización" returns to a clean dashboard at the top.
    await search.fill(q.folio);
    await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: /Cotizaciones/i }).click();
    await expect(search).toHaveValue("");
    await expect(list.getByRole("button", { name: /^Todas/ })).toHaveAttribute("aria-pressed", "true");

    await search.fill(q.folio);
    await page.getByRole("link", { name: "Nueva cotización" }).first().click();
    await expect(page).toHaveURL(/\/nueva$/);
    await page.getByRole("link", { name: "Coti, inicio" }).or(page.getByRole("link", { name: "Todas las cotizaciones" })).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(search).toHaveValue("");
    await expect(list.getByRole("button", { name: /^Todas/ })).toHaveAttribute("aria-pressed", "true");
    expect(apiCalls).toBe(0);
  });

  test("shows the Vencida chip only when overdue sent quotes exist, separates them from Enviada, and keeps it on return", { tag: "@mobile" }, async ({ page, request }) => {
    await page.goto("/");
    const list = page.getByTestId("quotes");
    await expect(list.getByRole("button", { name: /^Vencida/ })).toHaveCount(0);

    const overdueQuote = await createQuote(request);
    expect((await request.patch(`/api/quotes/${overdueQuote.id}`, { data: { status: "sent" } })).ok()).toBe(true);
    await age(overdueQuote.id, 40);

    await page.goto("/");
    const chips = list.getByRole("group", { name: "Filtrar por estado" }).getByRole("button");
    const chipTexts = await chips.allInnerTexts();
    const sentIdx = chipTexts.findIndex((t) => /^Enviada\b/.test(t));
    const overdueIdx = chipTexts.findIndex((t) => /^Vencida\b/.test(t));
    expect(sentIdx).toBeGreaterThan(0);
    expect(overdueIdx).toBe(sentIdx + 1);

    const chipCount = (text: string) => Number(text.match(/(\d+)\s*$/)?.[1] ?? 0);
    const totalChip = chipCount(chipTexts[0]);
    const partsSum = chipTexts.slice(1).reduce((sum, text) => sum + chipCount(text), 0);
    expect(partsSum).toBe(totalChip);

    // Enviada lists only valid sent quotes, never the overdue one.
    await list.getByRole("button", { name: /^Enviada/ }).click();
    await expect(list.locator(`li[data-id="${overdueQuote.id}"]`)).toHaveCount(0);
    await expect(list.locator(`li[data-id="${ID.enviada}"]`)).toBeVisible();

    // Vencida lists only overdue sent quotes, and every row carries the Vencida badge.
    await list.getByRole("button", { name: /^Vencida/ }).click();
    const rows = list.locator("li[data-id]");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveAttribute("data-id", overdueQuote.id);
    await expect(rows.first()).toContainText("Vencida");

    // Open and return via in-app back link: Vencida stays active.
    await rows.first().locator("a").first().click();
    await expect(page).toHaveURL(new RegExp(`/cotizacion/${overdueQuote.id}$`));
    await page.getByRole("link", { name: "Todas las cotizaciones" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(list.getByRole("button", { name: /^Vencida/ })).toHaveAttribute("aria-pressed", "true");
    await expect(rows).toHaveCount(1);

    // Renew validity inside the quote and return via phone Back: Vencida stays active at 0, then disappears on Ver todas.
    await rows.first().locator("a").first().click();
    await expect(page).toHaveURL(new RegExp(`/cotizacion/${overdueQuote.id}$`));
    await page.getByRole("button", { name: "Renovar vigencia" }).click();
    await expect(page.getByText("Mandar seguimiento")).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(list.getByRole("button", { name: /^Vencida/ })).toHaveAttribute("aria-pressed", "true");
    await expect(rows).toHaveCount(0);
    await expect(list.getByText("No quedan cotizaciones en «Vencida».")).toBeVisible();
    await list.getByRole("button", { name: "Ver todas" }).click();
    await expect(list.getByRole("button", { name: /^Vencida/ })).toHaveCount(0);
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

  test.describe("Many quotes", () => {
    let stats: Awaited<ReturnType<typeof seedManyQuotes>>;

    // Runs after the auto `freshData` fixture (e2e/base.ts), which resets to the 5-quote seed before each test.
    test.beforeEach(async () => {
      stats = await seedManyQuotes(160);
    });

    test("searches past the first 50 and restores real chip counts when clearing the search", { tag: "@mobile" }, async ({ page }) => {
      await page.goto("/");
      const list = page.getByTestId("quotes");
      const rows = list.locator("li[data-id]");
      const search = list.getByRole("searchbox", { name: "Buscar cotización" });

      await expect(rows).toHaveCount(50);
      await expect(list.getByRole("button", { name: /^Todas/ })).toContainText(String(stats.total));
      await expect(list.getByRole("button", { name: /^Falta el saldo/ })).toContainText(String(stats.finishedCount));

      await search.fill(stats.oldFolio);
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText("Cliente Lote 50");
      await expect(list.getByRole("button", { name: /^Todas/ })).toContainText("1");
      await expect(list.getByRole("button", { name: /^Falta el saldo/ })).toContainText("0");

      await search.fill("");
      await expect(rows).toHaveCount(50);
      await expect(list.getByRole("button", { name: /^Todas/ })).toContainText(String(stats.total));
      await expect(list.getByRole("button", { name: /^Falta el saldo/ })).toContainText(String(stats.finishedCount));
    });

    test("discards a slow Ver más response when the contractor switches to another filter", { tag: "@mobile" }, async ({ page }) => {
      let releaseSlow!: () => void;
      const slowGate = new Promise<void>((r) => {
        releaseSlow = r;
      });
      let slowHit = false;
      await page.route("**/api/quotes?*", async (route) => {
        const url = new URL(route.request().url());
        if (url.searchParams.get("offset") === "100" && !url.searchParams.get("status")) {
          slowHit = true;
          const res = await route.fetch();
          await slowGate;
          await route.fulfill({ response: res }).catch(() => {});
          return;
        }
        await route.continue();
      });

      await page.goto("/?todas=1");
      const list = page.getByTestId("quotes");
      const rows = list.locator("li[data-id]");
      await expect(rows).toHaveCount(100);

      await list.getByRole("button", { name: /^Ver \d+ más$/ }).click();
      await expect.poll(() => slowHit).toBe(true);
      await list.getByRole("button", { name: /^Falta el saldo/ }).click();

      await expect(rows).toHaveCount(stats.finishedCount);
      await expect(list.locator('[data-filter="finished"]')).not.toHaveAttribute("aria-busy", "true");

      releaseSlow();
      await page.waitForTimeout(300);
      await expect(rows).toHaveCount(stats.finishedCount);
      await expect(list.locator('[data-filter="finished"]')).not.toHaveAttribute("aria-busy", "true");
    });

    test("without signal, filters and searches the already-loaded rows and lets the contractor retry", { tag: "@mobile" }, async ({ page, allowConsole }) => {
      allowConsole.push(/ERR_FAILED|Failed to fetch/);
      await page.goto("/");
      const list = page.getByTestId("quotes");
      const rows = list.locator("li[data-id]");
      await expect(rows).toHaveCount(50);

      await page.route("**/api/quotes?*", (route) => route.abort("failed"));

      await list.getByRole("button", { name: /^Falta el saldo/ }).click();
      await expect(rows).toHaveCount(stats.finishedInFirst50);
      await expect(list.getByText(/ya cargadas; puede haber más/)).toBeVisible();
      await expect(list.getByRole("button", { name: "Reintentar" })).toBeVisible();

      await list.getByRole("button", { name: /^Todas/ }).click();
      await list.getByRole("searchbox", { name: "Buscar cotización" }).fill(`Cliente Lote ${stats.total}`);
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText(`Cliente Lote ${stats.total}`);
      await expect(list.getByText("Solo se muestra 1 coincidencia entre las 50 cotizaciones ya cargadas; puede haber más.")).toBeVisible();

      await page.unroute("**/api/quotes?*");
      await list.getByRole("button", { name: "Reintentar" }).click();
      await expect(rows).toHaveCount(1);
      await expect(list.getByText(/puede haber más/)).toHaveCount(0);
    });

    test("keeps expanded rows in Hoy after postponing one of the loaded items", { tag: "@mobile" }, async ({ page }) => {
      await page.goto("/");
      const today = page.getByTestId("today");
      const rows = today.getByRole("listitem");
      await expect(rows).toHaveCount(5);

      await today.getByRole("button", { name: /^Ver más pendientes/ }).click();
      await expect(rows).toHaveCount(Math.min(stats.pendingToday, 25));

      // Open a row that was loaded on demand (past the initial 5) and postpone it.
      const loadedRow = rows.nth(6);
      const loadedText = await loadedRow.innerText();
      const folio = /COT-\d{4}-\d{4}/.exec(loadedText)?.[0];
      await openRow(loadedRow);
      await loadedRow.getByRole("button", { name: /Posponer 2 días/ }).click();

      await expect(page.getByText(/Seguimiento de .* pospuesto/)).toBeVisible();
      // Wait for router.refresh() and reload: must stay expanded, not collapse back to 5.
      await page.waitForTimeout(500);
      await expect(rows).toHaveCount(Math.min(stats.pendingToday - 1, 25));
      await expect(today.locator("[data-slot=card-action]")).toContainText(`${stats.pendingToday - 1} pendientes`);
      if (folio) await expect(today.getByText(folio)).toHaveCount(0);
    });

    test("keeps expanded rows in Ver todas after marking a payment on desktop", async ({ page, isMobile }) => {
      test.skip(isMobile, "desktop list has the mark-paid shortcut");
      await page.goto("/?todas=1");
      const list = page.getByTestId("quotes");
      const rows = list.locator("li[data-id]");
      await expect(rows).toHaveCount(100);

      await list.getByRole("button", { name: /^Ver \d+ más$/ }).click();
      const expectedExpanded = Math.min(stats.total, 150);
      await expect(rows).toHaveCount(expectedExpanded);

      // Mark the accepted quote past row 100 (loaded via "Ver más") as deposit paid.
      const acceptedRow = list.locator('li[data-status="accepted"]').last();
      const acceptedId = await acceptedRow.getAttribute("data-id");
      await acceptedRow.getByRole("button", { name: /^Ya recibí el anticipo de / }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Sí, ya lo recibí" }).click();

      await expect(page.getByText("Anticipo confirmado", { exact: true }).first()).toBeVisible();
      await expect(list.locator(`li[data-id="${acceptedId}"]`)).toContainText("Anticipo confirmado");
      // Must keep all expanded rows after router.refresh(), not collapse back to 100.
      await page.waitForTimeout(400);
      await expect(rows).toHaveCount(expectedExpanded);
    });

    test("Ver más in Inicio recovers if the page refreshes while it is loading", { tag: "@mobile" }, async ({ page }) => {
      let releaseFirst!: () => void;
      const firstGate = new Promise<void>((r) => {
        releaseFirst = r;
      });
      let slowHits = 0;
      await page.route("**/api/quotes?*", async (route) => {
        const url = new URL(route.request().url());
        if (url.searchParams.get("offset") === "100" && !url.searchParams.get("status") && slowHits === 0) {
          slowHits++;
          const res = await route.fetch();
          await firstGate;
          await route.fulfill({ response: res }).catch(() => {});
          return;
        }
        await route.continue();
      });

      await page.goto("/?todas=1");
      const list = page.getByTestId("quotes");
      const rows = list.locator("li[data-id]");
      await expect(rows).toHaveCount(100);

      await list.getByRole("button", { name: /^Ver 50 más$/ }).click();
      await expect.poll(() => slowHits).toBe(1);

      // Returning from WhatsApp triggers router.refresh() while the first Ver más call is still in flight.
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await page.waitForTimeout(300);
      releaseFirst();

      await expect(rows).toHaveCount(150);
      const moreBtn = list.getByRole("button", { name: /^Ver 10 más$/ });
      await expect(moreBtn).toBeEnabled();
      await expect(moreBtn).not.toHaveAttribute("aria-busy", "true");
    });

    test("Ver más pendientes in Hoy recovers if the page refreshes while it is loading", { tag: "@mobile" }, async ({ page }) => {
      let releaseFirst!: () => void;
      const firstGate = new Promise<void>((r) => {
        releaseFirst = r;
      });
      let slowHits = 0;
      await page.route("**/api/quotes?*", async (route) => {
        const url = new URL(route.request().url());
        if (url.searchParams.get("view") === "today" && slowHits === 0) {
          slowHits++;
          const res = await route.fetch();
          await firstGate;
          await route.fulfill({ response: res }).catch(() => {});
          return;
        }
        await route.continue();
      });

      await page.goto("/");
      const today = page.getByTestId("today");
      const rows = today.getByRole("listitem");
      await expect(rows).toHaveCount(5);

      await today.getByRole("button", { name: /^Ver más pendientes/ }).click();
      await expect.poll(() => slowHits).toBe(1);

      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await page.waitForTimeout(300);
      releaseFirst();

      await expect(rows).toHaveCount(25);
      const moreBtn = today.getByRole("button", { name: /^Ver más pendientes/ });
      await expect(moreBtn).toBeEnabled();
      await expect(moreBtn).not.toHaveAttribute("aria-busy", "true");
      await expect(moreBtn).not.toContainText("Guardando");
    });

    test("extra rows stay fresh when a payment is marked under a filter and returning to Todas", async ({ page, isMobile }) => {
      test.skip(isMobile, "desktop list has the mark-paid shortcut");
      await page.goto("/?todas=1");
      const list = page.getByTestId("quotes");
      const rows = list.locator("li[data-id]");
      await expect(rows).toHaveCount(100);

      await list.getByRole("button", { name: /^Ver 50 más$/ }).click();
      await expect(rows).toHaveCount(150);

      // Remember the accepted quote past row 100 (loaded via Ver 50 más).
      const targetId = await list.locator('li[data-status="accepted"]').last().getAttribute("data-id");
      expect(targetId).toBeTruthy();

      await list.getByRole("button", { name: /^Aceptada/ }).click();
      const filteredRow = list.locator(`li[data-id="${targetId}"]`);
      await expect(filteredRow).toBeVisible();
      await filteredRow.getByRole("button", { name: /^Ya recibí el anticipo de / }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Sí, ya lo recibí" }).click();
      await expect(page.getByText("Anticipo confirmado", { exact: true }).first()).toBeVisible();

      // Return to Todas: the extra row past #100 must show deposit_paid with no mark-paid button.
      await list.getByRole("button", { name: /^Todas/ }).click();
      const backRow = list.locator(`li[data-id="${targetId}"]`);
      await expect(backRow).toHaveAttribute("data-status", "deposit_paid");
      await expect(backRow.getByRole("button", { name: /Ya recibí el anticipo/ })).toHaveCount(0);
    });

    test("no row is lost when a new quote arrives and refreshes while searching", { tag: "@mobile" }, async ({ page, request }) => {
      await page.goto("/?todas=1");
      const list = page.getByTestId("quotes");
      const rows = list.locator("li[data-id]");
      await expect(rows).toHaveCount(100);

      // The 100th row (boundary between initialQuotes and extra rows) shifts to #101 when a new quote is added.
      const boundaryId = await rows.nth(99).getAttribute("data-id");
      expect(boundaryId).toBeTruthy();

      await list.getByRole("button", { name: /^Ver 50 más$/ }).click();
      await expect(rows).toHaveCount(150);

      const search = list.getByRole("searchbox", { name: "Buscar cotización" });
      await search.fill(stats.oldFolio);
      await expect(rows).toHaveCount(1);

      // A new quote arrives from elsewhere and visibilitychange refreshes the page while searching.
      await createQuote(request);
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await expect(list.getByText(`${stats.total + 1} en total`)).toBeVisible();

      // Clear search: boundary row (now #101) must still be present, and loading the rest reaches 161 of 161.
      await search.fill("");
      await expect(rows).toHaveCount(150);
      await expect(list.locator(`li[data-id="${boundaryId}"]`)).toHaveCount(1);

      await list.getByRole("button", { name: /^Ver 11 más$/ }).click();
      await expect(rows).toHaveCount(stats.total + 1);
    });

    test("keeps already-loaded filtered rows when Ver más fails offline inside a filter", { tag: "@mobile" }, async ({ page, allowConsole }) => {
      allowConsole.push(/ERR_FAILED|Failed to fetch/);
      // Seed 50 newest drafts + 80 sent quotes (so filtered "Enviada" has > 50 rows and offers "Ver 30 más").
      await page.goto("/");
      const list = page.getByTestId("quotes");
      const rows = list.locator("li[data-id]");
      await expect(rows).toHaveCount(50);

      // "Pagada" has > 50 rows in the 160-quote seed; load the first 50 of Pagada while online.
      await list.getByRole("button", { name: /^Pagada/ }).click();
      await expect(rows).toHaveCount(50);
      const moreBtn = list.getByRole("button", { name: /^Ver \d+ más$/ });
      await expect(moreBtn).toBeVisible();

      // Lose signal and tap "Ver más": the 50 already-loaded Pagada rows must stay visible and no local-fallback notice appears.
      await page.route("**/api/quotes?*", (route) => route.abort("failed"));
      await moreBtn.click();
      await expect(page.getByText("No se pudieron cargar más cotizaciones")).toBeVisible();
      await expect(rows).toHaveCount(50);
      await expect(list.getByText(/No hay coincidencias/)).toHaveCount(0);
      await expect(moreBtn).toBeEnabled();

      // Signal returns: tapping "Ver más" again loads the remaining Pagada rows.
      await page.unroute("**/api/quotes?*");
      await moreBtn.click();
      await expect.poll(() => rows.count()).toBeGreaterThan(50);
    });

    test("Ver más stays alive when a new quote is created from another device before loading the end", { tag: "@mobile" }, async ({ page, request }) => {
      // Seed 120 quotes so /?todas=1 starts at 100 and Ver 20 más reaches the end.
      await seedManyQuotes(120);
      await page.goto("/?todas=1");
      const list = page.getByTestId("quotes");
      const rows = list.locator("li[data-id]");
      await expect(rows).toHaveCount(100);

      // Simulate another device creating a 121st quote, and the first Ver más returning a 20-row chunk (119 unique + hasMore=true, total=121).
      await createQuote(request);
      let clippedFirst = false;
      await page.route("**/api/quotes?*", async (route) => {
        const url = new URL(route.request().url());
        if (!clippedFirst && url.searchParams.get("offset") === "100") {
          clippedFirst = true;
          url.searchParams.set("limit", "20");
          await route.continue({ url: url.toString() });
          return;
        }
        await route.continue();
      });

      await list.getByRole("button", { name: /^Ver 20 más$/ }).click();
      await expect(rows).toHaveCount(119);
      const tailBtn = list.getByRole("button", { name: /^Ver 2 más$/ });
      await expect(tailBtn).toBeVisible();

      // Tapping "Ver 2 más" MUST fire a request and load the remaining quote (not stay dead at 119).
      await tailBtn.click();
      await expect(rows).toHaveCount(120);
      await expect(tailBtn).toHaveCount(0);
    });

    test("keeps search, filter, Ver más and scroll on both ways back, with fresh status after deposit", { tag: "@mobile" }, async ({ page }) => {
      // 1. Search + filter on / -> both ways back keep filter, search, and fresh status after deposit.
      await page.goto("/");
      const list = page.getByTestId("quotes");
      const search = list.getByRole("searchbox", { name: "Buscar cotización" });
      const rows = list.locator("li[data-id]");

      await search.fill("Cliente Lote");
      await list.getByRole("button", { name: /^Aceptada/ }).click();
      await expect(list.locator('[data-filter="accepted"]')).not.toHaveAttribute("aria-busy", "true");
      const acceptedCount = await rows.count();
      expect(acceptedCount).toBe(2);

      // Return via in-app back link ("‹ Cotizaciones" / "Todas las cotizaciones") after marking deposit paid.
      const firstId = await rows.first().getAttribute("data-id");
      expect(firstId).toBeTruthy();
      await rows.first().locator("a").first().click();
      await expect(page).toHaveURL(`/cotizacion/${firstId}`);
      await page.getByRole("button", { name: "Ya recibí el anticipo" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Sí, ya lo recibí" }).click();
      await expect(page.getByText("Anticipo confirmado", { exact: true }).first()).toBeVisible();

      await page.getByRole("link", { name: "Todas las cotizaciones" }).click();
      await expect(page).toHaveURL(/\/$/);
      await expect(search).toHaveValue("Cliente Lote");
      await expect(list.getByRole("button", { name: /^Aceptada/ })).toHaveAttribute("aria-pressed", "true");
      await expect(list.locator('[data-filter="accepted"]')).not.toHaveAttribute("aria-busy", "true");
      await expect(list.locator(`li[data-id="${firstId}"]`)).toHaveCount(0);
      await expect(rows).toHaveCount(1);

      // Clear search, mark the last accepted quote paid and return via phone Back: filter stays selected at 0.
      await search.fill("");
      await expect(list.locator('[data-filter="accepted"]')).not.toHaveAttribute("aria-busy", "true");
      const secondId = await rows.first().getAttribute("data-id");
      expect(secondId).toBeTruthy();
      await rows.first().locator("a").first().click();
      await expect(page).toHaveURL(`/cotizacion/${secondId}`);
      await page.getByRole("button", { name: "Ya recibí el anticipo" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Sí, ya lo recibí" }).click();
      await expect(page.getByText("Anticipo confirmado", { exact: true }).first()).toBeVisible();

      await page.goBack();
      await expect(page).toHaveURL(/\/$/);
      await expect(list.getByRole("button", { name: /^Aceptada/ })).toHaveAttribute("aria-pressed", "true");
      await expect(list.locator('[data-filter="accepted"]')).not.toHaveAttribute("aria-busy", "true");
      await expect(rows).toHaveCount(0);
      await expect(list.getByText("No quedan cotizaciones en «Aceptada».")).toBeVisible();

      // 2. Ver todas + Ver 50 más -> open quote deep in list -> return via link and via phone Back.
      await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: /Cotizaciones/i }).click();
      await expect(list.getByRole("button", { name: /^Todas/ })).toHaveAttribute("aria-pressed", "true");
      await list.getByRole("link", { name: "Ver todas" }).click();
      await expect(page).toHaveURL(/\/\?todas=1$/);
      await expect(rows).toHaveCount(100);
      await list.getByRole("button", { name: /^Ver 50 más$/ }).click();
      await expect(rows).toHaveCount(150);

      const deepRow = rows.nth(135);
      await deepRow.scrollIntoViewIfNeeded();
      const deepScroll = await page.evaluate(() => window.scrollY);
      expect(deepScroll).toBeGreaterThan(3000);

      await deepRow.locator("a").first().click();
      await expect(page).toHaveURL(/\/cotizacion\//);
      await page.getByRole("link", { name: "Todas las cotizaciones" }).click();
      await expect(page).toHaveURL(/\/\?todas=1$/);
      await expect(rows).toHaveCount(150);
      await expect.poll(() => page.evaluate((y) => Math.abs(window.scrollY - y), deepScroll)).toBeLessThan(150);

      await rows.nth(135).locator("a").first().click();
      await expect(page).toHaveURL(/\/cotizacion\//);
      await page.goBack();
      await expect(page).toHaveURL(/\/\?todas=1$/);
      await expect(rows).toHaveCount(150);
      await expect.poll(() => page.evaluate((y) => Math.abs(window.scrollY - y), deepScroll)).toBeLessThan(150);
    });

    test("keeps search and filter with local fallback when returning offline", { tag: "@mobile" }, async ({ page, allowConsole }) => {
      allowConsole.push(/ERR_FAILED|Failed to fetch/);
      await page.goto("/");
      const list = page.getByTestId("quotes");
      const search = list.getByRole("searchbox", { name: "Buscar cotización" });
      const rows = list.locator("li[data-id]");

      await search.fill("Cliente Lote");
      await list.getByRole("button", { name: /^Falta el saldo/ }).click();
      await expect(list.locator('[data-filter="finished"]')).not.toHaveAttribute("aria-busy", "true");
      await expect(rows.first()).toBeVisible();

      await rows.first().locator("a").first().click();
      await expect(page).toHaveURL(/\/cotizacion\//);

      await page.route("**/api/quotes?*", (route) => route.abort("failed"));
      await page.goBack();
      await expect(page).toHaveURL(/\/$/);
      await expect(search).toHaveValue("Cliente Lote");
      await expect(list.getByRole("button", { name: /^Falta el saldo/ })).toHaveAttribute("aria-pressed", "true");
      await expect(list.getByRole("button", { name: "Reintentar" })).toBeVisible();

      await page.unroute("**/api/quotes?*");
      await list.getByRole("button", { name: "Reintentar" }).click();
      await expect(list.getByText(/puede haber más/)).toHaveCount(0);
      await expect(rows.first()).toBeVisible();
    });
  });
});
