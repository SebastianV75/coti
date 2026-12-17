import { quitarFaltantes } from "./cliente";
import { mensajeEstandar } from "./pricing";
import type { DatosEditados } from "./schemas";
import type { Quote } from "./types";

/**
 * El dueño corrige los datos del cliente y del trabajo que Coti entendió mal. El mensaje de
 * WhatsApp ya estaba redactado con los datos anteriores, así que se corrige con ellos: si no,
 * el cliente recibiría el nombre o el trabajo equivocado.
 */

const palabras = (s: string) => s.match(/[\p{L}\p{N}]+/gu) ?? [];
const plano = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Sin acentos: se comparan con `plano`. */
const TITULOS = new Set(["sr", "sra", "srta", "senor", "senora", "senorita", "don", "dona", "ing", "lic", "arq", "dr", "dra", "mtro", "mtra"]);
const empiezaConTitulo = (nombre: string) => TITULOS.has(plano(palabras(nombre)[0] ?? ""));

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Cambia `antes` por `despues` solo donde aparece como palabra completa. */
const cambiarPalabra = (texto: string, antes: string, despues: string) =>
  texto.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapar(antes)}(?![\\p{L}\\p{N}])`, "giu"), () => despues);

/**
 * El mensaje con el nombre corregido; null si no se puede cambiar con seguridad (queda algo
 * del nombre anterior o el saludo lleva un título como "Sra.").
 */
export function cambiarNombreEnMensaje(mensaje: string, antes: string, despues: string): string | null {
  const tokens = (s: string) => palabras(s).map(plano).filter((p) => p.length > 2);
  const anteriores = tokens(antes);
  const enMensaje = new Set(tokens(mensaje));
  if (!anteriores.some((p) => enMensaje.has(p))) return mensaje;

  let nuevo = cambiarPalabra(mensaje, antes.trim(), despues);
  if (nuevo === mensaje) {
    if (empiezaConTitulo(antes) || empiezaConTitulo(despues)) return null;
    nuevo = cambiarPalabra(mensaje, palabras(antes)[0] ?? antes, palabras(despues)[0] ?? despues);
  }
  const vigentes = new Set(tokens(despues));
  const quedan = new Set(tokens(nuevo));
  return anteriores.some((p) => !vigentes.has(p) && quedan.has(p)) ? null : nuevo;
}

export function aplicarDatos(
  quote: Pick<Quote, "cliente" | "trabajo" | "mensaje" | "faltantes">,
  datos: DatosEditados
): Pick<Quote, "cliente" | "trabajo" | "mensaje" | "faltantes"> {
  const cliente = { ...quote.cliente, ...datos.cliente };
  const trabajo = { ...quote.trabajo, ...datos.trabajo };
  const estandar = () => mensajeEstandar(cliente.nombre, trabajo.descripcion);

  let mensaje = quote.mensaje;
  if (trabajo.descripcion !== quote.trabajo.descripcion) mensaje = estandar();
  else if (cliente.nombre !== quote.cliente.nombre) {
    mensaje = cambiarNombreEnMensaje(mensaje, quote.cliente.nombre, cliente.nombre) ?? estandar();
  }

  return {
    cliente,
    trabajo,
    mensaje,
    faltantes: quitarFaltantes(quote.faltantes, {
      nombre: datos.cliente?.nombre !== undefined,
      telefono: datos.cliente?.telefono !== undefined,
    }),
  };
}
