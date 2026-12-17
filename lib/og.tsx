import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactNode } from "react";
import { BRAND_COLORS as C, WORDMARK } from "@/lib/brand";

/*
 * Piezas comunes de las imágenes para compartir (WhatsApp, redes): las mismas
 * fuentes, colores y la línea de corte de la app, para que el link se vea como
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
    cut: "#c9c3b3",
    accentText: "#2333cc",
    dot: C.blue,
  },
  dark: {
    background: "#0d0d0c",
    foreground: "#eeece6",
    muted: "#aeaaa0",
    cut: "#3a3833",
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

/** Línea de corte del ticket: los mismos guiones que Ruler en la app, a escala de la imagen. */
function Corte({ color }: { color: string }) {
  return (
    <div style={{ display: "flex", width: "100%", height: 4, overflow: "hidden" }}>
      {Array.from({ length: 44 }, (_, i) => (
        <div key={i} style={{ width: 13, height: 4, marginRight: 11, flexShrink: 0, background: color }} />
      ))}
    </div>
  );
}

/** Folio en mono y azul, sin marco, como en la app. */
export function OgFolio({ children, tone }: { children: ReactNode; tone: OgTone }) {
  return (
    <div style={{ display: "flex", fontFamily: "Mono", fontSize: 30, letterSpacing: 1, color: OG_TONES[tone].accentText }}>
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
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "60px 72px 64px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <OgWordmark height={64} tone={tone} />
            {corner}
          </div>
          <Corte color={t.cut} />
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
