"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Un dato que cambia con la pantalla abierta (el total al editar, el estado al aceptar): el
 * valor nuevo sube a su lugar, para que se note qué cambió. Al abrir la página no se anima.
 */
export default function Cambio({
  valor,
  className,
  children,
}: {
  valor: string | number;
  className?: string;
  children: React.ReactNode;
}) {
  const [visto, setVisto] = useState(valor);
  const [cambios, setCambios] = useState(0);
  if (valor !== visto) {
    setVisto(valor);
    setCambios(cambios + 1);
  }
  return (
    <span key={cambios} className={cn("inline-block max-w-full", cambios > 0 && "animate-cambio", className)}>
      {children}
    </span>
  );
}
