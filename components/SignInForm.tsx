"use client";

import { useEffect, useRef, useState } from "react";
import AppLink from "@/components/AppLink";
import { HeldSpinner, useEarlySubmit } from "@/components/EarlySubmit";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { apiError } from "@/lib/client/api-error";
import { cn } from "@/lib/utils";

const DIGITS = 6;
/** Seconds before offering another code: how long an email usually takes. */
const WAIT = 30;
const NO_NETWORK = "Revisa tu internet e inténtalo otra vez.";

async function send(url: string, body: unknown): Promise<{ data?: { target?: string }; error?: string; status?: number }> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) return { error: await apiError(res, "Algo falló. Inténtalo otra vez."), status: res.status };
    return { data: await res.json() };
  } catch {
    return { error: NO_NETWORK };
  }
}

/** Signing in and creating an account are the same thing: email, 6-digit code and done. */
export default function SignInForm({ minutes }: { minutes: number }) {
  const [email, setEmail] = useState("");
  const [sentItem, setSentItem] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  useEffect(() => field.current?.focus(), [sentItem]);

  // What was typed (or autofilled) before React was ready is in the field but not in the state: without this, the
  // next render erases it.
  useEffect(() => {
    if (field.current?.value) setEmail(field.current.value);
  }, []);

  async function request() {
    let emailSchema: (typeof import("@/lib/access-input"))["emailSchema"];
    try {
      ({ emailSchema } = await import("@/lib/access-input"));
    } catch {
      return setError(NO_NETWORK);
    }
    const readItem = emailSchema.safeParse(email);
    if (!readItem.success) {
      setError(readItem.error.issues[0].message);
      field.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    setNotice("");
    const r = await send("/api/acceso/codigo", { email: readItem.data });
    setBusy(false);
    if (r.error) return setError(r.error);
    if (sentItem) setNotice("Te mandamos otro código. El anterior ya no sirve.");
    setEmail(readItem.data);
    setCode("");
    setSentItem(true);
    setWait(WAIT);
    field.current?.focus();
  }

  async function signIn(value: string) {
    if (value.length !== DIGITS) {
      setError(`Escribe los ${DIGITS} números del código.`);
      return;
    }
    setBusy(true);
    setError(null);
    const r = await send("/api/acceso/entrar", { email, code: value });
    // Full reload: whatever the browser stored without a session no longer applies.
    if (r.data) return window.location.assign(r.data.target ?? "/");
    setBusy(false);
    setError(r.error ?? null);
    // The code died: there is no need to wait to request another.
    if (r.status === 410) setWait(0);
    setCode("");
    requestAnimationFrame(() => field.current?.focus());
  }

  const early = useEarlySubmit(async () => {
    if (!busy) await (sentItem ? signIn(code) : request());
  });

  return (
    <form {...early} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h1 className="type-title-lg text-foreground">{sentItem ? "Revisa tu correo" : "Entra o crea tu cuenta"}</h1>
        <p className="type-body text-muted-foreground">
          {sentItem ? (
            <>
              Mandamos un código de {DIGITS} números a{" "}
              <strong className="ph-mask break-all font-semibold text-foreground">{email}</strong>. Vence en {minutes} minutos.
            </>
          ) : (
            "Escribe tu correo y te mandamos un código. No necesitas contraseña."
          )}
        </p>
      </div>

      {sentItem ? (
        <Field key="code" className="animate-rise" data-invalid={error ? true : undefined}>
          <Label htmlFor="code">Código</Label>
          <Input
            ref={field}
            id="code"
            value={code}
            inputMode="numeric"
            autoComplete="one-time-code"
            readOnly={busy}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "sign-in-error" : "code-help"}
            className={cn("tnum h-14 text-center text-2xl font-semibold tracking-[0.4em]", error && "animate-no")}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, "").slice(0, DIGITS);
              setCode(v);
              setError(null);
              if (v.length === DIGITS && !busy) void signIn(v);
            }}
          />
          {error && <FieldError id="sign-in-error">{error}</FieldError>}
          <FieldDescription id="code-help">Si no llega, busca en Spam o Promociones.</FieldDescription>
        </Field>
      ) : (
        <Field key="email" data-invalid={error ? true : undefined}>
          <Label htmlFor="email">Correo</Label>
          <Input
            ref={field}
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            maxLength={254}
            placeholder="nombre@gmail.com"
            readOnly={busy}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "sign-in-error" : undefined}
            onChange={(e) => {
              setEmail(e.target.value);
              setError(null);
            }}
          />
          {error && <FieldError id="sign-in-error">{error}</FieldError>}
        </Field>
      )}

      <Button type="submit" size="lg" className="w-full" disabled={busy} aria-busy={busy}>
        {busy ? <Spinner data-icon="inline-start" /> : <HeldSpinner />}
        {sentItem ? "Entrar" : "Mandarme el código"}
      </Button>

      {!sentItem && (
        <p className="type-caption text-center text-muted-foreground">
          Usamos tu correo para tu cuenta. Al continuar aceptas los{" "}
          <AppLink href="/terminos" className="font-semibold text-foreground underline underline-offset-2">
            Términos de uso
          </AppLink>{" "}
          y el{" "}
          <AppLink href="/privacidad" className="font-semibold text-foreground underline underline-offset-2">
            Aviso de privacidad
          </AppLink>
          .
        </p>
      )}

      {sentItem && (
        <div className="flex flex-col items-center gap-1">
          <Button type="button" variant="ghost-muted" className="h-11" disabled={busy || wait > 0} onClick={() => void request()}>
            {wait > 0 ? `Mandar otro código (${wait} s)` : "Mandar otro código"}
          </Button>
          <Button
            type="button"
            variant="ghost-muted"
            className="h-11"
            disabled={busy}
            onClick={() => {
              setSentItem(false);
              setError(null);
              setNotice("");
            }}
          >
            Usar otro correo
          </Button>
          <p role="status" className="type-caption text-center text-muted-foreground">
            {notice}
          </p>
        </div>
      )}
    </form>
  );
}
