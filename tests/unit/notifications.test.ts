import webpush, { type PushSubscription } from "web-push";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as avisosRoute from "@/app/api/avisos/route";
import { notifyBusiness, acceptedNotice } from "@/lib/notifications";
import { notificationsConfig } from "@/lib/notifications-config";
import { isPushService } from "@/lib/notifications-input";
import { saveSubscription, MAX_DEVICES, subscriptionsOf } from "@/lib/notifications-store";
import { acceptAsClient, createAccount, account, save, readIt, makeQuote, request, setupDb } from "./helpers";

// `after` de Next solo existe dentro de una petición real: aquí se juntan las tareas para esperarlas.
const pendingItems: (() => Promise<unknown>)[] = [];
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => Promise<unknown>) => void pendingItems.push(task),
}));
const finishPending = async () => void (await Promise.all(pendingItems.splice(0).map((t) => t())));

setupDb();

const vapid = webpush.generateVAPIDKeys();
const P256DH = webpush.generateVAPIDKeys().publicKey;
const AUTH = Buffer.alloc(16, 7).toString("base64url");
const device = (n: number | string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/equipo-${n}`,
  keys: { p256dh: P256DH, auth: AUTH },
});

const send = vi.spyOn(webpush, "sendNotification");
const withKeys = () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", vapid.publicKey);
  vi.stubEnv("VAPID_PRIVATE_KEY", vapid.privateKey);
  vi.stubEnv("VAPID_SUBJECT", "mailto:coti@ejemplo.mx");
};

beforeEach(() => {
  withKeys();
  pendingItems.length = 0;
  send.mockReset().mockResolvedValue({ statusCode: 201, body: "", headers: {} });
});
afterEach(() => void vi.unstubAllEnvs());

const endpoints = async (businessId = account().businessId) => (await subscriptionsOf(businessId)).map((s) => s.endpoint).sort();
const recipients = () => send.mock.calls.map(([s]) => (s as PushSubscription).endpoint).sort();

const api = (method: "POST" | "DELETE", body: unknown, cookie?: string) =>
  avisosRoute[method](
    request("/api/avisos", {
      method,
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
      ...(cookie === undefined ? {} : { cookie }),
    })
  );

const sent = () => save(makeQuote({ id: "sent", folio: "COT-2026-0117", status: "sent" }));
const accept = (cookie = "") => acceptAsClient("sent", { cookie });

describe("llaves VAPID", () => {
  const completeOnes = { VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey };

  it("sin llaves, con llaves mal copiadas o sin contacto, los avisos quedan apagados", () => {
    expect(notificationsConfig({})).toBeNull();
    expect(notificationsConfig({ VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_SUBJECT: "mailto:a@b.mx" })).toBeNull();
    expect(notificationsConfig({ ...completeOnes, VAPID_PRIVATE_KEY: "corta", VAPID_SUBJECT: "mailto:a@b.mx" })).toBeNull();
    expect(notificationsConfig(completeOnes)).toBeNull();
    expect(notificationsConfig({ ...completeOnes, VAPID_SUBJECT: "a@b.mx" })).toBeNull();
    expect(notificationsConfig({ ...completeOnes, COTI_URL_PUBLICA: "http://localhost:3000" })).toBeNull();
  });

  it("el contacto es VAPID_SUBJECT o, si falta, la dirección pública", () => {
    expect(notificationsConfig({ ...completeOnes, COTI_URL_PUBLICA: "https://coti.ejemplo.mx" })?.subject).toBe("https://coti.ejemplo.mx");
    expect(notificationsConfig({ ...completeOnes, VAPID_SUBJECT: "mailto:a@b.mx" })?.subject).toBe("mailto:a@b.mx");
  });
});

describe("POST y DELETE /api/avisos", () => {
  it("guarda el equipo una sola vez y lo borra al desactivar", async () => {
    expect((await api("POST", device(1))).status).toBe(200);
    expect((await api("POST", device(1))).status).toBe(200);
    expect(await endpoints()).toEqual([device(1).endpoint]);
    expect((await api("DELETE", { endpoint: device(1).endpoint })).status).toBe(200);
    expect(await endpoints()).toEqual([]);
  });

  it("sin sesión responde 401 y sin llaves no guarda nada", async () => {
    expect((await api("POST", device(1), "")).status).toBe(401);
    expect((await api("DELETE", { endpoint: device(1).endpoint }, "")).status).toBe(401);
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    expect((await api("POST", device(1))).status).toBe(503);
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
      expect((await api("POST", { ...device(1), endpoint })).status, endpoint).toBe(400);
    }
    expect((await api("POST", { ...device(1), keys: { p256dh: "corta", auth: AUTH } })).status).toBe(400);
    expect(await endpoints()).toEqual([]);
    for (const endpoint of [
      "https://jmt17.google.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/abc",
      "https://wns2-bl2p.notify.windows.com/w/?token=abc",
    ]) {
      expect(isPushService(endpoint), endpoint).toBe(true);
    }
  });

  it("otra cuenta no puede apagar los avisos de este negocio", async () => {
    await api("POST", device(1));
    const another = await createAccount("otra@ejemplo.mx");
    await api("DELETE", { endpoint: device(1).endpoint }, another.cookie);
    expect(await endpoints()).toEqual([device(1).endpoint]);
    // En cambio, si esa cuenta activa los avisos en el mismo equipo, el equipo pasa a ser suyo.
    await api("POST", device(1), another.cookie);
    expect(await endpoints()).toEqual([]);
    expect(await endpoints(another.businessId)).toEqual([device(1).endpoint]);
  });

  it(`conserva como mucho ${MAX_DEVICES} equipos, los más recientes`, async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      for (let i = 0; i < MAX_DEVICES + 2; i++) {
        vi.setSystemTime(new Date(2026, 0, 1, 0, 0, i));
        await saveSubscription(account().businessId, device(i));
      }
    } finally {
      vi.useRealTimers();
    }
    const remaining = await endpoints();
    expect(remaining).toHaveLength(MAX_DEVICES);
    expect(remaining).not.toContain(device(0).endpoint);
    expect(remaining).not.toContain(device(1).endpoint);
  });
});

describe("envío", () => {
  const notice = { title: "t", body: "c", url: "/", tag: "x" };

  it("manda a cada equipo del negocio y borra solo los que ya no existen (404 y 410)", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const n of ["ok", "404", "410", "500", "red"]) await saveSubscription(account().businessId, device(n));
    const another = await createAccount("otra@ejemplo.mx");
    await saveSubscription(another.businessId, device("ajeno"));
    send.mockImplementation(async (s) => {
      const end = s.endpoint.split("equipo-")[1];
      if (end === "red") throw new Error("socket hang up");
      if (end !== "ok") throw Object.assign(new Error("push"), { statusCode: Number(end) });
      return { statusCode: 201, body: "", headers: {} };
    });

    await notifyBusiness(account().businessId, notice);

    expect(recipients()).toEqual(["404", "410", "500", "ok", "red"].map((n) => device(n).endpoint));
    expect(await endpoints()).toEqual(["500", "ok", "red"].map((n) => device(n).endpoint));
    expect(await endpoints(another.businessId)).toEqual([device("ajeno").endpoint]);
    // Lo que falla queda en los logs, sin la dirección del equipo.
    expect(log).toHaveBeenCalledTimes(2);
    expect(log.mock.calls.join(" ")).not.toContain("fcm.googleapis.com");
    expect(send.mock.calls[0][2]).toMatchObject({ vapidDetails: { publicKey: vapid.publicKey }, urgency: "high" });
    log.mockRestore();
  });

  it("sin llaves no manda nada", async () => {
    await saveSubscription(account().businessId, device(1));
    vi.stubEnv("VAPID_PUBLIC_KEY", "");
    await notifyBusiness(account().businessId, notice);
    expect(send).not.toHaveBeenCalled();
    expect(await endpoints()).toHaveLength(1);
  });

  it("el aviso dice quién aceptó y lleva a la cotización", () => {
    expect(acceptedNotice(makeQuote({ id: "abc", folio: "COT-2026-0001" }))).toEqual({
      title: "Cliente Prueba aceptó tu cotización",
      body: "COT-2026-0001 · Total $4,408.00 · Anticipo $2,204.00",
      url: "/cotizacion/abc",
      tag: "aceptada-abc",
    });
    expect(acceptedNotice(makeQuote({ client: { name: " ", phone: "", address: "" } })).title).toBe(
      "Tu cliente aceptó tu cotización"
    );
  });
});

describe("cuando el cliente acepta", () => {
  beforeEach(async () => {
    await sent();
    await saveSubscription(account().businessId, device(1));
  });

  it("responde primero y avisa después, una sola vez aunque toque dos veces", async () => {
    expect((await accept()).status).toBe(200);
    expect(send).not.toHaveBeenCalled();
    await finishPending();
    expect(send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(send.mock.calls[0][1]))).toMatchObject({ url: "/cotizacion/sent" });

    expect((await accept()).status).toBe(200);
    await finishPending();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("si es el dueño probando su propio link, no se avisa", async () => {
    expect((await accept(account().cookie)).status).toBe(200);
    await finishPending();
    expect(send).not.toHaveBeenCalled();
  });

  it("que falle el envío no cambia la respuesta ni la aceptación", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    send.mockRejectedValue(new Error("sin red"));
    const res = await accept();
    await finishPending();
    expect(res.status).toBe(200);
    expect((await readIt("sent"))?.status).toBe("accepted");
    log.mockRestore();
  });

  it("sin llaves VAPID el cliente acepta igual", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    const res = await accept();
    await finishPending();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "accepted" });
    expect(send).not.toHaveBeenCalled();
  });
});
