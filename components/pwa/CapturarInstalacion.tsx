"use client";

import { useEffect } from "react";
import { captureInstallPrompt } from "@/lib/client/instalacion";

/**
 * Va en la barra del dueño: guarda el aviso de instalación llegue en la pantalla que llegue. En un
 * efecto y no al cargar el módulo, que Next también ejecuta en la página del cliente.
 */
export default function CaptureInstallPrompt() {
  useEffect(captureInstallPrompt, []);
  return null;
}
