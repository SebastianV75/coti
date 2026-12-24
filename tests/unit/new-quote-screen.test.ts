import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { camera, gate, letPermission, newPhone, openPage, phone, putAwayPhone, server, serverWaits } from "./new-quote-screen";

const GENERATE = "Generar cotización";
const EMPTY = { photos: [], voice: null, note: "" };
const REJECTED = { status: 422, error: "No se pudo leer la foto." };
const IRMA = { photos: ["bano.jpg", "piso.jpg"], voice: "azulejo para Irma", note: "Son 12 metros" };

beforeEach(newPhone);
afterEach(putAwayPhone);

type Page = Awaited<ReturnType<typeof openPage>>;
async function captureIrma(page: Page) {
  await page.addPhotos(...IRMA.photos);
  await page.record(IRMA.voice);
  await page.write(IRMA.note);
}

describe("generating", () => {
  it("sends the photos in order, the voice note and the text, and leaves nothing to come back", async () => {
    const page = await openPage();
    await captureIrma(page);
    expect(await page.form()).toEqual(IRMA);
    await page.tap(GENERATE);
    expect(server.sent).toEqual([{ key: expect.any(String), ...IRMA }]);
    expect(page.waiting()).toEqual([]);
    await page.tap("Hacer otra cotización");
    expect(await page.form()).toEqual(EMPTY);
    expect(await (await openPage()).form()).toEqual(EMPTY);
  });

  it("a double tap sends it once", async () => {
    const page = await openPage();
    await page.write("Pintar la barda");
    await page.doubleTap(GENERATE);
    expect(server.sent).toHaveLength(1);
  });

  it("the same text captured again afterwards is another job", async () => {
    const page = await openPage();
    for (let i = 0; i < 2; i++) {
      await page.write("Pintar la barda");
      await page.tap(GENERATE);
      await page.tap("Hacer otra cotización");
    }
    expect(server.sent.map((s) => s.note)).toEqual(["Pintar la barda", "Pintar la barda"]);
    expect(server.sent[0].key).not.toBe(server.sent[1].key);
  });

  it("with ten waiting it says so and keeps what is in the form", async () => {
    server.reply = async () => "no signal";
    const page = await openPage();
    for (let i = 1; i <= 10; i++) {
      await page.write(`Trabajo ${i}`);
      await page.tap(GENERATE);
    }
    expect(page.waiting()).toHaveLength(10);
    await captureIrma(page);
    const sent = server.sent.length;
    await page.tap(GENERATE);
    expect(page.text()).toContain("Ya tienes 10 cotizaciones por mandar.");
    expect(server.sent).toHaveLength(sent);
    expect(await page.form()).toEqual(IRMA);
  });
});

describe("reloading while it is being sent", () => {
  it("it goes out again whole and as the same quote, and the form is blank", async () => {
    const page = await openPage();
    await captureIrma(page);
    serverWaits();
    await page.tap(GENERATE);
    server.reply = async () => "ready";
    const again = await openPage();
    expect(await again.form()).toEqual(EMPTY);
    expect(server.sent).toEqual([server.sent[0], { ...IRMA, key: server.sent[0].key }]);
    expect(again.announced).toEqual([server.sent[0].key]);
    expect(phone.disk.size).toBe(0);
  });

  it("the next job, already started, comes back to the form without anything of the first one", async () => {
    const page = await openPage();
    await captureIrma(page);
    serverWaits();
    await page.tap(GENERATE);
    await page.addPhotos("jardin.jpg");
    await page.write("Podar el jardín de Óscar");
    const again = await openPage();
    const form = await again.form();
    expect(form.note).toBe("Podar el jardín de Óscar");
    expect(form.photos).toEqual(["jardin.jpg"]);
    expect(form.voice).toBeNull();
    expect(server.sent[1]).toEqual({ ...IRMA, key: server.sent[0].key });
  });

  it("with only a photo of the next job added, the text and voice of the first one do not come back with it", async () => {
    const page = await openPage();
    await captureIrma(page);
    serverWaits();
    await page.tap(GENERATE);
    await page.addPhotos("jardin.jpg");
    expect(await (await openPage()).form()).toEqual({ ...EMPTY, photos: ["jardin.jpg"] });
  });
});

