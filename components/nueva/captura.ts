/** Una foto lista para mandar, con su vista previa. */
export type Foto = { file: File; url: string };

type Captura = { photos: Foto[]; audio: Blob | null; audioUrl: string | null; seconds: number; note: string; example: boolean };

export const VACIA: Captura = { photos: [], audio: null, audioUrl: null, seconds: 0, note: "", example: false };

/**
 * Lo capturado y sin generar. Vive fuera de los componentes para que siga ahí si la persona va a
 * revisar un precio y regresa; al recargar la página o cambiar de cuenta se borra.
 */
let captura = VACIA;

export const leerCaptura = () => captura;
export const guardarCaptura = (cambios: Partial<Captura>) => {
  captura = { ...captura, ...cambios };
};
