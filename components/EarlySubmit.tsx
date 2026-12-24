"use client";

import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";

/**
 * For a form that comes in the page's HTML. On a slow connection it can be sent before React is ready, and then the
 * browser reloads the page and erases what was typed. The script in app/layout.tsx holds that submit and marks the
 * form as `held`; when React takes over, it is submitted here with what the fields say.
 */
export function useEarlySubmit(submit: () => Promise<void>) {
  const ref = useRef<HTMLFormElement>(null);
  const [held, setHeld] = useState(false);

  // In two steps: the fields hand over what was typed in this same pass, and `submit` has to see it.
  useEffect(() => setHeld(ref.current?.dataset.earlySubmit === "held"), []);
  useEffect(() => {
    if (!held) return;
    const form = ref.current;
    void submit().finally(() => {
      if (form) form.dataset.earlySubmit = "";
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only once, for the submit that was waiting
  }, [held]);

  return {
    ref,
    "data-early-submit": "",
    // The mark of the script is not in what React expects to find.
    suppressHydrationWarning: true,
    onSubmit: (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      // Another tap while the first one is on its way.
      if (e.currentTarget.dataset.earlySubmit !== "held") void submit();
    },
  };
}

/** Goes in the submit button while it is not busy: shows that the tap counted, with no React yet. */
export function HeldSpinner() {
  return <Spinner className="hidden in-data-[early-submit=held]:block" />;
}