describe("when the server rejects it", () => {
  it("all of it returns to the form, survives a reload and is resent as the same quote", async () => {
    const page = await openPage();
    await captureIrma(page);
    server.reply = async () => REJECTED;
    await page.tap(GENERATE);
    expect(page.text()).toContain("No se pudo leer la foto.");
    expect(await page.form()).toEqual(IRMA);
    expect(page.waiting()).toEqual([]);

    const again = await openPage();
    expect(await again.form()).toEqual(IRMA);
    expect(again.waiting()).toEqual([]);
    server.reply = async () => "ready";
    await again.tap(GENERATE);
    expect(server.sent).toHaveLength(2);
    expect(server.sent[1]).toEqual({ ...IRMA, key: server.sent[0].key });
  });

  it("corrected, it is another quote", async () => {
    const page = await openPage();
    await captureIrma(page);
    server.reply = async () => REJECTED;
    await page.tap(GENERATE);
    await page.tap("Quitar foto 1");
    await page.tap(GENERATE);
    expect(server.sent[1]).toMatchObject({ ...IRMA, photos: ["piso.jpg"] });
    expect(server.sent[1].key).not.toBe(server.sent[0].key);
  });

  it("with a photo of the next job still being reduced, the two do not mix", async () => {
    const page = await openPage();
    await captureIrma(page);
    const answer = serverWaits();
    await page.tap(GENERATE);
    const reducing = gate();
    camera.reducing = reducing.wait;
    await page.addPhotos("jardin.jpg");
    await page.settle(() => answer(REJECTED));
    expect(page.waiting()).toEqual([expect.stringContaining("2 fotos · voz de 3 s · “Son 12 metros”")]);
    await page.settle(reducing.open);
    expect(await page.form()).toEqual({ ...EMPTY, photos: ["jardin.jpg"] });
  });

  it.each(["asking for the microphone", "recording"])("while %s for the next job, the two do not mix", async (moment) => {
    const page = await openPage();
    await page.addPhotos("bano.jpg");
    await page.write("Azulejo para Irma");
    const answer = serverWaits();
    await page.tap(GENERATE);
    const permission = gate();
    letPermission(permission.wait);
    await page.startRecording();
    if (moment === "recording") {
      await page.settle(permission.open);
      await page.say("podar el jardín");
    }
    await page.settle(() => answer(REJECTED));
    expect(page.waiting()).toEqual([expect.stringContaining("1 foto · “Azulejo para Irma”")]);
    if (moment !== "recording") {
      await page.settle(permission.open);
      await page.say("podar el jardín");
    }
    await page.tap("Terminar grabación");
    expect(await page.form()).toEqual({ ...EMPTY, voice: "podar el jardín" });
    // And that is all the phone has of it.
    expect(await (await openPage()).form()).toEqual({ ...EMPTY, voice: "podar el jardín" });
  });

  it("from another section, it waits with its reason and can be edited again, whole", async () => {
    const page = await openPage();
    await captureIrma(page);
    const answer = serverWaits();
    await page.tap(GENERATE);
    await page.leave();
    await page.settle(() => answer(REJECTED));
    await page.comeBack();
    expect(await page.form()).toEqual(EMPTY);
    expect(page.waiting()).toEqual([expect.stringContaining("No se pudo leer la foto.")]);
    await page.tap("Volver a editar");
    expect(await page.form()).toEqual(IRMA);
    expect(page.waiting()).toEqual([]);
    expect(await (await openPage()).form()).toEqual(IRMA);
  });

  it("leaving while a slow phone puts it back does not lose any of it", async () => {
    const page = await openPage();
    await captureIrma(page);
    const answer = serverWaits();
    await page.tap(GENERATE);
    const slow = gate();
    phone.busy = slow.wait;
    await page.settle(() => answer(REJECTED));
    await page.leave();
    phone.busy = null;
    await page.settle(slow.open);
    await page.comeBack();
    expect(await page.form()).toEqual(IRMA);
    expect(page.waiting()).toEqual([]);
  });

  it("if the phone has no space to put it back, it stays on screen with a warning", async () => {
    const page = await openPage();
    await captureIrma(page);
    server.reply = async () => REJECTED;
    phone.refuses = (key) => key.startsWith("draft/");
    await page.tap(GENERATE);
    expect(await page.form()).toEqual(IRMA);
    expect(page.text()).toContain("Este teléfono no dejó guardar el borrador.");
  });

  it("if the phone had no space for the shipment, the draft is still there after a reload", async () => {
    const page = await openPage();
    await captureIrma(page);
    phone.refuses = (key) => key.startsWith("outbox/");
    server.reply = async () => REJECTED;
    await page.tap(GENERATE);
    expect(await page.form()).toEqual(IRMA);
    const again = await openPage();
    expect(await again.form()).toEqual(IRMA);
    expect(again.waiting()).toEqual([]);
  });
});

