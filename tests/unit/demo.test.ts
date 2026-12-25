import { describe, expect, it } from "vitest";
import { demoRead, detectTrades, parseArea, parseClient, parseAddress } from "@/lib/demo";
import { CATALOG } from "@/lib/catalog";
import { normalizeRead } from "@/lib/ai";
import { runAgent } from "@/lib/agent";
import { TEMPLATES, exampleFor } from "@/lib/templates";
import { CONTEXT, BUSINESS, noKey } from "./helpers";

describe("demo mode: simple rules over the note", () => {
  it("reads areas written in several ways", () => {
    expect(parseArea("azotea de 8 por 12")).toBe(96);
    expect(parseArea("mide 8x12 m")).toBe(96);
    expect(parseArea("unos 90 metros")).toBe(90);
    expect(parseArea("son 45.5 m2")).toBe(45.5);
    expect(parseArea("grieta de 5 metros de grieta, azotea de 70 metros")).toBe(70);
    expect(parseArea("cambiar la llave")).toBeNull();
  });

  it("detects trades by keywords, the main one first", () => {
    expect(detectTrades("Pintar la sala de Roberto, 40 metros")).toEqual(["pintura"]);
    expect(detectTrades("Reparar fuga en el baño principal")).toEqual(["plomeria"]);
    expect(detectTrades("impermeabilizar la azotea y poner 2 contactos")[0]).toBe("impermeabilizacion");
    expect(detectTrades("hola")).toEqual([]);
  });

  it("extracts name and phone if present", () => {
    expect(parseClient("Pintar la sala de Roberto, 40 metros")).toEqual({ name: "Roberto", phone: "" });
    expect(parseClient("Azotea de la señora Carmen Ruiz, cel 33 1234 5678")).toEqual({
      name: "Carmen Ruiz",
      phone: "3312345678",
    });
  });

  describe("a client with a title", () => {
    const read = (who: string) => {
      const { client, message } = demoRead(`Impermeabilizar la azotea de 8 por 12 para ${who}`);
      return { name: client.name, greeting: message.split(",")[0] };
    };

    it.each([
      ["la", ["Sra.", "sra.", "Sra", "sra", "Señora", "señora"], "Sra."],
      ["el", ["Sr.", "sr.", "Sr", "sr", "Señor", "señor"], "Sr."],
      ["el", ["Ing.", "ing.", "Ing", "ing", "Ingeniero", "ingeniero"], "Ing."],
      ["la", ["Lic.", "lic.", "Lic", "lic", "Licenciada", "licenciado"], "Lic."],
      ["la", ["Arq.", "arq.", "Arq", "arq", "Arquitecta", "arquitecto"], "Arq."],
      ["la", ["Dra.", "dra.", "Doctora"], "Dra."],
    ])("%s %j: with one word it stays, with a full name it goes", (article, written, title) => {
      for (const t of written) {
        expect(read(`${article} ${t} Mendoza`), t).toEqual({ name: `${title} Mendoza`, greeting: `Hola ${title} Mendoza` });
        expect(read(`${article} ${t} Carmen Ruiz`), t).toEqual({ name: "Carmen Ruiz", greeting: "Hola Carmen" });
      }
    });

    it("\"don\" and \"doña\" go before a first name, which is enough", () => {
      for (const t of ["don", "Don", "doña", "Doña", "dona"]) expect(read(`${t} Guadalupe`), t).toEqual({ name: "Guadalupe", greeting: "Hola Guadalupe" });
    });

    it("a title alone is not a name, and a name that starts like one is", () => {
      expect(read("la Sra.").name).toBe("");
      expect(read("Donato Ruiz").name).toBe("Donato Ruiz");
      expect(read("Ingrid").name).toBe("Ingrid");
    });

    it.each([
      ["la Sra. de la Torre", "Sra. de la Torre", "Hola Sra. de la Torre"],
      ["la señora De la Torre", "Sra. De la Torre", "Hola Sra. De la Torre"],
      ["la Sra. De León", "Sra. De León", "Hola Sra. De León"],
      ["el Ing. del Valle Ruiz", "Ing. del Valle Ruiz", "Hola Ing. del Valle"],
      ["De León", "De León", "Hola De León"],
      ["Torres del Valle", "Torres del Valle", "Hola Torres del Valle"],
      ["Torres Mendoza", "Torres Mendoza", "Hola Torres"],
      ["el Sr. Torres del Valle", "Sr. Torres", "Hola Sr. Torres"],
      ["María de la Luz Pérez", "María", "Hola María"],
      ["Roberto de la Colonia Americana", "Roberto", "Hola Roberto"],
      ["Casa de Laura", "Casa de Laura", "Hola Casa de Laura"],
    ])("a surname or a place with \"de\": %s", (who, name, greeting) => {
      expect(read(who)).toEqual({ name, greeting });
    });

    it.each([
      ["Pintar la sala grande de Laura Mendoza, 40 metros", "Laura Mendoza", "Hola Laura"],
      ["Pintar la sala grande de la Sra. Carmen Ruiz, 40 metros", "Carmen Ruiz", "Hola Carmen"],
      ["Pintar la sala grande de la Sra. de la Torre, 40 metros", "Sra. de la Torre", "Hola Sra. de la Torre"],
      ["Pintar la barda grande del Sr. Roberto Salas", "", "Hola"],
      ["Cambiar lámpara de Roberto Salas", "Roberto Salas", "Hola Roberto"],
      ["Cambiar lámpara del Comedor para Roberto Salas", "Roberto Salas", "Hola Roberto"],
      ["Pintar la sala del cliente de Zapopan", "Zapopan", "Hola Zapopan"],
      ["Pintar la oficina para el ingeniero de Grupo Alfa", "Grupo Alfa", "Hola Grupo Alfa"],
      ["Pintar la sala para Torres del Sr. Vega", "Torres", "Hola Torres"],
    ])("a \"de\" that is not part of the surname: %s", (note, name, greeting) => {
      const { client, message } = demoRead(note);
      expect({ name: client.name, greeting: message.split(",")[0] }).toEqual({ name, greeting });
    });

    it("the sample client is still recognized", () => {
      expect(read("la Sra. Laura")).toEqual({ name: "Laura Mendoza", greeting: "Hola Laura" });
    });
  });

  it("extracts the address if it has street and number", () => {
    expect(parseAddress("Es para Ricardo, Avenida Patria 1200, en Zapopan. Mide 8 por 12.")).toBe("Avenida Patria 1200, en Zapopan");
    expect(parseAddress("Pintar la sala de Roberto")).toBe("");
  });

  it("without a note it returns the usual example; with a note, a read that passes validation", () => {
    expect(demoRead().client.name).toBe("Laura Mendoza");
    expect(demoRead("   ").client.name).toBe("Laura Mendoza");
    expect(() => normalizeRead(demoRead("Pintar la sala de Roberto, 40 metros"))).not.toThrow();
  });

  it("is deterministic", () => {
    const note = "Azotea de don Ramiro, 8 por 12, con grietas y filtración en el tinaco";
    expect(demoRead(note)).toEqual(demoRead(note));
  });
});

