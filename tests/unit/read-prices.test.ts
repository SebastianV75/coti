import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as leerRoute from "@/app/api/catalogo/leer/route";
import { listCatalog } from "@/lib/catalog-store";
import { reviewRows, rowsAsList, type DraftRow } from "@/lib/price-rows";
import { parsePastedList } from "@/lib/pasted-list";
import { readPrice, spokenAmounts } from "@/lib/read-prices";
import { VoiceError } from "@/lib/errors";
import { transcribeAudio } from "@/lib/transcribe";
import { account, request, setupDb } from "./helpers";

vi.mock("@/lib/transcribe", () => ({ transcribeAudio: vi.fn() }));

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);

describe("spokenAmounts", () => {
  it.each([
    ["pintura interior, metro, noventa y cinco pesos", [95]],
    ["minisplit dos mil ochocientos y recarga mil trescientos", [2800, 1300]],
    ["minisplit 2,800 y la recarga 1.300", [2800, 1300]],
    ["muro a 2 mil 500, firme a mil 200 pesos", [2500, 1200]],
    ["salida ciento veintiún pesos, otra en cien", [121, 100]],
    ["portón 95.50", [95.5]],
    ["treinta y un mil quinientos cuarenta y dos", [31542]],
  ])("«%s»", (text, amounts) => {
    const found = spokenAmounts(text);
    for (const n of amounts) expect(found).toContain(n);
  });

  it("does not join amounts that go apart", () => {
    expect([...spokenAmounts("contacto doce, quinientos")]).toEqual([12, 500]);
    expect(spokenAmounts("2 llaves 850")).not.toContain(2850);
    expect(spokenAmounts("dos mil quinientos")).not.toContain(500);
  });
});

describe("readPrice", () => {
  it("reads the number as written and never guesses", () => {
    expect(readPrice("$1,450.50")).toBe(1450.5);
    expect(readPrice("95")).toBe(95);
    // Range, ambiguous thousands, missing, zero, text.
    for (const raw of ["100-150", "1.450", "", null, "0", "-5", "por definir"]) expect(readPrice(raw)).toBeNull();
  });

  it("in a dictation only accepts an amount that was said", () => {
    const spoken = spokenAmounts("pintura interior a noventa y cinco");
    expect(readPrice("95", spoken)).toBe(95);
    expect(readPrice("120", spoken)).toBeNull();
  });
});

describe("reviewRows", () => {
  const row = (key: string, r: Partial<DraftRow>): DraftRow => ({ key, concept: "Pintura", unit: "m²", price: "95", category: "Pintura", ...r });

  it("says what each row is missing, and the ready ones import as they are", () => {
    const rows = [
      row("ok", {}),
      row("price", { concept: "Resane", price: "" }),
      row("unit", { concept: "Esmalte", unit: "" }),
      row("both", { concept: "Sellado", unit: "", price: "" }),
      row("repeated", {}),
      row("existing", { concept: "Firme", category: "Albañilería" }),
      row("name", { concept: " " }),
    ];
    const firme = { id: "firme", concept: "firme", category: "albanileria", unit: "m²", price: 540 };
    const { problems, matches } = reviewRows(rows, [firme]);
    expect(Object.fromEntries(matches)).toEqual({ existing: { entries: [firme], changes: [firme] } });
    expect(Object.fromEntries(problems)).toEqual({
      price: "Falta el precio.",
      unit: "Falta la unidad.",
      both: "Faltan la unidad y el precio.",
      repeated: "Está repetido: ya viene más arriba.",
      name: "Escribe el concepto.",
    });
    expect(parsePastedList(rowsAsList([rows[0]])).valid).toEqual([{ concept: "Pintura", unit: "m²", price: 95, category: "Pintura", cost: undefined }]);
  });
});

describe("POST /api/catalogo/leer", () => {
  setupDb();
  const send = (parts: Record<string, File>, cookie?: string) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(parts)) form.append(k, v);
    return leerRoute.POST(request("/api/catalogo/leer", { method: "POST", body: form, cookie }));
  };
  const photo = () => new File([JPG], "lista.jpg", { type: "image/jpeg" });
  const audio = () => new File([Buffer.alloc(200, 1)], "nota.webm", { type: "audio/webm" });
  const fetchMock = vi.fn();
  const answer = (rows: unknown, stop_reason = "tool_use") =>
    fetchMock.mockResolvedValue(Response.json({ content: [{ type: "tool_use", name: "submit_prices", input: { rows } }], stop_reason }));

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(transcribeAudio).mockReset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("returns the rows to review, leaves in blank what is not clear and saves nothing", async () => {
    const before = (await listCatalog(account().businessId)).length;
    answer([
      { concept: "Cambio de <b>chapa", unit: "pieza", price: "$350.00", category: "Carpintería" },
      { concept: "Barniz", unit: "", price: null, category: "General" },
      { concept: "  ", unit: "m²", price: "10", category: "General" },
    ]);
    const res = await send({ photos: photo() });
    expect(res.status).toBe(200);
    expect((await res.json()).rows).toEqual([
      { concept: "Cambio de bchapa", unit: "pieza", price: 350, category: "Carpintería" },
      { concept: "Barniz", unit: "", price: null, category: "General" },
    ]);
    expect(await listCatalog(account().businessId)).toHaveLength(before);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).messages[0].content[0].type).toBe("image");
  });

  it("drops a price that was not said in the dictation", async () => {
    vi.mocked(transcribeAudio).mockResolvedValue({ text: "Pintura interior, metro, noventa y cinco. Resane no sé cuánto." });
    answer([
      { concept: "Pintura interior", unit: "m²", price: "95", category: "Pintura" },
      { concept: "Resane", unit: "m²", price: "120", category: "Pintura" },
    ]);
    const body = await (await send({ audio: audio() })).json();
    expect(body.rows.map((r: { price: number | null }) => r.price)).toEqual([95, null]);
    expect(body.heard).toMatch(/Resane no sé/);
  });

  it("explains in Spanish what went wrong, with its status", async () => {
    const status = async (res: Response, code: number, text: RegExp) => {
      expect(res.status).toBe(code);
      expect((await res.json()).error).toMatch(text);
    };
    await status(await send({}), 400, /al menos una foto/);
    await status(await send({ photos: photo(), audio: audio() }), 400, /uno de los dos/);
    await status(await send({ photos: new File(["hola"], "x.jpg", { type: "image/jpeg" }) }), 400, /no es una foto/);
    expect(fetchMock).not.toHaveBeenCalled();

    answer([]);
    await status(await send({ photos: photo() }), 422, /No encontré precios en la foto/);
    answer([{ concept: "Pin" }], "max_tokens");
    await status(await send({ photos: photo() }), 500, /por partes/);
    vi.mocked(transcribeAudio).mockResolvedValueOnce({ text: "" });
    await status(await send({ audio: audio() }), 422, /No se escuchó voz/);
    vi.mocked(transcribeAudio).mockRejectedValueOnce(new VoiceError("Tu nota de voz.", 502));
    await status(await send({ audio: audio() }), 503, /Intenta con una foto/);

    vi.stubEnv("COTI_MAX_AGENT_RUNS_PER_HOUR", "0");
    await status(await send({ photos: photo() }), 429, /pausó la IA/);
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    await status(await send({ photos: photo() }), 503, /no puede leer fotos ni audios/);
    await status(await send({ photos: photo() }, ""), 401, /./);
  });
});