describe("the next job, captured while the first one is being sent", () => {
  it("a photo that is still being reduced when the first one is ready is the only thing left", async () => {
    const page = await openPage();
    await captureIrma(page);
    const answer = serverWaits();
    await page.tap(GENERATE);
    const reducing = gate();
    camera.reducing = reducing.wait;
    await page.addPhotos("jardin.jpg");
    await page.settle(() => answer("ready"));
    await page.settle(reducing.open);
    expect(await page.form()).toEqual({ ...EMPTY, photos: ["jardin.jpg"] });
    await page.tap("Hacer otra cotización");
    expect(await page.form()).toEqual({ ...EMPTY, photos: ["jardin.jpg"] });
  });

  it("leaving with its photo half-way, it is there on coming back, without the first one", async () => {
    const page = await openPage();
    await captureIrma(page);
    const answer = serverWaits();
    await page.tap(GENERATE);
    await page.write("Podar el jardín de Óscar");
    const reducing = gate();
    camera.reducing = reducing.wait;
    await page.addPhotos("jardin.jpg");
    await page.leave();
    await page.settle(reducing.open);
    await page.settle(() => answer("ready"));
    expect(page.announced).toEqual([server.sent[0].key]);
    await page.comeBack();
    expect(await page.form()).toEqual({ photos: ["jardin.jpg"], voice: null, note: "Podar el jardín de Óscar" });
  });

  it("the notice about a file of its own stays on starting it", async () => {
    const page = await openPage();
    await page.write("Azulejo para Irma");
    const answer = serverWaits();
    await page.tap(GENERATE);
    await page.addPhotos("jardin.jpg", "broken.jpg");
    await page.settle(() => answer("ready"));
    await page.tap("Hacer otra cotización");
    expect(page.text()).toContain("“broken.jpg” no es una foto y no se agregó.");
    expect((await page.form()).photos).toEqual(["jardin.jpg"]);
  });
});

describe("the example", () => {
  const example = { note: "Impermeabilizar la azotea de Rosa", withMedia: false };

  it("rejected, it is still the example; sent, the next job is not", async () => {
    const page = await openPage("b1", example);
    await page.tap("Usar el ejemplo");
    expect(await page.form()).toEqual({ ...EMPTY, note: example.note });
    server.reply = async () => REJECTED;
    await page.tap(GENERATE);
    expect(page.text()).toContain("Ejemplo cargado");
    expect((await openPage("b1", example)).text()).toContain("Ejemplo cargado");

    server.reply = async () => "ready";
    await page.tap(GENERATE);
    await page.tap("Hacer otra cotización");
    await page.write("Podar el jardín de Óscar");
    expect(page.text()).not.toContain("Ejemplo cargado");
    expect((await openPage("b1", example)).text()).not.toContain("Ejemplo cargado");
  });
});

