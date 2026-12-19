"use client";

import { useEffect, useRef, useState } from "react";
import Enlace from "@/components/Enlace";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { correoSchema } from "@/lib/acceso-input";
import { apiError } from "@/lib/client/api-error";
import { cn } from "@/lib/utils";

const DIGITOS = 6;
/** Segundos antes de ofrecer otro código: lo que suele tardar un correo. */
const ESPERA = 30;
const SIN_RED = "Revisa tu internet e inténtalo otra vez.";

async function enviar(url: string, body: unknown): Promise<{ data?: { destino?: string }; error?: string; status?: number }> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) return { error: await apiError(res, "Algo falló. Inténtalo otra vez."), status: res.status };
    return { data: await res.json() };
  } catch {
    return { error: SIN_RED };
  }
}

/** Entrar y crear cuenta son lo mismo: correo, código de 6 números y listo. */
export default function EntrarForm({ minutos }: { minutos: number }) {
  const [correo, setCorreo] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState("");
  const [busy, setBusy] = useState(false);
  const [espera, setEspera] = useState(0);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  useEffect(() => campo.current?.focus(), [enviado]);

  async function pedir() {
    const leido = correoSchema.safeParse(correo);
    if (!leido.success) {
      setError(leido.error.issues[0].message);
      campo.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    setAviso("");
    const r = await enviar("/api/acceso/codigo", { correo: leido.data });
    setBusy(false);
    if (r.error) return setError(r.error);
    if (enviado) setAviso("Te mandamos otro código. El anterior ya no sirve.");
    setCorreo(leido.data);
    setCodigo("");
    setEnviado(true);
    setEspera(ESPERA);
    campo.current?.focus();
  }

  async function entrar(valor: string) {
    if (valor.length !== DIGITOS) {
      setError(`Escribe los ${DIGITOS} números del código.`);
      return;
    }
    setBusy(true);
    setError(null);
    const r = await enviar("/api/acceso/entrar", { correo, codigo: valor });
    // Recarga completa: lo que el navegador guardó sin sesión ya no aplica.
    if (r.data) return window.location.assign(r.data.destino ?? "/");
    setBusy(false);
    setError(r.error ?? null);
    // El código murió: no hay que esperar para pedir otro.
    if (r.status === 410) setEspera(0);
    setCodigo("");
    requestAnimationFrame(() => campo.current?.focus());
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void (enviado ? entrar(codigo) : pedir());
      }}
    >
      <div className="flex flex-col gap-2">
        <h1 className="type-title-lg text-foreground">{enviado ? "Revisa tu correo" : "Entra o crea tu cuenta"}</h1>
        <p className="type-body text-muted-foreground">
          {enviado ? (
            <>
              Mandamos un código de {DIGITOS} números a{" "}
              <strong className="ph-mask break-all font-semibold text-foreground">{correo}</strong>. Vence en {minutos} minutos.
            </>
          ) : (
            "Escribe tu correo y te mandamos un código. No necesitas contraseña."
          )}
        </p>
      </div>

      {enviado ? (
        <Field key="codigo" className="animate-rise" data-invalid={error ? true : undefined}>
          <Label htmlFor="codigo">Código</Label>
          <Input
            ref={campo}
            id="codigo"
            value={codigo}
            inputMode="numeric"
            autoComplete="one-time-code"
            readOnly={busy}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "acceso-error" : "codigo-ayuda"}
            className={cn("tnum h-14 text-center text-2xl font-semibold tracking-[0.4em]", error && "animate-no")}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, "").slice(0, DIGITOS);
              setCodigo(v);
              setError(null);
              if (v.length === DIGITOS && !busy) void entrar(v);
            }}
          />
          {error && <FieldError id="acceso-error">{error}</FieldError>}
          <FieldDescription id="codigo-ayuda">Si no llega, busca en Spam o Promociones.</FieldDescription>
        </Field>
      ) : (
        <Field key="correo" data-invalid={error ? true : undefined}>
          <Label htmlFor="correo">Correo</Label>
          <Input
            ref={campo}
            id="correo"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={correo}
            maxLength={254}
            placeholder="nombre@gmail.com"
            readOnly={busy}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "acceso-error" : undefined}
            onChange={(e) => {
              setCorreo(e.target.value);
              setError(null);
            }}
          />
          {error && <FieldError id="acceso-error">{error}</FieldError>}
        </Field>
      )}

      <Button type="submit" size="lg" className="w-full" disabled={busy} aria-busy={busy}>
        {busy && <Spinner data-icon="inline-start" />}
        {enviado ? "Entrar" : "Mandarme el código"}
      </Button>

      {!enviado && (
        <p className="type-caption text-center text-muted-foreground">
          Usamos tu correo para tu cuenta. Al continuar aceptas los{" "}
          <Enlace href="/terminos" className="font-semibold text-foreground underline underline-offset-2">
            Términos de uso
          </Enlace>{" "}
          y el{" "}
          <Enlace href="/privacidad" className="font-semibold text-foreground underline underline-offset-2">
            Aviso de privacidad
          </Enlace>
          .
        </p>
      )}

      {enviado && (
        <div className="flex flex-col items-center gap-1">
          <Button type="button" variant="ghost-muted" className="h-11" disabled={busy || espera > 0} onClick={() => void pedir()}>
            {espera > 0 ? `Mandar otro código (${espera} s)` : "Mandar otro código"}
          </Button>
          <Button
            type="button"
            variant="ghost-muted"
            className="h-11"
            disabled={busy}
            onClick={() => {
              setEnviado(false);
              setError(null);
              setAviso("");
            }}
          >
            Usar otro correo
          </Button>
          <p role="status" className="type-caption text-center text-muted-foreground">
            {aviso}
          </p>
        </div>
      )}
    </form>
  );
}
