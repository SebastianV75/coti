import { CATALOG, categoriesOf } from "../lib/catalog";
import { expect, expectNoHorizontalOverflow, mx0, mx2, test } from "./base";

// The two projects (desktop and phone) share the account and its list, so each
// test uses names with the project to avoid colliding with what the other run added.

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
      await expect(row.getByRole("button", { name: `Borrar ${p.concept}` })).toBeVisible();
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
    await page.getByRole("button", { name: /Agregar un concepto/ }).click();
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
    await expect(row).toContainText(`Costo ${mx2(1900)} · Ganancia ${mx2(950)} (33% del precio)`);

    // Editing: when the price changes, the markup is recalculated.
    await row.getByRole("button", { name: `Editar ${concept}` }).click();
    const editMode = page.getByRole("form", { name: `Editar ${concept}` });
    await editMode.getByLabel("Precio de venta").fill("3100");
    await expect(editMode.getByLabel("Aumento %")).toHaveValue("63.2");
    await editMode.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Cambios guardados.")).toBeVisible();
    await expect(row).toContainText(mx0(3100));

    // It is saved on the server.
    await page.reload();
    await expect(row).toContainText(mx0(3100));

    await row.getByRole("button", { name: `Borrar ${concept}` }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText(`¿Borrar «${concept}»?`);
    await dialog.getByRole("button", { name: "Borrar concepto" }).click();
    await expect(page.getByText(`Borraste «${concept}».`)).toBeVisible();
    await expect(row).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 3, name: category, exact: true })).toHaveCount(0);

    await page.reload();
    await expect(page.getByText(concept, { exact: true })).toHaveCount(0);
  });

  test("imports a pasted list with a preview of valid rows and rows with errors", async ({ page }, info) => {
    const category = `Refrigeración ${info.project.name}`;
    const a = `Carga de gas R410 ${info.project.name}`;
    const b = `Mantenimiento de minisplit ${info.project.name}`;
    await page.goto("/precios");

    // Pasting a list is rarely used: it is closed until opened.
    await expect(page.getByLabel("Lista para pegar")).toBeHidden();
    await page.getByRole("button", { name: /Pegar una lista/ }).click();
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

    await client.goto("/pagar/e2e-aceptada");
    await expect(client.getByText(`Banco ${info.project.name}`)).toBeVisible();

    await form.getByLabel("Banco (opcional)").fill("BBVA");
    // Without waiting for the response, the reload may arrive before the save.
    const saved = page.waitForResponse((r) => r.request().method() !== "GET" && r.url().includes("/api/") && r.ok());
    await form.getByRole("button", { name: "Guardar datos" }).click();
    await saved;
    await page.reload();
    await expect(form.getByLabel("Banco (opcional)")).toHaveValue("BBVA");
  });
});
