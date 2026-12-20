import { cn } from "@/lib/utils";

/* Decorative measuring tape: Coti measures before quoting. */
export default function Ruler({ className }: { className?: string }) {
  return <div aria-hidden className={cn("bg-ruler h-2.5 w-full text-primary", className)} />;
}
