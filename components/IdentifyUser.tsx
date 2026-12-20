"use client";

import { useEffect } from "react";
import { identify } from "@/lib/client/analytics";

/** Liga la analítica a la cuenta. Va en las pantallas con sesión, nunca en la que ve el cliente. */
export default function IdentifyUser({ userId }: { userId: string }) {
  useEffect(() => identify(userId), [userId]);
  return null;
}
