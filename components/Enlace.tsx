"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { cuandoLibre, pedir } from "@/lib/client/precarga";

/**
 * Enlace entre pantallas de la app. Las páginas se arman en cada petición, así que sin esto
 * la pantalla se quedaba quieta lo que tarda la red:
 * - pide la página desde que el dedo toca (o el puntero pasa encima), antes de soltar;
 * - mientras llega, marca `data-pendiente` y la barra de arriba muestra que está cargando
 *   (globals.css).
 * `pronto` la pide al terminar de pintar, para los destinos más probables.
 */
export default function Enlace({
  href,
  pronto = false,
  children,
  onMouseEnter,
  onTouchStart,
  ...props
}: Omit<React.ComponentProps<typeof Link>, "href" | "prefetch"> & { href: string; pronto?: boolean }) {
  const router = useRouter();
  useEffect(() => (pronto ? cuandoLibre(() => pedir(router, href)) : undefined), [pronto, href, router]);

  return (
    <Link
      href={href}
      prefetch={false}
      onMouseEnter={(e) => {
        onMouseEnter?.(e);
        pedir(router, href);
      }}
      onTouchStart={(e) => {
        onTouchStart?.(e);
        pedir(router, href);
      }}
      {...props}
    >
      {children}
      <Pendiente />
    </Link>
  );
}

function Pendiente() {
  const { pending } = useLinkStatus();
  return pending ? <span hidden data-pendiente="" /> : null;
}
