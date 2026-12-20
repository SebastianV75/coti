"use client";

import { useEffect } from "react";
import { identify } from "@/lib/client/analytics";

/** Links analytics to the account. It goes on screens with a session, never on the one the client sees. */
export default function IdentifyUser({ userId }: { userId: string }) {
  useEffect(() => identify(userId), [userId]);
  return null;
}
