import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as codigoRoute from "@/app/api/acceso/codigo/route";
import * as entrarRoute from "@/app/api/acceso/entrar/route";
import * as salirRoute from "@/app/api/acceso/salir/route";
import * as bienvenidaRoute from "@/app/api/bienvenida/route";
import * as negocioRoute from "@/app/api/negocio/route";
import * as quotesRoute from "@/app/api/quotes/route";
import { negocioDeUsuario } from "@/lib/business-store";
import { listCatalog } from "@/lib/catalog-store";
import { getDb } from "@/lib/db/cliente";
import { user, verification } from "@/lib/db/esquema";
import { entrar, pedir, setupDb } from "./helpers";

setupDb();

const correos: { para: string; asunto: string; texto: string }[] = [];
vi.mock("@/lib/correo", async (original) => ({
  ...(await original<typeof import("@/lib/correo")>()),
  mandarCorreo: vi.fn(async (c: (typeof correos)[number]) => void correos.push(c)),
}));

beforeEach(() => {
  correos.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

const post = (ruta: string, body: unknown, cookie = "") =>
  pedir(ruta, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" }, cookie });

const pedirCodigo = (correo: string) => codigoRoute.POST(post("/api/acceso/codigo", { correo }));
const conCodigo = (correo: string, codigo: string) => entrarRoute.POST(post("/api/acceso/entrar", { correo, codigo }));
const codigoDe = () => correos.at(-1)!.texto.match(/\b\d{6}\b/)![0];
const cookieDe = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

describe("entrar con código", () => {
  it("correo nuevo: manda el código, crea la cuenta y lleva a la bienvenida", async () => {
    expect((await pedirCodigo(" Nueva@Ejemplo.MX ")).status).toBe(200);
    expect(correos[0].para).toBe("nueva@ejemplo.mx");

    const res = await conCodigo("nueva@ejemplo.mx", codigoDe());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ destino: "/bienvenida" });
    const cookie = res.headers.getSetCookie().join("\n");
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it("quien ya terminó la bienvenida entra directo al tablero, en la misma cuenta", async () => {
    await pedirCodigo("dueno@ejemplo.mx");
    const res = await conCodigo("dueno@ejemplo.mx", codigoDe());
    expect(await res.json()).toEqual({ destino: "/" });
    expect(await getDb().select().from(user)).toHaveLength(1);
  });

  it("un código solo sirve una vez", async () => {
    await pedirCodigo("unavez@ejemplo.mx");
    const codigo = codigoDe();
    expect((await conCodigo("unavez@ejemplo.mx", codigo)).status).toBe(200);
    expect((await conCodigo("unavez@ejemplo.mx", codigo)).status).toBe(410);
  });

  it("tras tres intentos fallidos el código deja de servir", async () => {
    await pedirCodigo("intentos@ejemplo.mx");
    const codigo = codigoDe();
    const malo = codigo === "000000" ? "111111" : "000000";
    for (let i = 0; i < 3; i++) {
      const res = await conCodigo("intentos@ejemplo.mx", malo);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/no es correcto/);
      expect(res.headers.getSetCookie()).toEqual([]);
    }
    // El 4.º agota los intentos; del 5.º en adelante el código ya no existe, ni el correcto entra.
    for (const [intento, mensaje] of [[malo, /demasiados intentos.*Pide uno nuevo/], [malo, /ya no sirve/], [codigo, /ya no sirve/]] as const) {
      const res = await conCodigo("intentos@ejemplo.mx", intento);
      expect(res.status).toBe(410);
      expect((await res.json()).error).toMatch(mensaje);
      expect(res.headers.getSetCookie()).toEqual([]);
    }
    await pedirCodigo("intentos@ejemplo.mx");
    expect((await conCodigo("intentos@ejemplo.mx", codigoDe())).status).toBe(200);
  });

  it("un código vencido se rechaza", async () => {
    await pedirCodigo("tarde@ejemplo.mx");
    await getDb().update(verification).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await conCodigo("tarde@ejemplo.mx", codigoDe())).status).toBe(410);
  });

  it("el código de un correo no abre otra cuenta", async () => {
    await pedirCodigo("uno@ejemplo.mx");
    expect((await conCodigo("dueno@ejemplo.mx", codigoDe())).status).toBe(410);
  });

  it("el código no se guarda en claro", async () => {
    await pedirCodigo("hash@ejemplo.mx");
    expect(JSON.stringify(await getDb().select().from(verification))).not.toContain(codigoDe());
  });

  it("a un mismo correo no se le mandan códigos sin parar", async () => {
    for (let i = 0; i < 6; i++) expect((await pedirCodigo("buzon@ejemplo.mx")).status).toBe(200);
    const res = await pedirCodigo("buzon@ejemplo.mx");
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(correos).toHaveLength(6);
  });

  describe("cupo de códigos", () => {
    beforeEach(() => vi.stubEnv("COTI_TRUST_PROXY", "1"));
    afterEach(() => vi.unstubAllEnvs());
    const desde = (ip: string, correo: string) =>
      codigoRoute.POST(
        pedir("/api/acceso/codigo", {
          method: "POST",
          body: JSON.stringify({ correo }),
          headers: { "content-type": "application/json", "x-real-ip": ip },
          cookie: "",
        })
      );

    it("un extraño que agota su cupo no le bloquea los códigos al dueño del correo", async () => {
      for (let i = 0; i < 6; i++) expect((await desde("203.0.113.9", "victima@ejemplo.mx")).status).toBe(200);
      expect((await desde("203.0.113.9", "victima@ejemplo.mx")).status).toBe(429);
      expect((await desde("198.51.100.7", "victima@ejemplo.mx")).status).toBe(200);
    });

    it("un mismo buzón tiene tope aunque las peticiones lleguen de muchas IPs", async () => {
      for (let i = 0; i < 20; i++) expect((await desde(`203.0.113.${i}`, "buzon2@ejemplo.mx")).status).toBe(200);
      expect((await desde("198.51.100.99", "buzon2@ejemplo.mx")).status).toBe(429);
    });

    it("los alias con +etiqueta y puntos de Gmail cuentan para el mismo buzón, y el correo va a lo escrito", async () => {
      const alias = ["v.ictima@gmail.com", "victima+1@gmail.com", "vic.tima+x@googlemail.com", "victima@gmail.com", "VICTIMA+2@gmail.com", "v.i.c.t.i.m.a@gmail.com"];
      for (const a of alias) expect((await desde("203.0.113.50", a)).status).toBe(200);
      expect((await desde("203.0.113.50", "victima+7@gmail.com")).status).toBe(429);
      expect(correos[1].para).toBe("victima+1@gmail.com");
    });
  });

  it("correo o código mal escritos → 400", async () => {
    expect((await pedirCodigo("no-es-correo")).status).toBe(400);
    expect((await conCodigo("a@ejemplo.mx", "12")).status).toBe(400);
    expect(correos).toEqual([]);
  });

  it("salir cierra la sesión en el servidor, no solo en el navegador", async () => {
    const { cookie } = await entrar("dueno@ejemplo.mx");
    expect((await quotesRoute.GET(pedir("/api/quotes", { cookie }))).status).toBe(200);
    expect((await salirRoute.POST(post("/api/acceso/salir", {}, cookie))).status).toBe(200);
    expect((await quotesRoute.GET(pedir("/api/quotes", { cookie }))).status).toBe(401);
  });
});

