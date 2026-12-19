import { CATALOG, categoriasDe } from "../lib/catalog";
import { expect, expectNoHorizontalOverflow, mx0, mx2, test } from "./base";

// Los dos proyectos (escritorio y celular) comparten la cuenta y su lista, así que cada
// prueba usa nombres con el proyecto para no chocar con lo que agregó la otra corrida.

test.describe("Mis precios (/precios)", () => {
  test("muestra la lista por categoría, con unidad y precio, y cada concepto se puede cambiar", async ({ page }) => {
    await page.goto("/precios");
    await expect(page.getByRole("heading", { level: 1, name: "Lo que Coti usa para cotizar." })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mis precios" })).toHaveAttribute(
      "aria-current",
      "page"
    );

    for (const categoria of categoriasDe(CATALOG)) {
      await expect(page.getByRole("heading", { level: 3, name: categoria, exact: true })).toBeVisible();
    }

    for (const p of CATALOG) {
      const fila = page.getByTestId("concepto").filter({ has: page.getByText(p.concepto, { exact: true }) });
      await expect(fila, p.concepto).toBeVisible();
      await expect(fila).toContainText(mx0(p.precio));
      await expect(fila).toContainText(`por ${p.unidad}`);
      await expect(fila.getByRole("button", { name: `Editar ${p.concepto}` })).toBeVisible();
      await expect(fila.getByRole("button", { name: `Borrar ${p.concepto}` })).toBeVisible();
    }
    await expectNoHorizontalOverflow(page);
  });

  test("el buscador filtra la lista por concepto o categoría", async ({ page }) => {
    await page.goto("/precios");
    const buscar = page.getByRole("searchbox", { name: "Buscar en tu lista" });
    await buscar.fill("plomeria");
    await expect(page.getByRole("heading", { level: 3, name: "Plomería", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 3, name: "Pintura", exact: true })).toHaveCount(0);

    await buscar.fill("esmalte");
    await expect(page.getByTestId("concepto")).toHaveCount(1);
    await expect(page.getByTestId("concepto")).toContainText("Pintura de esmalte en herrería");

    await buscar.fill("zzz");
    await expect(page.getByText("Nada en tu lista se llama «zzz».")).toBeVisible();
    await page.getByRole("button", { name: "Borrar la búsqueda" }).click();
    await expect(buscar).toHaveValue("");
    await expect(page.getByRole("heading", { level: 3, name: "Pintura", exact: true })).toBeVisible();
  });

  test("agrega un concepto en una categoría nueva, lo edita y lo borra", async ({ page }, info) => {
    const categoria = `Climas ${info.project.name}`;
    const concepto = `Instalación de minisplit 1 ton ${info.project.name}`;
    await page.goto("/precios");

    // Con la lista llena, agregar queda cerrado para que la lista se vea primero.
    await expect(page.getByRole("form", { name: "Agregar concepto" })).toHaveCount(0);
    await page.getByRole("button", { name: /Agregar un concepto/ }).click();
    const alta = page.getByRole("form", { name: "Agregar concepto" });
    await alta.getByLabel("Concepto", { exact: true }).fill(concepto);
    await alta.getByLabel("Categoría", { exact: true }).fill(categoria);
    await alta.getByLabel("Unidad").selectOption("servicio");
    await alta.getByLabel("Costo (opcional)").fill("1900");
    await alta.getByLabel("Aumento sobre costo %").fill("50");
    // El precio sugerido sale del costo y el aumento.
    await expect(alta.getByLabel("Precio de venta")).toHaveValue("2850");
    await alta.getByRole("button", { name: "Agregar a mi lista" }).click();

    await expect(page.getByText(`Agregaste «${concepto}» en ${categoria}.`)).toBeVisible();
    await expect(page.getByRole("heading", { level: 3, name: categoria, exact: true })).toBeVisible();
    const fila = page.getByTestId("concepto").filter({ has: page.getByText(concepto, { exact: true }) });
    await expect(fila).toContainText(mx0(2850));
    await expect(fila).toContainText("por servicio");
    await expect(fila).toContainText(`Costo ${mx2(1900)} · Ganancia ${mx2(950)} (33% del precio)`);

    // Editar: al cambiar el precio se recalcula el aumento.
    await fila.getByRole("button", { name: `Editar ${concepto}` }).click();
    const edicion = page.getByRole("form", { name: `Editar ${concepto}` });
    await edicion.getByLabel("Precio de venta").fill("3100");
    await expect(edicion.getByLabel("Aumento sobre costo %")).toHaveValue("63.2");
    await edicion.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Cambios guardados.")).toBeVisible();
    await expect(fila).toContainText(mx0(3100));

    // Queda guardado en el servidor.
    await page.reload();
    await expect(fila).toContainText(mx0(3100));

    await fila.getByRole("button", { name: `Borrar ${concepto}` }).click();
    const dialogo = page.getByRole("alertdialog");
    await expect(dialogo).toContainText(`¿Borrar «${concepto}»?`);
    await dialogo.getByRole("button", { name: "Borrar concepto" }).click();
    await expect(page.getByText(`Borraste «${concepto}».`)).toBeVisible();
    await expect(fila).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 3, name: categoria, exact: true })).toHaveCount(0);

    await page.reload();
    await expect(page.getByText(concepto, { exact: true })).toHaveCount(0);
  });

  test("importa una lista pegada con vista previa de filas válidas y con error", async ({ page }, info) => {
    const categoria = `Refrigeración ${info.project.name}`;
    const a = `Carga de gas R410 ${info.project.name}`;
    const b = `Mantenimiento de minisplit ${info.project.name}`;
    await page.goto("/precios");

    // Pegar una lista se usa poco: está cerrada hasta que se abre.
    await expect(page.getByLabel("Lista para pegar")).toBeHidden();
    await page.getByRole("button", { name: /Pegar una lista/ }).click();
    const lista = page.getByLabel("Lista para pegar");
    await lista.fill(
      [
        "Concepto\tUnidad\tPrecio\tCategoría\tCosto",
        `${a}\tkg\t$450\t${categoria}\t300`,
        `${b}\tservicio\t650\t${categoria}`,
        "Sin precio\tservicio",
      ].join("\n")
    );

    const vista = page.getByTestId("vista-previa");
    await expect(vista).toContainText("2 filas listas · 1 con error");
    await expect(vista).toContainText("con encabezado");
    await expect(vista.getByRole("list", { name: "Filas que se van a cargar" })).toContainText(a);
    await expect(vista.getByRole("list", { name: "Filas con error" })).toContainText("Fila 4: Falta el precio.");

    await page.getByRole("button", { name: "Cargar 2 conceptos" }).click();
    await expect(page.getByText("Se cargaron 2 conceptos; 1 fila quedó fuera.")).toBeVisible();
    await expect(lista).toHaveValue("");
    await expect(page.getByRole("heading", { level: 3, name: categoria, exact: true })).toBeVisible();

    await page.reload();
    const filaA = page.getByTestId("concepto").filter({ has: page.getByText(a, { exact: true }) });
    await expect(filaA).toContainText(mx0(450));
    await expect(filaA).toContainText("por kg");
    await expect(page.getByTestId("concepto").filter({ has: page.getByText(b, { exact: true }) })).toContainText(mx0(650));
  });
});

test.describe("Mi negocio (/negocio)", () => {
  test("cambia los datos y salen en la página del cliente; una CLABE mal escrita se avisa", async ({ page, cliente }, info) => {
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

    await cliente.goto("/pagar/e2e-aceptada");
    await expect(cliente.getByText(`Banco ${info.project.name}`)).toBeVisible();

    await form.getByLabel("Banco (opcional)").fill("BBVA");
    // Sin esperar la respuesta, la recarga puede llegar antes que el guardado.
    const guardado = page.waitForResponse((r) => r.request().method() !== "GET" && r.url().includes("/api/") && r.ok());
    await form.getByRole("button", { name: "Guardar datos" }).click();
    await guardado;
    await page.reload();
    await expect(form.getByLabel("Banco (opcional)")).toHaveValue("BBVA");
  });
});
