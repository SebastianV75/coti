/**
 * Foto y voz del ejemplo de azotea de /nueva. Los archivos están en public/ejemplo (origen y
 * licencia en CREDITOS.md). Los demás oficios usan solo la nota escrita (lib/plantillas.ts).
 */
export const EXAMPLE_MEDIA = {
  photo: { url: "/ejemplo/azotea.jpg", name: "azotea-ejemplo.jpg", type: "image/jpeg" },
  // El archivo dura 16.97 s; el reproductor del navegador muestra 0:16, así que se dice lo mismo.
  audio: { url: "/ejemplo/nota.webm", secondsCount: 16 },
} as const;
