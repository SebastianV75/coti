/**
 * Caso de muestra de /nueva ("Probar con un ejemplo"). Los archivos están en
 * public/ejemplo (origen y licencia en CREDITOS.md). El texto es lo mismo que dice
 * la nota de voz: sirve para el modo demo, que no escucha audio y lee la nota escrita.
 */
export const EJEMPLO = {
  foto: { url: "/ejemplo/azotea.jpg", nombre: "azotea-ejemplo.jpg", tipo: "image/jpeg" },
  audio: { url: "/ejemplo/nota.webm", segundos: 17 },
  nota: "Es para el señor Ricardo Ortega, Avenida Patria 1200, en Zapopan. Su celular es 33 1234 5678. La azotea mide como 8 por 12, tiene grietas y se filtra junto al tinaco. La quiere para la próxima semana.",
} as const;
