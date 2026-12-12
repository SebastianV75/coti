import Link from "next/link";
import { KeyRoundIcon } from "lucide-react";
import SalirDueno from "@/components/dueno/SalirDueno";
import type { Permisos } from "@/lib/security/dueno";
import { cn } from "@/lib/utils";

/**
 * Indicador discreto del modo dueño. Con la sesión de dueño: «Modo dueño · Salir».
 * A un visitante (con COTI_CLAVE_DUENO definida) le ofrece entrar, solo si `ofrecerEntrar`.
 * Sin clave configurada no muestra nada: la app se comporta como siempre.
 */
export default function ModoDueno({
  permisos,
  ofrecerEntrar = false,
  className,
}: {
  permisos: Permisos;
  ofrecerEntrar?: boolean;
  className?: string;
}) {
  if (permisos.modo === "dueno") {
    return (
      <p
        data-testid="modo-dueno"
        className={cn(
          "type-caption inline-flex w-fit items-center gap-2 rounded-full bg-primary-soft py-1 pl-3 pr-1.5 text-primary-soft-foreground",
          className
        )}
      >
        <KeyRoundIcon aria-hidden className="size-3.5" />
        <span>Modo dueño: ves costos y ganancia</span>
        <span aria-hidden>·</span>
        <SalirDueno className="text-primary-soft-foreground" />
      </p>
    );
  }
  if (permisos.modo === "visitante" && ofrecerEntrar) {
    return (
      <Link
        href="/dueno"
        className={cn(
          "type-caption inline-flex w-fit items-center gap-1.5 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline",
          className
        )}
      >
        <KeyRoundIcon aria-hidden className="size-3.5" />
        ¿Eres el dueño? Entra con tu clave
      </Link>
    );
  }
  return null;
}
