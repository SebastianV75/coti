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
      <Container aria-hidden className={cn(
          "flex flex-col gap-6",
          // The same top space as the page that arrives, so nothing moves when it replaces this.
          path === "/" ? "pt-5 sm:gap-8 sm:pt-8" : path.startsWith("/cotizacion/") ? "pt-5 sm:pt-8 xl:pt-6" : "pt-6 sm:pt-10 xl:pt-8",
          path === "/negocio" && "max-w-[760px]"
        )}>
        <Shape path={path} />
      </Container>
    </div>
  );
}

function Shape({ path }: { path: string }) {
  if (path === "/")
    return (
      <>
        <Skeleton className="-mb-2 hidden h-10 w-56 xl:block" />
        {/* The money, then "Hoy" with its first row open, as the dashboard. */}
        <div className="-mb-1 flex gap-12">
          {["w-36", "w-24"].map((w) => (
            <div key={w} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-20" />
              <Skeleton className={cn("h-8", w)} />
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-4 rounded-2xl bg-card p-4 shadow-lg sm:px-6">
          <Skeleton className="h-5 w-12" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-5 w-1/2 max-w-56" />
            <Skeleton className="h-4 w-4/5 max-w-80" />
          </div>
          <Skeleton className="h-12 w-full rounded-xl sm:w-60" />
        </div>
        {/* What comes below is a list: its title, how many and the rows. */}
        <div className="rounded-2xl bg-card shadow-md">
          <div className="flex items-center justify-between gap-4 border-b px-4 py-4 sm:px-6 sm:py-5">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-20" />
          </div>
          <ul className="divide-y">
            {times(6).map((i) => (
              <li key={i} className="flex items-start justify-between gap-4 px-4 py-4 sm:px-6">
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <Skeleton className="h-5 w-1/2 max-w-56" />
                  <Skeleton className="h-4 w-4/5 max-w-80" />
                  <Skeleton className="h-6 w-24 rounded-4xl" />
                </div>
                <Skeleton className="h-5 w-20" />
              </li>
            ))}
          </ul>
        </div>
      </>
    );
  if (path === "/precios")
    return (
      <>
        <Title />
        <Rows />
      </>
    );
  if (path.startsWith("/cotizacion/")) return <QuoteShape />;
  if (path === "/nueva")
    return (
      <>
        <Title />
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-card p-7 shadow-md">
          <Skeleton className="size-24 rounded-full" />
          <Skeleton className="h-5 w-28" />
        </div>
        <div className="flex flex-col gap-5 rounded-2xl bg-card p-5 shadow-md sm:p-6">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </>
    );
  if (path === "/negocio")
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

/** A quote: header, what is next (on desktop, the card on the right with the money and the actions) and the ticket. */
function QuoteShape() {
  return (
    <div>
      <Skeleton className="h-11 w-48 max-sm:hidden" />
      <div className="flex flex-wrap items-end justify-between gap-4 sm:mt-3">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-56 max-w-full sm:h-10" />
          <Skeleton className="h-5 w-64 max-w-full max-sm:hidden" />
        </div>
        <Skeleton className="h-11 w-44 rounded-xl max-sm:hidden" />
      </div>
      <div className="mt-4 grid gap-5 sm:mt-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-2 lg:hidden">
          <Skeleton className="h-6 w-4/5 max-w-md" />
          <Skeleton className="h-4 w-3/5 max-w-xs" />
        </div>
        <div className="flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-lg max-lg:hidden lg:order-last lg:self-start">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-10 w-3/5" />
          <Skeleton className="h-19 w-full" />
          <Skeleton className="mt-5 h-18 w-full rounded-xl" />
          <Skeleton className="mt-5 h-14 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
        <div className="flex flex-col gap-6 rounded-md bg-card px-5 py-8 shadow-md sm:px-8">
          <div className="flex items-start justify-between gap-4">
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-8 w-28" />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
          <div className="divide-y-[1.5px] divide-dashed divide-cut border-y-[1.5px] border-dashed border-cut">
            {times(4).map((i) => (
              <div key={i} className="flex items-start justify-between gap-4 py-3">
                <Skeleton className="h-5 w-1/2" />
                <Skeleton className="h-5 w-20" />
              </div>
            ))}
          </div>
          <Skeleton className="h-20 w-full max-w-[320px] self-end" />
        </div>
      </div>
    </div>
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
