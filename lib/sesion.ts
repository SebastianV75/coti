import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getAuth } from "./auth";
import { negocioDeUsuario, type Negocio } from "./business-store";
import { AppError } from "./errors";

/** Quién hace la petición. Las páginas redirigen; la API responde 401 o 409. */

export type Usuario = { id: string; correo: string };

export async function usuarioDe(h: Headers): Promise<Usuario | null> {
  const s = await getAuth().api.getSession({ headers: h });
  return s ? { id: s.user.id, correo: s.user.email } : null;
}

/** Sesión y negocio de la página actual. Una sola lectura por petición. */
export const sesionActual = cache(async (): Promise<{ usuario: Usuario; negocio?: Negocio } | null> => {
  const usuario = await usuarioDe(await headers());
  return usuario && { usuario, negocio: await negocioDeUsuario(usuario.id) };
});

/** Para páginas del dueño: sin sesión manda a entrar; sin terminar los primeros pasos, a terminarlos. */
export async function requireNegocio(): Promise<Negocio> {
  const s = await sesionActual();
  if (!s) redirect("/entrar");
  if (!s.negocio?.bienvenida) redirect("/bienvenida");
  return s.negocio;
}

export const SIN_SESION = "Tu sesión terminó. Vuelve a entrar para continuar.";

export async function usuarioDeApi(h: Headers): Promise<Usuario> {
  const usuario = await usuarioDe(h);
  if (!usuario) throw new AppError(SIN_SESION, 401);
  return usuario;
}

/** Como `negocioDeApi`, pero también devuelve quién es el usuario. */
export async function usuarioYNegocioDeApi(h: Headers): Promise<{ usuario: Usuario; negocio: Negocio }> {
  const usuario = await usuarioDeApi(h);
  const negocio = await negocioDeUsuario(usuario.id);
  if (!negocio) throw new AppError("Primero guarda los datos de tu negocio.", 409);
  return { usuario, negocio };
}

export async function negocioDeApi(h: Headers): Promise<Negocio> {
  return (await usuarioYNegocioDeApi(h)).negocio;
}
