import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactNode } from "react";
import { BRAND_COLORS as C, WORDMARK } from "@/lib/brand";

/*
 * Shared pieces of the images for sharing (WhatsApp, social networks): the same
 * fonts, colors and the cut line of the app, so the link looks like
 * Coti and not like a generic card.
 */

export const OG_SIZE = { width: 1200, height: 630 };

const FONT_DIR = join(process.cwd(), "assets/fonts");

type OgFont = { name: string; data: Buffer; weight: 400 | 500 | 600 | 800; style: "normal" };
let fonts: Promise<OgFont[]> | undefined;

/** Bold Geist for titles and amounts, normal for text and Geist Mono for folios. Fixed instances from app/fonts: ImageResponse does not read woff2. */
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

/** Font size for an amount: up to $999,999.99 (11 characters) fits whole; longer, it shrinks. */
export const ogMontoSize = (amount: string, base: number) => Math.round(base * Math.min(1, 11 / amount.length));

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

/** Cut line of the ticket: the same dashes as Ruler in the app, at the image's scale. */
function Cut({ color }: { color: string }) {
  return (
    <div style={{ display: "flex", width: "100%", height: 4, overflow: "hidden" }}>
      {Array.from({ length: 44 }, (_, i) => (
        <div key={i} style={{ width: 13, height: 4, marginRight: 11, flexShrink: 0, background: color }} />
      ))}
    </div>
  );
}

/** Folio in mono and blue, without a frame, as in the app. */
export function OgFolio({ children, tone }: { children: ReactNode; tone: OgTone }) {
  return (
    <div style={{ display: "flex", flexShrink: 0, whiteSpace: "nowrap", fontFamily: "Mono", fontSize: 30, letterSpacing: 1, color: OG_TONES[tone].accentText }}>
      {children}
    </div>
  );
}

export function OgFrame({
  tone,
  owner,
  corner,
  children,
}: {
  tone: OgTone;
  /** Whose paper it is: the business's name takes the place of the Coti brand. */
  owner?: string;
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
            {owner ? (
              <div
                style={{
                  display: "block",
                  maxWidth: 740,
                  marginRight: 32,
                  flexShrink: 1,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  fontFamily: "Display",
                  fontSize: owner.length > 24 ? 42 : 54,
                  lineHeight: 1.25,
                }}
              >
                {owner}
              </div>
            ) : (
              <OgWordmark height={64} tone={tone} />
            )}
            {corner}
          </div>
          <Cut color={t.cut} />
        </div>
        {children}
      </div>
    </div>
  );
}

/** Uppercase mono label, like the headers of the delivery note. */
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
