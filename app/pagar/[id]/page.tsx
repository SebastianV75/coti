import { notFound } from "next/navigation";
import CheckoutClient from "@/components/CheckoutClient";
import { getQuote } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function PayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const quote = await getQuote(id);
  if (!quote) notFound();

  return (
    <main className="flex min-h-dvh items-start justify-center bg-secondary px-4 py-8 sm:py-12">
      <CheckoutClient quote={quote} />
    </main>
  );
}
