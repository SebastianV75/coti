"use client";

import { useEffect } from "react";
import { Field, FieldDescription, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { contradictsDeposit } from "@/lib/deposit";
import { BUSINESS_LIMITS, type BusinessProfile } from "@/lib/business";
import { apiError } from "@/lib/client/api-error";
import type { BusinessInput } from "@/lib/business-input";

/** Business fields shared by /bienvenida and /negocio: label, help, validation and saving. */

export type FieldKey = keyof BusinessProfile;
export type Values = Record<FieldKey, string>;
export type Errors = Partial<Record<FieldKey | "form", string>>;

type Def = {
  label: string;
  max: number;
  help?: string;
  multiline?: boolean;
  inputMode?: "tel" | "numeric" | "email";
  autoComplete?: string;
};

/** Room for what gets pasted with spaces, hyphens or an extension: cutting it in silence would hide the mistake. */
const PASTED_MAX = 60;

const DEFS: Record<FieldKey, Def> = {
  name: { label: "Nombre del negocio", max: BUSINESS_LIMITS.name, autoComplete: "organization", help: "Si no tienes uno, pon tu nombre." },
  contactName: { label: "Responsable (opcional)", max: BUSINESS_LIMITS.contactName, autoComplete: "name" },
  phone: { label: "WhatsApp del negocio", max: PASTED_MAX, inputMode: "tel", autoComplete: "tel", help: "Para que tu cliente te escriba." },
  city: { label: "Ciudad", max: BUSINESS_LIMITS.city, autoComplete: "address-level2" },
  industry: { label: "Giro (opcional)", max: BUSINESS_LIMITS.industry, help: "Por ejemplo, «Climas y refrigeración»." },
  rfc: { label: "RFC (opcional)", max: PASTED_MAX },
  email: { label: "Correo para tus clientes (opcional)", max: BUSINESS_LIMITS.email, inputMode: "email", autoComplete: "email" },
  validityDays: { label: "Vigencia de la cotización (días)", max: 3, inputMode: "numeric", help: "Después, tu cliente ya no la puede aceptar." },
  depositPct: { label: "Anticipo (% del total)", max: 3, inputMode: "numeric", help: "Para las nuevas. En cada una lo puedes cambiar." },
  paymentTerms: { label: "Condiciones de pago", max: BUSINESS_LIMITS.paymentTerms, multiline: true, help: "Sin porcentaje: el anticipo ya sale aparte." },
  warranty: { label: "Garantía", max: BUSINESS_LIMITS.warranty, multiline: true, help: "Sale en el PDF." },
  bank: { label: "Banco (opcional)", max: BUSINESS_LIMITS.bank },
  clabe: { label: "CLABE (opcional)", max: PASTED_MAX, inputMode: "numeric", help: "18 dígitos." },
  accountHolder: { label: "A nombre de (opcional)", max: BUSINESS_LIMITS.accountHolder },
};

export const DETAILS_FIELDS: FieldKey[] = ["name", "contactName", "phone", "city"];
export const TERMS_FIELDS: FieldKey[] = ["depositPct", "validityDays", "paymentTerms", "warranty"];
export const ACCOUNT_FIELDS: FieldKey[] = ["clabe", "bank", "accountHolder"];

export function valuesOf(b: BusinessProfile): Values {
  return { ...b, validityDays: String(b.validityDays), depositPct: String(b.depositPct) };
}

export const fieldId = (uid: string, field: FieldKey) => `${uid}-${field}`;

/** Checks with the same rules as the server. On error, focuses the first of `position`. */
export async function validate(
  values: Values,
  position: FieldKey[],
  uid: string
): Promise<{ data: BusinessInput } | { errors: Errors }> {
  let businessInputSchema: (typeof import("@/lib/business-input"))["businessInputSchema"];
  try {
    ({ businessInputSchema } = await import("@/lib/business-input"));
  } catch {
    return { errors: { form: "Revisa tu internet e inténtalo otra vez. Lo que escribiste sigue aquí." } };
  }
  const r = businessInputSchema.safeParse(values);
  if (r.success) return { data: r.data };
  const errors: Errors = {};
  for (const issue of r.error.issues) {
    const field = issue.path[0] as FieldKey | undefined;
    if (field && !errors[field]) errors[field] = issue.message;
  }
  const firstItem = position.find((c) => errors[c]);
  if (firstItem) document.getElementById(fieldId(uid, firstItem))?.focus();
  return { errors };
}

/** Saves to the API. Returns null if it was saved, or the error message. */
export async function saveBusiness(data: BusinessInput): Promise<string | null> {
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

export function BusinessFields({
  uid,
  fields,
  values,
  errors,
  onChangeValue,
}: {
  uid: string;
  fields: FieldKey[];
  values: Values;
  errors: Errors;
  onChangeValue: (field: FieldKey, value: string) => void;
}) {
  // On a slow connection people type (or the browser autofills) before React is ready. The field keeps that
  // text but the state does not know it, and the next render would erase it.
  useEffect(() => {
    for (const field of fields) {
      const typed = (document.getElementById(fieldId(uid, field)) as HTMLInputElement | HTMLTextAreaElement | null)?.value;
      if (typed !== undefined && typed !== values[field]) onChangeValue(field, typed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only once, when React takes over the page
  }, []);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((field) => {
        const { label, max, help, multiline, inputMode, autoComplete } = DEFS[field];
        const id = fieldId(uid, field);
        const error = errors[field];
        const notice =
          field === "paymentTerms" && contradictsDeposit(values.paymentTerms, Number(values.depositPct))
            ? `Este texto menciona un porcentaje que no es tu anticipo del ${values.depositPct || 0}%. Revísalo: tu cliente lee los dos.`
            : undefined;
        const common = {
          id,
          value: values[field],
          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChangeValue(field, e.target.value),
          maxLength: max,
          "aria-invalid": error ? true : undefined,
          "aria-describedby":
            [help && `${id}-help`, notice && `${id}-notice`, error && `${id}-error`].filter(Boolean).join(" ") || undefined,
        };
        return (
          <Field key={field} data-invalid={error ? true : undefined} className={multiline ? "sm:col-span-2" : undefined}>
            <Label htmlFor={id}>{label}</Label>
            {multiline ? (
              <Textarea {...common} rows={3} />
            ) : (
              <Input {...common} inputMode={inputMode} autoComplete={autoComplete ?? "off"} />
            )}
            {help && <FieldDescription id={`${id}-help`}>{help}</FieldDescription>}
            {notice && (
              <p id={`${id}-notice`} role="status" className="type-caption text-warning">
                {notice}
              </p>
            )}
            {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
          </Field>
        );
      })}
    </div>
  );
}
