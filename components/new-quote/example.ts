/**
 * Photo and voice of the rooftop example in /nueva. The files are in public/ejemplo (source and
 * license in CREDITS.md). The other trades use only the written note (lib/templates.ts).
 */
export const EXAMPLE_MEDIA = {
  photo: { url: "/ejemplo/azotea.jpg", name: "azotea-ejemplo.jpg", type: "image/jpeg" },
  // The file lasts 16.97 s; the browser's player shows 0:16, so the same is stated.
  audio: { url: "/ejemplo/nota.webm", durationSeconds: 16 },
} as const;
