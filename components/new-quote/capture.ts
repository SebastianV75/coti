/** A photo ready to send, with its preview. */
export type Photo = { file: File; url: string };

type Capture = { photos: Photo[]; audio: Blob | null; audioUrl: string | null; seconds: number; note: string; example: boolean };

export const EMPTY: Capture = { photos: [], audio: null, audioUrl: null, seconds: 0, note: "", example: false };

/**
 * What was captured and not yet generated. It lives outside the components so it is still there if the person goes to
 * check a price and comes back; on page reload or account change it is cleared.
 */
let capture = EMPTY;

export const readCapture = () => capture;
export const saveCapture = (changes: Partial<Capture>) => {
  capture = { ...capture, ...changes };
};
