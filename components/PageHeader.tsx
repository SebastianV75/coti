import { cn } from "@/lib/utils";

/* Encabezado de pantalla: sección, título y una línea que dice qué hacer. */
export default function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  size = "default",
  className,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  size?: "default" | "lg";
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-4", className)}>
      <div className="flex min-w-0 max-w-[620px] flex-col gap-2">
        {eyebrow && <p className="type-label text-muted-foreground">{eyebrow}</p>}
        <h1
          className={cn(
            "min-w-0 break-words text-foreground",
            size === "lg" ? "type-display" : "type-title-lg"
          )}
        >
          {title}
        </h1>
        {description && (
          <div className="type-body-lg text-muted-foreground xl:type-body">{description}</div>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-3">{actions}</div>}
    </div>
  );
}
