import { STATUS_LABEL } from "../lib/types";
import { waPhone } from "../lib/whatsapp";
import { SEED } from "./seed";
import { PORT, createQuote, expect, expectNoHorizontalOverflow, getQuote, juntos, listQuotes, mx2, test, vencerSeguimiento } from "./base";
import { resetData } from "./datos";

const enviada = SEED.find((q) => q.id === "e2e-enviada")!;
const aceptada = SEED.find((q) => q.id === "e2e-aceptada")!;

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
      await expect(row, `fila de ${q.cliente.nombre}`).toBeVisible();
      await expect(row).toHaveAccessibleName(new RegExp(q.cliente.nombre));
      await expect(row).toContainText(STATUS_LABEL[q.status]);
    }

    await expectNoHorizontalOverflow(page);
  });

  test("las métricas coinciden con los datos", async ({ page, request }) => {
    const quotes = await listQuotes(request);
    const valido = quotes.filter((q) => q.status !== "perdida" && !q.vencida);
    const cotizado = valido.reduce((s, q) => s + q.total, 0);
    const cobrado = quotes.filter((q) => q.status === "anticipo_pagado").reduce((s, q) => s + q.anticipo, 0);
    const porCobrar = quotes.filter((q) => q.status === "aceptada").reduce((s, q) => s + q.anticipo, 0);
    const cerradas = quotes.filter((q) => ["aceptada", "anticipo_pagado", "perdida"].includes(q.status));
    const ganadas = quotes.filter((q) => ["aceptada", "anticipo_pagado"].includes(q.status));
    const cierre = cerradas.length ? Math.round((ganadas.length / cerradas.length) * 100) : 0;

    await page.goto("/");
    const resumen = page.getByRole("region", { name: "Resumen" });
    await expect(resumen).toContainText(juntos("Anticipos por cobrar", mx2(porCobrar)));
    await expect(resumen).toContainText(juntos("Anticipos cobrados", mx2(cobrado)));
    await expect(resumen).toContainText(juntos("Total cotizado", mx2(cotizado)));
    await expect(resumen).toContainText(`${valido.length} cotizaciones vigentes`);
    await expect(resumen).toContainText(juntos("Trabajos ganados", `${cierre}%`));
    await expect(resumen).toContainText(`${ganadas.length} de ${cerradas.length} que ya decidieron`);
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
    const lista = page.getByTestId("cotizaciones");
    const buscar = lista.getByRole("searchbox", { name: "Buscar cotización" });
    const filas = lista.getByRole("listitem").filter({ visible: true });

    // Sin acentos y en cualquier orden.
    await buscar.fill("pintura roberto");
    await expect(filas).toHaveCount(1);
    await expect(filas.first()).toContainText(enviada.cliente.nombre);
    await expect(lista.getByRole("button", { name: /^Todas/ })).toContainText("1");

    await buscar.fill(aceptada.folio);
    await expect(filas).toHaveCount(1);
    await expect(filas.first()).toContainText(aceptada.cliente.nombre);

    await buscar.fill("plomeria");
    await expect(filas.first()).toContainText("Ana Karen Ríos");

    await buscar.fill("no existe nadie así");
    await expect(filas).toHaveCount(0);
    await expect(lista.getByText("Ninguna cotización coincide con «no existe nadie así».")).toBeVisible();
    await lista.getByRole("button", { name: "Borrar la búsqueda" }).click();
    await expect(buscar).toHaveValue("");
    expect(await filas.count()).toBeGreaterThan(5);
    await expectNoHorizontalOverflow(page);
  });

  test.describe("Seguimiento de hoy", () => {
    test("lista las enviadas y aceptadas con el seguimiento vencido, con cuánto hace que se enviaron", async ({ page }) => {
      await page.goto("/");
      const seccion = page.getByTestId("seguimiento-hoy");
      await expect(seccion.getByRole("heading", { name: "Seguimiento de hoy", level: 2 })).toBeVisible();

      const filaEnviada = seccion.getByRole("listitem").filter({ hasText: enviada.folio });
      await expect(filaEnviada).toContainText("Roberto Salas");
      await expect(filaEnviada).toContainText("Enviada hace 4 días");
      await expect(filaEnviada).toContainText(mx2(enviada.total));

      const filaAceptada = seccion.getByRole("listitem").filter({ hasText: aceptada.folio });
      await expect(filaAceptada).toContainText("Casa Ferretera del Sur");
      await expect(filaAceptada).toContainText("Aceptada, falta el anticipo");

      // Pagada y perdida no esperan nada del cliente.
      for (const id of ["e2e-pagada", "e2e-perdida"]) {
        const q = SEED.find((x) => x.id === id)!;
        await expect(seccion.getByText(q.folio)).toHaveCount(0);
      }
      await expectNoHorizontalOverflow(page);
    });

    test("un borrador olvidado aparece para terminarlo y mandarlo; uno recién hecho no", async ({ page, request }) => {
      const borrador = SEED.find((x) => x.id === "e2e-borrador")!;
      const reciente = await createQuote(request);
      await page.goto("/");
      const seccion = page.getByTestId("seguimiento-hoy");
      const fila = seccion.getByRole("listitem").filter({ hasText: borrador.folio });
      await expect(fila).toContainText("Mario Pérez");
      await expect(fila).toContainText("La hiciste ayer y no la mandaste");
      // No hay recordatorio que mandar ni nada que posponer: se termina en la cotización.
      await expect(fila.getByRole("link", { name: /Mandar recordatorio/ })).toHaveCount(0);
      await expect(fila.getByRole("button", { name: /Posponer/ })).toHaveCount(0);
      await expect(seccion.getByText(reciente.folio)).toHaveCount(0);

      await fila.getByRole("link", { name: "Terminar y mandar la cotización de Mario Pérez" }).click();
      await expect(page).toHaveURL(new RegExp(`/cotizacion/${borrador.id}$`));
      await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toBeVisible();
    });

    test("una cotización recién enviada todavía no aparece", async ({ page, request }) => {
      const q = await createQuote(request);
      const res = await request.patch(`/api/quotes/${q.id}`, { data: { status: "enviada" } });
      expect(res.ok()).toBe(true);
      const enviadaHoy = await getQuote(request, q.id);
      // Seguimiento a los 3 días de enviada.
      expect(new Date(enviadaHoy.followUpAt).getTime() - new Date(enviadaHoy.enviadaAt!).getTime()).toBe(3 * 86_400_000);

      await page.goto("/");
      await expect(page.getByTestId("seguimiento-hoy")).toBeVisible();
      await expect(page.getByTestId("seguimiento-hoy").getByText(q.folio)).toHaveCount(0);
    });

    test("Mandar recordatorio abre WhatsApp con el teléfono y el mensaje de la cotización enviada", async ({
      page,
      externalHits,
    }) => {
      await page.goto("/");
      const fila = page.getByTestId("seguimiento-hoy").getByRole("listitem").filter({ hasText: enviada.folio });
      const wa = fila.getByRole("link", { name: "Mandar recordatorio a Roberto Salas" });
      // El origen se completa al montar: se espera al link ya con el host de la prueba.
      await expect(wa).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
      await expect(wa).toHaveAttribute("target", "_blank");
      await expect(wa).toHaveText("Mandar recordatorio");

      const url = new URL((await wa.getAttribute("href"))!);
      expect(url.origin + url.pathname).toBe(`https://wa.me/${waPhone(enviada.cliente.telefono)}`);
      const texto = url.searchParams.get("text")!;
      expect(texto).toContain("Hola Roberto, ¿cómo está?");
      expect(texto).toContain(`la cotización ${enviada.folio} de pintura de casa completa por dentro`);
      expect(texto).toContain(`El total es ${mx2(enviada.total)}`);
      expect(texto).toContain(`anticipo de ${mx2(enviada.anticipo)}`);
      expect(texto).toContain(`http://localhost:${PORT}/pagar/${enviada.id}`);

      const popup = page.waitForEvent("popup");
      await wa.click();
      await popup;
      expect(externalHits.some((u) => u.startsWith(`https://wa.me/${waPhone(enviada.cliente.telefono)}?text=`))).toBe(true);
    });

    test("la cotización aceptada recibe un recordatorio del anticipo", async ({ page }) => {
      await page.goto("/");
      const fila = page.getByTestId("seguimiento-hoy").getByRole("listitem").filter({ hasText: aceptada.folio });
      const wa = fila.getByRole("link", { name: /Mandar recordatorio/ });
      await expect(wa).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
      const url = new URL((await wa.getAttribute("href"))!);
      expect(url.pathname).toBe(`/${waPhone(aceptada.cliente.telefono)}`);
      const texto = url.searchParams.get("text")!;
      expect(texto).toContain("Hola Casa Ferretera del Sur, ¿cómo está?");
      expect(texto).toContain("Gracias por aceptar");
      expect(texto).toContain(`solo falta el anticipo de ${mx2(aceptada.anticipo)}`);
      expect(texto).toContain(`http://localhost:${PORT}/pagar/${aceptada.id}`);
    });

    test("Posponer 2 días mueve el seguimiento y la fila sale de la lista", async ({ page, request }) => {
      const q = await createQuote(request);
      await vencerSeguimiento(q.id, "enviada");

      await page.goto("/");
      const seccion = page.getByTestId("seguimiento-hoy");
      const fila = seccion.getByRole("listitem").filter({ hasText: q.folio });
      await expect(fila).toBeVisible();
      await fila.getByRole("button", { name: /Posponer 2 días/ }).click();

      await expect(page.getByText(/Seguimiento de .* pospuesto/)).toBeVisible();
      await expect(seccion.getByText(q.folio)).toHaveCount(0);

      const despues = await getQuote(request, q.id);
      const dias = (new Date(despues.followUpAt).getTime() - Date.now()) / 86_400_000;
      expect(dias).toBeGreaterThan(1.9);
      expect(dias).toBeLessThanOrEqual(2);
      expect(despues.status).toBe("enviada");

      // Sigue fuera al recargar.
      await page.reload();
      await expect(page.getByTestId("seguimiento-hoy").getByText(q.folio)).toHaveCount(0);
    });

    test("si la API rechaza posponer, la fila se queda y se explica el motivo", async ({ page, request, allowConsole }) => {
      allowConsole.push(/status of 500/);
      const q = await createQuote(request);
      await vencerSeguimiento(q.id, "enviada");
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
      const fila = page.getByTestId("seguimiento-hoy").getByRole("listitem").filter({ hasText: q.folio });
      await fila.getByRole("button", { name: /Posponer 2 días/ }).click();
      await expect(page.getByText("No se pudo posponer")).toBeVisible();
      await expect(page.getByText("No pudimos guardar el cambio. Inténtalo otra vez.")).toBeVisible();
      await expect(fila).toBeVisible();
    });
  });
});
