import { Spinner } from "@/components/ui/spinner";

export default function SaveLabel({ busy }: { busy: boolean }) {
  return busy ? (
    <>
      <Spinner data-icon="inline-start" />
      Guardando…
    </>
  ) : (
    "Guardar"
  );
}
