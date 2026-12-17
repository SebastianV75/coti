import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as quoteRoute from "@/app/api/quotes/[id]/route";
import { aplicarDatos, cambiarNombreEnMensaje } from "@/lib/editar-datos";
import { mensajeEstandar } from "@/lib/pricing";
import { editarCotizacionBodySchema } from "@/lib/schemas";
import { TEXT_LIMITS } from "@/lib/security/sanitize-read";
import { ctxId, guardar, leer, makeQuote, pedir, setupDb } from "./helpers";

setupDb();

function patch(id: string, body: unknown) {
  return quoteRoute.PATCH(
    pedir(`/api/quotes/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    ctxId(id)
  );
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const issue = (body: unknown) => {
  const r = editarCotizacionBodySchema.safeParse(body);
  return r.success ? null : r.error.issues[0]?.message;
};

describe("editarCotizacionBodySchema · datos", () => {
  it("normaliza lo que se escribe y permite vaciar dirección, inicio y notas", () => {
    const r = editarCotizacionBodySchema.parse({
      datos: {
        cliente: { nombre: "  Laura   Mendoza ", telefono: "33 1234 5678", direccion: "" },
        trabajo: { cuando: "", notas: "Llevar escalera\nTocar el timbre" },
      },
    });
    expect(r.datos?.cliente).toEqual({ nombre: "Laura Mendoza", telefono: "523312345678", direccion: "" });
    expect(r.datos?.trabajo).toEqual({ cuando: "", notas: "Llevar escalera\nTocar el timbre" });
  });

  it("rechaza nombre, teléfono o trabajo que no sirven", () => {
    expect(issue({ datos: { cliente: { nombre: " " } } })).toMatch(/nombre/);
    expect(issue({ datos: { cliente: { telefono: "123" } } })).toMatch(/10 dígitos/);
    expect(issue({ datos: { trabajo: { descripcion: "  " } } })).toMatch(/qué trabajo es/);
    expect(issue({ datos: { trabajo: { notas: "a".repeat(TEXT_LIMITS.notas + 1) } } })).toMatch(/máximo/);
  });

  it("no deja cambiar nada más, ni mandar un cuerpo sin cambios", () => {
    expect(issue({ datos: { mensaje: "Hola" } })).toMatch(/Solo se cambian/);
    expect(issue({ datos: { trabajo: { oficio: "plomeria" } } })).toMatch(/no se puede cambiar/);
    expect(issue({ datos: { cliente: { nombre: "Laura" } }, total: 1 })).toMatch(/Solo se mandan/);
    expect(issue({})).toMatch(/Manda las partidas o los datos/);
  });
});

describe("cambiarNombreEnMensaje", () => {
  it.each([
    ["Hola Laura, le comparto la cotización.", "Laura Mendoza", "Lorena Mendoza", "Hola Lorena, le comparto la cotización."],
    ["Hola Laura Mendoza, gracias.", "Laura Mendoza", "Lorena Díaz", "Hola Lorena Díaz, gracias."],
    ["Hola Sr. Pérez, gracias.", "Sr. Pérez", "Mario Pérez", "Hola Mario Pérez, gracias."],
    ["Hola Ana, pinto la ventana.", "Ana", "Eva", "Hola Eva, pinto la ventana."],
    ["Hola Laura, gracias.", "Laura", "$& Luz", "Hola $& Luz, gracias."],
  ])("%s (%s → %s)", (mensaje, antes, despues, esperado) => {
    expect(cambiarNombreEnMensaje(mensaje, antes, despues)).toBe(esperado);
  });

  it("no toca un mensaje sin el nombre", () => {
    expect(cambiarNombreEnMensaje("Buen día, gracias.", "Laura", "Lorena")).toBe("Buen día, gracias.");
    expect(cambiarNombreEnMensaje("Buen día, gracias.", "", "Lorena")).toBe("Buen día, gracias.");
  });

  it("avisa con null si quedaría algo del nombre anterior", () => {
    expect(cambiarNombreEnMensaje("Hola Sra. Mendoza, gracias.", "Sra. Laura Mendoza", "Lorena Díaz")).toBeNull();
    expect(cambiarNombreEnMensaje("Hola Laura, familia Mendoza.", "Laura Mendoza", "Lorena Díaz")).toBeNull();
  });
});

describe("aplicarDatos", () => {
  const q = makeQuote({
    cliente: { nombre: "Laura Mendoza", telefono: "", direccion: "Calle 1" },
    mensaje: "Hola Laura, aquí va lo de tu azotea.",
    faltantes: ["Falta el teléfono del cliente.", "Confirmar el color."],
  });

  it("cambia solo lo que llega y quita el faltante resuelto", () => {
    const r = aplicarDatos(q, { cliente: { telefono: "523312345678" } });
    expect(r.cliente).toEqual({ nombre: "Laura Mendoza", telefono: "523312345678", direccion: "Calle 1" });
    expect(r.trabajo).toEqual(q.trabajo);
    expect(r.mensaje).toBe(q.mensaje);
    expect(r.faltantes).toEqual(["Confirmar el color."]);
  });

  it("al cambiar el trabajo, el mensaje se escribe otra vez con el nombre vigente", () => {
    const r = aplicarDatos(q, { cliente: { nombre: "Lorena Díaz" }, trabajo: { descripcion: "Pintura de fachada" } });
    expect(r.mensaje).toBe(mensajeEstandar("Lorena Díaz", "Pintura de fachada"));
  });
});

describe("PATCH /api/quotes/[id] · editar datos", () => {
  it("guarda partidas y datos de una vez, en una cotización ya enviada", async () => {
    await guardar(makeQuote({ id: "ed", status: "enviada" }));
    const antes = (await leer("ed"))!;
    const res = await patch("ed", {
      partidas: [{ partida: 0, cantidad: 10 }],
      datos: { cliente: { nombre: "Lorena Díaz" }, trabajo: { cuando: "El lunes" } },
    });
    expect(res.status).toBe(200);
    const q = (await leer("ed"))!;
    expect(q.cliente).toEqual({ ...antes.cliente, nombre: "Lorena Díaz" });
    expect(q.trabajo).toEqual({ ...antes.trabajo, cuando: "El lunes" });
    expect(q.items[0].cantidad).toBe(10);
    expect(q.status).toBe("enviada");
  });

  it("si una partida no sirve, tampoco guarda los datos", async () => {
    await guardar(makeQuote({ id: "ed" }));
    const antes = await leer("ed");
    const res = await patch("ed", {
      partidas: [{ conceptoId: "no-existe", cantidad: 1 }],
      datos: { cliente: { nombre: "Lorena Díaz" } },
    });
    expect(res.status).toBe(400);
    expect(await leer("ed")).toEqual(antes);
  });

  it.each(["aceptada", "anticipo_pagado", "perdida"] as const)("no edita una cotización %s", async (status) => {
    await guardar(makeQuote({ id: "ed", status }));
    const antes = await leer("ed");
    const res = await patch("ed", { datos: { cliente: { nombre: "Lorena Díaz" } } });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/borrador o enviada/);
    expect(await leer("ed")).toEqual(antes);
  });
});
