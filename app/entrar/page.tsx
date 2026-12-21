import type { Metadata } from "next";
import { redirect } from "next/navigation";
import PublicHeader from "@/components/PublicHeader";
import SignInForm from "@/components/SignInForm";
import { CODE_MINUTES } from "@/lib/auth";
import { currentSession } from "@/lib/session";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  path: "/entrar",
  title: "Entrar o crear cuenta",
  description: "Entra a Coti o crea tu cuenta gratis con tu correo. Te mandamos un código: no necesitas contraseña.",
});
export const dynamic = "force-dynamic";

export default async function SignInPage() {
  const session = await currentSession();
  if (session) redirect(session.business?.onboarding ? "/" : "/bienvenida");
  return (
    <>
      <PublicHeader />
      <main id="contenido" className="mx-auto w-full max-w-[460px] px-4 pb-24 pt-8 sm:pt-16">
        <div className="ticket-shadow">
          <div className="edge-perforated rounded-md bg-card px-6 pb-8 pt-9 sm:px-8">
            <SignInForm minutes={CODE_MINUTES} />
          </div>
        </div>
      </main>
    </>
  );
}
