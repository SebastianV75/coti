import { expect } from "@playwright/test";
import { CORREO_URL } from "./entorno";

/** Código de acceso del último correo que recibió esa dirección. */
export async function codigoPara(correo: string): Promise<string> {
  let codigo = "";
  await expect(async () => {
    const ultimo = (await (await fetch(`${CORREO_URL}/ultimo?para=${encodeURIComponent(correo)}`)).json()) as { asunto: string } | null;
    codigo = /\d{6}/.exec(ultimo?.asunto ?? "")?.[0] ?? "";
    expect(codigo, `código de acceso para ${correo}`).toMatch(/^\d{6}$/);
  }).toPass({ timeout: 10_000 });
  return codigo;
}
