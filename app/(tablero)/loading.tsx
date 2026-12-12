import TopBar from "@/components/TopBar";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <>
      <TopBar active="cotizaciones" />
      <main id="contenido"
        aria-busy="true"
        className="mx-auto flex max-w-[1120px] flex-col gap-8 px-4 pb-24 pt-6 sm:px-6 sm:pt-10"
      >
        <span className="sr-only" role="status">Cargando tus cotizaciones…</span>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-10 w-72 max-w-full" />
          <Skeleton className="h-5 w-[min(32rem,100%)]" />
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Card key={i} className="gap-3">
              <div className="flex flex-col gap-2 px-(--card-spacing)">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-8 w-32 max-w-full" />
                <Skeleton className="h-3.5 w-20" />
              </div>
            </Card>
          ))}
        </div>
        <Card className="gap-0 py-0">
          <div className="flex flex-col gap-2 border-b px-(--card-spacing) py-5">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-56 max-w-full" />
          </div>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-4 border-b px-(--card-spacing) py-4 last:border-b-0">
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Skeleton className="h-5 w-48 max-w-full" />
                <Skeleton className="h-4 w-32" />
              </div>
              <Skeleton className="h-7 w-24 rounded-md" />
            </div>
          ))}
        </Card>
      </main>
    </>
  );
}
