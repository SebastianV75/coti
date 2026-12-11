import { cn } from "@/lib/utils";

/* Cinta métrica decorativa: Coti mide antes de cotizar. */
export default function Ruler({ className }: { className?: string }) {
  return <div aria-hidden className={cn("bg-ruler h-2.5 w-full text-primary", className)} />;
}
