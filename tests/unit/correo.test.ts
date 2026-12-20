import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMAIL_FAILED, codeEmail, hasEmail, sendEmail } from "@/lib/correo";

const DE = "Coti <hola@ejemplo.mx>";
const email = codeEmail("ana@ejemplo.mx", "123456", 10);

beforeEach(() => {
  vi.stubEnv("SMTP_URL", "");
  vi.stubEnv("RESEND_API_KEY", "re_prueba");
  vi.stubEnv("COTI_CORREO_DE", DE);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("correo con Resend", () => {
  it("manda el código por HTTPS con el remitente configurado", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await sendEmail(email);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer re_prueba");
    expect(JSON.parse(String(init.body))).toEqual({
      from: DE,
      to: ["ana@ejemplo.mx"],
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
  });

  it("si Resend lo rechaza o no responde, avisa sin decir por qué al usuario", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", async () => new Response('{"message":"domain is not verified"}', { status: 403 }));
    await expect(sendEmail(email)).rejects.toMatchObject({ message: EMAIL_FAILED, status: 502 });
    expect(log.mock.calls[0].join(" ")).toContain("not verified");
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("fetch failed")));
    await expect(sendEmail(email)).rejects.toMatchObject({ status: 502 });
  });

  it("hayCorreo pide remitente con Resend; con SMTP basta la dirección", () => {
    expect(hasEmail({ RESEND_API_KEY: "re_x", COTI_CORREO_DE: DE })).toBe(true);
    expect(hasEmail({ RESEND_API_KEY: "re_x" })).toBe(false);
    expect(hasEmail({ SMTP_URL: "smtp://localhost:1025" })).toBe(true);
    expect(hasEmail({})).toBe(false);
  });
});
