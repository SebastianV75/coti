"use client";

import { useEffect } from "react";
import { identificar } from "@/lib/client/analitica";

/** Liga la analítica a la cuenta. Va en las pantallas con sesión, nunca en la que ve el cliente. */
export default function Identificar({ usuarioId }: { usuarioId: string }) {
  useEffect(() => identificar(usuarioId), [usuarioId]);
  return null;
}
