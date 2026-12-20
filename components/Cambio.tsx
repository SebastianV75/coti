"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Un dato que cambia con la pantalla abierta (el total al editar, el estado al aceptar): el
 * valor nuevo sube a su lugar, para que se note qué cambió. Al abrir la página no se anima.
 */
export default function ChangedValue({
  value,
  className,
  children,
}: {
  value: string | number;
  className?: string;
  children: React.ReactNode;
}) {
  const [seen, setSeen] = useState(value);
  const [changes, setChanges] = useState(0);
  if (value !== seen) {
    setSeen(value);
    setChanges(changes + 1);
  }
  return (
    <span key={changes} className={cn("inline-block max-w-full", changes > 0 && "animate-cambio", className)}>
      {children}
    </span>
  );
}
