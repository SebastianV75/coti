import { CATALOG, categoriesOf } from "../lib/catalog";
import { expect, expectNoHorizontalOverflow, mx0, mx2, test } from "./base";

// Los dos proyectos (escritorio y celular) comparten la cuenta y su lista, así que cada
// prueba usa nombres con el proyecto para no chocar con lo que agregó la otra corrida.

test.describe("Mis precios (/precios)", () => {
  test("muestra la lista por categoría, con unidad y precio, y cada concepto se puede cambiar", async ({ page }) => {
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
      const row = page.getByTestId("concepto").filter({ has: page.getByText(p.concept, { exact: true }) });
      await expect(row, p.concept).toBeVisible();
      await expect(row).toContainText(mx0(p.price));
      await expect(row).toContainText(`por ${p.unit}`);
      await expect(row.getByRole("button", { name: `Editar ${p.concept}` })).toBeVisible();
      await expect(row.getByRole("button", { name: `Borrar ${p.concept}` })).toBeVisible();
    }
    await expectNoHorizontalOverflow(page);
  });

  test("el buscador filtra la lista por concepto o categoría", async ({ page }) => {
    await page.goto("/precios");
    const search = page.getByRole("searchbox", { name: "Buscar en tu lista" });
    await search.fill("plomeria");
    await expect(page.getByRole("heading", { level: 3, name: "Plomería", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 3, name: "Pintura", exact: true })).toHaveCount(0);

    await search.fill("esmalte");
    await expect(page.getByTestId("concepto")).toHaveCount(1);
    await expect(page.getByTestId("concepto")).toContainText("Pintura de esmalte en herrería");

    await search.fill("zzz");
    await expect(page.getByText("Nada en tu lista se llama «zzz».")).toBeVisible();
    await page.getByRole("button", { name: "Borrar la búsqueda" }).click();
    await expect(search).toHaveValue("");
    await expect(page.getByRole("heading", { level: 3, name: "Pintura", exact: true })).toBeVisible();
  });

  test("agrega un concepto en una categoría nueva, lo edita y lo borra", async ({ page }, info) => {
    const category = `Climas ${info.project.name}`;
    const concept = `Instalación de minisplit 1 ton ${info.project.name}`;
    await page.goto("/precios");

    // Con la lista llena, agregar queda cerrado para que la lista se vea primero.
    await expect(page.getByRole("form", { name: "Agregar concepto" })).toHaveCount(0);
    await page.getByRole("button", { name: /Agregar un concepto/ }).click();
    const created = page.getByRole("form", { name: "Agregar concepto" });
    await created.getByLabel("Concepto", { exact: true }).fill(concept);
    await created.getByLabel("Categoría", { exact: true }).fill(category);
    await created.getByLabel("Unidad").selectOption("servicio");
    await created.getByLabel("Costo (opcional)").fill("1900");
    await created.getByLabel("Aumento %").fill("50");
    // El precio sugerido sale del costo y el aumento.
    await expect(created.getByLabel("Precio de venta")).toHaveValue("2850");
    await created.getByRole("button", { name: "Agregar a mi lista" }).click();

    await expect(page.getByText(`Agregaste «${concept}» en ${category}.`)).toBeVisible();
    await expect(page.getByRole("heading", { level: 3, name: category, exact: true })).toBeVisible();
    const row = page.getByTestId("concepto").filter({ has: page.getByText(concept, { exact: true }) });
    await expect(row).toContainText(mx0(2850));
    await expect(row).toContainText("por servicio");
    await expect(row).toContainText(`Costo ${mx2(1900)} · Ganancia ${mx2(950)} (33% del precio)`);

    // Editar: al cambiar el precio se recalcula el aumento.
    await row.getByRole("button", { name: `Editar ${concept}` }).click();
    const editMode = page.getByRole("form", { name: `Editar ${concept}` });
    await editMode.getByLabel("Precio de venta").fill("3100");
    await expect(editMode.getByLabel("Aumento %")).toHaveValue("63.2");
    await editMode.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Cambios guardados.")).toBeVisible();
    await expect(row).toContainText(mx0(3100));

    // Queda guardado en el servidor.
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

  test("importa una lista pegada con vista previa de filas válidas y con error", async ({ page }, info) => {
    const category = `Refrigeración ${info.project.name}`;
    const a = `Carga de gas R410 ${info.project.name}`;
    const b = `Mantenimiento de minisplit ${info.project.name}`;
    await page.goto("/precios");

    // Pegar una lista se usa poco: está cerrada hasta que se abre.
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

    const view = page.getByTestId("vista-previa");
    await expect(view).toContainText("2 filas listas · 1 con error");
    await expect(view).toContainText("con encabezado");
    await expect(view.getByRole("list", { name: "Filas que se van a cargar" })).toContainText(a);
    await expect(view.getByRole("list", { name: "Filas con error" })).toContainText("Fila 4: Falta el precio.");

    await page.getByRole("button", { name: "Cargar 2 conceptos" }).click();
    await expect(page.getByText("Se cargaron 2 conceptos; 1 fila quedó fuera.")).toBeVisible();
    await expect(list).toHaveValue("");
    await expect(page.getByRole("heading", { level: 3, name: category, exact: true })).toBeVisible();

    await page.reload();
    const rowA = page.getByTestId("concepto").filter({ has: page.getByText(a, { exact: true }) });
    await expect(rowA).toContainText(mx0(450));
    await expect(rowA).toContainText("por kg");
    await expect(page.getByTestId("concepto").filter({ has: page.getByText(b, { exact: true }) })).toContainText(mx0(650));
  });
});

test.describe("Mi negocio (/negocio)", () => {
  test("cambia los datos y salen en la página del cliente; una CLABE mal escrita se avisa", async ({ page, client }, info) => {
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
    // Sin esperar la respuesta, la recarga puede llegar antes que el guardado.
    const saved = page.waitForResponse((r) => r.request().method() !== "GET" && r.url().includes("/api/") && r.ok());
    await form.getByRole("button", { name: "Guardar datos" }).click();
    await saved;
    await page.reload();
    await expect(form.getByLabel("Banco (opcional)")).toHaveValue("BBVA");
  });
});
