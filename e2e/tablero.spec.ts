import { STATUS_LABEL } from "../lib/types";
import { waPhone } from "../lib/whatsapp";
import { SEED } from "./seed";
import { PORT, createQuote, expect, expectNoHorizontalOverflow, getQuote, together, listQuotes, mx2, test, expireFollowUp } from "./base";
import { resetData } from "./datos";

const sent = SEED.find((q) => q.id === "e2e-enviada")!;
const accepted = SEED.find((q) => q.id === "e2e-aceptada")!;

test.describe("Tablero (/)", () => {
  // El tablero lista las 50 más recientes: con todo lo que crearon las pruebas anteriores
  // (de los dos proyectos), las del seed quedarían fuera. Se vuelve a los datos conocidos.
  test.beforeAll(async () => {
    await resetData();
  });

  test("carga con cotizaciones y estados", async ({ page }) => {
    await page.goto("/");

    await expect(page).toHaveTitle(/Coti/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tablero de cotizaciones");
    await expect(page.getByRole("heading", { name: "Cotizaciones", level: 2 })).toBeVisible();

    for (const q of SEED) {
      // Hay más cotizaciones con el mismo cliente (las de otras pruebas): se ubica por su destino.
      const row = page.getByTestId("cotizaciones").locator(`a[href="/cotizacion/${q.id}"]`);
      await expect(row, `fila de ${q.client.name}`).toBeVisible();
      await expect(row).toHaveAccessibleName(new RegExp(q.client.name));
      await expect(row).toContainText(STATUS_LABEL[q.status]);
    }

    await expectNoHorizontalOverflow(page);
  });

  test("las métricas coinciden con los datos", async ({ page, request }) => {
    const quotes = await listQuotes(request);
    const validValue = quotes.filter((q) => q.status !== "lost" && !q.overdue);
    const quoted = validValue.reduce((s, q) => s + q.total, 0);
    const collected = quotes.filter((q) => q.status === "deposit_paid").reduce((s, q) => s + q.deposit, 0);
    const toCollect = quotes.filter((q) => q.status === "accepted").reduce((s, q) => s + q.deposit, 0);
    const closedOnes = quotes.filter((q) => ["accepted", "deposit_paid", "lost"].includes(q.status));
    const won = quotes.filter((q) => ["accepted", "deposit_paid"].includes(q.status));
    const closing = closedOnes.length ? Math.round((won.length / closedOnes.length) * 100) : 0;

    await page.goto("/");
    const summary = page.getByRole("region", { name: "Resumen" });
    await expect(summary).toContainText(together("Anticipos por cobrar", mx2(toCollect)));
    await expect(summary).toContainText(together("Anticipos cobrados", mx2(collected)));
    await expect(summary).toContainText(together("Total cotizado", mx2(quoted)));
    await expect(summary).toContainText(`${validValue.length} cotizaciones vigentes`);
    await expect(summary).toContainText(together("Trabajos ganados", `${closing}%`));
    await expect(summary).toContainText(`${won.length} de ${closedOnes.length} que ya decidieron`);
    await expect(page.getByText(`${quotes.length} en total`)).toBeVisible();
  });

  test("abrir una cotización desde el tablero", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("cotizaciones").getByRole("link", { name: /Roberto Salas/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\/e2e-enviada$/);
    await expect(page.getByRole("heading", { level: 1, name: /Roberto Salas/ })).toBeVisible();
  });

  test("navegación principal y botón de nueva cotización", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Principal" });
    await expect(nav.getByRole("link", { name: "Cotizaciones" })).toHaveAttribute("aria-current", "page");

    await nav.getByRole("link", { name: "Mis precios" }).click();
    await expect(page).toHaveURL(/\/precios$/);

    await page.getByRole("link", { name: "Nueva cotización" }).first().click();
    await expect(page).toHaveURL(/\/nueva$/);
    await expect(page.getByRole("heading", { level: 1, name: "Cuéntale el trabajo a Coti." })).toBeVisible();

    // En celular, /nueva cambia el logo por "volver".
    await page.getByRole("link", { name: "Coti, inicio" }).or(page.getByRole("link", { name: "Todas las cotizaciones" })).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("el buscador encuentra por cliente, folio o trabajo y explica cuando no hay nada", async ({ page, request }) => {
    // Con cinco no hace falta buscar; con seis ya no caben en una pantalla del celular.
    await page.goto("/");
    if ((await listQuotes(request)).length <= 5) {
      await expect(page.getByRole("searchbox", { name: "Buscar cotización" })).toHaveCount(0);
      await createQuote(request);
      await page.reload();
    }
    const list = page.getByTestId("cotizaciones");
    const search = list.getByRole("searchbox", { name: "Buscar cotización" });
    const rows = list.getByRole("listitem").filter({ visible: true });

    // Sin acentos y en cualquier orden.
    await search.fill("pintura roberto");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(sent.client.name);
    await expect(list.getByRole("button", { name: /^Todas/ })).toContainText("1");

    await search.fill(accepted.folio);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(accepted.client.name);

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

  test.describe("Seguimiento de hoy", () => {
    test("lista las enviadas y aceptadas con el seguimiento vencido, con cuánto hace que se enviaron", async ({ page }) => {
      await page.goto("/");
      const section = page.getByTestId("seguimiento-hoy");
      await expect(section.getByRole("heading", { name: "Seguimiento de hoy", level: 2 })).toBeVisible();

      const sentRow = section.getByRole("listitem").filter({ hasText: sent.folio });
      await expect(sentRow).toContainText("Roberto Salas");
      await expect(sentRow).toContainText("Enviada hace 4 días");
      await expect(sentRow).toContainText(mx2(sent.total));

      const acceptedRow = section.getByRole("listitem").filter({ hasText: accepted.folio });
      await expect(acceptedRow).toContainText("Casa Ferretera del Sur");
      await expect(acceptedRow).toContainText("Aceptada, falta el anticipo");

      // Pagada y perdida no esperan nada del cliente.
      for (const id of ["e2e-pagada", "e2e-perdida"]) {
        const q = SEED.find((x) => x.id === id)!;
        await expect(section.getByText(q.folio)).toHaveCount(0);
      }
      await expectNoHorizontalOverflow(page);
    });

    test("un borrador olvidado aparece para terminarlo y mandarlo; uno recién hecho no", async ({ page, request }) => {
      const draft = SEED.find((x) => x.id === "e2e-borrador")!;
      const recent = await createQuote(request);
      await page.goto("/");
      const section = page.getByTestId("seguimiento-hoy");
      const row = section.getByRole("listitem").filter({ hasText: draft.folio });
      await expect(row).toContainText("Mario Pérez");
      await expect(row).toContainText("La hiciste ayer y no la mandaste");
      // No hay recordatorio que mandar ni nada que posponer: se termina en la cotización.
      await expect(row.getByRole("link", { name: /Mandar recordatorio/ })).toHaveCount(0);
      await expect(row.getByRole("button", { name: /Posponer/ })).toHaveCount(0);
      await expect(section.getByText(recent.folio)).toHaveCount(0);

      await row.getByRole("link", { name: "Terminar y mandar la cotización de Mario Pérez" }).click();
      await expect(page).toHaveURL(new RegExp(`/cotizacion/${draft.id}$`));
      await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toBeVisible();
    });

    test("una cotización recién enviada todavía no aparece", async ({ page, request }) => {
      const q = await createQuote(request);
      const res = await request.patch(`/api/quotes/${q.id}`, { data: { status: "sent" } });
      expect(res.ok()).toBe(true);
      const sentToday = await getQuote(request, q.id);
      // Seguimiento a los 3 días de enviada.
      expect(new Date(sentToday.followUpAt).getTime() - new Date(sentToday.sentAt!).getTime()).toBe(3 * 86_400_000);

      await page.goto("/");
      await expect(page.getByTestId("seguimiento-hoy")).toBeVisible();
      await expect(page.getByTestId("seguimiento-hoy").getByText(q.folio)).toHaveCount(0);
    });

    test("Mandar recordatorio abre WhatsApp con el teléfono y el mensaje de la cotización enviada", async ({
      page,
      externalHits,
    }) => {
      await page.goto("/");
      const row = page.getByTestId("seguimiento-hoy").getByRole("listitem").filter({ hasText: sent.folio });
      const wa = row.getByRole("link", { name: "Mandar recordatorio a Roberto Salas" });
      // El origen se completa al montar: se espera al link ya con el host de la prueba.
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

    test("la cotización aceptada recibe un recordatorio del anticipo", async ({ page }) => {
      await page.goto("/");
      const row = page.getByTestId("seguimiento-hoy").getByRole("listitem").filter({ hasText: accepted.folio });
      const wa = row.getByRole("link", { name: /Mandar recordatorio/ });
      await expect(wa).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
      const url = new URL((await wa.getAttribute("href"))!);
      expect(url.pathname).toBe(`/${waPhone(accepted.client.phone)}`);
      const text = url.searchParams.get("text")!;
      expect(text).toContain("Hola Casa Ferretera del Sur, ¿cómo está?");
      expect(text).toContain("Gracias por aceptar");
      expect(text).toContain(`solo falta el anticipo de ${mx2(accepted.deposit)}`);
      expect(text).toContain(`http://localhost:${PORT}/pagar/${accepted.id}`);
    });

    test("Posponer 2 días mueve el seguimiento y la fila sale de la lista", async ({ page, request }) => {
      const q = await createQuote(request);
      await expireFollowUp(q.id, "sent");

      await page.goto("/");
      const section = page.getByTestId("seguimiento-hoy");
      const row = section.getByRole("listitem").filter({ hasText: q.folio });
      await expect(row).toBeVisible();
      await row.getByRole("button", { name: /Posponer 2 días/ }).click();

      await expect(page.getByText(/Seguimiento de .* pospuesto/)).toBeVisible();
      await expect(section.getByText(q.folio)).toHaveCount(0);

      const after = await getQuote(request, q.id);
      const days = (new Date(after.followUpAt).getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(1.9);
      expect(days).toBeLessThanOrEqual(2);
      expect(after.status).toBe("sent");

      // Sigue fuera al recargar.
      await page.reload();
      await expect(page.getByTestId("seguimiento-hoy").getByText(q.folio)).toHaveCount(0);
    });

    test("si la API rechaza posponer, la fila se queda y se explica el motivo", async ({ page, request, allowConsole }) => {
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
      const row = page.getByTestId("seguimiento-hoy").getByRole("listitem").filter({ hasText: q.folio });
      await row.getByRole("button", { name: /Posponer 2 días/ }).click();
      await expect(page.getByText("No se pudo posponer")).toBeVisible();
      await expect(page.getByText("No pudimos guardar el cambio. Inténtalo otra vez.")).toBeVisible();
      await expect(row).toBeVisible();
    });
  });
});
