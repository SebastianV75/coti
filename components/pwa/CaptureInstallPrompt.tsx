"use client";

import { useEffect } from "react";
import { captureInstallPrompt } from "@/lib/client/install";

/**
 * Goes in the owner's bar: it keeps the install prompt whichever screen it arrives on. In an
 * effect and not on module load, which Next also runs on the client's page.
 */
export default function CaptureInstallPrompt() {
  useEffect(captureInstallPrompt, []);
  return null;
}
