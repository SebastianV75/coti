"use client";

import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { PencilLineIcon } from "lucide-react";
import { useRefresh } from "@/lib/client/refresh";
import type { Quote } from "@/lib/types";
import type { QuantityQuestion } from "@/lib/edit-line-items";
import { normalizeName, normalizePhone } from "@/lib/client-details";
import ClientCombobox from "@/components/ClientCombobox";
import { suggestClients, type PreviousClient } from "@/lib/previous-clients";
import { TEXT_LIMITS } from "@/lib/security/sanitize-read";
import { parseAmount } from "@/lib/catalog-limits";
import { patchQuote } from "@/lib/client/api";
import { mxPhone, unitPlural } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { ButtonFaces } from "@/components/ui/button-faces";

const fmt = (n: number) => n.toLocaleString("es-MX", { maximumFractionDigits: 2 });

/** "ml" reads as milliliters; when asking it is written in full (in the catalog they are linear meters). */
const clearUnit = (quantity: number, unit: string) =>
  unit === "ml" ? (quantity === 1 ? "metro lineal" : "metros lineales") : unitPlural(quantity, unit);

/** Quantity written to the cent; null if it is not a number greater than zero. */
function quantityOf(raw: string): number | null {
  const n = parseAmount(raw);
  return n !== null && Math.round(n * 100) > 0 ? Math.round(n * 100) / 100 : null;
}

/**
 * Coti asks for what it could not get from the note: the client's name and phone and the
 * quantities of "Mis precios" concepts that were not mentioned. Each item can be left for
 * later; on save, the page is read again and what was resolved disappears.
 */
