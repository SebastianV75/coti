import type { Page } from "@playwright/test";
import { CATALOG, categoriesOf } from "../lib/catalog";
import { expect, expectInSight, expectNoHorizontalOverflow, mx0, mx2, openAddPrices, test } from "./base";
import { mockReading } from "./reading";
import { ID } from "./seed";

// The two projects (desktop and phone) share the account and its list, so each
// test uses names with the project to avoid colliding with what the other run added.

/** Holds the download of the code that validates a concept, found by one of its messages: its file name changes with each build. */
async function holdValidator(page: Page) {
  let open = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  let found = () => {};
  const requested = new Promise<void>((resolve) => (found = resolve));
  let arrived: Promise<unknown> = Promise.resolve();
  await page.route("**/_next/static/chunks/**", async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes("El precio debe ser mayor que cero.")) {
      arrived = page.waitForResponse(route.request().url()).then((r) => r.finished());
      found();
      await gate;
    }
    await route.fulfill({ response });
  });
  return {
    requested,
    release: async () => {
      open();
      await arrived;
      // Later downloads go straight through: one still being read when the test ends would fail it.
      await page.unrouteAll({ behavior: "ignoreErrors" });
      // Whatever was waiting for it runs, and would send its request.
      await page.waitForTimeout(500);
    },
  };
}

