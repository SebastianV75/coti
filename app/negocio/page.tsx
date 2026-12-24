import type { Metadata } from "next";
import TopBar from "@/components/TopBar";
import PageHeader from "@/components/PageHeader";
import SignOutButton from "@/components/SignOutButton";
import PushNotifications from "@/components/business/PushNotifications";
import EmailNotices from "@/components/business/EmailNotices";
import BusinessForm from "@/components/business/BusinessForm";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { notificationsConfig } from "@/lib/notifications-config";
import { requireBusiness, currentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Mi negocio" };
export const dynamic = "force-dynamic";

export default async function BusinessPage() {
  const business = await requireBusiness();
  const { id, email } = (await currentSession())!.user;
  const notifications = notificationsConfig();

  return (
    <>
      {/* The blue button is "Guardar datos". */}
      <TopBar active="business" cta="quiet" />
      <main id="contenido" className="ph-mask mx-auto flex max-w-[760px] flex-col gap-6 px-4 pb-24 pt-6 sm:px-6 sm:pt-10 xl:px-8 xl:pt-8">
        <PageHeader title="Mi negocio" description="Lo que ve tu cliente de ti." />
        <BusinessForm initial={business} />
        <EmailNotices email={email} initial={business.emailNotices} />
        {notifications && <PushNotifications publicKey={notifications.publicKey} />}
        <Card>
          <CardHeader>
            <CardTitle as="h2">Tu cuenta</CardTitle>
            <CardDescription className="break-words">Entraste con {email}, sin contraseña.</CardDescription>
          </CardHeader>
          <CardContent>
            <SignOutButton user={id} />
          </CardContent>
        </Card>
      </main>
    </>
  );
}
