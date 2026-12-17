import { apiError } from "@/lib/client/api-error";
import type { Quote } from "@/lib/types";

type Guardado = { quote: Quote } | { error: string; detalle: string };

export async function guardarCambios(id: Quote["id"], cambios: object): Promise<Guardado> {
  try {
    const res = await fetch(`/api/quotes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cambios),
    });
    if (res.ok) return (await res.json()) as { quote: Quote };
    return { error: "No se pudo guardar la cotización", detalle: await apiError(res, "Inténtalo otra vez.") };
  } catch {
    return { error: "Sin conexión", detalle: "Revisa tu internet e inténtalo otra vez." };
  }
}
