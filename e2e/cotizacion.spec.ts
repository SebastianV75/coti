import { waPhone } from "../lib/whatsapp";
import { SEED } from "./seed";
import { PORT, createQuote, expect, expectStatus, expectNoHorizontalOverflow, getQuote, mx2, test } from "./base";

const sent = SEED.find((q) => q.id === "e2e-enviada")!;
const draft = SEED.find((q) => q.id === "e2e-borrador")!;

test.describe("Cotización (/cotizacion/[id])", () => {
  test("muestra folio, partidas, subtotal, IVA, total y anticipo", async ({ page }) => {
    await page.goto(`/cotizacion/${sent.id}`);

    await expect(page.getByRole("heading", { level: 1, name: /Roberto Salas/ })).toBeVisible();
    await expect(page.getByRole("main").getByText("Enviada", { exact: true }).first()).toBeVisible();

    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    await expect(doc).toContainText(sent.folio);
    await expect(doc).toContainText(sent.client.address);
    for (const it of sent.items) {
      await expect(doc).toContainText(it.description);
      await expect(doc).toContainText(mx2(it.total));
    }
    await expect(doc.getByText("Subtotal").locator("..")).toContainText(mx2(sent.subtotal));
    await expect(doc.getByText("IVA 16%").locator("..")).toContainText(mx2(sent.iva));
    await expect(doc.getByText("Total", { exact: true }).locator("..")).toContainText(mx2(sent.total));
    await expect(doc).toContainText(`Anticipo del 50% · ${mx2(sent.deposit)}`);

    // Panel de acciones: total y anticipo a la vista.
    const total = page.getByText("Total con IVA").locator("..");
    await expect(total).toContainText(mx2(sent.total));
    await expect(total).toContainText(mx2(sent.deposit));

    // La aritmética del seed es la misma que debe mostrar la página.
    expect(sent.subtotal + sent.iva).toBeCloseTo(sent.total, 2);
    expect(sent.total / 2).toBeCloseTo(sent.deposit, 2);
    await expectNoHorizontalOverflow(page);
  });

  test("cada partida muestra de dónde salió su cantidad, sin saturar", async ({ page }) => {
    await page.goto(`/cotizacion/${sent.id}`);
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    const painting = doc.getByRole("listitem").filter({ hasText: "Pintura vinílica interior" });
    await expect(painting).toContainText("14 × 15 = 210 m² · de la foto");
    const patching = doc.getByRole("listitem").filter({ hasText: "Resane y plastecido" });
    await expect(patching).toContainText("estimado, confirmar en la visita");

    // Las partidas sin cálculo no llevan línea extra.
    await page.goto(`/cotizacion/${draft.id}`);
    const wall = page.getByRole("region", { name: "Documento de la cotización" }).getByRole("listitem").filter({ hasText: "Muro de block" });
    await expect(wall).not.toContainText("de la nota");
    await expect(wall).not.toContainText("estimado");
    await expectNoHorizontalOverflow(page);
  });

  test("el PDF se descarga: 200, application/pdf y empieza con %PDF", async ({ page, request }) => {
    await page.goto(`/cotizacion/${sent.id}`);
    const viewPdf = page.getByRole("link", { name: "Ver PDF" });
    await expect(viewPdf).toHaveAttribute("href", `/api/quotes/${sent.id}/pdf`);
    await expect(viewPdf).toHaveAttribute("target", "_blank");

    const res = await request.get(`/api/quotes/${sent.id}/pdf`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("application/pdf");
    expect(res.headers()["content-disposition"]).toContain(`${sent.folio}.pdf`);
    const body = await res.body();
    expect(body.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(body.length).toBeGreaterThan(1500);
    expect(body.subarray(-8).toString("latin1")).toContain("%%EOF");
  });

  test("link de WhatsApp: teléfono guardado con 521 sale como 52 + 10 dígitos, y mensaje con folio, link y montos", async ({ page }) => {
    await page.goto(`/cotizacion/${sent.id}`);
    const wa = page.getByRole("link", { name: "Reenviar por WhatsApp" });
    // El origen se completa al montar: esperamos al link ya con el host de la prueba.
    await expect(wa).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));

    const url = new URL((await wa.getAttribute("href"))!);
    expect(url.origin + url.pathname).toBe(`https://wa.me/${waPhone(sent.client.phone)}`);
    const text = url.searchParams.get("text")!;
    expect(text).toContain(sent.message);
    expect(text).toContain(`Aquí está la cotización ${sent.folio}: http://localhost:${PORT}/pagar/${sent.id}`);
    expect(text).toContain(`Total ${mx2(sent.total)} · Anticipo ${mx2(sent.deposit)}`);
    await expect(wa).toHaveAttribute("target", "_blank");
  });

  test("link de WhatsApp: teléfono de 10 dígitos con espacios se manda con lada 52", async ({ page }) => {
    await page.goto(`/cotizacion/${draft.id}`);
    const wa = page.getByRole("link", { name: "Enviar por WhatsApp" });
    await expect(wa).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
    const url = new URL((await wa.getAttribute("href"))!);
    expect(url.pathname).toBe("/523312345678");
    expect(url.searchParams.get("text")).toContain(draft.folio);

    // El mismo mensaje se puede revisar antes de enviar.
    await page.getByText("Ver el mensaje de WhatsApp").click();
    await expect(page.getByText(`Total ${mx2(draft.total)} · Anticipo ${mx2(draft.deposit)}`)).toBeVisible();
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
    expect(externalHits.some((u) => u.startsWith(`https://wa.me/${waPhone(q.client.phone)}?text=`))).toBe(true);

    await expect(main.getByText("Enviada", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Reenviar por WhatsApp" })).toBeVisible();
    await expectStatus(request, q.id, "sent");

    await page.getByRole("button", { name: "Me dijo que sí" }).click();
    await expect(main.getByText("Aceptada", { exact: true })).toBeVisible();
    await expect(page.getByText("Pídele el anticipo y márcalo cuando llegue.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Pedir el anticipo por WhatsApp" })).toBeVisible();
    // La marcó el dueño, no el cliente.
    await expect(page.getByText(/Tu cliente la aceptó desde su link/)).toHaveCount(0);
    await expectStatus(request, q.id, "accepted");

    // El estado persiste al recargar.
    await page.reload();
    await expect(main.getByText("Aceptada", { exact: true })).toBeVisible();

    // El anticipo se confirma: "Todavía no" lo deja igual.
    const received = page.getByRole("button", { name: "Ya recibí el anticipo" });
    await received.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Todavía no" }).click();
    await expect(received).toBeFocused();
    expect((await getQuote(request, q.id)).status).toBe("accepted");
    await received.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Sí, ya lo recibí" }).click();
    await expect(page.getByText("Anticipo cobrado")).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectStatus(request, q.id, "deposit_paid");
  });

  test("un borrador se puede borrar, con confirmación", async ({ page, request, allowConsole }) => {
    allowConsole.push(/status of 404/);
    const q = await createQuote(request);
    await page.goto(`/cotizacion/${q.id}`);
    await page.getByRole("button", { name: "Borrar", exact: true }).click();
    const notice = page.getByRole("alertdialog", { name: "¿Borrar esta cotización?" });
    await expect(notice).toContainText(q.folio);
    await notice.getByRole("button", { name: "No, conservarla" }).click();
    expect((await getQuote(request, q.id)).status).toBe("draft");

    await page.getByRole("button", { name: "Borrar", exact: true }).click();
    await notice.getByRole("button", { name: "Sí, borrar" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText(`Borraste la cotización ${q.folio}.`)).toBeVisible();
    expect((await request.get(`/api/quotes/${q.id}`)).status()).toBe(404);
  });

  test("marcar como perdida pide confirmación", async ({ page, request }) => {
    const q = await createQuote(request);
    expect((await request.patch(`/api/quotes/${q.id}`, { data: { status: "sent" } })).ok()).toBe(true);
    await page.goto(`/cotizacion/${q.id}`);
    const main = page.getByRole("main");

    // Si se cancela el aviso, nada cambia.
    await page.getByRole("button", { name: "Marcar perdida" }).click();
    const notice = page.getByRole("alertdialog", { name: "¿Marcar como perdida?" });
    await expect(notice).toContainText(q.client.name);
    await notice.getByRole("button", { name: "No, dejarla así" }).click();
    await expect(notice).toHaveCount(0);
    await expect(main.getByText("Enviada", { exact: true })).toBeVisible();
    expect((await getQuote(request, q.id)).status).toBe("sent");

    // Escape también cancela y devuelve el foco al botón que abrió el aviso.
    const openIt = page.getByRole("button", { name: "Marcar perdida" });
    await openIt.click();
    await expect(notice).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(notice).toHaveCount(0);
    await expect(openIt).toBeFocused();
    expect((await getQuote(request, q.id)).status).toBe("sent");

    await openIt.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Sí, marcar perdida" }).click();
    await expect(main.getByText("Perdida", { exact: true })).toBeVisible();
    await expect(page.getByText("Esta cotización no siguió adelante.")).toBeVisible();
    await expect(page.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Marcar perdida" })).toHaveCount(0);
    await expectStatus(request, q.id, "lost");

    // Se puede deshacer: como ya se había mandado, vuelve a enviada.
    await page.getByRole("button", { name: "Reabrir cotización" }).click();
    await expect(main.getByText("Enviada", { exact: true })).toBeVisible();
    await expect(openIt).toBeVisible();
    await expectStatus(request, q.id, "sent");
  });

  test("reabrir una perdida que nunca se mandó la regresa a borrador", async ({ page, request }) => {
    const q = await createQuote(request);
    expect((await request.patch(`/api/quotes/${q.id}`, { data: { status: "lost" } })).ok()).toBe(true);
    await page.goto(`/cotizacion/${q.id}`);
    await page.getByRole("button", { name: "Reabrir cotización" }).click();
    await expect(page.getByRole("main").getByText("Borrador", { exact: true })).toBeVisible();
    await expectStatus(request, q.id, "draft");
  });

  test("si la API rechaza el cambio de estado muestra su mensaje", async ({ page, request, allowConsole }) => {
    allowConsole.push(/status of 429/);
    const q = await createQuote(request);
    expect((await request.patch(`/api/quotes/${q.id}`, { data: { status: "sent" } })).ok()).toBe(true);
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
    expect((await getQuote(request, q.id)).status).toBe("sent");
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
    await page.goto(`/cotizacion/${sent.id}`);
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    await expect(doc).toContainText("Tel. 33 1677 2210");
    await expect(doc).toContainText(`Saldo al terminar el trabajo · ${mx2(sent.total - sent.deposit)}`);
    await expect(doc).not.toContainText("contra entrega");
  });

  test("copiar el link del cliente", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(`/cotizacion/${draft.id}`);
    await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
    await page.getByRole("button", { name: "Copiar link del cliente" }).click();
    await expect(page.getByText("Link copiado", { exact: true }).first()).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`http://localhost:${PORT}/pagar/${draft.id}`);
  });

  test("volver al tablero desde la cotización", async ({ page }) => {
    await page.goto(`/cotizacion/${sent.id}`);
    await page.getByRole("link", { name: /Todas las cotizaciones/ }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("Coti pide el nombre y el teléfono que faltan y el WhatsApp sale con número", async ({ page, request }) => {
    // Nota sin nombre ni teléfono: el agente lo deja en "faltantes".
    const q = await createQuote(request, "Pintar la sala de la casa, unos 30 metros");
    expect(q.client.name).toBe("");
    expect(q.client.phone).toBe("");

    await page.goto(`/cotizacion/${q.id}`);
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    // Nombre y teléfono los pide la tarjeta de arriba: no se repiten en "Por confirmar en la visita".
    expect(q.missing).toContainEqual(expect.stringMatching(/Falta el nombre del cliente/));
    await expect(doc).not.toContainText("Falta el nombre del cliente.");
    await expect(doc).not.toContainText("Falta el teléfono del cliente");
    // Sin dirección, la página dice lo mismo que el PDF.
    await expect(doc).toContainText("Dirección por confirmar");

    const card = page.getByRole("form", { name: /Coti necesita 2 datos para mandarla/ });
    await expect(card).toBeVisible();
    // Sin teléfono no hay a quién mandarla: el botón espera y dice por qué.
    await expect(page.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);
    const noPhoneNumber = page.getByRole("button", { name: "Enviar por WhatsApp" });
    await expect(noPhoneNumber).toBeDisabled();
    await expect(noPhoneNumber).toHaveAccessibleDescription("Escribe el teléfono arriba para mandarla.");
    expect((await getQuote(request, q.id)).status).toBe("draft");
    const wa = page.getByRole("link", { name: "Enviar por WhatsApp" });

    // Un teléfono incompleto se corrige antes de guardar.
    await card.getByLabel("Nombre del cliente").fill("Marcela Torres");
    await card.getByLabel("Teléfono del cliente").fill("33 1234");
    await card.getByRole("button", { name: "Guardar datos" }).click();
    await expect(card.getByRole("alert")).toContainText("10 dígitos");
    await expect(card.getByLabel("Teléfono del cliente")).toHaveAttribute("aria-invalid", "true");
    expect((await getQuote(request, q.id)).client.phone).toBe("");
    await expectNoHorizontalOverflow(page);

    await card.getByLabel("Teléfono del cliente").fill("33 4455 6677");
    await card.getByRole("button", { name: "Guardar datos" }).click();

    await expect(page.getByText("Datos guardados")).toBeVisible();
    await expect(card).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: /Marcela Torres/ })).toBeVisible();
    await expect(doc).not.toContainText("Falta el nombre del cliente.");
    await expect(doc).not.toContainText("Falta el teléfono del cliente");

    // El link de WhatsApp ya lleva el número con lada 52.
    await expect(wa).toHaveAttribute("href", /wa\.me\/523344556677/);
    expect(new URL((await wa.getAttribute("href"))!).pathname).toBe("/523344556677");

    const savedOne = await getQuote(request, q.id);
    expect(savedOne.client).toMatchObject({ name: "Marcela Torres", phone: "523344556677" });
    expect(savedOne.missing ?? []).not.toContainEqual(expect.stringMatching(/nombre del cliente|teléfono del cliente/));

    // Sin nada que pedir, la tarjeta no vuelve a salir.
    await page.reload();
    await expect(page.getByRole("form", { name: /Coti necesita/ })).toHaveCount(0);
  });

  test("si solo falta el teléfono, Coti pide solo ese dato", async ({ page, request }) => {
    const q = await createQuote(request, "Pintar la sala para Marcela, unos 30 metros");
    expect(q.client.name).toBe("Marcela");
    await page.goto(`/cotizacion/${q.id}`);
    const card = page.getByRole("form", { name: /Coti necesita 1 dato para mandarla/ });
    await expect(card).toBeVisible();
    await expect(card.getByLabel("Nombre del cliente")).toHaveCount(0);
    await card.getByLabel("Teléfono del cliente").fill("3399887766");
    await card.getByRole("button", { name: "Guardar datos" }).click();
    await expect(card).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toHaveAttribute("href", /wa\.me\/523399887766/);
  });

  test("Coti pregunta la cantidad que faltó y la partida entra a la cotización", async ({ page, request }, info) => {
    // La nota dice "contactos" sin cuántos: el agente deja la cantidad como faltante y sin partidas.
    const q = await createQuote(request, "Cambiar contactos en la cocina para Mario Pérez, su cel 33 1234 5678");
    expect(q.items).toHaveLength(0);
    expect(q.missing).toContainEqual(expect.stringMatching(/^Falta la cantidad de "Salida nueva de contacto"/));

    await page.goto(`/cotizacion/${q.id}`);
    const card = page.getByRole("form", { name: /Coti necesita 1 dato para mandarla/ });
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    // La pregunta no se repite en "Por confirmar en la visita".
    await expect(doc).not.toContainText("Falta la cantidad de");
    if (info.project.name === "celular") {
      // En celular, lo que Coti pregunta va antes del documento.
      const [above, below] = [await card.boundingBox(), await doc.boundingBox()];
      expect(above!.y).toBeLessThan(below!.y);
    }

    const quantity = card.getByLabel("¿Cuántos puntos de salida nueva de contacto?");
    await quantity.fill("0");
    await card.getByRole("button", { name: "Guardar datos" }).click();
    await expect(quantity).toHaveAttribute("aria-invalid", "true");
    expect((await getQuote(request, q.id)).items).toHaveLength(0);

    await quantity.fill("6");
    await card.getByRole("button", { name: "Guardar datos" }).click();
    await expect(page.getByText("Datos guardados")).toBeVisible();
    await expect(card).toHaveCount(0);
    const lineItem = doc.getByRole("listitem").filter({ hasText: "Salida nueva de contacto" });
    await expect(lineItem).toBeVisible();

    const savedOne = await getQuote(request, q.id);
    expect(savedOne.items).toHaveLength(1);
    expect(savedOne.items[0]).toMatchObject({ description: "Salida nueva de contacto", quantity: 6, unit: "punto" });
    expect(savedOne.total).toBeGreaterThan(0);
    expect(savedOne.missing ?? []).not.toContainEqual(expect.stringMatching(/Falta la cantidad|No encontré conceptos/));
  });

  test("si una cantidad no se sabe todavía, se deja vacía y se guarda lo demás", async ({ page, request }) => {
    const q = await createQuote(request, "Cambiar contactos en la cocina, sin más datos");
    await page.goto(`/cotizacion/${q.id}`);
    const card = page.getByRole("form", { name: /Coti necesita \d+ datos? para mandarla/ });
    await expect(card.getByLabel("¿Cuántos puntos de salida nueva de contacto?")).toBeVisible();
    await card.getByLabel("Nombre del cliente").fill("Marcela Torres");
    await card.getByRole("button", { name: "Guardar datos" }).click();
    await expect(page.getByText("Datos guardados")).toBeVisible();
    // La cantidad sigue pendiente: la tarjeta la vuelve a pedir y no se inventó una partida.
    await expect(page.getByRole("form", { name: /Coti necesita/ }).getByLabel("¿Cuántos puntos de salida nueva de contacto?")).toBeVisible();
    const savedOne = await getQuote(request, q.id);
    expect(savedOne.client.name).toBe("Marcela Torres");
    expect(savedOne.items).toHaveLength(0);
  });

  test("enviada: el botón principal manda el seguimiento, no la cotización otra vez", async ({ page }) => {
    await page.goto(`/cotizacion/${sent.id}`);
    await expect(page.getByText("Espera su respuesta o mándale un recordatorio.")).toBeVisible();
    const followUp = page.getByRole("link", { name: "Mandar seguimiento" });
    await expect(followUp).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
    const url = new URL((await followUp.getAttribute("href"))!);
    expect(url.pathname).toBe(`/${waPhone(sent.client.phone)}`);
    const text = url.searchParams.get("text")!;
    expect(text).toContain(`Le escribo para saber si pudo revisar la cotización ${sent.folio}`);
    expect(text).toContain(`http://localhost:${PORT}/pagar/${sent.id}`);
    // Reenviar y marcar aceptada siguen a la mano.
    await expect(page.getByRole("link", { name: "Reenviar por WhatsApp" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Me dijo que sí" })).toBeVisible();
    // El mensaje que se ve desplegado es el mismo que se manda.
    await page.getByText("Ver el mensaje de WhatsApp").click();
    await expect(page.getByText(/Le escribo para saber si pudo revisar/)).toBeVisible();
  });

  test("aceptada: el botón principal pide el anticipo con el link del cliente", async ({ page }) => {
    const accepted = SEED.find((q) => q.id === "e2e-aceptada")!;
    await page.goto(`/cotizacion/${accepted.id}`);
    const link = page.getByRole("link", { name: "Pedir el anticipo por WhatsApp" });
    await expect(link).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
    const text = new URL((await link.getAttribute("href"))!).searchParams.get("text")!;
    expect(text).toContain(`Gracias por aceptar la cotización ${accepted.folio}`);
    expect(text).toContain(`anticipo de ${mx2(accepted.deposit)}`);
    expect(text).toContain(`http://localhost:${PORT}/pagar/${accepted.id}`);
    await expect(page.getByRole("link", { name: "Vista del cliente" })).toHaveAttribute("href", `/pagar/${accepted.id}`);
  });

  test("sin conceptos no se puede mandar: primero se agregan", async ({ page, request }) => {
    const q = await createQuote(request, "Cambiar contactos en la cocina para Mario Pérez, su cel 33 1234 5678");
    expect(q.items).toHaveLength(0);
    await page.goto(`/cotizacion/${q.id}`);
    await expect(page.getByText("Agrega los conceptos del trabajo para poder mandarla.")).toBeVisible();
    for (const name of [/WhatsApp/, "Ver PDF", "Vista del cliente"]) {
      await expect(page.getByRole("link", { name: name })).toHaveCount(0);
    }
    expect((await request.patch(`/api/quotes/${q.id}`, { data: { status: "sent" } })).status()).toBe(400);

    // El editor ya está abierto: se agrega uno y se puede mandar.
    const editor = page.getByRole("form", { name: "Agrega los conceptos" });
    await editor.getByLabel("Agregar concepto").selectOption("ele-contacto");
    await editor.getByRole("button", { name: "Agregar", exact: true }).click();
    await editor.getByLabel("Salida nueva de contacto", { exact: true }).fill("3");
    await editor.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toBeVisible();
  });

  test("una cotización con los datos completos no muestra la tarjeta", async ({ page }) => {
    await page.goto(`/cotizacion/${draft.id}`);
    await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toBeVisible();
    await expect(page.getByRole("form", { name: /Coti necesita/ })).toHaveCount(0);
  });

  test("cambiar el anticipo: porcentaje y monto fijo, y el cliente ve el nuevo", async ({ page, client, request }) => {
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
    const thirty = Math.round(q.total * 30) / 100;
    await expect(doc).toContainText(`Anticipo del 30% · ${mx2(thirty)}`);
    await expect(page.getByRole("button", { name: "Cambiar anticipo" })).toBeFocused();

    await page.getByRole("button", { name: "Cambiar anticipo" }).click();
    await form.getByLabel("Anticipo").selectOption("amount");
    await form.getByLabel("Pesos").fill("1,500");
    await expectNoHorizontalOverflow(page);
    await form.getByRole("button", { name: "Guardar" }).click();
    await expect(doc).toContainText(`Anticipo · ${mx2(1500)}`);

    await client.goto(`/pagar/${q.id}`);
    await expect(client.getByRole("heading", { name: "Anticipo para apartar la fecha" })).toBeVisible();
    await expect(client.getByText(mx2(1500), { exact: true })).toBeVisible();
  });
});
