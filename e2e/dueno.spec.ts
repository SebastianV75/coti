import { promises as fs } from "node:fs";
import path from "node:path";
import { CLAVE_DUENO_E2E, DUENO_DATA_DIR } from "../playwright.config";
import type { LineItem, Quote } from "../lib/types";
import { expect, test } from "./base";

// Corre en el proyecto "dueno": servidor aparte con COTI_CLAVE_DUENO definida y su propia
// carpeta de datos (playwright.config.ts). Cada prueba empieza sin cookie de dueño.

const items: LineItem[] = [
  { descripcion: "Instalación de minisplit 1 ton", cantidad: 2, unidad: "servicio", precioUnitario: 2837, total: 5674, costoUnitario: 1913 },
  { descripcion: "Carga de gas R410", cantidad: 3, unidad: "kg", precioUnitario: 451, total: 1353, costoUnitario: 287.5 },
];
const QUOTE: Quote = {
  id: "q-dueno-costos",
  folio: "COT-2026-0777",
  createdAt: new Date().toISOString(),
  status: "enviada",
  cliente: { nombre: "Cliente con costos", telefono: "5214771234567", direccion: "Blvd. López Mateos 100" },
  trabajo: { oficio: "Climas", descripcion: "Instalación de dos minisplits", areaM2: null, notas: "", cuando: "Esta semana" },
  items,
  subtotal: 7027,
  iva: 1124.32,
  total: 8151.32,
  anticipo: 4075.66,
  transcripcion: "Dos minisplits de una tonelada.",
  mensaje: "Hola, te comparto la cotización.",
  steps: [],
  followUpAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
  fotos: 0,
  origen: "agente",
};
// Venta 7,027 − costo (3,826 + 862.50) = 2,338.50.
const GANANCIA = "2,338.50";
/** Cifras que solo conoce el dueño. */
const PRIVADAS = ["costoUnitario", "1913", "287.5", GANANCIA];

test.beforeAll(async () => {
  await fs.mkdir(DUENO_DATA_DIR, { recursive: true });
  await fs.writeFile(path.join(DUENO_DATA_DIR, "quotes.json"), JSON.stringify([QUOTE], null, 2), "utf8");
});

test.describe("Modo dueño (COTI_CLAVE_DUENO)", () => {
  test("sin entrar como dueño no hay ganancia ni costos y el negocio es de solo lectura", async ({ page, request }) => {
    await page.goto(`/cotizacion/${QUOTE.id}`);
    await expect(page.getByRole("heading", { level: 1, name: QUOTE.cliente.nombre })).toBeVisible();
    await expect(page.getByText(/Ganancia estimada/)).toHaveCount(0);
    await expect(page.getByTestId("ganancia-estimada")).toHaveCount(0);

    // Ni en el HTML ni en el payload RSC que va dentro de la página.
    const html = await (await request.get(`/cotizacion/${QUOTE.id}`)).text();
    for (const dato of PRIVADAS) expect(html, dato).not.toContain(dato);
    const rsc = await (await request.get(`/cotizacion/${QUOTE.id}`, { headers: { RSC: "1" } })).text();
    for (const dato of PRIVADAS) expect(rsc, dato).not.toContain(dato);

    const catalogo = await (await request.get("/api/catalogo")).json();
    expect(catalogo.conceptos.some((c: object) => "costo" in c)).toBe(false);

    await page.goto("/precios");
    await expect(page.getByText("Estás en la demo pública")).toBeVisible();
    const negocio = page.getByRole("form", { name: "Datos del negocio" });
    await expect(negocio.getByLabel("Nombre del negocio")).toBeDisabled();
    await expect(negocio.getByRole("button", { name: "Guardar datos" })).toHaveCount(0);
    expect((await request.put("/api/negocio", { data: { nombre: "Otro" } })).status()).toBe(403);
    await expect(page.getByTestId("modo-dueno")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "¿Eres el dueño? Entra con tu clave" })).toBeVisible();
  });

  test("con la clave ve la ganancia, guarda el negocio y puede salir", async ({ page, allowConsole }) => {
    allowConsole.push(/status of 401/);
    await page.goto("/dueno");
    const form = page.getByRole("form", { name: "Entrar como dueño" });

    await form.getByLabel("Clave del dueño").fill("no-es-la-clave");
    await form.getByRole("button", { name: "Entrar" }).click();
    await expect(form.getByText("Esa no es la clave del dueño.")).toBeVisible();

    await form.getByLabel("Clave del dueño").fill(CLAVE_DUENO_E2E);
    await form.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/precios$/);
    await expect(page.getByTestId("modo-dueno")).toBeVisible();
    await expect(page.getByText("Estás en la demo pública")).toHaveCount(0);

    // La cookie es httpOnly y no lleva la clave.
    const cookie = (await page.context().cookies()).find((c) => c.name === "coti_dueno");
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("Lax");
    expect(cookie?.value).not.toContain(CLAVE_DUENO_E2E);

    const negocio = page.getByRole("form", { name: "Datos del negocio" });
    const nombre = negocio.getByLabel("Nombre del negocio");
    await expect(nombre).toBeEnabled();
    await nombre.fill("Climas del Bajío (dueño)");
    await negocio.getByRole("button", { name: "Guardar datos" }).click();
    await expect(page.getByText("Datos del negocio guardados.")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("form", { name: "Datos del negocio" }).getByLabel("Nombre del negocio")).toHaveValue(
      "Climas del Bajío (dueño)"
    );

    await page.goto(`/cotizacion/${QUOTE.id}`);
    await expect(page.getByText(/Ganancia estimada/)).toBeVisible();
    await expect(page.getByTestId("ganancia-estimada")).toContainText(GANANCIA);

    await page.getByTestId("modo-dueno").getByRole("button", { name: "Salir" }).click();
    await expect(page.getByTestId("ganancia-estimada")).toHaveCount(0);
    await expect(page.getByTestId("modo-dueno")).toHaveCount(0);
  });
});
