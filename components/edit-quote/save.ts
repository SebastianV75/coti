import { apiError } from "@/lib/client/api-error";
import type { Quote } from "@/lib/types";

type Saved = { quote: Quote } | { error: string; detailText: string };

export async function saveChanges(id: Quote["id"], changes: object): Promise<Saved> {
  try {
    const res = await fetch(`/api/quotes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(changes),
    });
    if (res.ok) return (await res.json()) as { quote: Quote };
    return { error: "No se pudo guardar la cotización", detailText: await apiError(res, "Inténtalo otra vez.") };
  } catch {
    return { error: "Sin conexión", detailText: "Revisa tu internet e inténtalo otra vez." };
  }
}
