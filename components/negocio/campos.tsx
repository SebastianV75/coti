"use client";

import { Field, FieldDescription, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { contradiceAnticipo } from "@/lib/anticipo";
import type { BusinessProfile } from "@/lib/business";
import { apiError } from "@/lib/client/api-error";
import { NEGOCIO_LIMITS, negocioInputSchema, type NegocioInput } from "@/lib/negocio-input";

/** Campos del negocio que comparten /bienvenida y /negocio: etiqueta, ayuda, validación y guardado. */

export type Campo = keyof BusinessProfile;
export type Valores = Record<Campo, string>;
export type Errores = Partial<Record<Campo | "form", string>>;

type Def = {
  label: string;
  max: number;
  ayuda?: string;
  multiline?: boolean;
  inputMode?: "tel" | "numeric" | "email";
  autoComplete?: string;
};

const DEFS: Record<Campo, Def> = {
  nombre: { label: "Nombre del negocio", max: NEGOCIO_LIMITS.nombre, autoComplete: "organization", ayuda: "Si no tienes uno, pon tu nombre." },
  responsable: { label: "Responsable (opcional)", max: NEGOCIO_LIMITS.responsable, autoComplete: "name" },
  telefono: { label: "WhatsApp del negocio", max: NEGOCIO_LIMITS.telefono, inputMode: "tel", autoComplete: "tel", ayuda: "Tu cliente lo usa para preguntarte dudas." },
  ciudad: { label: "Ciudad", max: NEGOCIO_LIMITS.ciudad, autoComplete: "address-level2" },
  giro: { label: "Giro (opcional)", max: NEGOCIO_LIMITS.giro, ayuda: "A qué se dedica el negocio, por ejemplo «Climas y refrigeración»." },
  rfc: { label: "RFC (opcional)", max: NEGOCIO_LIMITS.rfc },
  correo: { label: "Correo para tus clientes (opcional)", max: NEGOCIO_LIMITS.correo, inputMode: "email", autoComplete: "email" },
  vigenciaDias: { label: "Vigencia de la cotización (días)", max: 3, inputMode: "numeric", ayuda: "Después de esos días, tu cliente ya no la puede aceptar desde su link." },
  anticipoPct: { label: "Anticipo (% del total)", max: 3, inputMode: "numeric", ayuda: "Para las cotizaciones nuevas. En cada una lo puedes cambiar." },
  condicionesPago: { label: "Condiciones de pago", max: NEGOCIO_LIMITS.condicionesPago, multiline: true, ayuda: "El anticipo ya sale aparte con su importe: aquí no hace falta el porcentaje." },
  garantia: { label: "Garantía", max: NEGOCIO_LIMITS.garantia, multiline: true, ayuda: "Sale en el PDF como compromiso tuyo. Cámbiala si no es la que das." },
  banco: { label: "Banco (opcional)", max: NEGOCIO_LIMITS.banco },
  clabe: { label: "CLABE (opcional)", max: 24, inputMode: "numeric", ayuda: "18 dígitos. Tu cliente la ve en su link cuando acepta." },
  titular: { label: "A nombre de (opcional)", max: NEGOCIO_LIMITS.titular },
};

export const CAMPOS_DATOS: Campo[] = ["nombre", "responsable", "telefono", "ciudad"];
export const CAMPOS_CONDICIONES: Campo[] = ["anticipoPct", "vigenciaDias", "condicionesPago", "garantia"];
export const CAMPOS_CUENTA: Campo[] = ["clabe", "banco", "titular"];

export function valoresDe(b: BusinessProfile): Valores {
  return { ...b, vigenciaDias: String(b.vigenciaDias), anticipoPct: String(b.anticipoPct) };
}

export const idCampo = (uid: string, campo: Campo) => `${uid}-${campo}`;

/** Revisa con las mismas reglas que el servidor. Con error, enfoca el primero de `orden`. */
export function validar(valores: Valores, orden: Campo[], uid: string): { data: NegocioInput } | { errores: Errores } {
  const r = negocioInputSchema.safeParse(valores);
  if (r.success) return { data: r.data };
  const errores: Errores = {};
  for (const issue of r.error.issues) {
    const campo = issue.path[0] as Campo | undefined;
    if (campo && !errores[campo]) errores[campo] = issue.message;
  }
  const primero = orden.find((c) => errores[c]);
  if (primero) document.getElementById(idCampo(uid, primero))?.focus();
  return { errores };
}

/** Guarda en la API. Devuelve null si quedó, o el mensaje de error. */
export async function guardarNegocio(data: NegocioInput): Promise<string | null> {
  try {
    const res = await fetch("/api/negocio", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    return res.ok ? null : await apiError(res, "No se pudieron guardar los datos. Intenta de nuevo.");
  } catch {
    return "Revisa tu internet e inténtalo otra vez. Lo que escribiste sigue aquí.";
  }
}

export function CamposNegocio({
  uid,
  campos,
  valores,
  errores,
  onCambio,
}: {
  uid: string;
  campos: Campo[];
  valores: Valores;
  errores: Errores;
  onCambio: (campo: Campo, valor: string) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {campos.map((campo) => {
        const { label, max, ayuda, multiline, inputMode, autoComplete } = DEFS[campo];
        const id = idCampo(uid, campo);
        const error = errores[campo];
        const aviso =
          campo === "condicionesPago" && contradiceAnticipo(valores.condicionesPago, Number(valores.anticipoPct))
            ? `Este texto menciona un porcentaje que no es tu anticipo del ${valores.anticipoPct || 0}%. Revísalo: tu cliente lee los dos.`
            : undefined;
        const comunes = {
          id,
          value: valores[campo],
          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onCambio(campo, e.target.value),
          maxLength: max,
          "aria-invalid": error ? true : undefined,
          "aria-describedby":
            [ayuda && `${id}-ayuda`, aviso && `${id}-aviso`, error && `${id}-error`].filter(Boolean).join(" ") || undefined,
        };
        return (
          <Field key={campo} data-invalid={error ? true : undefined} className={multiline ? "sm:col-span-2" : undefined}>
            <Label htmlFor={id}>{label}</Label>
            {multiline ? (
              <Textarea {...comunes} rows={3} />
            ) : (
              <Input {...comunes} inputMode={inputMode} autoComplete={autoComplete ?? "off"} />
            )}
            {ayuda && <FieldDescription id={`${id}-ayuda`}>{ayuda}</FieldDescription>}
            {aviso && (
              <p id={`${id}-aviso`} role="status" className="type-caption text-warning">
                {aviso}
              </p>
            )}
            {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
          </Field>
        );
      })}
    </div>
  );
}