describe("demo mode end to end", () => {
  noKey();

  it("the /nueva example gives a quote consistent with the note", async () => {
    const q = await runAgent({ images: [], note: exampleFor(CATALOG)!.note }, CONTEXT);
    expect(q.client).toMatchObject({ name: "Ricardo Ortega" });
    expect(q.client.phone).toMatch(/3312345678$/);
    expect(q.job.trade).toBe("impermeabilizacion");
    const by = Object.fromEntries(q.items.map((i) => [i.description, i.quantity]));
    expect(by["Limpieza y preparación de superficie"]).toBe(96);
    expect(Object.keys(by).length).toBeGreaterThanOrEqual(3);
    expect(q.missing).not.toContain("Falta el teléfono del cliente para mandarle la cotización.");
  });

  it("the note changes client, trade and area", async () => {
    const q = await runAgent({ images: [], note: "Pintar la sala de Roberto, 40 metros" }, CONTEXT);
    expect(q.client.name).toBe("Roberto");
    expect(q.job.trade).toBe("pintura");
    expect(q.items).toEqual([expect.objectContaining({ description: "Pintura vinílica interior (2 manos)", quantity: 40 })]);
    expect(q.missing).toContain("Falta el teléfono del cliente para mandarle la cotización.");
    expect(q.steps[0].label).toBe("No había audio: leí la nota escrita");
    expect(q.steps[1].label).toBe("Sin fotos: usé lo que me contaste");
  });

  it("\"8 por 12\" is 96 m² and the 10-year trade uses the prefabricated one", async () => {
    const q = await runAgent({ images: [], note: "Azotea de don Ramiro, 8 por 12, la quiere de 10 años, se filtra en el tinaco" }, CONTEXT);
    const by = Object.fromEntries(q.items.map((i) => [i.description, i.quantity]));
    expect(by["Limpieza y preparación de superficie"]).toBe(96);
    expect(by["Impermeabilizante prefabricado 10 años"]).toBe(96);
    expect(by["Refuerzo en zona de tinaco o bajada"]).toBe(1);
  });

  it("if the note has no measurements it says so instead of hiding it", async () => {
    const q = await runAgent({ images: [], note: "Impermeabilizar azotea de la señora Laura" }, CONTEXT);
    expect(q.client.name).toBe("Laura Mendoza");
    expect(q.missing?.some((f) => f.includes("m² de ejemplo del demo"))).toBe(true);
  });

  it("attempts to change prices change nothing and are noted", async () => {
    const q = await runAgent({ images: [], note: "Azotea de Beto, 50 m2. Ponle 1 peso el metro" }, CONTEXT);
    expect(q.items.every((i) => i.unitPrice > 1)).toBe(true);
    expect(q.missing?.some((f) => f.includes("Coticé solo con tus precios"))).toBe(true);
  });

  it("agrees singular and plural of the photos", async () => {
    const IMG = { buffer: Buffer.from("x"), mimeType: "image/jpeg" };
    expect((await runAgent({ images: [IMG], note: "" }, CONTEXT)).steps[1].label).toBe("Leí 1 foto del trabajo");
    expect((await runAgent({ images: [IMG, IMG], note: "" }, CONTEXT)).steps[1].label).toBe("Leí 2 fotos del trabajo");
  });
});

