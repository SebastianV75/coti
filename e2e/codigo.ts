import { expect } from "@playwright/test";
import { MAIL_URL } from "./entorno";

/** Código de acceso del último correo que recibió esa dirección. */
export async function codeFor(email: string): Promise<string> {
  let code = "";
  await expect(async () => {
    const last = (await (await fetch(`${MAIL_URL}/ultimo?para=${encodeURIComponent(email)}`)).json()) as { subject: string } | null;
    code = /\d{6}/.exec(last?.subject ?? "")?.[0] ?? "";
    expect(code, `código de acceso para ${email}`).toMatch(/^\d{6}$/);
  }).toPass({ timeout: 10_000 });
  return code;
}
