import { promises as fs } from "node:fs";
import path from "node:path";
import { test as base, expect, type APIRequestContext, type Page } from "@playwright/test";
import type { Quote } from "../lib/types";

type Fixtures = {
  /** Patrones de mensajes de consola que este test permite de forma explícita. */
  allowConsole: RegExp[];
  /** URLs externas que la página intentó abrir (se responden con una página vacía). */
  externalHits: string[];
  /** Falla el test si hay errores de consola, errores de página o de hidratación. */
  consoleGuard: void;
};

export const test = base.extend<Fixtures>({
  allowConsole: async ({}, use) => {
    await use([]);
  },
  externalHits: async ({}, use) => {
    await use([]);
  },
  consoleGuard: [
    async ({ context, allowConsole, externalHits }, use) => {
      const problems: string[] = [];

      // Sin red externa: todo lo que no sea localhost se responde en local.
      await context.route(
        (url) => /^https?:$/.test(url.protocol) && url.hostname !== "localhost",
        async (route) => {
          externalHits.push(route.request().url());
          await route.fulfill({
            status: 200,
            contentType: "text/html",
            body: "<!doctype html><title>externo</title><p>Bloqueado en pruebas</p>",
          });
        }
      );

      const watch = (page: Page) => {
        page.on("console", (msg) => {
          const text = msg.text();
          const isError = msg.type() === "error";
          const isHydration = /hydrat|did not match|#418|#423|#425/i.test(text);
          if ((isError || isHydration) && !allowConsole.some((re) => re.test(text))) {
            problems.push(`[console.${msg.type()}] ${text}`);
          }
        });
        page.on("pageerror", (err) => problems.push(`[pageerror] ${err.message}`));
      };
      context.on("page", watch);
      for (const p of context.pages()) watch(p);

      await use();

      expect(problems, "La consola del navegador debe quedar sin errores").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Igual que lib/format.ts money2, pero escrito aparte para no depender del código bajo prueba. */
export function mx2(n: number): string {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 }).format(n);
}

export function mx0(n: number): string {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(n);
}

/** Crea una cotización por la API (modo demo) para pruebas que cambian de estado. */
export async function createQuote(request: APIRequestContext, note = "Impermeabilizar azotea de la señora Laura"): Promise<Quote> {
  const res = await request.post("/api/quotes", { multipart: { note } });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { quote: Quote; demo: boolean };
  expect(body.demo).toBe(true);
  return body.quote;
}

export async function listQuotes(request: APIRequestContext): Promise<Quote[]> {
  const res = await request.get("/api/quotes");
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { quotes: Quote[] }).quotes;
}

export async function getQuote(request: APIRequestContext, id: string): Promise<Quote> {
  const res = await request.get(`/api/quotes/${id}`);
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { quote: Quote }).quote;
}

/** Sin desbordamiento horizontal: en celular es el defecto más común. */
export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "La página no debe desbordar en horizontal").toBeLessThanOrEqual(1);
}

/** Texto contiguo sin importar los saltos entre elementos (textContent no lleva espacios entre bloques). */
export function juntos(...partes: string[]): RegExp {
  return new RegExp(partes.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*"));
}

/**
 * Deja vencido el seguimiento de una cotización: la API no permite fechas pasadas, así que
 * se edita la base de la suite (la app vuelve a leer el archivo cuando cambia).
 */
export async function vencerSeguimiento(id: string, status: Quote["status"] = "enviada", diasAtras = 1): Promise<void> {
  const file = path.join(process.cwd(), "data", "quotes.json");
  const all = JSON.parse(await fs.readFile(file, "utf8")) as Quote[];
  const q = all.find((x) => x.id === id);
  if (!q) throw new Error(`No existe la cotización ${id} en la base de la suite`);
  q.status = status;
  q.enviadaAt = new Date(Date.now() - (diasAtras + 3) * 86_400_000).toISOString();
  q.followUpAt = new Date(Date.now() - diasAtras * 86_400_000).toISOString();
  await fs.writeFile(file, JSON.stringify(all, null, 2), "utf8");
}
