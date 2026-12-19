import { waPhone } from "../lib/whatsapp";
import { SEED } from "./seed";
import { PORT, createQuote, expect, expectEstado, expectNoHorizontalOverflow, getQuote, mx2, test } from "./base";

const enviada = SEED.find((q) => q.id === "e2e-enviada")!;
const borrador = SEED.find((q) => q.id === "e2e-borrador")!;

test.describe("Cotización (/cotizacion/[id])", () => {
  test("muestra folio, partidas, subtotal, IVA, total y anticipo", async ({ page }) => {
    await page.goto(`/cotizacion/${enviada.id}`);

    await expect(page.getByRole("heading", { level: 1, name: /Roberto Salas/ })).toBeVisible();
    await expect(page.getByRole("main").getByText("Enviada", { exact: true }).first()).toBeVisible();

    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    await expect(doc).toContainText(enviada.folio);
    await expect(doc).toContainText(enviada.cliente.direccion);
    for (const it of enviada.items) {
      await expect(doc).toContainText(it.descripcion);
      await expect(doc).toContainText(mx2(it.total));
    }
    await expect(doc.getByText("Subtotal").locator("..")).toContainText(mx2(enviada.subtotal));
    await expect(doc.getByText("IVA 16%").locator("..")).toContainText(mx2(enviada.iva));
    await expect(doc.getByText("Total", { exact: true }).locator("..")).toContainText(mx2(enviada.total));
    await expect(doc).toContainText(`Anticipo del 50% · ${mx2(enviada.anticipo)}`);

    // Panel de acciones: total y anticipo a la vista.
    const total = page.getByText("Total con IVA").locator("..");
    await expect(total).toContainText(mx2(enviada.total));
    await expect(total).toContainText(mx2(enviada.anticipo));

    // La aritmética del seed es la misma que debe mostrar la página.
    expect(enviada.subtotal + enviada.iva).toBeCloseTo(enviada.total, 2);
    expect(enviada.total / 2).toBeCloseTo(enviada.anticipo, 2);
    await expectNoHorizontalOverflow(page);
  });

  test("cada partida muestra de dónde salió su cantidad, sin saturar", async ({ page }) => {
    await page.goto(`/cotizacion/${enviada.id}`);
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    const pintura = doc.getByRole("listitem").filter({ hasText: "Pintura vinílica interior" });
    await expect(pintura).toContainText("14 × 15 = 210 m² · de la foto");
    const resane = doc.getByRole("listitem").filter({ hasText: "Resane y plastecido" });
    await expect(resane).toContainText("estimado, confirmar en la visita");

    // Las partidas sin cálculo no llevan línea extra.
    await page.goto(`/cotizacion/${borrador.id}`);
    const muro = page.getByRole("region", { name: "Documento de la cotización" }).getByRole("listitem").filter({ hasText: "Muro de block" });
    await expect(muro).not.toContainText("de la nota");
    await expect(muro).not.toContainText("estimado");
    await expectNoHorizontalOverflow(page);
  });

  test("el PDF se descarga: 200, application/pdf y empieza con %PDF", async ({ page, request }) => {
    await page.goto(`/cotizacion/${enviada.id}`);
    const verPdf = page.getByRole("link", { name: "Ver PDF" });
    await expect(verPdf).toHaveAttribute("href", `/api/quotes/${enviada.id}/pdf`);
    await expect(verPdf).toHaveAttribute("target", "_blank");

    const res = await request.get(`/api/quotes/${enviada.id}/pdf`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("application/pdf");
    expect(res.headers()["content-disposition"]).toContain(`${enviada.folio}.pdf`);
    const body = await res.body();
    expect(body.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(body.length).toBeGreaterThan(1500);
    expect(body.subarray(-8).toString("latin1")).toContain("%%EOF");
  });

  test("link de WhatsApp: teléfono guardado con 521 sale como 52 + 10 dígitos, y mensaje con folio, link y montos", async ({ page }) => {
    await page.goto(`/cotizacion/${enviada.id}`);
    const wa = page.getByRole("link", { name: "Reenviar por WhatsApp" });
    // El origen se completa al montar: esperamos al link ya con el host de la prueba.
    await expect(wa).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));

    const url = new URL((await wa.getAttribute("href"))!);
    expect(url.origin + url.pathname).toBe(`https://wa.me/${waPhone(enviada.cliente.telefono)}`);
    const texto = url.searchParams.get("text")!;
    expect(texto).toContain(enviada.mensaje);
    expect(texto).toContain(`Aquí está la cotización ${enviada.folio}: http://localhost:${PORT}/pagar/${enviada.id}`);
    expect(texto).toContain(`Total ${mx2(enviada.total)} · Anticipo ${mx2(enviada.anticipo)}`);
    await expect(wa).toHaveAttribute("target", "_blank");
  });

  test("link de WhatsApp: teléfono de 10 dígitos con espacios se manda con lada 52", async ({ page }) => {
    await page.goto(`/cotizacion/${borrador.id}`);
    const wa = page.getByRole("link", { name: "Enviar por WhatsApp" });
    await expect(wa).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
    const url = new URL((await wa.getAttribute("href"))!);
    expect(url.pathname).toBe("/523312345678");
    expect(url.searchParams.get("text")).toContain(borrador.folio);

    // El mismo mensaje se puede revisar antes de enviar.
    await page.getByText("Ver el mensaje de WhatsApp").click();
    await expect(page.getByText(`Total ${mx2(borrador.total)} · Anticipo ${mx2(borrador.anticipo)}`)).toBeVisible();
  });

  test("estados: borrador → enviada (WhatsApp) → aceptada → anticipo cobrado", async ({ page, request, externalHits }) => {
    const q = await createQuote(request);
    await page.goto(`/cotizacion/${q.id}`);
    const main = page.getByRole("main");
    await expect(main.getByText("Borrador", { exact: true })).toBeVisible();
    await expect(page.getByText("Mándasela al cliente por WhatsApp.")).toBeVisible();

    // Enviar por WhatsApp abre wa.me en otra pestaña (aquí respondida en local) y marca la cotización como enviada.
    const popup = page.waitForEvent("popup");
    await page.getByRole("link", { name: "Enviar por WhatsApp" }).click();
    await popup;
    expect(externalHits.some((u) => u.startsWith(`https://wa.me/${waPhone(q.cliente.telefono)}?text=`))).toBe(true);

    await expect(main.getByText("Enviada", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Reenviar por WhatsApp" })).toBeVisible();
    await expectEstado(request, q.id, "enviada");

    await page.getByRole("button", { name: "Me dijo que sí" }).click();
    await expect(main.getByText("Aceptada", { exact: true })).toBeVisible();
    await expect(page.getByText("Pídele el anticipo y márcalo cuando llegue.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Pedir el anticipo por WhatsApp" })).toBeVisible();
    // La marcó el dueño, no el cliente.
    await expect(page.getByText(/Tu cliente la aceptó desde su link/)).toHaveCount(0);
    await expectEstado(request, q.id, "aceptada");

    // El estado persiste al recargar.
    await page.reload();
    await expect(main.getByText("Aceptada", { exact: true })).toBeVisible();

    // El anticipo se confirma: "Todavía no" lo deja igual.
    const recibi = page.getByRole("button", { name: "Ya recibí el anticipo" });
    await recibi.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Todavía no" }).click();
    await expect(recibi).toBeFocused();
    expect((await getQuote(request, q.id)).status).toBe("aceptada");
    await recibi.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Sí, ya lo recibí" }).click();
    await expect(page.getByText("Anticipo cobrado")).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectEstado(request, q.id, "anticipo_pagado");
  });

  test("un borrador se puede borrar, con confirmación", async ({ page, request, allowConsole }) => {
    allowConsole.push(/status of 404/);
    const q = await createQuote(request);
    await page.goto(`/cotizacion/${q.id}`);
    await page.getByRole("button", { name: "Borrar", exact: true }).click();
    const aviso = page.getByRole("alertdialog", { name: "¿Borrar esta cotización?" });
    await expect(aviso).toContainText(q.folio);
    await aviso.getByRole("button", { name: "No, conservarla" }).click();
    expect((await getQuote(request, q.id)).status).toBe("borrador");

    await page.getByRole("button", { name: "Borrar", exact: true }).click();
    await aviso.getByRole("button", { name: "Sí, borrar" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText(`Borraste la cotización ${q.folio}.`)).toBeVisible();
    expect((await request.get(`/api/quotes/${q.id}`)).status()).toBe(404);
  });

  test("marcar como perdida pide confirmación", async ({ page, request }) => {
    const q = await createQuote(request);
    expect((await request.patch(`/api/quotes/${q.id}`, { data: { status: "enviada" } })).ok()).toBe(true);
    await page.goto(`/cotizacion/${q.id}`);
    const main = page.getByRole("main");

    // Si se cancela el aviso, nada cambia.
    await page.getByRole("button", { name: "Marcar perdida" }).click();
    const aviso = page.getByRole("alertdialog", { name: "¿Marcar como perdida?" });
    await expect(aviso).toContainText(q.cliente.nombre);
    await aviso.getByRole("button", { name: "No, dejarla así" }).click();
    await expect(aviso).toHaveCount(0);
    await expect(main.getByText("Enviada", { exact: true })).toBeVisible();
    expect((await getQuote(request, q.id)).status).toBe("enviada");

    // Escape también cancela y devuelve el foco al botón que abrió el aviso.
    const abrir = page.getByRole("button", { name: "Marcar perdida" });
    await abrir.click();
    await expect(aviso).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(aviso).toHaveCount(0);
    await expect(abrir).toBeFocused();
    expect((await getQuote(request, q.id)).status).toBe("enviada");

    await abrir.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Sí, marcar perdida" }).click();
    await expect(main.getByText("Perdida", { exact: true })).toBeVisible();
    await expect(page.getByText("Esta cotización no siguió adelante.")).toBeVisible();
    await expect(page.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Marcar perdida" })).toHaveCount(0);
    await expectEstado(request, q.id, "perdida");

    // Se puede deshacer: como ya se había mandado, vuelve a enviada.
    await page.getByRole("button", { name: "Reabrir cotización" }).click();
    await expect(main.getByText("Enviada", { exact: true })).toBeVisible();
    await expect(abrir).toBeVisible();
    await expectEstado(request, q.id, "enviada");
  });

  test("reabrir una perdida que nunca se mandó la regresa a borrador", async ({ page, request }) => {
    const q = await createQuote(request);
    expect((await request.patch(`/api/quotes/${q.id}`, { data: { status: "perdida" } })).ok()).toBe(true);
    await page.goto(`/cotizacion/${q.id}`);
    await page.getByRole("button", { name: "Reabrir cotización" }).click();
    await expect(page.getByRole("main").getByText("Borrador", { exact: true })).toBeVisible();
    await expectEstado(request, q.id, "borrador");
  });

  test("si la API rechaza el cambio de estado muestra su mensaje", async ({ page, request, allowConsole }) => {
    allowConsole.push(/status of 429/);
    const q = await createQuote(request);
    expect((await request.patch(`/api/quotes/${q.id}`, { data: { status: "enviada" } })).ok()).toBe(true);
    await page.route(`**/api/quotes/${q.id}`, (route) =>
      route.request().method() === "PATCH"
        ? route.fulfill({
            status: 429,
            contentType: "application/json",
            body: JSON.stringify({ error: "Demasiadas solicitudes. Espera un momento." }),
          })
        : route.continue()
    );
    await page.goto(`/cotizacion/${q.id}`);
    await page.getByRole("button", { name: "Marcar perdida" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Sí, marcar perdida" }).click();
    await expect(page.getByText("No se pudo guardar el cambio")).toBeVisible();
    await expect(page.getByText("Demasiadas solicitudes. Espera un momento.")).toBeVisible();
    expect((await getQuote(request, q.id)).status).toBe("enviada");
  });

  test("la cotización pagada no ofrece enviar ni cobrar", async ({ page }) => {
    await page.goto("/cotizacion/e2e-pagada");
    await expect(page.getByRole("main").getByText("Anticipo pagado", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Anticipo cobrado")).toBeVisible();
    await expect(page.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Ya recibí el anticipo" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Ver PDF" })).toBeVisible();
    // Ya no hay nada que cobrar: tampoco el link del cliente.
    await expect(page.getByRole("button", { name: "Copiar link del cliente" })).toHaveCount(0);
  });

  test("la cotización perdida tampoco ofrece copiar el link del cliente", async ({ page }) => {
    await page.goto("/cotizacion/e2e-perdida");
    await expect(page.getByText("Esta cotización no siguió adelante.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Copiar link del cliente" })).toHaveCount(0);
  });

  test("teléfono con formato, saldo y fecha con los mismos nombres que el PDF", async ({ page }) => {
    await page.goto(`/cotizacion/${enviada.id}`);
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    await expect(doc).toContainText("Tel. 33 1677 2210");
    await expect(doc).toContainText(`Saldo al terminar el trabajo · ${mx2(enviada.total - enviada.anticipo)}`);
    await expect(doc).not.toContainText("contra entrega");
  });

  test("copiar el link del cliente", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(`/cotizacion/${borrador.id}`);
    await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
    await page.getByRole("button", { name: "Copiar link del cliente" }).click();
    await expect(page.getByText("Link copiado", { exact: true }).first()).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`http://localhost:${PORT}/pagar/${borrador.id}`);
  });

  test("volver al tablero desde la cotización", async ({ page }) => {
    await page.goto(`/cotizacion/${enviada.id}`);
    await page.getByRole("link", { name: /Todas las cotizaciones/ }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("Coti pide el nombre y el teléfono que faltan y el WhatsApp sale con número", async ({ page, request }) => {
    // Nota sin nombre ni teléfono: el agente lo deja en "faltantes".
    const q = await createQuote(request, "Pintar la sala de la casa, unos 30 metros");
    expect(q.cliente.nombre).toBe("");
    expect(q.cliente.telefono).toBe("");

    await page.goto(`/cotizacion/${q.id}`);
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    // Nombre y teléfono los pide la tarjeta de arriba: no se repiten en "Por confirmar en la visita".
    expect(q.faltantes).toContainEqual(expect.stringMatching(/Falta el nombre del cliente/));
    await expect(doc).not.toContainText("Falta el nombre del cliente.");
    await expect(doc).not.toContainText("Falta el teléfono del cliente");
    // Sin dirección, la página dice lo mismo que el PDF.
    await expect(doc).toContainText("Dirección por confirmar");

    const tarjeta = page.getByRole("form", { name: /Coti necesita 2 datos para mandarla/ });
    await expect(tarjeta).toBeVisible();
    // Sin teléfono no hay a quién mandarla: el botón espera y dice por qué.
    await expect(page.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);
    const sinTel = page.getByRole("button", { name: "Enviar por WhatsApp" });
    await expect(sinTel).toBeDisabled();
    await expect(sinTel).toHaveAccessibleDescription("Escribe el teléfono arriba para mandarla.");
    expect((await getQuote(request, q.id)).status).toBe("borrador");
    const wa = page.getByRole("link", { name: "Enviar por WhatsApp" });

    // Un teléfono incompleto se corrige antes de guardar.
    await tarjeta.getByLabel("Nombre del cliente").fill("Marcela Torres");
    await tarjeta.getByLabel("Teléfono del cliente").fill("33 1234");
    await tarjeta.getByRole("button", { name: "Guardar datos" }).click();
    await expect(tarjeta.getByRole("alert")).toContainText("10 dígitos");
    await expect(tarjeta.getByLabel("Teléfono del cliente")).toHaveAttribute("aria-invalid", "true");
    expect((await getQuote(request, q.id)).cliente.telefono).toBe("");
    await expectNoHorizontalOverflow(page);

    await tarjeta.getByLabel("Teléfono del cliente").fill("33 4455 6677");
    await tarjeta.getByRole("button", { name: "Guardar datos" }).click();

    await expect(page.getByText("Datos guardados")).toBeVisible();
    await expect(tarjeta).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: /Marcela Torres/ })).toBeVisible();
    await expect(doc).not.toContainText("Falta el nombre del cliente.");
    await expect(doc).not.toContainText("Falta el teléfono del cliente");

    // El link de WhatsApp ya lleva el número con lada 52.
    await expect(wa).toHaveAttribute("href", /wa\.me\/523344556677/);
    expect(new URL((await wa.getAttribute("href"))!).pathname).toBe("/523344556677");

    const guardada = await getQuote(request, q.id);
    expect(guardada.cliente).toMatchObject({ nombre: "Marcela Torres", telefono: "523344556677" });
    expect(guardada.faltantes ?? []).not.toContainEqual(expect.stringMatching(/nombre del cliente|teléfono del cliente/));

    // Sin nada que pedir, la tarjeta no vuelve a salir.
    await page.reload();
    await expect(page.getByRole("form", { name: /Coti necesita/ })).toHaveCount(0);
  });

  test("si solo falta el teléfono, Coti pide solo ese dato", async ({ page, request }) => {
    const q = await createQuote(request, "Pintar la sala para Marcela, unos 30 metros");
    expect(q.cliente.nombre).toBe("Marcela");
    await page.goto(`/cotizacion/${q.id}`);
    const tarjeta = page.getByRole("form", { name: /Coti necesita 1 dato para mandarla/ });
    await expect(tarjeta).toBeVisible();
    await expect(tarjeta.getByLabel("Nombre del cliente")).toHaveCount(0);
    await tarjeta.getByLabel("Teléfono del cliente").fill("3399887766");
    await tarjeta.getByRole("button", { name: "Guardar datos" }).click();
    await expect(tarjeta).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toHaveAttribute("href", /wa\.me\/523399887766/);
  });

  test("Coti pregunta la cantidad que faltó y la partida entra a la cotización", async ({ page, request }, info) => {
    // La nota dice "contactos" sin cuántos: el agente deja la cantidad como faltante y sin partidas.
    const q = await createQuote(request, "Cambiar contactos en la cocina para Mario Pérez, su cel 33 1234 5678");
    expect(q.items).toHaveLength(0);
    expect(q.faltantes).toContainEqual(expect.stringMatching(/^Falta la cantidad de "Salida nueva de contacto"/));

    await page.goto(`/cotizacion/${q.id}`);
    const tarjeta = page.getByRole("form", { name: /Coti necesita 1 dato para mandarla/ });
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    // La pregunta no se repite en "Por confirmar en la visita".
    await expect(doc).not.toContainText("Falta la cantidad de");
    if (info.project.name === "celular") {
      // En celular, lo que Coti pregunta va antes del documento.
      const [arriba, abajo] = [await tarjeta.boundingBox(), await doc.boundingBox()];
      expect(arriba!.y).toBeLessThan(abajo!.y);
    }

    const cantidad = tarjeta.getByLabel("¿Cuántos puntos de salida nueva de contacto?");
    await cantidad.fill("0");
    await tarjeta.getByRole("button", { name: "Guardar datos" }).click();
    await expect(cantidad).toHaveAttribute("aria-invalid", "true");
    expect((await getQuote(request, q.id)).items).toHaveLength(0);

    await cantidad.fill("6");
    await tarjeta.getByRole("button", { name: "Guardar datos" }).click();
    await expect(page.getByText("Datos guardados")).toBeVisible();
    await expect(tarjeta).toHaveCount(0);
    const partida = doc.getByRole("listitem").filter({ hasText: "Salida nueva de contacto" });
    await expect(partida).toBeVisible();

    const guardada = await getQuote(request, q.id);
    expect(guardada.items).toHaveLength(1);
    expect(guardada.items[0]).toMatchObject({ descripcion: "Salida nueva de contacto", cantidad: 6, unidad: "punto" });
    expect(guardada.total).toBeGreaterThan(0);
    expect(guardada.faltantes ?? []).not.toContainEqual(expect.stringMatching(/Falta la cantidad|No encontré conceptos/));
  });

  test("si una cantidad no se sabe todavía, se deja vacía y se guarda lo demás", async ({ page, request }) => {
    const q = await createQuote(request, "Cambiar contactos en la cocina, sin más datos");
    await page.goto(`/cotizacion/${q.id}`);
    const tarjeta = page.getByRole("form", { name: /Coti necesita \d+ datos? para mandarla/ });
    await expect(tarjeta.getByLabel("¿Cuántos puntos de salida nueva de contacto?")).toBeVisible();
    await tarjeta.getByLabel("Nombre del cliente").fill("Marcela Torres");
    await tarjeta.getByRole("button", { name: "Guardar datos" }).click();
    await expect(page.getByText("Datos guardados")).toBeVisible();
    // La cantidad sigue pendiente: la tarjeta la vuelve a pedir y no se inventó una partida.
    await expect(page.getByRole("form", { name: /Coti necesita/ }).getByLabel("¿Cuántos puntos de salida nueva de contacto?")).toBeVisible();
    const guardada = await getQuote(request, q.id);
    expect(guardada.cliente.nombre).toBe("Marcela Torres");
    expect(guardada.items).toHaveLength(0);
  });

  test("enviada: el botón principal manda el seguimiento, no la cotización otra vez", async ({ page }) => {
    await page.goto(`/cotizacion/${enviada.id}`);
    await expect(page.getByText("Espera su respuesta o mándale un recordatorio.")).toBeVisible();
    const seguimiento = page.getByRole("link", { name: "Mandar seguimiento" });
    await expect(seguimiento).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
    const url = new URL((await seguimiento.getAttribute("href"))!);
    expect(url.pathname).toBe(`/${waPhone(enviada.cliente.telefono)}`);
    const texto = url.searchParams.get("text")!;
    expect(texto).toContain(`Le escribo para saber si pudo revisar la cotización ${enviada.folio}`);
    expect(texto).toContain(`http://localhost:${PORT}/pagar/${enviada.id}`);
    // Reenviar y marcar aceptada siguen a la mano.
    await expect(page.getByRole("link", { name: "Reenviar por WhatsApp" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Me dijo que sí" })).toBeVisible();
    // El mensaje que se ve desplegado es el mismo que se manda.
    await page.getByText("Ver el mensaje de WhatsApp").click();
    await expect(page.getByText(/Le escribo para saber si pudo revisar/)).toBeVisible();
  });

  test("aceptada: el botón principal pide el anticipo con el link del cliente", async ({ page }) => {
    const aceptada = SEED.find((q) => q.id === "e2e-aceptada")!;
    await page.goto(`/cotizacion/${aceptada.id}`);
    const link = page.getByRole("link", { name: "Pedir el anticipo por WhatsApp" });
    await expect(link).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
    const texto = new URL((await link.getAttribute("href"))!).searchParams.get("text")!;
    expect(texto).toContain(`Gracias por aceptar la cotización ${aceptada.folio}`);
    expect(texto).toContain(`anticipo de ${mx2(aceptada.anticipo)}`);
    expect(texto).toContain(`http://localhost:${PORT}/pagar/${aceptada.id}`);
    await expect(page.getByRole("link", { name: "Vista del cliente" })).toHaveAttribute("href", `/pagar/${aceptada.id}`);
  });

  test("sin conceptos no se puede mandar: primero se agregan", async ({ page, request }) => {
    const q = await createQuote(request, "Cambiar contactos en la cocina para Mario Pérez, su cel 33 1234 5678");
    expect(q.items).toHaveLength(0);
    await page.goto(`/cotizacion/${q.id}`);
    await expect(page.getByText("Agrega los conceptos del trabajo para poder mandarla.")).toBeVisible();
    for (const nombre of [/WhatsApp/, "Ver PDF", "Vista del cliente"]) {
      await expect(page.getByRole("link", { name: nombre })).toHaveCount(0);
    }
    expect((await request.patch(`/api/quotes/${q.id}`, { data: { status: "enviada" } })).status()).toBe(400);

    // El editor ya está abierto: se agrega uno y se puede mandar.
    const editor = page.getByRole("form", { name: "Agrega los conceptos" });
    await editor.getByLabel("Agregar concepto").selectOption("ele-contacto");
    await editor.getByRole("button", { name: "Agregar", exact: true }).click();
    await editor.getByLabel("Salida nueva de contacto", { exact: true }).fill("3");
    await editor.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toBeVisible();
  });

  test("una cotización con los datos completos no muestra la tarjeta", async ({ page }) => {
    await page.goto(`/cotizacion/${borrador.id}`);
    await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toBeVisible();
    await expect(page.getByRole("form", { name: /Coti necesita/ })).toHaveCount(0);
  });

  test("cambiar el anticipo: porcentaje y monto fijo, y el cliente ve el nuevo", async ({ page, cliente, request }) => {
    const q = await createQuote(request);
    await page.goto(`/cotizacion/${q.id}`);
    await page.getByRole("button", { name: "Cambiar anticipo" }).click();
    const form = page.getByRole("form", { name: "Cambiar anticipo" });
    await form.getByLabel("% del total").fill("130");
    await form.getByRole("button", { name: "Guardar" }).click();
    await expect(form).toContainText("no puede pasar del 100%");

    await form.getByLabel("% del total").fill("30");
    await form.getByRole("button", { name: "Guardar" }).click();
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    const treinta = Math.round(q.total * 30) / 100;
    await expect(doc).toContainText(`Anticipo del 30% · ${mx2(treinta)}`);
    await expect(page.getByRole("button", { name: "Cambiar anticipo" })).toBeFocused();

    await page.getByRole("button", { name: "Cambiar anticipo" }).click();
    await form.getByLabel("Anticipo").selectOption("monto");
    await form.getByLabel("Pesos").fill("1,500");
    await expectNoHorizontalOverflow(page);
    await form.getByRole("button", { name: "Guardar" }).click();
    await expect(doc).toContainText(`Anticipo · ${mx2(1500)}`);

    await cliente.goto(`/pagar/${q.id}`);
    await expect(cliente.getByRole("heading", { name: "Anticipo para apartar la fecha" })).toBeVisible();
    await expect(cliente.getByText(mx2(1500), { exact: true })).toBeVisible();
  });
});
