import { SearchXIcon } from "lucide-react";
import Logo from "@/components/Logo";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

/**
 * Payment link that does not exist. The client opens it, not the owner: without Coti's bar
 * or the button to "mis cotizaciones", which are not theirs.
 */
export default function PaymentNotFound() {
  return (
    <main className="flex min-h-dvh items-start justify-center bg-secondary px-4 py-8 sm:py-12">
      <div className="flex w-full max-w-[420px] flex-col gap-4">
        <div className="flex justify-center">
          <Logo />
        </div>
        <Empty className="w-full bg-card py-12 shadow-md">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon />
            </EmptyMedia>
            <EmptyTitle as="h1">No encontramos esta página</EmptyTitle>
            <EmptyDescription>
              Puede que el link esté incompleto o que la cotización ya no exista. Pídale a quien se
              la mandó que le comparta el link otra vez.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    </main>
  );
}
