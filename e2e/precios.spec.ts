import { CATALOG, categoriasDe } from "../lib/catalog";
import { expect, expectNoHorizontalOverflow, mx0, mx2, test } from "./base";

// La suite corre con COTI_PROTECT_SEEDS sin definir: la protección de la demo está encendida.
// Los dos proyectos (escritorio y celular) comparten servidor y catalog.json, así que cada
// prueba usa nombres con el proyecto para no chocar con lo que agregó la otra corrida.

test.describe("Mis precios (/precios)", () => {
  test("carga el catálogo por categoría y marca los conceptos de ejemplo", async ({ page }) => {
    await page.goto("/precios");
    await expect(page.getByRole("heading", { level: 1, name: "Lo que Coti usa para cotizar." })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mis precios" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    await expect(page.getByText("Estás en la demo pública")).toBeVisible();

    for (const categoria of categoriasDe(CATALOG)) {
      await expect(page.getByRole("heading", { level: 3, name: categoria, exact: true })).toBeVisible();
    }

    for (const p of CATALOG) {
      const fila = page.getByTestId("concepto").filter({ has: page.getByText(p.concepto, { exact: true }) });
      await expect(fila, p.concepto).toBeVisible();
      await expect(fila).toContainText(mx0(p.precio));
      await expect(fila).toContainText(`por ${p.unidad}`);
      await expect(fila).toContainText("De ejemplo");
      await expect(fila.getByRole("button")).toHaveCount(0);
    }
    await expectNoHorizontalOverflow(page);
  });

  test("agrega un concepto en una categoría nueva, lo edita y lo borra", async ({ page }, info) => {
    const categoria = `Climas ${info.project.name}`;
    const concepto = `Instalación de minisplit 1 ton ${info.project.name}`;
    await page.goto("/precios");

    const alta = page.getByRole("form", { name: "Agregar concepto" });
    await alta.getByLabel("Concepto", { exact: true }).fill(concepto);
    await alta.getByLabel("Categoría", { exact: true }).fill(categoria);
    await alta.getByLabel("Unidad").selectOption("servicio");
    await alta.getByLabel("Costo (opcional)").fill("1900");
    await alta.getByLabel("Margen %").fill("50");
    // El precio sugerido sale del costo y el margen.
    await expect(alta.getByLabel("Precio de venta")).toHaveValue("2850");
    await alta.getByRole("button", { name: "Agregar a mi lista" }).click();

    await expect(page.getByText(`Agregaste «${concepto}» en ${categoria}.`)).toBeVisible();
    await expect(page.getByRole("heading", { level: 3, name: categoria, exact: true })).toBeVisible();
    const fila = page.getByTestId("concepto").filter({ has: page.getByText(concepto, { exact: true }) });
    await expect(fila).toContainText(mx0(2850));
    await expect(fila).toContainText("por servicio");
    await expect(fila).toContainText(`Costo ${mx2(1900)} · margen 50%`);

    // Editar: al cambiar el precio se recalcula el margen.
    await fila.getByRole("button", { name: `Editar ${concepto}` }).click();
    const edicion = page.getByRole("form", { name: `Editar ${concepto}` });
    await edicion.getByLabel("Precio de venta").fill("3100");
    await expect(edicion.getByLabel("Margen %")).toHaveValue("63.2");
    await edicion.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Cambios guardados.")).toBeVisible();
    await expect(fila).toContainText(mx0(3100));

    // Queda guardado en el servidor.
    await page.reload();
    await expect(fila).toContainText(mx0(3100));
    await expect(fila).not.toContainText("De ejemplo");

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

  test("con la protección de la demo un concepto de ejemplo no se borra y Mi negocio es de solo lectura", async ({ page, request }) => {
    const seed = CATALOG[0];
    await page.goto("/precios");
    await expect(page.getByRole("button", { name: `Borrar ${seed.concepto}` })).toHaveCount(0);
    await expect(page.getByRole("button", { name: `Editar ${seed.concepto}` })).toHaveCount(0);

    const res = await request.delete(`/api/catalogo/${seed.id}`);
    expect(res.status()).toBe(403);
    expect((await res.json()).error).toMatch(/ejemplo/);

    const negocio = page.getByRole("form", { name: "Datos del negocio" });
    // Solo lectura, no desactivado: el texto se ve en su color normal y se puede seleccionar.
    const nombre = negocio.getByLabel("Nombre del negocio");
    await expect(nombre).not.toBeEditable();
    await expect(nombre).toBeEnabled();
    await expect(nombre).not.toHaveValue("");
    await expect(negocio.getByRole("button", { name: "Guardar datos" })).toHaveCount(0);
    expect((await request.put("/api/negocio", { data: { nombre: "Otro" } })).status()).toBe(403);

    await page.reload();
    await expect(page.getByTestId("concepto").filter({ has: page.getByText(seed.concepto, { exact: true }) })).toBeVisible();
  });
});