describe("primeros pasos de una cuenta nueva", () => {
  const negocio = {
    nombre: "Pinturas Ríos",
    responsable: "Ana Ríos",
    telefono: "33 1234 5678",
    ciudad: "Zapopan, Jalisco",
    giro: "Pintura",
    condicionesPago: "50% de anticipo.",
    garantia: "6 meses.",
    vigenciaDias: 15,
    anticipoPct: 30,
  };
  const conceptos = [{ concepto: "Pintura interior", categoria: "Pintura", unidad: "m²", precio: 95 }];

  it("negocio, precios y primera cotización", async () => {
    await pedirCodigo("ana@ejemplo.mx");
    const cookie = cookieDe(await conCodigo("ana@ejemplo.mx", codigoDe()));
    const { userId } = await entrar("ana@ejemplo.mx");

    // Antes de guardar el negocio, las demás rutas explican qué falta.
    expect((await quotesRoute.GET(pedir("/api/quotes", { cookie }))).status).toBe(409);
    expect((await bienvenidaRoute.POST(post("/api/bienvenida", { conceptos }, cookie))).status).toBe(409);

    const put = pedir("/api/negocio", { method: "PUT", body: JSON.stringify(negocio), cookie });
    expect((await negocioRoute.PUT(put)).status).toBe(200);
    expect((await negocioDeUsuario(userId))?.bienvenida).toBe(false);

    const res = await bienvenidaRoute.POST(post("/api/bienvenida", { conceptos }, cookie));
    expect(await res.json()).toEqual({ agregados: 1 });
    const n = (await negocioDeUsuario(userId))!;
    expect(n.bienvenida).toBe(true);
    expect(await listCatalog(n.id)).toHaveLength(1);

    const form = new FormData();
    form.append("note", "Pintura interior de la sala de Beto, 40 metros");
    const { quote } = await (await quotesRoute.POST(pedir("/api/quotes", { method: "POST", body: form, cookie }))).json();
    expect(quote.folio).toMatch(/-0001$/);
    expect(quote.subtotal).toBe(3800);
  });

  it("se puede terminar sin precios, y repetirlo no los duplica", async () => {
    const { userId, cookie } = await entrar("beto@ejemplo.mx");
    await negocioRoute.PUT(pedir("/api/negocio", { method: "PUT", body: JSON.stringify(negocio), cookie }));
    expect((await bienvenidaRoute.POST(post("/api/bienvenida", { conceptos: [] }, cookie))).status).toBe(200);
    for (let i = 0; i < 2; i++) await bienvenidaRoute.POST(post("/api/bienvenida", { conceptos }, cookie));
    expect(await listCatalog((await negocioDeUsuario(userId))!.id)).toHaveLength(1);
  });

  it("precios inválidos → 400 y la bienvenida sigue pendiente", async () => {
    const { userId, cookie } = await entrar("carla@ejemplo.mx");
    await negocioRoute.PUT(pedir("/api/negocio", { method: "PUT", body: JSON.stringify(negocio), cookie }));
    const malo = { conceptos: [{ ...conceptos[0], precio: -5 }] };
    expect((await bienvenidaRoute.POST(post("/api/bienvenida", malo, cookie))).status).toBe(400);
    expect((await negocioDeUsuario(userId))?.bienvenida).toBe(false);
  });
});
