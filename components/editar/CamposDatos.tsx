import { MAX_NOMBRE_CHARS } from "@/lib/cliente";
import type { Campo } from "@/components/editar/datos";
import { TEXT_LIMITS } from "@/lib/security/sanitize-read";
import { Field, FieldDescription, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/** Los campos del cliente y del trabajo. */
export default function CamposDatos({
  uid,
  campoId,
  datos,
  errores,
  escribir,
}: {
  uid: string;
  campoId: (campo: Campo) => string;
  datos: Record<Campo, string>;
  errores: Partial<Record<Campo, string>>;
  escribir: (campo: Campo, valor: string) => void;
}) {
  /** Atributos que llevan igual todos los campos de datos. */
  const campo = (c: Campo, ayuda = false) => ({
    id: campoId(c),
    name: c,
    value: datos[c],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => escribir(c, e.target.value),
    autoComplete: "off",
    "aria-invalid": errores[c] ? true : undefined,
    "aria-describedby":
      [ayuda && `${campoId(c)}-ayuda`, errores[c] && `${campoId(c)}-error`].filter(Boolean).join(" ") || undefined,
  });
  const error = (c: Campo) => errores[c] && <FieldError id={`${campoId(c)}-error`}>{errores[c]}</FieldError>;

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <section aria-labelledby={`${uid}-cliente`} className="flex flex-col gap-4">
        <h3 id={`${uid}-cliente`} className="type-heading text-foreground">
          Cliente
        </h3>
        <Field data-invalid={errores.nombre ? true : undefined}>
          <Label htmlFor={campoId("nombre")}>Nombre del cliente</Label>
          <Input {...campo("nombre")} placeholder="Ej. Laura Mendoza" maxLength={MAX_NOMBRE_CHARS} />
          {error("nombre")}
        </Field>
        <Field data-invalid={errores.telefono ? true : undefined}>
          <Label htmlFor={campoId("telefono")}>Teléfono del cliente</Label>
          <Input {...campo("telefono")} type="tel" inputMode="tel" placeholder="33 1234 5678" maxLength={20} />
          {error("telefono")}
        </Field>
        <Field>
          <Label htmlFor={campoId("direccion")}>Dirección</Label>
          <Input {...campo("direccion")} placeholder="Calle, número y colonia" maxLength={TEXT_LIMITS.direccion} />
        </Field>
      </section>

      <section aria-labelledby={`${uid}-trabajo`} className="flex flex-col gap-4">
        <h3 id={`${uid}-trabajo`} className="type-heading text-foreground">
          Trabajo
        </h3>
        <Field data-invalid={errores.descripcion ? true : undefined}>
          <Label htmlFor={campoId("descripcion")}>Qué trabajo es</Label>
          <Textarea {...campo("descripcion", true)} maxLength={TEXT_LIMITS.descripcion} className="min-h-0" />
          <FieldDescription id={`${campoId("descripcion")}-ayuda`}>
            Si lo cambias, Coti vuelve a escribir el mensaje de WhatsApp.
          </FieldDescription>
          {error("descripcion")}
        </Field>
        <Field>
          <Label htmlFor={campoId("cuando")}>Cuándo empieza</Label>
          <Input {...campo("cuando")} placeholder="Ej. la próxima semana" maxLength={TEXT_LIMITS.cuando} />
        </Field>
        <Field>
          <Label htmlFor={campoId("notas")}>Notas</Label>
          <Textarea {...campo("notas", true)} maxLength={TEXT_LIMITS.notas} />
          <FieldDescription id={`${campoId("notas")}-ayuda`}>Tu cliente las ve en la cotización.</FieldDescription>
        </Field>
      </section>
    </div>
  );
}
