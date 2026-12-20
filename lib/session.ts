import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getAuth } from "./auth";
import { businessOfUser, type Business } from "./business-store";
import { AppError } from "./errors";

/** Who makes the request. Pages redirect; the API responds 401 or 409. */

export type User = { id: string; email: string };

export async function userOf(h: Headers): Promise<User | null> {
  const s = await getAuth().api.getSession({ headers: h });
  return s ? { id: s.user.id, email: s.user.email } : null;
}

/** Session and business of the current page. A single read per request. */
export const currentSession = cache(async (): Promise<{ user: User; business?: Business } | null> => {
  const user = await userOf(await headers());
  return user && { user, business: await businessOfUser(user.id) };
});

/** For owner pages: without a session it sends to sign in; without finishing the first steps, to finish them. */
export async function requireBusiness(): Promise<Business> {
  const s = await currentSession();
  if (!s) redirect("/entrar");
  if (!s.business?.onboarding) redirect("/bienvenida");
  return s.business;
}

export const NO_SESSION = "Tu sesión terminó. Vuelve a entrar para continuar.";

export async function userFromApi(h: Headers): Promise<User> {
  const user = await userOf(h);
  if (!user) throw new AppError(NO_SESSION, 401);
  return user;
}

/** Like `businessFromApi`, but it also says who the user is. */
export async function userAndBusinessFromApi(h: Headers): Promise<{ user: User; business: Business }> {
  const user = await userFromApi(h);
  const business = await businessOfUser(user.id);
  if (!business) throw new AppError("Primero guarda los datos de tu negocio.", 409);
  return { user, business };
}

export async function businessFromApi(h: Headers): Promise<Business> {
  return (await userAndBusinessFromApi(h)).business;
}
