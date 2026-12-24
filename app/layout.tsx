import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import localFont from "next/font/local";
import { Toaster } from "@/components/ui/sonner";
import { publicUrl } from "@/lib/business";
import { OG_BASE } from "@/lib/seo";
import { cn } from "@/lib/utils";
import "./globals.css";

/*
 * Geist for reading and for titles (heavy and tight, like a ticket's total).
 * Geist Mono for folios, line item figures and labels, like thermal printing.
 */
// The files live in the repo (latin subset of Google Fonts): with next/font/google the
// build downloaded them every time and, when the download failed, it was not deployed.
const sans = localFont({
  src: "./fonts/geist-latin.woff2",
  weight: "100 900",
  variable: "--font-body",
  display: "swap",
});

const mono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  weight: "400 600",
  variable: "--font-code",
  display: "swap",
});

/*
 * The base URL of canonicals and OG images is COTI_URL_PUBLICA. Without it, it comes from the
 * request, so on a tunnel or locally the images shared on WhatsApp still work.
 * No canonical here: every page would inherit it (lib/seo.ts gives each public page its own).
 */
export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return {
    metadataBase: new URL(publicUrl() || `${proto}://${host}`),
    title: {
      default: "Coti — cotizaciones en un dos por tres",
      template: "%s · Coti",
    },
    description:
      "Cotizaciones en un dos por tres: manda una foto y una nota de voz, Coti la arma con tus precios y tú la mandas por WhatsApp.",
    openGraph: OG_BASE,
  };
}

export const viewport: Viewport = {
  themeColor: "#f3f1eb",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: the script below sets data-sidebar before React hydrates.
    <html lang="es-MX" className={cn(sans.variable, mono.variable)} suppressHydrationWarning>
      <head>
        {/* Narrow sidebar if you left it that way, before painting: no jump. The key is SIDEBAR_KEY from
            components/SidebarToggle.tsx (a value cannot be imported here from a client module). */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("coti:sidebar")==="rail")document.documentElement.dataset.sidebar="rail"}catch(e){}`,
          }}
        />
        {/* A form sent before React is ready would reload the page and erase what was typed. React listens on the
            document and always takes its own submits; what reaches the window untouched is held for
            components/EarlySubmit.tsx. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `addEventListener("submit",function(e){var d=e.target.dataset;if(!e.defaultPrevented&&"earlySubmit" in d){e.preventDefault();d.earlySubmit="held"}})`,
          }}
        />
        {/* What a person writes in the note before React is ready, told apart from the old text a browser may put back
            when going back: only a person fires `beforeinput`. Whatever the field had by then was not written on this
            visit. components/new-quote/NoteStep.tsx reads the mark and turns this off. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `addEventListener("beforeinput",function(e){var t=e.target,d=t.dataset;if(d&&d.earlyNote===""){d.earlyNote="written";if(t.value)t.value=""}})`,
          }}
        />
        {/* A predictive keyboard is in the middle of a word, maybe since before React was ready: replacing the text of
            the field then repeats part of it. components/new-quote/capture.ts waits for the mark to go. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `addEventListener("compositionstart",function(e){e.target.dataset.composing=""});addEventListener("compositionend",function(e){delete e.target.dataset.composing})`,
          }}
        />
      </head>
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