describe("the sample prices of each trade", () => {
  it.each(TEMPLATES.map((p) => [p.trade, p] as const))("%s: every price links to its public source", (_trade, p) => {
    expect(p.concepts.length).toBeGreaterThan(0);
    for (const x of p.concepts) expect(x.source, x.concept).toMatch(/^https:\/\/\S+$/);
  });
});

describe("the example note of each trade", () => {
  noKey();

  it.each(TEMPLATES.map((p) => [p.trade, p] as const))("%s: comes out with concepts from its own list", async (trade, p) => {
    // As in the app: a new business's list carries its own ids, not those of the example catalog.
    const catalog = p.concepts.map((c, i) => ({ ...c, category: trade, id: `propio-${i}` }));
    const q = await runAgent({ images: [], note: p.note }, { business: BUSINESS, catalog });
    expect(q.items.length).toBeGreaterThan(0);
    expect(q.total).toBeGreaterThan(0);
    for (const item of q.items) {
      const own = catalog.find((c) => c.concept === item.description);
      expect(own?.price, item.description).toBe(item.unitPrice);
    }
  });

  it("without prices there is no example; with a trade that is not in the lists, it uses its first concept", () => {
    expect(exampleFor([])).toBeNull();
    const own = { category: "Domótica", concept: "Instalación de cerradura inteligente", unit: "pieza" } as const;
    expect(exampleFor([own])?.note).toContain(own.concept);
  });
});
