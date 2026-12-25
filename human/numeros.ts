/**
 * Los números del producto: los que cambian lo que ve o puede hacer un contratista o su cliente.
 * Cada uno vive solo aquí; el código los importa. Cambiar uno cambia la app en la siguiente publicación.
 */

/** Anticipo en porcentaje: lo mínimo que se puede pedir. */
export const DEPOSIT_PCT_MIN = 1;
/** Anticipo en porcentaje: lo máximo que se puede pedir. */
export const DEPOSIT_PCT_MAX = 100;

/** Días que una cotización vale en una cuenta nueva; el contratista lo puede cambiar. */
export const DEFAULT_VALIDITY_DAYS = 15;

/** Días que alguien sigue dentro de su cuenta sin volver a pedir código. */
export const SESSION_DAYS = 60;
/** Minutos que sirve el código que llega por correo para entrar. */
export const CODE_MINUTES = 10;

/** Teléfonos o computadoras con avisos por cuenta; si entra otro, se quita el más viejo. */
export const MAX_DEVICES = 10;

/** Días después de mandar una cotización para recordar darle seguimiento. */
export const FOLLOW_UP_DAYS = 3;
/** Días después de que el cliente acepta para recordar el anticipo. */
export const FOLLOW_UP_DAYS_ACCEPTED = 2;
/** Días después de terminar el trabajo para recordar el saldo. */
export const FOLLOW_UP_DAYS_BALANCE = 2;
/** Días que se corre un recordatorio al posponerlo. */
export const POSTPONE_DAYS = 2;
/** Lo más que se puede posponer un recordatorio, en días. */
export const MAX_POSTPONE_DAYS = 14;
/** Horas que un borrador espera antes de que Coti recuerde mandarlo. */
export const FORGOTTEN_DRAFT_HOURS = 3;

/** Letras que puede tener el concepto de un extra. */
export const EXTRA_CONCEPT_MAX = 120;
/** Monto máximo de un extra, en pesos. */
export const EXTRA_TOTAL_MAX = 1_000_000;
/** Extras por cotización. Es mucho más de lo que pide un trabajo; solo frena un abuso. */
export const MAX_EXTRAS = 50;
