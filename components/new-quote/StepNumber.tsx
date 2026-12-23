import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Step number; when completed it becomes a check mark so you can see at a glance what is missing. */
export function StepNumber({ n, done }: { n: number; done: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "type-code inline-flex size-7 shrink-0 items-center justify-center rounded-md transition-colors duration-200",
        done ? "bg-success text-card" : "bg-primary-soft text-primary-text"
      )}
    >
      {done ? <CheckIcon className="size-4" strokeWidth={3} /> : String(n).padStart(2, "0")}
    </span>
  );
}

export function StepTitle({ n, done, children }: { n: number; done: boolean; children: React.ReactNode }) {
  return (
    <h2 className="type-heading flex items-center gap-2.5 text-foreground">
      <StepNumber n={n} done={done} />
      <span className="min-w-0">{children}</span>
    </h2>
  );
}
