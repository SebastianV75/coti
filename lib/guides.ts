/** The public guides (/guias), in the order the index lists them. lib/seo.ts adds them to the sitemap. */
export const GUIDES = {
  howTo: {
    path: "/guias/como-hacer-una-cotizacion",
    title: "Cómo hacer una cotización de trabajo paso a paso",
    description:
      "Qué medir en la visita, cómo separar los conceptos, sacar tu costo y tu ganancia, y fijar anticipo, vigencia y lo que no incluye. Con cuentas de ejemplo.",
    heading: "Cómo hacer una cotización de trabajo, de la visita al seguimiento",
    summary: "Qué medir, cómo sacar tu precio y qué dejar escrito para no trabajar de más.",
  },
  format: {
    path: "/guias/formato-de-cotizacion",
    title: "Formato de cotización de servicios con ejemplo lleno",
    description:
      "Un formato de cotización de servicios lleno y otro en blanco para copiar. Qué va en cada parte, cómo poner el IVA y qué pide la ley en México.",
    heading: "Formato de cotización de servicios: qué lleva y un ejemplo lleno",
    summary: "Una cotización llena, el formato en blanco para copiar y cómo poner el IVA.",
  },
  whatsapp: {
    path: "/guias/cotizacion-por-whatsapp",
    title: "Cómo enviar una cotización por WhatsApp (con mensajes)",
    description:
      "Mensajes para copiar: el envío de la cotización, el seguimiento a los 3 días y el recordatorio del anticipo. Y cómo mandar el PDF por WhatsApp.",
    heading: "Cómo enviar una cotización por WhatsApp",
    summary: "Tres mensajes para copiar: el envío, el seguimiento y el recordatorio del anticipo.",
  },
  waterproofing: {
    path: "/guias/cotizacion-de-impermeabilizacion",
    title: "Cómo hacer una cotización de impermeabilización",
    description:
      "Qué medir en la azotea, qué conceptos cobrar por m², por metro lineal o por servicio, qué excluir y un ejemplo que sale de una nota de voz.",
    heading: "Cómo cotizar la impermeabilización de una azotea",
    summary: "Qué medir y revisar en la azotea, con qué unidad cobrar cada cosa y un ejemplo.",
  },
} as const;

export type Guide = (typeof GUIDES)[keyof typeof GUIDES];
