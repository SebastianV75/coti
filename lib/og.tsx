import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactNode } from "react";
import { BRAND_COLORS as C, WORDMARK } from "@/lib/brand";

/*
 * Piezas comunes de las imágenes para compartir (WhatsApp, redes): las mismas
 * fuentes, colores y la cinta métrica de la app, para que el link se vea como
 * Coti y no como una tarjeta genérica.
 */

export const OG_SIZE = { width: 1200, height: 630 };

const FONT_DIR = join(process.cwd(), "assets/fonts");

type OgFont = { name: string; data: Buffer; weight: 400 | 500 | 600 | 800; style: "normal" };
let fonts: Promise<OgFont[]> | undefined;

/** Geist gruesa para títulos y montos, normal para texto y Geist Mono para folios. Instancias fijas de app/fonts: ImageResponse no lee woff2. */
export function ogFonts(): Promise<OgFont[]> {
  fonts ??= Promise.all([
    readFile(join(FONT_DIR, "Geist-ExtraBold.ttf")),
    readFile(join(FONT_DIR, "Geist-Regular.ttf")),
    readFile(join(FONT_DIR, "Geist-SemiBold.ttf")),
    readFile(join(FONT_DIR, "GeistMono-Medium.ttf")),
  ]).then(([display, regular, semibold, mono]) => [
    { name: "Display", data: display, weight: 800, style: "normal" },
    { name: "Body", data: regular, weight: 400, style: "normal" },
    { name: "Body", data: semibold, weight: 600, style: "normal" },
    { name: "Mono", data: mono, weight: 500, style: "normal" },
  ]);
  return fonts;
}

export const OG_TONES = {
  paper: {
    background: C.paper,
    foreground: C.ink,
    muted: "#5d594f",
    tick: "#cfc9bc",
    accent: C.blue,
    accentText: "#2333cc",
    dot: C.blue,
  },
  dark: {
    background: "#0d0d0c",
    foreground: "#eeece6",
    muted: "#aeaaa0",
    tick: "#3a3833",
    accent: C.blueLight,
    accentText: C.blueLight,
    dot: C.blueLight,
  },
} as const;

/** Tamaño de letra para un monto: hasta $999,999.99 (11 caracteres) cabe completo; más largo, se reduce. */
export const ogMontoSize = (monto: string, base: number) => Math.round(base * Math.min(1, 11 / monto.length));

export type OgTone = keyof typeof OG_TONES;

export function OgWordmark({ height, tone }: { height: number; tone: OgTone }) {
  const t = OG_TONES[tone];
  const { dot } = WORDMARK;
  return (
    <svg
      width={Math.round((height * WORDMARK.w) / WORDMARK.h)}
      height={height}
      viewBox={`0 0 ${WORDMARK.w} ${WORDMARK.h}`}
    >
      <path d={WORDMARK.d} fill={t.foreground} />
      <rect x={dot.x} y={dot.y} width={dot.size} height={dot.size} rx={dot.r} fill={t.dot} />
    </svg>
  );
}

/** Cinta métrica del talonario: una marca cada 12 px, más larga cada 5 y cada 10. */
function Ruler({ color }: { color: string }) {
  const ticks = Array.from({ length: 1200 / 12 + 1 }, (_, i) => i);
  return (
    <div style={{ display: "flex", alignItems: "flex-start", height: 28, width: "100%" }}>
      {ticks.map((i) => (
        <div
          key={i}
          style={{
            width: 2,
            marginRight: 10,
            height: i % 10 === 0 ? 28 : i % 5 === 0 ? 18 : 10,
            background: color,
          }}
        />
      ))}
    </div>
  );
}

/** Sello de folio, igual al de la cotización en la app. */
export function OgStamp({ children, tone }: { children: ReactNode; tone: OgTone }) {
  const t = OG_TONES[tone];
  return (
    <div
      style={{
        display: "flex",
        fontFamily: "Mono",
        fontSize: 26,
        color: t.accentText,
        border: `3px solid ${t.accent}`,
        borderRadius: 10,
        padding: "8px 16px",
        letterSpacing: 1,
      }}
    >
      {children}
    </div>
  );
}

export function OgFrame({
  tone,
  corner,
  children,
}: {
  tone: OgTone;
  corner?: ReactNode;
  children: ReactNode;
}) {
  const t = OG_TONES[tone];
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: t.background,
        color: t.foreground,
        fontFamily: "Body",
      }}
    >
      <Ruler color={t.tick} />
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "44px 72px 64px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <OgWordmark height={64} tone={tone} />
          {corner}
        </div>
        {children}
      </div>
    </div>
  );
}

/** Etiqueta en mayúsculas y mono, como los encabezados de la nota de remisión. */
export function OgLabel({ children, tone }: { children: ReactNode; tone: OgTone }) {
  return (
    <div
      style={{
        display: "flex",
        fontFamily: "Mono",
        fontSize: 24,
        letterSpacing: 3,
        textTransform: "uppercase",
        color: OG_TONES[tone].muted,
      }}
    >
      {children}
    </div>
  );
}
