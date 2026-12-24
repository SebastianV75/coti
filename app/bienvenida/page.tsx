import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Onboarding from "@/components/onboarding/Onboarding";
import SignOutButton from "@/components/SignOutButton";
import IdentifyUser from "@/components/IdentifyUser";
import PublicHeader from "@/components/PublicHeader";
import Offline from "@/components/Offline";
import { INITIAL_TERMS } from "@/lib/business";
import { currentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Primeros pasos" };
export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const session = await currentSession();
  if (!session) redirect("/entrar");
  if (session.business?.onboarding) redirect("/");

  const n = session.business;
  const profile = {
    name: n?.name ?? "",
    contactName: n?.contactName ?? "",
    phone: n?.phone ?? "",
    city: n?.city ?? "",
    industry: n?.industry ?? "",
    rfc: n?.rfc ?? "",
    email: n?.email ?? "",
    validityDays: String(n?.validityDays ?? INITIAL_TERMS.validityDays),
    depositPct: String(n?.depositPct ?? INITIAL_TERMS.depositPct),
    paymentTerms: n?.paymentTerms ?? INITIAL_TERMS.paymentTerms,
    warranty: n?.warranty ?? INITIAL_TERMS.warranty,
    bank: n?.bank ?? "",
    clabe: n?.clabe ?? "",
    accountHolder: n?.accountHolder ?? "",
  };

  return (
    <>
      <PublicHeader>
        <IdentifyUser userId={session.user.id} />
        <SignOutButton user={session.user.id} variant="ghost-muted" />
      </PublicHeader>
      <Offline />
      {/* On desktop, on the right goes the quote that is built while the steps are filled in. */}
      <main
        id="contenido"
        className="ph-mask mx-auto w-full max-w-[680px] px-4 pt-6 sm:px-6 sm:pb-24 sm:pt-10 lg:max-w-[1040px]"
      >
        <Onboarding user={session.user.id} initial={profile} initialStep={n ? 1 : 0} />
      </main>
    </>
  );
}
