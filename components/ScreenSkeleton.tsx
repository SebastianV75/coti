"use client";

import { usePathname } from "next/navigation";
import Container from "@/components/Container";
import { Skeleton } from "@/components/ui/skeleton";
import { usePendingPath } from "@/lib/client/pending";
import { cn } from "@/lib/utils";

const times = (n: number) => Array.from({ length: n }, (_, i) => i);

/**
 * Shape of the tapped page while it arrives, over the current one. It is drawn here and not in a
 * `loading.tsx` because the wait is the network's: the server's skeleton would arrive together with
 * the page. The current page stays mounted underneath, so nothing is lost if the new one fails.
 * It hangs from the top bar: it starts where the bar ends and, on desktop, next to the sidebar.
 */
export default function ScreenSkeleton() {
  const path = usePendingPath();
  const route = usePathname();
  if (!path || path === route) return null;
  return (
    <div
      data-slot="screen-skeleton"
      // The delay is SKELETON_DELAY_MS (lib/client/pending.ts).
      className="absolute inset-x-0 top-full -z-10 h-[calc(100dvh-100%)] overflow-hidden bg-background animate-in fade-in-0 duration-150 delay-150 ease-out fill-mode-both"
    >
      <span role="status" className="sr-only">
        Cargando…
      </span>
      <Container aria-hidden className={cn("flex flex-col gap-6 pt-6 sm:pt-10 xl:pt-8", path === "/negocio" && "max-w-[760px]")}>
        <Shape path={path} />
      </Container>
    </div>
  );
}

function Shape({ path }: { path: string }) {
  if (path === "/")
    return (
      <>
        {/* "Qué sigue" first, as the dashboard: label, title, one line and its button. */}
        <div className="flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-lg sm:p-6">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-7 w-3/4 max-w-md" />
          <Skeleton className="h-4 w-full max-w-lg" />
          <Skeleton className="mt-1 h-14 w-full rounded-xl sm:w-60" />
        </div>
        <Rows />
      </>
    );
  if (path === "/precios")
    return (
      <>
        <Title />
        <Rows />
      </>
    );
  if (path.startsWith("/cotizacion/"))
    return (
      <>
        <Title />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-md lg:order-last lg:self-start">
            <Skeleton className="h-9 w-1/2" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
          <Rows />
        </div>
      </>
    );
  if (path === "/nueva" || path === "/negocio")
    return (
      <>
        <Title />
        <div className="flex flex-col gap-6 rounded-2xl bg-card p-5 shadow-md sm:p-6">
          {times(4).map((i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-12 w-full" />
            </div>
          ))}
        </div>
      </>
    );
  return (
    <>
      <Title />
      {times(5).map((i) => (
        <Skeleton key={i} className="h-5 w-full max-w-prose" />
      ))}
    </>
  );
}

function Title() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-8 w-56 max-w-full" />
      <Skeleton className="h-4 w-72 max-w-full" />
    </div>
  );
}

function Rows() {
  return (
    <div className="divide-y-[1.5px] divide-dashed divide-cut rounded-2xl bg-card shadow-md">
      {times(8).map((i) => (
        <div key={i} className="flex items-start justify-between gap-4 px-4 py-5 sm:px-6">
          <div className="flex flex-1 flex-col gap-2.5">
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-4 w-4/5" />
          </div>
          <Skeleton className="h-5 w-20" />
        </div>
      ))}
    </div>
  );
}
