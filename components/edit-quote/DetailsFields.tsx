import { useRef } from "react";
import ClientCombobox from "@/components/ClientCombobox";
import { mxPhone } from "@/lib/format";
import { suggestClients, type PreviousClient } from "@/lib/previous-clients";
import { MAX_NAME_CHARS } from "@/lib/client-details";
import type { FieldKey } from "@/components/edit-quote/details";
import { TEXT_LIMITS } from "@/lib/security/sanitize-read";
import { Field, FieldDescription, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/** The client and job fields. */
export default function DetailsFields({
  uid,
  fieldId,
  details,
  errors,
  write,
  clients,
}: {
  uid: string;
  fieldId: (field: FieldKey) => string;
  details: Record<FieldKey, string>;
  errors: Partial<Record<FieldKey, string>>;
  write: (field: FieldKey, value: string) => void;
  clients: PreviousClient[];
}) {
  /** Attributes that all the data fields share. */
  const field = (c: FieldKey, help = false) => ({
    id: fieldId(c),
    name: c,
    value: details[c],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => write(c, e.target.value),
    autoComplete: "off",
    "aria-invalid": errors[c] ? true : undefined,
    "aria-describedby":
      [help && `${fieldId(c)}-help`, errors[c] && `${fieldId(c)}-error`].filter(Boolean).join(" ") || undefined,
  });
  // The address a previous client brought: choosing another one replaces it, or it would keep someone else's.
  const brought = useRef("");
  /** An address that was written stays: it is where this job is, which may not be the previous one. */
  function pick(c: PreviousClient) {
    write("name", c.name);
    write("phone", c.phone ? mxPhone(c.phone) : "");
    if (details.address.trim() && details.address !== brought.current) return;
    brought.current = c.address;
    write("address", c.address);
  }
  const error = (c: FieldKey) => errors[c] && <FieldError id={`${fieldId(c)}-error`}>{errors[c]}</FieldError>;

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <section aria-labelledby={`${uid}-client`} className="flex flex-col gap-4">
        <h3 id={`${uid}-client`} className="type-heading text-foreground">
          Cliente
        </h3>
        <Field data-invalid={errors.name ? true : undefined}>
          <Label htmlFor={fieldId("name")}>Nombre del cliente</Label>
          <ClientCombobox
            {...field("name")}
            onValueChange={(v) => write("name", v)}
            options={suggestClients(clients, details.name)}
            onPick={pick}
            placeholder="Ej. Laura Mendoza"
            maxLength={MAX_NAME_CHARS}
          />
          {error("name")}
        </Field>
        <Field data-invalid={errors.phone ? true : undefined}>
          <Label htmlFor={fieldId("phone")}>Teléfono del cliente</Label>
          <Input {...field("phone")} type="tel" inputMode="tel" placeholder="33 1234 5678" maxLength={60} />
          {error("phone")}
        </Field>
        <Field>
          <Label htmlFor={fieldId("address")}>Dirección</Label>
          <Input {...field("address")} placeholder="Calle, número y colonia" maxLength={TEXT_LIMITS.address} />
        </Field>
      </section>

      <section aria-labelledby={`${uid}-job`} className="flex flex-col gap-4">
        <h3 id={`${uid}-job`} className="type-heading text-foreground">
          Trabajo
        </h3>
        <Field data-invalid={errors.description ? true : undefined}>
          <Label htmlFor={fieldId("description")}>Qué trabajo es</Label>
          <Textarea {...field("description", true)} maxLength={TEXT_LIMITS.description} className="min-h-0" />
          <FieldDescription id={`${fieldId("description")}-help`}>
            Si lo cambias, Coti vuelve a escribir el mensaje de WhatsApp.
          </FieldDescription>
          {error("description")}
        </Field>
        <Field>
          <Label htmlFor={fieldId("timing")}>Cuándo empieza</Label>
          <Input {...field("timing")} placeholder="Ej. la próxima semana" maxLength={TEXT_LIMITS.timing} />
        </Field>
        <Field>
          <Label htmlFor={fieldId("notes")}>Notas</Label>
          <Textarea {...field("notes", true)} maxLength={TEXT_LIMITS.notes} />
          <FieldDescription id={`${fieldId("notes")}-help`}>Tu cliente las ve en la cotización.</FieldDescription>
        </Field>
      </section>
    </div>
  );
}
