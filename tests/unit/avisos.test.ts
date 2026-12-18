import webpush, { type PushSubscription } from "web-push";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as avisosRoute from "@/app/api/avisos/route";
import * as aceptarRoute from "@/app/api/pagar/[id]/aceptar/route";
import { avisarNegocio, avisoDeAceptada } from "@/lib/avisos";
import { configAvisos } from "@/lib/avisos-config";
import { esServicioPush } from "@/lib/avisos-input";
import { guardarSuscripcion, MAX_EQUIPOS, suscripcionesDe } from "@/lib/avisos-store";
import { crearCuenta, ctxId, cuenta, guardar, leer, makeQuote, pedir, setupDb } from "./helpers";

// `after` de Next solo existe dentro de una petición real: aquí se juntan las tareas para esperarlas.
const pendientes: (() => Promise<unknown>)[] = [];
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (tarea: () => Promise<unknown>) => void pendientes.push(tarea),
}));
const terminarPendientes = async () => void (await Promise.all(pendientes.splice(0).map((t) => t())));

setupDb();

const vapid = webpush.generateVAPIDKeys();
const P256DH = webpush.generateVAPIDKeys().publicKey;
const AUTH = Buffer.alloc(16, 7).toString("base64url");
const equipo = (n: number | string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/equipo-${n}`,
  keys: { p256dh: P256DH, auth: AUTH },
});

const enviar = vi.spyOn(webpush, "sendNotification");
const conLlaves = () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", vapid.publicKey);
  vi.stubEnv("VAPID_PRIVATE_KEY", vapid.privateKey);
  vi.stubEnv("VAPID_SUBJECT", "mailto:coti@ejemplo.mx");
};

beforeEach(() => {
  conLlaves();
  pendientes.length = 0;
  enviar.mockReset().mockResolvedValue({ statusCode: 201, body: "", headers: {} });
});
afterEach(() => void vi.unstubAllEnvs());

const endpoints = async (negocioId = cuenta().negocioId) => (await suscripcionesDe(negocioId)).map((s) => s.endpoint).sort();
const destinatarios = () => enviar.mock.calls.map(([s]) => (s as PushSubscription).endpoint).sort();

const api = (method: "POST" | "DELETE", body: unknown, cookie?: string) =>
  avisosRoute[method](
    pedir("/api/avisos", {
      method,
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
      ...(cookie === undefined ? {} : { cookie }),
    })
  );

const enviada = () => guardar(makeQuote({ id: "enviada", folio: "COT-2026-0117", status: "enviada" }));
const aceptar = (cookie = "") =>
  aceptarRoute.POST(pedir("/api/pagar/enviada/aceptar", { method: "POST", cookie }), ctxId("enviada"));

describe("llaves VAPID", () => {
  const completas = { VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey };

  it("sin llaves, con llaves mal copiadas o sin contacto, los avisos quedan apagados", () => {
    expect(configAvisos({})).toBeNull();
    expect(configAvisos({ VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_SUBJECT: "mailto:a@b.mx" })).toBeNull();
    expect(configAvisos({ ...completas, VAPID_PRIVATE_KEY: "corta", VAPID_SUBJECT: "mailto:a@b.mx" })).toBeNull();
    expect(configAvisos(completas)).toBeNull();
    expect(configAvisos({ ...completas, VAPID_SUBJECT: "a@b.mx" })).toBeNull();
    expect(configAvisos({ ...completas, COTI_URL_PUBLICA: "http://localhost:3000" })).toBeNull();
  });

  it("el contacto es VAPID_SUBJECT o, si falta, la dirección pública", () => {
    expect(configAvisos({ ...completas, COTI_URL_PUBLICA: "https://coti.ejemplo.mx" })?.subject).toBe("https://coti.ejemplo.mx");
    expect(configAvisos({ ...completas, VAPID_SUBJECT: "mailto:a@b.mx" })?.subject).toBe("mailto:a@b.mx");
  });
});

describe("POST y DELETE /api/avisos", () => {
  it("guarda el equipo una sola vez y lo borra al desactivar", async () => {
    expect((await api("POST", equipo(1))).status).toBe(200);
    expect((await api("POST", equipo(1))).status).toBe(200);
    expect(await endpoints()).toEqual([equipo(1).endpoint]);
    expect((await api("DELETE", { endpoint: equipo(1).endpoint })).status).toBe(200);
    expect(await endpoints()).toEqual([]);
  });

  it("sin sesión responde 401 y sin llaves no guarda nada", async () => {
    expect((await api("POST", equipo(1), "")).status).toBe(401);
    expect((await api("DELETE", { endpoint: equipo(1).endpoint }, "")).status).toBe(401);
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    expect((await api("POST", equipo(1))).status).toBe(503);
    expect(await endpoints()).toEqual([]);
  });

  it("solo acepta direcciones de los servicios push: el servidor no llama a donde le digan", async () => {
    for (const endpoint of [
      "http://fcm.googleapis.com/x",
      "https://127.0.0.1/x",
      "https://localhost/x",
      "https://fcm.googleapis.com:8000/x",
      "https://fcm.googleapis.com.ejemplo.com/x",
      "https://google.com/x",
      "https://www.google.com/x",
      "https://x.jmt17.google.com/x",
      "https://usuario@fcm.googleapis.com/x",
      "no es una dirección",
    ]) {
      expect((await api("POST", { ...equipo(1), endpoint })).status, endpoint).toBe(400);
    }
    expect((await api("POST", { ...equipo(1), keys: { p256dh: "corta", auth: AUTH } })).status).toBe(400);
    expect(await endpoints()).toEqual([]);
    for (const endpoint of [
      "https://jmt17.google.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/abc",
      "https://wns2-bl2p.notify.windows.com/w/?token=abc",
    ]) {
      expect(esServicioPush(endpoint), endpoint).toBe(true);
    }
  });

  it("otra cuenta no puede apagar los avisos de este negocio", async () => {
    await api("POST", equipo(1));
    const otra = await crearCuenta("otra@ejemplo.mx");
    await api("DELETE", { endpoint: equipo(1).endpoint }, otra.cookie);
    expect(await endpoints()).toEqual([equipo(1).endpoint]);
    // En cambio, si esa cuenta activa los avisos en el mismo equipo, el equipo pasa a ser suyo.
    await api("POST", equipo(1), otra.cookie);
    expect(await endpoints()).toEqual([]);
    expect(await endpoints(otra.negocioId)).toEqual([equipo(1).endpoint]);
  });

  it(`conserva como mucho ${MAX_EQUIPOS} equipos, los más recientes`, async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      for (let i = 0; i < MAX_EQUIPOS + 2; i++) {
        vi.setSystemTime(new Date(2026, 0, 1, 0, 0, i));
        await guardarSuscripcion(cuenta().negocioId, equipo(i));
      }
    } finally {
      vi.useRealTimers();
    }
    const quedan = await endpoints();
    expect(quedan).toHaveLength(MAX_EQUIPOS);
    expect(quedan).not.toContain(equipo(0).endpoint);
    expect(quedan).not.toContain(equipo(1).endpoint);
  });
});

describe("envío", () => {
  const aviso = { titulo: "t", cuerpo: "c", url: "/", tag: "x" };

  it("manda a cada equipo del negocio y borra solo los que ya no existen (404 y 410)", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const n of ["ok", "404", "410", "500", "red"]) await guardarSuscripcion(cuenta().negocioId, equipo(n));
    const otra = await crearCuenta("otra@ejemplo.mx");
    await guardarSuscripcion(otra.negocioId, equipo("ajeno"));
    enviar.mockImplementation(async (s) => {
      const fin = s.endpoint.split("equipo-")[1];
      if (fin === "red") throw new Error("socket hang up");
      if (fin !== "ok") throw Object.assign(new Error("push"), { statusCode: Number(fin) });
      return { statusCode: 201, body: "", headers: {} };
    });

    await avisarNegocio(cuenta().negocioId, aviso);

    expect(destinatarios()).toEqual(["404", "410", "500", "ok", "red"].map((n) => equipo(n).endpoint));
    expect(await endpoints()).toEqual(["500", "ok", "red"].map((n) => equipo(n).endpoint));
    expect(await endpoints(otra.negocioId)).toEqual([equipo("ajeno").endpoint]);
    // Lo que falla queda en los logs, sin la dirección del equipo.
    expect(log).toHaveBeenCalledTimes(2);
    expect(log.mock.calls.join(" ")).not.toContain("fcm.googleapis.com");
    expect(enviar.mock.calls[0][2]).toMatchObject({ vapidDetails: { publicKey: vapid.publicKey }, urgency: "high" });
    log.mockRestore();
  });

  it("sin llaves no manda nada", async () => {
    await guardarSuscripcion(cuenta().negocioId, equipo(1));
    vi.stubEnv("VAPID_PUBLIC_KEY", "");
    await avisarNegocio(cuenta().negocioId, aviso);
    expect(enviar).not.toHaveBeenCalled();
    expect(await endpoints()).toHaveLength(1);
  });

  it("el aviso dice quién aceptó y lleva a la cotización", () => {
    expect(avisoDeAceptada(makeQuote({ id: "abc", folio: "COT-2026-0001" }))).toEqual({
      titulo: "Cliente Prueba aceptó tu cotización",
      cuerpo: "COT-2026-0001 · Total $4,408.00 · Anticipo $2,204.00",
      url: "/cotizacion/abc",
      tag: "aceptada-abc",
    });
    expect(avisoDeAceptada(makeQuote({ cliente: { nombre: " ", telefono: "", direccion: "" } })).titulo).toBe(
      "Tu cliente aceptó tu cotización"
    );
  });
});

describe("cuando el cliente acepta", () => {
  beforeEach(async () => {
    await enviada();
    await guardarSuscripcion(cuenta().negocioId, equipo(1));
  });

  it("responde primero y avisa después, una sola vez aunque toque dos veces", async () => {
    expect((await aceptar()).status).toBe(200);
    expect(enviar).not.toHaveBeenCalled();
    await terminarPendientes();
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(enviar.mock.calls[0][1]))).toMatchObject({ url: "/cotizacion/enviada" });

    expect((await aceptar()).status).toBe(200);
    await terminarPendientes();
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it("si es el dueño probando su propio link, no se avisa", async () => {
    expect((await aceptar(cuenta().cookie)).status).toBe(200);
    await terminarPendientes();
    expect(enviar).not.toHaveBeenCalled();
  });

  it("que falle el envío no cambia la respuesta ni la aceptación", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    enviar.mockRejectedValue(new Error("sin red"));
    const res = await aceptar();
    await terminarPendientes();
    expect(res.status).toBe(200);
    expect((await leer("enviada"))?.status).toBe("aceptada");
    log.mockRestore();
  });

  it("sin llaves VAPID el cliente acepta igual", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    const res = await aceptar();
    await terminarPendientes();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "aceptada" });
    expect(enviar).not.toHaveBeenCalled();
  });
});
