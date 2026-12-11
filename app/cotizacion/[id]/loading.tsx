import TopBar from "@/components/TopBar";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <>
      <TopBar active="cotizaciones" />
      <main
        aria-busy="true"
        className="mx-auto flex max-w-[1120px] flex-col gap-6 px-4 pb-24 pt-6 sm:px-6 sm:pt-8"
      >
        <span className="sr-only" role="status">Cargando la cotización…</span>
        <Skeleton className="h-10 w-28" />
        <div className="flex flex-col gap-3">
          <Skeleton className="h-9 w-80 max-w-full" />
          <Skeleton className="h-7 w-40" />
        </div>
        <div className="grid items-start gap-5 lg:grid-cols-[1fr_380px]">
          <div className="flex flex-col gap-5 rounded-2xl border bg-card p-6 shadow-md">
            <div className="flex justify-between gap-4">
              <Skeleton className="h-6 w-20" />
              <Skeleton className="h-7 w-32" />
            </div>
            <Skeleton className="h-4 w-56 max-w-full" />
            <div className="flex flex-col gap-4 border-t pt-5">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex justify-between gap-4">
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <Skeleton className="h-5 w-3/4" />
                    <Skeleton className="h-4 w-1/3" />
                  </div>
                  <Skeleton className="h-5 w-20" />
                </div>
              ))}
            </div>
            <div className="flex flex-col items-end gap-2 border-t pt-5">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-8 w-48" />
            </div>
          </div>
          <Card className="gap-4">
            <div className="flex flex-col gap-3 px-(--card-spacing)">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-44" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-14 w-full rounded-xl" />
              <Skeleton className="h-14 w-full rounded-xl" />
            </div>
          </Card>
        </div>
      </main>
    </>
  );
}