test.describe("Mis precios (/precios)", () => {
  test("shows the list by category, with unit and price, and each concept can be changed", async ({ page }) => {
    await page.goto("/precios");
    await expect(page.getByRole("heading", { level: 1, name: "Mis precios" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mis precios" })).toHaveAttribute(
      "aria-current",
      "page"
    );

    for (const category of categoriesOf(CATALOG)) {
      await expect(page.getByRole("heading", { level: 3, name: category, exact: true })).toBeVisible();
    }

    for (const p of CATALOG) {
      const row = page.getByTestId("concept").filter({ has: page.getByText(p.concept, { exact: true }) });
      await expect(row, p.concept).toBeVisible();
      await expect(row).toContainText(mx0(p.price));
      await expect(row).toContainText(`por ${p.unit}`);
      await expect(row.getByRole("button", { name: `Editar ${p.concept}` })).toBeVisible();
    }
    await expectNoHorizontalOverflow(page);
  });

  test("the search filters the list by concept or category", async ({ page }) => {
    await page.goto("/precios");
    const search = page.getByRole("searchbox", { name: "Buscar en tu lista" });
    await search.fill("plomeria");
    await expect(page.getByRole("heading", { level: 3, name: "Plomería", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 3, name: "Pintura", exact: true })).toHaveCount(0);

    await search.fill("esmalte");
    await expect(page.getByTestId("concept")).toHaveCount(1);
    await expect(page.getByTestId("concept")).toContainText("Pintura de esmalte en herrería");

    await search.fill("zzz");
    await expect(page.getByText("Nada en tu lista se llama «zzz».")).toBeVisible();
    await page.getByRole("button", { name: "Borrar la búsqueda" }).click();
    await expect(search).toHaveValue("");
    await expect(page.getByRole("heading", { level: 3, name: "Pintura", exact: true })).toBeVisible();
  });

  test("adds a concept in a new category, edits it and deletes it", { tag: "@smoke" }, async ({ page }, info) => {
    const category = `Climas ${info.project.name}`;
    const concept = `Instalación de minisplit 1 ton ${info.project.name}`;
    await page.goto("/precios");

    // With a full list, adding stays closed so the list is seen first.
    await expect(page.getByRole("form", { name: "Agregar concepto" })).toHaveCount(0);
    await openAddPrices(page, /Agregar un concepto/);
    const created = page.getByRole("form", { name: "Agregar concepto" });
    await created.getByLabel("Concepto", { exact: true }).fill(concept);
    await created.getByLabel("Categoría", { exact: true }).fill(category);
    await created.getByLabel("Unidad").selectOption("servicio");
    await created.getByLabel("Costo (opcional)").fill("1900");
    await created.getByLabel("Aumento %").fill("50");
    // The suggested price comes from the cost and the markup.
    await expect(created.getByLabel("Precio de venta")).toHaveValue("2850");
    await created.getByRole("button", { name: "Agregar a mi lista" }).click();

    await expect(page.getByText(`Agregaste «${concept}» en ${category}.`)).toBeVisible();
    await expect(page.getByRole("heading", { level: 3, name: category, exact: true })).toBeVisible();
    const row = page.getByTestId("concept").filter({ has: page.getByText(concept, { exact: true }) });
    await expect(row).toContainText(mx0(2850));
    await expect(row).toContainText("por servicio");
    await expect(row).toContainText(`Ganas ${mx2(950)} (33%)`);

    // The whole row opens the concept. When the price changes, the profit and the markup follow.
    await row.getByRole("button", { name: `Editar ${concept}` }).click();
    const editMode = page.getByRole("form", { name: `Editar ${concept}` });
    await expect(editMode.getByLabel("Precio de venta")).toBeFocused();
    await editMode.getByLabel("Precio de venta").fill("1500");
    await expect(editMode).toContainText(`Pierdes ${mx2(400)} por servicio`);
    await editMode.getByLabel("Precio de venta").fill("3100");
    await expect(editMode).toContainText(`Ganas ${mx2(1200)} (39%) por servicio`);
    await expect(editMode.getByLabel("Aumento %")).toHaveValue("63.2");
    await editMode.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Cambios guardados.")).toBeVisible();
    await expect(row).toContainText(mx0(3100));
    await expect(row.getByRole("button")).toBeFocused();

    // A name left empty is asked for where it is, even with its part closed.
    await row.getByRole("button").click();
    await editMode.getByRole("button", { name: "Nombre, categoría y unidad" }).click();
    await editMode.getByLabel("Concepto", { exact: true }).fill("");
    await editMode.getByRole("button", { name: "Nombre, categoría y unidad" }).click();
    await editMode.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(editMode.getByLabel("Concepto", { exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(editMode).toHaveCount(0);

    // It is saved on the server.
    await page.reload();
    await expect(row).toContainText(mx0(3100));

    await row.getByRole("button", { name: `Editar ${concept}` }).click();
    await page.getByRole("dialog", { name: concept }).getByRole("button", { name: "Borrar concepto" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText(`¿Borrar «${concept}»?`);
    await dialog.getByRole("button", { name: "Borrar concepto" }).click();
    await expect(page.getByText(`Borraste «${concept}».`)).toBeVisible();
    await expect(row).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 3, name: category, exact: true })).toHaveCount(0);

    await page.reload();
    await expect(page.getByText(concept, { exact: true })).toHaveCount(0);
  });

  test("if saving a price fails, the sheet stays with what was typed and says why", { tag: "@mobile" }, async ({ page, allowConsole }) => {
    allowConsole.push(/ERR_FAILED/);
    await page.goto("/precios");
    const { concept, price } = CATALOG[0];
    await page.getByRole("button", { name: `Editar ${concept}` }).click();
    const form = page.getByRole("form", { name: `Editar ${concept}` });
    await form.getByLabel("Precio de venta").fill("77");
    await page.route("**/api/catalogo/*", (route) => route.abort("failed"));
    await form.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(form.getByRole("alert")).toContainText("Sin conexión");
    await expectInSight(form.getByRole("alert"));
    await expect(form.getByLabel("Precio de venta")).toHaveValue("77");
    await expect(form.getByLabel("Precio de venta")).toBeEditable();
    await expectNoHorizontalOverflow(page);
    await form.getByRole("button", { name: "Cancelar" }).click();
    await expect(form).toHaveCount(0);
    await expect(page.getByRole("button", { name: `Editar ${concept}` })).toContainText(mx0(price));
  });

  test("typing the first cost of a concept leaves its price alone", { tag: "@mobile" }, async ({ page, request }, info) => {
    const concept = `Pintura vinílica ${info.project.name}`;
    const made = await request.post("/api/catalogo", { data: { concept, category: "Pintura", unit: "m²", price: 35 } });
    expect(made.ok()).toBe(true);
    await page.goto("/precios");
    await page.getByRole("button", { name: `Editar ${concept}` }).click();
    const form = page.getByRole("form", { name: `Editar ${concept}` });
    const price = form.getByLabel("Precio de venta");
    const cost = form.getByLabel("Costo (opcional)");
    const increase = form.getByLabel("Aumento %");
    await expect(cost).toHaveValue("");
    await expect(price).toHaveValue("35");
    // Key by key: each digit on its own is already a cost.
    await cost.pressSequentially("15");
    await expect(price).toHaveValue("35");
    await expect(increase).toHaveValue("133.3");

    // Once the markup is theirs, the cost moves the price.
    await increase.fill("");
    await increase.pressSequentially("50");
    await expect(price).toHaveValue("22.5");
    await cost.fill("");
    await cost.pressSequentially("20");
    await expect(price).toHaveValue("30");
  });

  test("with bad signal, a concept being saved does not open again until it is known", { tag: "@mobile" }, async ({ page }) => {
    const { concept, price } = CATALOG[0];
    let answer = () => {};
    const signal = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/api/catalogo/*", async (route) => {
      await signal;
      await route.continue();
    });
    await page.goto("/precios");
    const row = page.getByRole("button", { name: `Editar ${concept}` });
    const form = page.getByRole("form", { name: `Editar ${concept}` });
    await row.click();
    await form.getByLabel("Precio de venta").fill(String(price + 150));
    await form.getByRole("button", { name: "Guardar cambios" }).click();
    // Deleting waits for the answer; closing does not.
    await expect(page.getByRole("button", { name: "Borrar concepto" })).toBeDisabled();
    await form.getByRole("button", { name: "Cerrar" }).click();
    await expect(form).toHaveCount(0);
    await expect(row).toContainText("Guardando…");
    await expect(row).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(form).toHaveCount(0);

    answer();
    await expect(page.getByText("Cambios guardados.")).toBeVisible();
    await expect(row).toContainText(mx0(price + 150));
    await row.click();
    await expect(form.getByLabel("Precio de venta")).toHaveValue(String(price + 150));
  });

  test("if the answer to a save is cut off with the sheet closed, a notice says so", { tag: "@mobile" }, async ({ page }) => {
    const { concept } = CATALOG[1];
    let answer = () => {};
    const signal = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/api/catalogo/*", async (route) => {
      await signal;
      await route.fulfill({ status: 200, contentType: "application/json", body: '{"concept":' });
    });
    await page.goto("/precios");
    const row = page.getByRole("button", { name: `Editar ${concept}` });
    const form = page.getByRole("form", { name: `Editar ${concept}` });
    await row.click();
    await form.getByRole("button", { name: "Guardar cambios" }).click();
    await form.getByRole("button", { name: "Cerrar" }).click();
    await expect(form).toHaveCount(0);
    answer();
    await expect(page.getByText("No sabemos si se guardó. Recarga la página para revisarlo.")).toBeVisible();
    await expect(row).not.toContainText("Guardando…");
  });

  test("canceling while the validator is still downloading drops the save", { tag: "@mobile" }, async ({ page, request }, info) => {
    const concept = `Sellado de juntas ${info.project.name}`;
    const made = await request.post("/api/catalogo", { data: { concept, category: "Pintura", unit: "m²", price: 40 } });
    expect(made.ok()).toBe(true);
    const validator = await holdValidator(page);
    const sent: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "PATCH") sent.push(r.url());
    });
    await page.goto("/precios");
    const row = page.getByRole("button", { name: `Editar ${concept}` });
    const form = page.getByRole("form", { name: `Editar ${concept}` });
    await row.click();
    await form.getByLabel("Precio de venta").fill("50");
    await form.getByRole("button", { name: "Guardar cambios" }).click();
    await validator.requested;
    await form.getByRole("button", { name: "Cancelar" }).click();
    await expect(form).toHaveCount(0);
    await expect(row).toContainText(mx0(40));

    // What is typed next is not lost when the validator arrives.
    await row.click();
    await form.getByLabel("Costo (opcional)").fill("15");
    await validator.release();
    await expect(form.getByLabel("Costo (opcional)")).toHaveValue("15");
    await expect(form.getByLabel("Precio de venta")).toHaveValue("40");
    expect(sent).toEqual([]);
    await form.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Cambios guardados.")).toBeVisible();
    expect(sent).toHaveLength(1);
    await page.reload();
    await expect(row).toContainText(mx0(40));
    await expect(row).toContainText(`Ganas ${mx2(25)}`);
  });

  test("closing the sheet while the validator is still downloading keeps the concept busy until it is saved", { tag: "@mobile" }, async ({ page, request }, info) => {
    const concept = `Sellado de grietas ${info.project.name}`;
    const made = await request.post("/api/catalogo", { data: { concept, category: "Pintura", unit: "m²", price: 40 } });
    expect(made.ok()).toBe(true);
    const validator = await holdValidator(page);
    await page.goto("/precios");
    const row = page.getByRole("button", { name: `Editar ${concept}` });
    const form = page.getByRole("form", { name: `Editar ${concept}` });
    await row.click();
    await form.getByLabel("Precio de venta").fill("50");
    await form.getByRole("button", { name: "Guardar cambios" }).click();
    await validator.requested;
    await expect(page.getByRole("button", { name: "Borrar concepto" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(form).toHaveCount(0);
    await expect(row).toContainText("Guardando…");
    await page.keyboard.press("Enter");
    await expect(form).toHaveCount(0);

    await validator.release();
    await expect(page.getByText("Cambios guardados.")).toBeVisible();
    await expect(row).toContainText(mx0(50));
  });

  test("nothing can be typed over a price that is being saved, not even while the validator downloads", { tag: "@mobile" }, async ({ page, request }, info) => {
    const concept = `Sellado de domos ${info.project.name}`;
    const made = await request.post("/api/catalogo", { data: { concept, category: "Pintura", unit: "m²", price: 40 } });
    expect(made.ok()).toBe(true);
    const validator = await holdValidator(page);
    await page.goto("/precios");
    const row = page.getByRole("button", { name: `Editar ${concept}` });
    const form = page.getByRole("form", { name: `Editar ${concept}` });
    const price = form.getByLabel("Precio de venta");
    await row.click();
    await form.getByRole("button", { name: "Nombre, categoría y unidad" }).click();
    await price.fill("50");
    await form.getByRole("button", { name: "Guardar cambios" }).click();
    await validator.requested;

    // Typed by hand: `fill` would wait for the field to be free.
    await price.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("60");
    await page.keyboard.press("Enter");
    await expect(price).toHaveValue("50");
    for (const field of ["Costo (opcional)", "Aumento %", "Concepto", "Categoría", "Unidad"]) {
      await expect(form.getByLabel(field, { exact: true }), field).not.toBeEditable();
    }

    await validator.release();
    await expect(page.getByText("Cambios guardados.")).toBeVisible();
    await expect(form).toHaveCount(0);
    await expect(row).toContainText(mx0(50));
    // Once it is saved it can be changed again.
    await row.click();
    await price.fill("60");
    await form.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(row).toContainText(mx0(60));
  });

  test("imports a pasted list with a preview of valid rows and rows with errors", async ({ page }, info) => {
    const category = `Refrigeración ${info.project.name}`;
    const a = `Carga de gas R410 ${info.project.name}`;
    const b = `Mantenimiento de minisplit ${info.project.name}`;
    await page.goto("/precios");

    // Pasting a list is rarely used: it is closed until opened.
    await expect(page.getByLabel("Lista para pegar")).toBeHidden();
    await openAddPrices(page, /Pegar una lista/);
    const list = page.getByLabel("Lista para pegar");
    await list.fill(
      [
        "Concepto\tUnidad\tPrecio\tCategoría\tCosto",
        `${a}\tkg\t$450\t${category}\t300`,
        `${b}\tservicio\t650\t${category}`,
        "Sin precio\tservicio",
      ].join("\n")
    );

    const view = page.getByTestId("preview");
    await expect(view).toContainText("2 filas listas · 1 con error");
    await expect(view).toContainText("con encabezado");
    await expect(view.getByRole("list", { name: "Filas que se van a cargar" })).toContainText(a);
    await expect(view.getByRole("list", { name: "Filas con error" })).toContainText("Fila 4: Falta el precio.");

    await page.getByRole("button", { name: "Cargar 2 conceptos" }).click();
    await expect(page.getByText("Se cargaron 2 conceptos; 1 fila quedó fuera.")).toBeVisible();
    await expect(list).toHaveValue("");
    await expect(page.getByRole("heading", { level: 3, name: category, exact: true })).toBeVisible();

    await page.reload();
    const rowA = page.getByTestId("concept").filter({ has: page.getByText(a, { exact: true }) });
    await expect(rowA).toContainText(mx0(450));
    await expect(rowA).toContainText("por kg");
    await expect(page.getByTestId("concept").filter({ has: page.getByText(b, { exact: true }) })).toContainText(mx0(650));
  });
});

/** Keeps every microphone the page opens, and answers whether each one is still on. */
async function watchMicrophone(page: Page) {
  await page.addInitScript(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const tracks: MediaStreamTrack[] = [];
    Object.assign(window, { micTracks: tracks });
    navigator.mediaDevices.getUserMedia = async (wanted) => {
      const stream = await real(wanted);
      tracks.push(...stream.getTracks());
      return stream;
    };
  });
  return () => page.evaluate(() => (window as unknown as { micTracks: MediaStreamTrack[] }).micTracks.map((t) => t.readyState));
}

test.describe("Reading prices from a photo or a dictation", () => {
  test("a photo is reviewed before saving and a price that was not read is never made up", async ({ page }, info) => {
    const suffix = ` foto ${info.project.name}`;
    await mockReading(page, suffix);
    await page.goto("/precios");
    await openAddPrices(page, /Foto, PDF o voz/);
    const request = page.waitForRequest("**/api/catalogo/leer");
    await page.getByTestId("price-reader").locator('input[type="file"][multiple]').setInputFiles("public/ejemplo/azotea-mini.jpg");
    expect((await request).postData() ?? "").toContain('name="photos"');

    const review = page.getByTestId("read-review");
    await expect(review.getByRole("heading", { name: "Revisa antes de guardar" })).toBeFocused();
    await expect(review).toContainText("1 completa · 1 por completar");
    const price = review.getByLabel(`Precio de Sellado de domo${suffix}`);
    await expect(price).toHaveValue("");
    await expect(review).toContainText("Falta el precio.");
    await expectNoHorizontalOverflow(page);

    // What is ready can be saved now; what is missing something stays.
    await review.getByRole("button", { name: "Guardar 1 precio" }).click();
    await expect(page.getByTestId("read-row")).toHaveCount(1);
    await price.fill("850");
    await review.getByRole("button", { name: "Guardar 1 precio" }).click();
    await expect(review).toHaveCount(0);

    await page.reload();
    const row = (concept: string) => page.getByTestId("concept").filter({ has: page.getByText(concept, { exact: true }) });
    await expect(row(`Impermeabilizante acrílico${suffix}`)).toContainText(mx0(185));
    await expect(row(`Sellado de domo${suffix}`)).toContainText(mx0(850));
  });

  test("a dictation shows what was heard, and discarding can be undone", async ({ page }) => {
    await mockReading(page, " voz", { heard: "impermeabilizante acrílico, metro, ciento ochenta y cinco" });
    await page.goto("/precios");
    await openAddPrices(page, /Foto, PDF o voz/);
    await page.getByRole("button", { name: /Dictar precios/ }).click();
    await expect(page.getByText(/^Grabando 0:0[1-9]/)).toBeVisible();
    const request = page.waitForRequest("**/api/catalogo/leer");
    await page.getByRole("button", { name: "Terminar y leer" }).click();
    expect((await request).postDataBuffer()?.includes('name="audio"')).toBe(true);

    const review = page.getByTestId("read-review");
    await expect(review).toContainText("Escuché: «impermeabilizante acrílico, metro, ciento ochenta y cinco»");
    await review.getByRole("button", { name: "Descartar" }).click();
    await expect(review).toHaveCount(0);
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect(page.getByTestId("read-row")).toHaveCount(2);
  });

  test("closing while dictating turns the microphone off, also after a save", { tag: "@mobile" }, async ({ page }, info) => {
    const micTracks = await watchMicrophone(page);
    await mockReading(page, "", {
      rows: [{ concept: `Lavado de cisterna ${info.project.name}`, unit: "pieza", price: 640, category: "Plomería" }],
    });
    await page.goto("/precios");
    await openAddPrices(page, /Foto, PDF o voz/);
    const dictate = async () => {
      await page.getByRole("button", { name: /Dictar precios/ }).click();
      await expect(page.getByText(/^Grabando 0:0[1-9]/)).toBeVisible();
    };
    const close = page.getByRole("button", { name: "Cerrar", exact: true });
    await dictate();
    expect(await micTracks()).toEqual(["live"]);
    await close.click();
    await expect.poll(micTracks).toEqual(["ended"]);

    await openAddPrices(page, /Foto, PDF o voz/);
    await dictate();
    await page.getByRole("button", { name: "Terminar y leer" }).click();
    await page.getByTestId("read-review").getByRole("button", { name: "Guardar 1 precio" }).click();
    await expect(page.getByTestId("read-review")).toHaveCount(0);

    await dictate();
    expect(await micTracks()).toEqual(["ended", "ended", "live"]);
    await close.click();
    await expect.poll(micTracks).toEqual(["ended", "ended", "ended"]);
  });

  // The section takes 150 ms to close: the panel is hidden before, during and near the end.
  for (const pause of [0, 50, 100, 140]) {
    test(`closing the section and, ${pause} ms later, the panel turns the microphone off and sends nothing`, { tag: "@mobile" }, async ({ page }) => {
      const micTracks = await watchMicrophone(page);
      let sent = 0;
      await page.route("**/api/catalogo/leer", (route) => {
        sent++;
        return route.fulfill({ json: { rows: [] } });
      });
      await page.clock.install();
      await page.goto("/precios");
      await openAddPrices(page, /Foto, PDF o voz/);
      await page.getByRole("button", { name: /Dictar precios/ }).click();
      await expect(page.getByText(/^Grabando 0:0[1-9]/)).toBeVisible();
      const section = page.getByRole("button", { name: /Foto, PDF o voz/ });
      // Both taps inside the page: a trip to the browser for each would make the pause longer.
      await section.evaluate(async (el: HTMLElement, ms) => {
        const close = [...document.querySelectorAll("button")].find((b) => b.textContent === "Cerrar")!;
        el.click();
        await new Promise((resolve) => setTimeout(resolve, ms));
        close.click();
      }, pause);
      await expect(section).toBeHidden();
      await expect.soft.poll(micTracks, { timeout: 2000 }).toEqual(["ended"]);
      // A recording ends by itself, and is sent, at 120 s.
      await page.clock.fastForward(121_000);
      await page.waitForTimeout(500);
      expect(sent).toBe(0);
    });
  }

  test("a microphone allowed after closing the panel does not stay on", { tag: "@mobile" }, async ({ page }) => {
    const micTracks = await watchMicrophone(page);
    await page.addInitScript(() => {
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      const allowed = new Promise<void>((resolve) => Object.assign(window, { allowMicrophone: resolve }));
      navigator.mediaDevices.getUserMedia = async (wanted) => {
        await allowed;
        return real(wanted);
      };
    });
    await page.goto("/precios");
    await openAddPrices(page, /Foto, PDF o voz/);
    await page.getByRole("button", { name: /Dictar precios/ }).click();
    await page.getByRole("button", { name: "Cerrar", exact: true }).click();
    await page.evaluate(() => (window as unknown as { allowMicrophone: () => void }).allowMicrophone());
    await expect.poll(micTracks).toEqual(["ended"]);
  });

  test("a microphone denied after closing the panel leaves no error for the next time", { tag: "@mobile" }, async ({ page }) => {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () =>
        new Promise((_, reject) => Object.assign(window, { denyMicrophone: () => reject(new DOMException("Permission denied", "NotAllowedError")) }));
    });
    await page.goto("/precios");
    await openAddPrices(page, /Foto, PDF o voz/);
    await page.getByRole("button", { name: /Dictar precios/ }).click();
    await page.getByRole("button", { name: "Cerrar", exact: true }).click();
    await page.evaluate(() => (window as unknown as { denyMicrophone: () => void }).denyMicrophone());
    await openAddPrices(page, /Foto, PDF o voz/);
    const reader = page.getByTestId("price-reader");
    await expect(reader.getByRole("button", { name: /Dictar precios/ })).toBeVisible();
    // The old panel finishes closing when it is shown again: the error must not come with it.
    await page.waitForTimeout(400);
    await expect(reader.getByRole("alert")).toHaveCount(0);
  });

  test("closing the panel while a dictation is read cancels it, and the panel stays closed", { tag: "@mobile" }, async ({ page }) => {
    const micTracks = await watchMicrophone(page);
    let answer = () => {};
    const gate = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/api/catalogo/leer", async (route) => {
      await gate;
      // Canceled, there is nobody to answer.
      await route.fulfill({ json: { rows: [{ concept: "Lectura cancelada", unit: "pieza", price: 100, category: "Pintura" }] } }).catch(() => {});
    });
    const canceled: string[] = [];
    page.on("requestfailed", (r) => canceled.push(new URL(r.url()).pathname));
    await page.goto("/precios");
    await openAddPrices(page, /Foto, PDF o voz/);
    await page.getByRole("button", { name: /Dictar precios/ }).click();
    await expect(page.getByText(/^Grabando 0:0[1-9]/)).toBeVisible();
    const request = page.waitForRequest("**/api/catalogo/leer");
    await page.getByRole("button", { name: "Terminar y leer" }).click();
    await request;
    await expect(page.getByText("Escuchando tus precios…")).toBeVisible();
    await page.getByRole("button", { name: "Cerrar", exact: true }).click();

    const panel = page.getByRole("group", { name: "Agregar precios" });
    await expect.soft.poll(() => canceled, { timeout: 2000 }).toContain("/api/catalogo/leer");
    answer();
    await page.waitForTimeout(700);
    await expect(panel).toBeHidden();
    await expect(page.getByTestId("read-review")).toHaveCount(0);
    expect(await micTracks()).toEqual(["ended"]);

    // Opening it again starts over.
    await openAddPrices(page, /Foto, PDF o voz/);
    await expect(page.getByRole("button", { name: /Dictar precios/ })).toBeVisible();
    await expect(page.getByTestId("read-review")).toHaveCount(0);
  });

  test("closing the panel while it saves leaves it closed, and what is missing waits there", { tag: "@mobile" }, async ({ page }, info) => {
    await mockReading(page, ` cierre ${info.project.name}`);
    let save = () => {};
    const gate = new Promise<void>((resolve) => (save = resolve));
    await page.route("**/api/catalogo/importar", async (route) => {
      await gate;
      await route.continue();
    });
    await page.goto("/precios");
    await openAddPrices(page, /Foto, PDF o voz/);
    await page.getByTestId("price-reader").locator('input[type="file"][multiple]').setInputFiles("public/ejemplo/azotea-mini.jpg");
    await page.getByTestId("read-review").getByRole("button", { name: "Guardar 1 precio" }).click();
    await page.getByRole("button", { name: "Cerrar", exact: true }).click();
    const panel = page.getByRole("group", { name: "Agregar precios" });
    await expect(panel).toBeHidden();
    save();
    await expect(page.getByTestId("concept").filter({ hasText: `Impermeabilizante acrílico cierre ${info.project.name}` })).toBeVisible();
    await page.waitForTimeout(300);
    await expect(panel).toBeHidden();
    await page.getByRole("button", { name: "Agregar", exact: true }).click();
    await expect(page.getByTestId("read-row")).toHaveCount(1);
  });

  test("undoing a discarded list opens the closed panel again", { tag: "@mobile" }, async ({ page }) => {
    await mockReading(page, " deshacer");
    await page.goto("/precios");
    await openAddPrices(page, /Foto, PDF o voz/);
    await page.getByTestId("price-reader").locator('input[type="file"][multiple]').setInputFiles("public/ejemplo/azotea-mini.jpg");
    await page.getByTestId("read-review").getByRole("button", { name: "Descartar" }).click();
    await page.getByRole("button", { name: "Cerrar", exact: true }).click();
    await expect(page.getByRole("group", { name: "Agregar precios" })).toBeHidden();
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect(page.getByTestId("read-row").first()).toBeVisible();
    await expect(page.getByTestId("read-row")).toHaveCount(2);
  });

  test("without an AI key or without a connection it says what to do, and nothing is lost", async ({ page, allowConsole }) => {
    allowConsole.push(/status of 503/, /ERR_INTERNET_DISCONNECTED|ERR_FAILED/);
    await page.goto("/precios");
    await openAddPrices(page, /Foto, PDF o voz/);
    const reader = page.getByTestId("price-reader");
    // The E2E server has no key: this is the real answer.
    await reader.locator('input[type="file"][multiple]').setInputFiles("public/ejemplo/azotea-mini.jpg");
    await expect(reader.getByRole("alert")).toContainText("Mientras, pega tu lista o agrega los conceptos uno por uno.");

    await page.route("**/api/catalogo/leer", (route) => route.abort());
    await reader.getByRole("button", { name: "Intentar de nuevo" }).click();
    await expect(reader.getByRole("alert")).toContainText("Revisa tu internet");

    // With the connection back, the same photo is sent again.
    await page.unroute("**/api/catalogo/leer");
    await mockReading(page, " reintento");
    await reader.getByRole("button", { name: "Intentar de nuevo" }).click();
    await expect(page.getByTestId("read-row")).toHaveCount(2);
  });

  test("a concept that is already in the list keeps its price unless the person changes it", { tag: "@mobile" }, async ({ page }, info) => {
    const added = `Puerta de tambor ${info.project.name}`;
    await mockReading(page, "", {
      rows: [
        { concept: added, unit: "pieza", price: 1850.5, category: "Carpintería", unclear: true },
        // The AI put them in another category; in the list they are in Pintura.
        { concept: "Resane y plastecido de muros", unit: "m²", price: 150, category: "General" },
        { concept: "Pintura de esmalte en herrería", unit: "m²", price: 200, category: "Herrería" },
      ],
    });
    await page.goto("/precios");
    await openAddPrices(page, /Foto, PDF o voz/);
    await page.getByTestId("price-reader").locator('input[type="file"][multiple]').setInputFiles("e2e/fixtures/price-list.jpg");

    const review = page.getByTestId("read-review");
    await expect(review).toContainText("1 completa · 2 ya en tu lista");
    await expect(review).toContainText(`Ya está en tu lista, en Pintura, a ${mx2(120)} por m².`);
    await expect(review).toContainText("El concepto no se leyó bien. Compáralo con tu hoja.");
    const change = review.getByRole("button", { name: `Cambiar a ${mx2(150)} por m² , Resane y plastecido de muros` });
    await expect(change).toHaveAttribute("aria-pressed", "false");
    await change.focus();
    await page.keyboard.press("Space");
    await expect(change).toHaveAttribute("aria-pressed", "true");
    await expectNoHorizontalOverflow(page);
    await review.getByRole("button", { name: "Guardar 2 precios" }).click();
    await expect(page.getByText("Se cargó 1 concepto. Cambió 1 precio.")).toBeVisible();
    await expect(review).toHaveCount(0);
    // What was not decided can come back without reading the photo again.
    await expect(page.getByText("1 concepto se quedó con el precio que ya tenía.")).toBeVisible();
    await page.getByRole("button", { name: "Revisar", exact: true }).click();
    await expect(page.getByTestId("read-row")).toHaveCount(1);
    await expect(review).toContainText("Ya está en tu lista, en Pintura,");
    await expect(review.getByRole("button", { name: "Elige qué cambiar" })).toBeDisabled();

    const row = (concept: string) => page.getByTestId("concept").filter({ has: page.getByText(concept, { exact: true }) });
    await expect(row("Resane y plastecido de muros")).toContainText(mx0(150));
    await page.reload();
    await expect(row("Resane y plastecido de muros")).toContainText(mx0(150));
    await expect(row("Resane y plastecido de muros")).toContainText(`Ganas ${mx2(78)} (52%)`);
    await expect(row("Pintura de esmalte en herrería")).toContainText(mx0(150));
    await expect(row(added)).toHaveCount(1);
  });

  test("a PDF is sent as photos of its pages, and one that does not open says what to do", async ({ page }) => {
    await mockReading(page, " pdf");
    await page.goto("/precios");
    await openAddPrices(page, /Foto, PDF o voz/);
    const reader = page.getByTestId("price-reader");
    const files = reader.locator('input[type="file"][multiple]');
    await files.setInputFiles({ name: "rota.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7 nada") });
    await expect(reader.getByRole("alert")).toContainText("No pude abrir el PDF. Manda una foto de las hojas con precios.");
    await reader.getByRole("button", { name: "Usar otra foto o dictar" }).click();
    await files.setInputFiles("e2e/fixtures/locked.pdf");
    await expect(reader.getByRole("alert")).toContainText("El PDF tiene contraseña.");
    await reader.getByRole("button", { name: "Usar otra foto o dictar" }).click();

    const request = page.waitForRequest("**/api/catalogo/leer");
    await files.setInputFiles("e2e/fixtures/old-quote.pdf");
    const body = (await request).postDataBuffer()!;
    expect(body.includes('filename="hoja-1.jpg"')).toBe(true);
    expect(body.includes("image/jpeg")).toBe(true);
    expect(body.includes("%PDF")).toBe(false);
    // A blank page would weigh much less: the text was drawn.
    expect(body.length).toBeGreaterThan(30_000);
    await expect(page.getByTestId("read-row")).toHaveCount(2);
  });

  test("a scanned PDF does not come out blank, and canceling the reading leaves no error", async ({ page }) => {
    await page.route("**/api/catalogo/leer", () => {});
    await page.goto("/precios");
    await openAddPrices(page, /Foto, PDF o voz/);
    const reader = page.getByTestId("price-reader");
    const request = page.waitForRequest("**/api/catalogo/leer");
    // One page as a fax (CCITT) and one as JPEG 2000: what scanners save, and what needs its own decoder.
    await reader.locator('input[type="file"][multiple]').setInputFiles("e2e/fixtures/scanned-list.pdf");
    const pages = (await request).postDataBuffer()!.toString("latin1").split('filename="hoja-').slice(1);
    expect(pages).toHaveLength(2);
    // Without the decoders both pages are blank and weigh about 8 kB.
    for (const photo of pages) expect(photo.length).toBeGreaterThan(30_000);

    await reader.getByRole("button", { name: "Cancelar" }).click();
    await expect(reader.getByText("Dictar precios")).toBeVisible();
    await expect(reader.getByRole("alert")).toHaveCount(0);
  });

  test("with the limit reached it offers another way, and a list already loaded says so", async ({ page, allowConsole }) => {
    allowConsole.push(/status of 429/);
    await page.route("**/api/catalogo/leer", (route) =>
      route.fulfill({ status: 429, json: { error: "Llegaste al máximo de usos de la IA por día." } })
    );
    await page.goto("/precios");
    await openAddPrices(page, /Foto, PDF o voz/);
    const reader = page.getByTestId("price-reader");
    await reader.locator('input[type="file"][multiple]').setInputFiles("e2e/fixtures/price-list.jpg");
    await expect(reader.getByRole("alert")).toContainText(
      "Llegaste al máximo de usos de la IA por día. Mientras, pega tu lista o agrega los conceptos uno por uno."
    );

    await page.unroute("**/api/catalogo/leer");
    await mockReading(page, "", { rows: [], warning: "Todo lo que leí ya está en tu lista con el mismo precio." });
    await reader.getByRole("button", { name: "Intentar de nuevo" }).click();
    await expect(reader.getByRole("status")).toContainText("Todo lo que leí ya está en tu lista");
    await expect(page.getByTestId("read-review")).toHaveCount(0);
  });
});

test.describe("Mi negocio (/negocio)", () => {
  test("changes the details and they show on the client's page; a mistyped CLABE is flagged", { tag: "@smoke" }, async ({ page, client }, info) => {
    await page.goto("/negocio");
    const form = page.getByRole("form", { name: "Datos del negocio" });
    await expect(form.getByLabel("Nombre del negocio")).toHaveValue("Impermeabilizaciones Valenzuela");

    await form.getByLabel("CLABE (opcional)").fill("032180000118359710");
    await form.getByRole("button", { name: "Guardar datos" }).click();
    await expect(form.getByLabel("CLABE (opcional)")).toHaveAttribute("aria-invalid", "true");
    await form.getByLabel("CLABE (opcional)").fill("032 180 00011835971 9");
    await form.getByLabel("Banco (opcional)").fill(`Banco ${info.project.name}`);
    await form.getByRole("button", { name: "Guardar datos" }).click();
    await expect(page.getByText("Datos del negocio guardados.")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await client.goto(`/pagar/${ID.aceptada}`);
    await expect(client.getByText(`Banco ${info.project.name}`)).toBeVisible();

    await form.getByLabel("Banco (opcional)").fill("BBVA");
    // Without waiting for the response, the reload may arrive before the save.
    const saved = page.waitForResponse((r) => r.request().method() !== "GET" && r.url().includes("/api/") && r.ok());
    await form.getByRole("button", { name: "Guardar datos" }).click();
    await saved;
    await page.reload();
    await expect(form.getByLabel("Banco (opcional)")).toHaveValue("BBVA");
  });

  test("if saving fails, the reason is in sight and nothing that was written is lost", { tag: "@mobile" }, async ({ page, allowConsole, isMobile }) => {
    allowConsole.push(/ERR_FAILED/);
    if (isMobile) await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/negocio");
    const form = page.getByRole("form", { name: "Datos del negocio" });
    await form.getByLabel("Ciudad").fill("Tonalá, Jalisco");
    await page.route("**/api/negocio", (route) => (route.request().method() === "GET" ? route.continue() : route.abort("failed")));
    await form.getByRole("button", { name: "Guardar datos" }).click();
    await expect(form.getByRole("alert")).toBeVisible();
    await expectInSight(form.getByRole("alert"));
    await expect(form.getByLabel("Ciudad")).toHaveValue("Tonalá, Jalisco");
  });
});
