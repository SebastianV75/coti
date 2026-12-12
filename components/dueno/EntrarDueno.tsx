"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { apiError } from "@/lib/client/api-error";

/** Formulario de la clave del dueño. La clave va en el cuerpo del POST, nunca en la URL. */
export default function EntrarDueno() {
  const router = useRouter();
  const uid = useId();
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!clave.trim()) {
      setError("Escribe la clave.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/dueno", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clave }),
      });
      if (!res.ok) {
        setError(await apiError(res, "No se pudo entrar. Intenta de nuevo."));
        return;
      }
      setClave("");
      toast.success("Entraste en modo dueño.");
      router.push("/precios");
      router.refresh();
    } catch {
      setError("No se pudo entrar. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Entrar como dueño" className="flex flex-col gap-4">
      <Field data-invalid={error ? true : undefined}>
        <Label htmlFor={`${uid}-clave`}>Clave del dueño</Label>
        <Input
          id={`${uid}-clave`}
          type="password"
          value={clave}
          onChange={(e) => setClave(e.target.value)}
          autoComplete="current-password"
          maxLength={512}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${uid}-clave-error` : undefined}
          disabled={busy}
        />
        {error && <FieldError id={`${uid}-clave-error`}>{error}</FieldError>}
      </Field>
      <div>
        <Button type="submit" disabled={busy}>
          {busy ? (
            <>
              <Spinner data-icon="inline-start" />
              Entrando…
            </>
          ) : (
            "Entrar"
          )}
        </Button>
      </div>
    </form>
  );
}
