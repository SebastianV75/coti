import { ButtonFaces } from "@/components/ui/button-faces";
import { Spinner } from "@/components/ui/spinner";

/** Text of a button that saves: it turns into the spinner without changing the button's width. */
export default function BusyLabel({
  busy,
  busyText = "Guardando…",
  children,
}: {
  busy: boolean;
  busyText?: string;
  children: React.ReactNode;
}) {
  return (
    <ButtonFaces
      active={busy ? "busy" : "idle"}
      faces={{
        idle: children,
        busy: (
          <>
            <Spinner />
            {busyText}
          </>
        ),
      }}
    />
  );
}
