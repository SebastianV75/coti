import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as quoteRoute from "@/app/api/quotes/[id]/route";
import { applyDetails, renameInMessage } from "@/lib/edit-details";
import { standardMessage } from "@/lib/pricing";
import { editQuoteBodySchema } from "@/lib/schemas";
import { TEXT_LIMITS } from "@/lib/security/sanitize-read";
import { ctxId, save, readStored, makeQuote, request, setupDb } from "./helpers";

setupDb();

function patch(id: string, body: unknown) {
  return quoteRoute.PATCH(
    request(`/api/quotes/${id}`, {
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
  const r = editQuoteBodySchema.safeParse(body);
  return r.success ? null : r.error.issues[0]?.message;
};

describe("editQuoteBodySchema · details", () => {
  it("normalizes what is typed and allows clearing address, start and notes", () => {
    const r = editQuoteBodySchema.parse({
      details: {
        client: { name: "  Laura   Mendoza ", phone: "33 1234 5678", address: "" },
        job: { timing: "", notes: "Llevar escalera\nTocar el timbre" },
      },
    });
    expect(r.details?.client).toEqual({ name: "Laura Mendoza", phone: "523312345678", address: "" });
    expect(r.details?.job).toEqual({ timing: "", notes: "Llevar escalera\nTocar el timbre" });
  });

  it("rejects a name, phone or job that is not valid", () => {
    expect(issue({ details: { client: { name: " " } } })).toMatch(/nombre/);
    expect(issue({ details: { client: { phone: "123" } } })).toMatch(/10 dígitos/);
    expect(issue({ details: { job: { description: "  " } } })).toMatch(/qué trabajo es/);
    expect(issue({ details: { job: { notes: "a".repeat(TEXT_LIMITS.notes + 1) } } })).toMatch(/máximo/);
  });

  it("does not allow changing anything else, nor sending a body without changes", () => {
    expect(issue({ details: { message: "Hola" } })).toMatch(/Solo se cambian/);
    expect(issue({ details: { job: { trade: "plomeria" } } })).toMatch(/no se puede cambiar/);
    expect(issue({ details: { client: { name: "Laura" } }, total: 1 })).toMatch(/Solo se mandan/);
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
  ])("%s (%s → %s)", (message, before, after, expected) => {
    expect(renameInMessage(message, before, after)).toBe(expected);
  });

  it("does not touch a message without the name", () => {
    expect(renameInMessage("Buen día, gracias.", "Laura", "Lorena")).toBe("Buen día, gracias.");
    expect(renameInMessage("Buen día, gracias.", "", "Lorena")).toBe("Buen día, gracias.");
  });

  it("warns with null if something of the previous name would remain", () => {
    expect(renameInMessage("Hola Sra. Mendoza, gracias.", "Sra. Laura Mendoza", "Lorena Díaz")).toBeNull();
    expect(renameInMessage("Hola Laura, familia Mendoza.", "Laura Mendoza", "Lorena Díaz")).toBeNull();
    expect(renameInMessage("Hola Laura, familia Mendoza.", "Laura Mendoza", "Sra. Lorena Díaz")).toBeNull();
    expect(renameInMessage("Hola Sra. Mendoza, gracias.", "Sra. Laura Mendoza", "Ing. Lorena Díaz")).toBeNull();
    expect(renameInMessage("Hola Sr. Salas, gracias.", "Sr. Roberto Salas", "Ing. Carlos Vega")).toBeNull();
  });

  it.each([
    // Add a title
    [
      "Hola Laura, le comparto lo de la azotea con refuerzo junto al tinaco.",
      "Laura Mendoza",
      "Sra. Laura Mendoza",
      "Hola Sra. Laura, le comparto lo de la azotea con refuerzo junto al tinaco.",
    ],
    // Remove a title (first name, title + surname, and already without title)
    [
      "Hola Sra. Laura, le comparto lo de la azotea.",
      "Sra. Laura Mendoza",
      "Laura Mendoza",
      "Hola Laura, le comparto lo de la azotea.",
    ],
    [
      "Hola Sra. Mendoza, le comparto lo de la azotea.",
      "Sra. Laura Mendoza",
      "Laura Mendoza",
      "Hola Laura, le comparto lo de la azotea.",
    ],
    [
      "Hola Laura, le comparto lo de la azotea.",
      "Sra. Laura Mendoza",
      "Laura Mendoza",
      "Hola Laura, le comparto lo de la azotea.",
    ],
    // Change title "Sr." to "Ing."
    [
      "Hola Sr. Roberto, le mando la pintura de la sala.",
      "Sr. Roberto Salas",
      "Ing. Roberto Salas",
      "Hola Ing. Roberto, le mando la pintura de la sala.",
    ],
    [
      "Hola Sr. Salas, le mando la pintura de la sala.",
      "Sr. Roberto Salas",
      "Ing. Roberto Salas",
      "Hola Ing. Salas, le mando la pintura de la sala.",
    ],
    // Title plus surname correction
    [
      "Hola Laura, le mando lo de la barda.",
      "Laura Mendosa",
      "Sra. Laura Mendoza",
      "Hola Sra. Laura, le mando lo de la barda.",
    ],
    [
      "Hola Sra. Mendosa, le mando lo de la barda.",
      "Sra. Laura Mendosa",
      "Ing. Laura Mendoza",
      "Hola Ing. Mendoza, le mando lo de la barda.",
    ],
    [
      "Hola Sra. Laura, le mando lo de la barda.",
      "Sra. Laura Mendosa",
      "Sra. Laura Mendoza",
      "Hola Sra. Laura, le mando lo de la barda.",
    ],
    // Names with "de la"
    [
      "Hola De la Torre, le paso el presupuesto del portón.",
      "De la Torre",
      "Sra. de la Torre",
      "Hola Sra. de la Torre, le paso el presupuesto del portón.",
    ],
    [
      "Hola Sra. de la Torre, le paso el presupuesto del portón.",
      "Sra. de la Torre",
      "De la Torre",
      "Hola De la Torre, le paso el presupuesto del portón.",
    ],
    [
      "Hola Sra. de la Torre, le paso el presupuesto del portón.",
      "Sra. de la Torre Ruiz",
      "Ing. de la Torre Ruiz",
      "Hola Ing. de la Torre, le paso el presupuesto del portón.",
    ],
    [
      "Hola Sra. de la Torre, le paso el presupuesto del portón.",
      "Sra. Laura de la Torre",
      "Laura de la Torre",
      "Hola Laura, le paso el presupuesto del portón.",
    ],
    [
      "Hola Laura, le paso el presupuesto del portón.",
      "Laura de la Torre",
      "Sra. Laura de la Torre",
      "Hola Sra. Laura, le paso el presupuesto del portón.",
    ],
    // Full name in the message
    [
      "Hola Laura Mendoza, aquí va el presupuesto del baño.",
      "Laura Mendoza",
      "Sra. Laura Mendoza",
      "Hola Sra. Laura Mendoza, aquí va el presupuesto del baño.",
    ],
    [
      "Hola Sra. Laura Mendoza, aquí va el presupuesto del baño.",
      "Sra. Laura Mendoza",
      "Laura Mendoza",
      "Hola Laura Mendoza, aquí va el presupuesto del baño.",
    ],
    // First name only
    [
      "Hola Laura, aquí va el presupuesto del baño.",
      "Laura",
      "Sra. Laura",
      "Hola Sra. Laura, aquí va el presupuesto del baño.",
    ],
    [
      "Hola Sra. Laura, aquí va el presupuesto del baño.",
      "Sra. Laura",
      "Laura",
      "Hola Laura, aquí va el presupuesto del baño.",
    ],
    // Name mentioned twice (and full + short in the same message)
    [
      "Hola Laura, aquí va lo de la azotea. Cualquier duda me avisa, Laura.",
      "Laura Mendoza",
      "Sra. Laura Mendoza",
      "Hola Sra. Laura, aquí va lo de la azotea. Cualquier duda me avisa, Sra. Laura.",
    ],
    [
      "Hola Laura Mendoza, aquí va lo de la azotea. Quedo a sus órdenes, Laura.",
      "Laura Mendoza",
      "Sra. Laura Mendoza",
      "Hola Sra. Laura Mendoza, aquí va lo de la azotea. Quedo a sus órdenes, Sra. Laura.",
    ],
    // Company name
    [
      "Hola Condominio Las Torres, les comparto lo de la fachada.",
      "Condominio Las Torres",
      "Condominio Las Palmas",
      "Hola Condominio Las Palmas, les comparto lo de la fachada.",
    ],
    [
      "Hola Laura, le comparto lo de la fachada.",
      "Laura Mendoza",
      "Condominio Las Torres",
      "Hola Condominio Las Torres, le comparto lo de la fachada.",
    ],
    [
      "Hola Sra. Laura, le comparto lo de la fachada.",
      "Sra. Laura Mendoza",
      "Condominio Las Torres",
      "Hola Condominio Las Torres, le comparto lo de la fachada.",
    ],
    [
      "Hola Condominio Las Torres, les comparto lo de la fachada.",
      "Condominio Las Torres",
      "Ing. Roberto Salas",
      "Hola Ing. Roberto Salas, les comparto lo de la fachada.",
    ],
    // Title already in the message, or title word in prose when only the title changes
    [
      "Hola Sra. Laura, aquí va lo de la azotea.",
      "Laura Mendoza",
      "Sra. Laura Mendoza",
      "Hola Sra. Laura, aquí va lo de la azotea.",
    ],
    [
      "Hola Sra. Laura, ya le avisé a la sra. de la entrada.",
      "Sra. Laura Mendoza",
      "Laura Mendoza",
      "Hola Laura, ya le avisé a la sra. de la entrada.",
    ],
  ])("handles titles, compound surnames and companies: %s (%s → %s)", (message, before, after, expected) => {
    expect(renameInMessage(message, before, after)).toBe(expected);
  });

  it("does not take a word of the job for the name of the client", () => {
    expect(renameInMessage("Hola Luz, va la instalación de luz.", "Luz Pérez", "Sra. Luz Pérez")).toBe("Hola Sra. Luz, va la instalación de luz.");
    expect(renameInMessage("Hola Sra. Rosa, la pintura rosa lleva dos manos.", "Sra. Rosa López", "Rosa López")).toBe("Hola Rosa, la pintura rosa lleva dos manos.");
    // Another person: with the old word still there, the usual message is safer.
    expect(renameInMessage("Hola Luz, va la instalación de luz.", "Luz Pérez", "Ana Gil")).toBeNull();
    expect(renameInMessage("Hola laura, va lo suyo.", "laura mendoza", "Ana Gil")).toBe("Hola Ana, va lo suyo.");
  });
});

describe("aplicarDatos", () => {
  const q = makeQuote({
    client: { name: "Laura Mendoza", phone: "", address: "Calle 1" },
    message: "Hola Laura, aquí va lo de tu azotea.",
    missing: ["Falta el teléfono del cliente.", "Confirmar el color."],
  });

  it("changes only what arrives and removes the resolved missing item", () => {
    const r = applyDetails(q, { client: { phone: "523312345678" } });
    expect(r.client).toEqual({ name: "Laura Mendoza", phone: "523312345678", address: "Calle 1" });
    expect(r.job).toEqual(q.job);
    expect(r.message).toBe(q.message);
    expect(r.missing).toEqual(["Confirmar el color."]);
  });

  it("keeps the AI message when adding, removing or changing a title", () => {
    const withTitle = applyDetails(q, { client: { name: "Sra. Laura Mendoza" } });
    expect(withTitle.message).toBe("Hola Sra. Laura, aquí va lo de tu azotea.");

    const changedTitle = applyDetails({ ...q, client: withTitle.client, message: withTitle.message }, { client: { name: "Ing. Laura Mendoza" } });
    expect(changedTitle.message).toBe("Hola Ing. Laura, aquí va lo de tu azotea.");

    const withoutTitle = applyDetails({ ...q, client: changedTitle.client, message: changedTitle.message }, { client: { name: "Laura Mendoza" } });
    expect(withoutTitle.message).toBe("Hola Laura, aquí va lo de tu azotea.");
  });

  it("falls back to the standard message when a different client would keep the previous name", () => {
    const r = applyDetails(
      { ...q, client: { ...q.client, name: "Sra. Laura Mendoza" }, message: "Hola Sra. Mendoza, aquí va lo de tu azotea." },
      { client: { name: "Lorena Díaz" } }
    );
    expect(r.message).toBe(standardMessage("Lorena Díaz", q.job.description));
  });

  it("a greeting saved cut short does not stay with the previous name", () => {
    const message = standardMessage("De León", q.job.description).replace("De León", "De");
    const r = applyDetails({ ...q, client: { ...q.client, name: "De León" }, message }, { client: { name: "Lorena Díaz" } });
    expect(r.message).toBe(standardMessage("Lorena Díaz", q.job.description));
  });

  it("does not put the new name where the message only said \"de\"", () => {
    const message = "Hola, de acuerdo a lo platicado le comparto la cotización.";
    const r = applyDetails({ ...q, client: { ...q.client, name: "De León" }, message }, { client: { name: "Lorena Díaz" } });
    expect(r.message).toBe(message);
  });

  it("when the job changes, the message is rewritten with the current name", () => {
    const r = applyDetails(q, { client: { name: "Lorena Díaz" }, job: { description: "Pintura de fachada" } });
    expect(r.message).toBe(standardMessage("Lorena Díaz", "Pintura de fachada"));
  });
});

describe("PATCH /api/quotes/[id] · edit details", () => {
  it("saves line items and details at once, in an already sent quote", async () => {
    await save(makeQuote({ id: "ed", status: "sent" }));
    const before = (await readStored("ed"))!;
    const res = await patch("ed", {
      lineItems: [{ lineItem: 0, quantity: 10 }],
      details: { client: { name: "Lorena Díaz" }, job: { timing: "El lunes" } },
    });
    expect(res.status).toBe(200);
    const q = (await readStored("ed"))!;
    expect(q.client).toEqual({ ...before.client, name: "Lorena Díaz" });
    expect(q.job).toEqual({ ...before.job, timing: "El lunes" });
    expect(q.items[0].quantity).toBe(10);
    expect(q.status).toBe("sent");
  });

  it("if a line item is not valid, it does not save the details either", async () => {
    await save(makeQuote({ id: "ed" }));
    const before = await readStored("ed");
    const res = await patch("ed", {
      lineItems: [{ conceptId: "no-existe", quantity: 1 }],
      details: { client: { name: "Lorena Díaz" } },
    });
    expect(res.status).toBe(400);
    expect(await readStored("ed")).toEqual(before);
  });

  it.each(["accepted", "deposit_paid", "lost"] as const)("does not edit a %s quote", async (status) => {
    await save(makeQuote({ id: "ed", status }));
    const before = await readStored("ed");
    const res = await patch("ed", { details: { client: { name: "Lorena Díaz" } } });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/borrador o enviada/);
    expect(await readStored("ed")).toEqual(before);
  });
});

describe("PATCH /api/quotes/[id] · details changed elsewhere", () => {
  const details = { client: { name: "Lorena Díaz" } };

  it("does not replace a detail that is no longer the one it was written over", async () => {
    const quote = await save(makeQuote());
    expect((await patch(quote.id, { details: { client: { name: "Laura Ríos" }, job: { notes: "Tocar el timbre" } } })).status).toBe(200);
    const r = await patch(quote.id, { details, before: { name: quote.client.name } });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { error: string }).error).toMatch(/cambió mientras la editabas/);
    expect((await readStored(quote.id))!.client.name).toBe("Laura Ríos");
  });

  it("saves it if what changed is another detail, or if it already says that because the answer was lost", async () => {
    const quote = await save(makeQuote());
    await patch(quote.id, { details: { job: { notes: "Tocar el timbre" } } });
    const body = { details, before: { name: quote.client.name } };
    expect((await patch(quote.id, body)).status).toBe(200);
    expect((await patch(quote.id, body)).status).toBe(200);
    expect((await readStored(quote.id))!.client.name).toBe("Lorena Díaz");
  });

  it("the phone is compared as it is shown in the form", async () => {
    const quote = await save(makeQuote());
    await patch(quote.id, { details: { client: { phone: "33 1234 5678" } } });
    const phone = (after: string, before: string) => patch(quote.id, { details: { client: { phone: after } }, before: { phone: before } });
    expect((await phone("55 9876 5432", "33 1234 5678")).status).toBe(200);
    expect((await phone("55 1111 2222", "33 1234 5678")).status).toBe(409);
  });
});