export default function CompleteDetails({
  quoteId,
  absent,
  quantities = [],
  lineItems = [],
  version,
  agreedTotal = false,
  clients = [],
  saved,
  copy = false,
  forBalance = false,
}: {
  quoteId: Quote["id"];
  absent: { name: boolean; phone: boolean };
  /** Missing quantities, already matched with their concept (lib/edit-line-items.ts). */
  quantities?: QuantityQuestion[];
  /** Quantity of each current line item: they are sent as they are to keep them when adding the new ones. */
  lineItems?: number[];
  /** priceVersion of those line items: they are sent by position, so nothing is saved if they changed elsewhere. */
  version: string;
  /** There is a total agreed with the client: adding a concept removes it, and that has to be said. */
  agreedTotal?: boolean;
  /** Previous clients of the business, to fill in name, phone and address at once. */
  clients?: PreviousClient[];
  /** What the quote already has: it says whose missing detail it is, and an address is never replaced. */
  saved: Quote["client"];
  /** The quote is a copy: nothing was missing from a note, it just has no client yet. */
  copy?: boolean;
  /** The job is finished: what is missing is needed to ask for the balance, not to send the quote. */
  forBalance?: boolean;
}) {
  const refresh = useRefresh();
  const uid = useId();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  // Only once a previous client brings it: it is not asked for, but it has to be seen before saving it.
  const [address, setAddress] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const total = Number(absent.name) + Number(absent.phone) + quantities.length;
  const notInNote = total === 1 ? "No venía en tu nota." : "No venían en tu nota.";
  const nameId = `${uid}-name`;
  const phoneId = `${uid}-phone`;
  const addressId = `${uid}-address`;
  // With the name known ("la señora Laura"), the phone field offers the clients with that name.
  const withPhone = clients.filter((c) => c.phone);
  const byName = absent.name || !saved.name.trim() ? [] : suggestClients(withPhone, saved.name);
  // With the phone known, only its owner: another name would be sent to this phone.
  const named = absent.phone ? clients : clients.filter((c) => c.phone === normalizePhone(saved.phone));
  // The phone a previous client brought: choosing another one replaces it, or WhatsApp would open the wrong chat.
  const brought = useRef("");
  // The same for the address, unless it was corrected.
  const broughtAddress = useRef("");
  function pick(c: PreviousClient) {
    if (absent.name) setName(c.name);
    if (absent.phone && (c.phone || phone === brought.current)) {
      brought.current = c.phone ? mxPhone(c.phone) : "";
      setPhone(brought.current);
    }
    if (!saved.address.trim() && (!address?.trim() || address === broughtAddress.current)) {
      broughtAddress.current = c.address;
      setAddress(c.address || null);
    }
    setErrors({});
  }
  const quantityId = (c: QuantityQuestion) => `${uid}-c-${c.conceptId}`;
  const value = (c: QuantityQuestion) => values[c.conceptId] ?? "";
  const question = (c: QuantityQuestion) => {
    const units = clearUnit(2, c.unit);
    const concept = `${c.concept.charAt(0).toLowerCase()}${c.concept.slice(1)}`;
    return `¿${/as$/.test(units) ? "Cuántas" : "Cuántos"} ${units} de ${concept}?`;
  };

  /** What can be left empty: only what was written is checked, but something has to be written. */
  function review(): { found: Record<string, string>; position: string[] } {
    const found: Record<string, string> = {};
    const position: string[] = [];
    const withName = absent.name && name.trim() !== "";
    const withPhone = absent.phone && phone.trim() !== "";
    const filled = quantities.filter((c) => value(c).trim() !== "");
    const nothing = !withName && !withPhone && filled.length === 0;

    if (absent.name && (withName || nothing) && normalizeName(name).length < 2) {
      found[nameId] = "Escribe el nombre del cliente.";
    }
    if (absent.phone && (withPhone || nothing) && !normalizePhone(phone)) {
      found[phoneId] = "Escribe el teléfono a 10 dígitos, por ejemplo 33 1234 5678.";
    }
    for (const c of quantities) {
      const id = quantityId(c);
      if (value(c).trim() === "" && !nothing) continue;
      const n = quantityOf(value(c));
      if (n === null) found[id] = `Escribe cuántos ${clearUnit(2, c.unit)}, mayor que cero.`;
      else if (c.limit !== null && n > c.limit) {
        found[id] = `No puede pasar de ${fmt(c.limit)} ${clearUnit(c.limit, c.unit)}.`;
      }
    }
    for (const id of [nameId, phoneId, ...quantities.map(quantityId)]) if (found[id]) position.push(id);
    return { found, position };
  }

  async function patch(body: unknown): Promise<string | null> {
    const r = await patchQuote(quoteId, body);
    // Offline throws so `save` shows its "Sin conexión" notice.
    if (!r.ok && r.offline) throw new Error(r.error);
    return r.ok ? null : r.error;
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { found, position } = review();
    setErrors(found);
    if (position.length) {
      document.getElementById(position[0])?.focus();
      return;
    }

    const contact = {
      ...(absent.name && name.trim() ? { name } : {}),
      ...(absent.phone && phone.trim() ? { phone } : {}),
    };
    // The address comes with the person: without a name or a phone there is nobody it belongs to.
    const client = { ...contact, ...(Object.keys(contact).length && address?.trim() && !saved.address.trim() ? { address } : {}) };
    const newLineItems = quantities
      .map((c) => ({ conceptId: c.conceptId, quantity: quantityOf(value(c)) }))
      .filter((p): p is { conceptId: string; quantity: number } => p.quantity !== null);

    setBusy(true);
    try {
      // Client details and line items go separately: the API receives one change at a time.
      const clientErr = Object.keys(client).length ? await patch({ client }) : null;
      const lineItemsErr =
        !clientErr && newLineItems.length
          ? await patch({ lineItems: [...lineItems.map((quantity, lineItem) => ({ lineItem, quantity })), ...newLineItems], version })
          : null;
      const error = clientErr ?? lineItemsErr;
      if (error) {
        toast.error("No se pudieron guardar los datos", { description: error });
      } else {
        toast.success("Datos guardados", {
          description:
            agreedTotal && newLineItems.length
              ? "Se quitó el total acordado, porque era sin estos conceptos. Vuelve a ponerlo en Ajustar total."
              : contact.phone
                ? forBalance
                  ? "Ya puedes escribirle por WhatsApp."
                  : "Ya puedes mandarla por WhatsApp."
                : "Coti actualizó la cotización.",
        });
        setValues({});
        setAddress(null);
      }
      refresh();
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    } finally {
      setBusy(false);
    }
  }

  const describedBy = (id: string, help?: string) =>
    [help, errors[id] ? `${id}-error` : undefined].filter(Boolean).join(" ") || undefined;

  return (
    <Card size="sm" className="overflow-visible border-primary/35 bg-primary-soft/40">
      <form onSubmit={save} noValidate aria-labelledby={`${uid}-title`} className="flex flex-col gap-4 px-(--card-spacing)">
        <div className="flex flex-col gap-1">
          <p className="type-eyebrow flex items-center gap-1.5 text-primary-text">
            <PencilLineIcon aria-hidden className="size-3.5" />
            Coti pregunta
          </p>
          <h2 id={`${uid}-title`} className="type-heading text-foreground">
            Coti necesita {total === 1 ? "1 dato" : `${total} datos`} para {forBalance ? "cobrar el saldo" : "mandarla"}
          </h2>
          <p className="type-body-sm text-muted-foreground">
            {copy
              ? "Escribe para quién es o elige un cliente anterior."
              : quantities.length > 0
              ? `${notInNote} Lo que no sepas, déjalo vacío para la visita.`
              : notInNote}
          </p>
        </div>

        <FieldGroup className="gap-4">
          {absent.name && (
            <Field data-invalid={errors[nameId] ? true : undefined}>
              <Label htmlFor={nameId}>Nombre del cliente</Label>
              <ClientCombobox
                id={nameId}
                name="name"
                value={name}
                onValueChange={setName}
                options={suggestClients(named, name)}
                onPick={pick}
                autoComplete="off"
                placeholder="Ej. Laura Mendoza"
                maxLength={80}
                aria-invalid={errors[nameId] ? true : undefined}
                aria-describedby={describedBy(nameId)}
              />
              {errors[nameId] && <FieldError id={`${nameId}-error`}>{errors[nameId]}</FieldError>}
            </Field>
          )}

          {absent.phone && (
            <Field data-invalid={errors[phoneId] ? true : undefined}>
              <Label htmlFor={phoneId}>Teléfono del cliente</Label>
              <ClientCombobox
                id={phoneId}
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={phone}
                onValueChange={setPhone}
                options={phone.trim() ? suggestClients(withPhone, phone) : byName}
                onPick={pick}
                placeholder="33 1234 5678"
                maxLength={60}
                aria-invalid={errors[phoneId] ? true : undefined}
                aria-describedby={describedBy(phoneId, `${phoneId}-help`)}
              />
              <FieldDescription id={`${phoneId}-help`}>10 dígitos, sin la lada de país.</FieldDescription>
              {errors[phoneId] && <FieldError id={`${phoneId}-error`}>{errors[phoneId]}</FieldError>}
            </Field>
          )}

          {address !== null && !saved.address.trim() && (
            <Field>
              <Label htmlFor={addressId}>Dirección</Label>
              <Input
                id={addressId}
                name="address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                autoComplete="off"
                maxLength={TEXT_LIMITS.address}
                aria-describedby={`${addressId}-help`}
              />
              <FieldDescription id={`${addressId}-help`}>
                La de su cotización anterior. Cámbiala si este trabajo es en otro lugar.
              </FieldDescription>
            </Field>
          )}

          {quantities.map((c) => {
            const id = quantityId(c);
            return (
              <Field key={c.conceptId} data-invalid={errors[id] ? true : undefined}>
                <Label htmlFor={id}>{question(c)}</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id={id}
                    inputMode="decimal"
                    autoComplete="off"
                    value={value(c)}
                    onChange={(e) => setValues((v) => ({ ...v, [c.conceptId]: e.target.value }))}
                    placeholder="0"
                    maxLength={12}
                    className="tnum w-32"
                    aria-invalid={errors[id] ? true : undefined}
                    aria-describedby={describedBy(id)}
                  />
                  <span aria-hidden className="type-caption text-muted-foreground">
                    {clearUnit(2, c.unit)}
                  </span>
                </div>
                {errors[id] && <FieldError id={`${id}-error`}>{errors[id]}</FieldError>}
              </Field>
            );
          })}
        </FieldGroup>

        {agreedTotal && quantities.length > 0 && (
          <p className="type-caption text-warning">
            Si agregas una cantidad se quita el total que acordaste. Vuelve a ponerlo en Ajustar total.
          </p>
        )}

        <Button type="submit" size="lg" className="w-full" disabled={busy} aria-busy={busy}>
          <ButtonFaces
            active={busy ? "busy" : "idle"}
            faces={{
              idle: "Guardar datos",
              busy: (
                <>
                  <Spinner />
                  Guardando…
                </>
              ),
            }}
          />
        </Button>
      </form>
    </Card>
  );
}