describe("another account on the same phone", () => {
  it("does not see the draft, which waits for its owner", async () => {
    const page = await openPage("b1");
    await captureIrma(page);
    await page.leave();
    await page.comeBack("b2");
    expect(await page.form()).toEqual(EMPTY);
    await page.write("Trabajo de la otra cuenta");
    expect(await (await openPage("b1")).form()).toEqual(IRMA);
    expect(await (await openPage("b2")).form()).toEqual({ ...EMPTY, note: "Trabajo de la otra cuenta" });
  });

  it("does not receive a photo that was still being reduced, nor what was being sent", async () => {
    const page = await openPage("b1");
    await page.write("Azulejo para Irma");
    const answer = serverWaits();
    await page.tap(GENERATE);
    const reducing = gate();
    camera.reducing = reducing.wait;
    await page.addPhotos("jardin.jpg");
    await page.leave();
    await page.comeBack("b2");
    await page.settle(reducing.open);
    await page.settle(() => answer(REJECTED));
    expect(await page.form()).toEqual(EMPTY);
    expect(page.waiting()).toEqual([]);
    expect(await (await openPage("b2")).form()).toEqual(EMPTY);
    expect((await openPage("b1")).waiting()).toEqual([expect.stringContaining("Azulejo para Irma")]);
  });

  it("signing out and deleting everything also drops the photo that was being reduced", async () => {
    const page = await openPage();
    await page.write("Azulejo para Irma");
    const reducing = gate();
    camera.reducing = reducing.wait;
    await page.addPhotos("bano.jpg");
    await page.leave();
    await page.signOutErasing();
    await page.settle(reducing.open);
    expect(phone.disk.size).toBe(0);
    await page.comeBack();
    expect(await page.form()).toEqual(EMPTY);
  });
});

describe("the draft kept on the phone", () => {
  it("two tabs with the same draft give a single quote", async () => {
    await captureIrma(await openPage());
    const [one, two] = [await openPage(), await openPage()];
    await one.tap(GENERATE);
    expect(await two.form()).toEqual(IRMA);
    await two.tap(GENERATE);
    expect(server.sent).toHaveLength(2);
    expect(server.sent[1]).toEqual(server.sent[0]);
  });

  it("what was captured before a slow phone answers is kept, after the photos it had", async () => {
    const before = await openPage();
    await before.addPhotos("bano.jpg");
    await before.write("Lo de ayer");
    const slow = gate();
    phone.busy = slow.wait;
    const page = await openPage();
    await page.write("Lo de hoy");
    await page.addPhotos("piso.jpg");
    phone.busy = null;
    await page.settle(slow.open);
    expect(await page.form()).toEqual({ photos: ["bano.jpg", "piso.jpg"], voice: null, note: "Lo de hoy" });
    expect(await (await openPage()).form()).toEqual({ photos: ["bano.jpg", "piso.jpg"], voice: null, note: "Lo de hoy" });
  });

  it("after a month it is deleted, also the one of another account", async () => {
    await captureIrma(await openPage("b1"));
    const { savedAt } = phone.disk.get("draft/b1/note") as { savedAt: number };
    for (const record of phone.disk.values()) (record as { savedAt: number }).savedAt = savedAt - 31 * 24 * 3600 * 1000;
    expect(await (await openPage("b2")).form()).toEqual(EMPTY);
    expect(phone.disk.size).toBe(0);
  });

  it("if the page dies while recording, what was said until then comes back, with its length", async () => {
    const page = await openPage();
    await page.startRecording();
    await page.say("azulejo ", 3);
    await page.say("para Irma", 3);
    const again = await openPage();
    expect((await again.form()).voice).toBe("azulejo para Irma");
    expect(again.text()).toContain("Nota grabada · 6 s");
  });

  it("photos that arrive after leaving never go past six", async () => {
    const page = await openPage();
    await page.addPhotos("1.jpg", "2.jpg", "3.jpg", "4.jpg", "5.jpg");
    const reducing = gate();
    camera.reducing = reducing.wait;
    await page.addPhotos("6.jpg", "7.jpg");
    await page.leave();
    await page.settle(reducing.open);
    await page.comeBack();
    const six = { ...EMPTY, photos: ["1.jpg", "2.jpg", "3.jpg", "4.jpg", "5.jpg", "6.jpg"] };
    expect(await page.form()).toEqual(six);
    expect(await (await openPage()).form()).toEqual(six);
  });
});
