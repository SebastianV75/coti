import CopyButton from "@/components/CopyButton";

/** Text ready to copy, with its blanks in [brackets]. */
export default function CopyText({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-muted px-4 pb-4 pt-3 inset-shadow-well">
      <div className="flex items-center justify-between gap-3">
        <h3 className="type-heading text-foreground">{title}</h3>
        <CopyButton
          text={text}
          label={`Copiar: ${title}`}
          done="Texto copiado"
          hint="Mantén presionado el texto para seleccionarlo y copiarlo."
        />
      </div>
      <p className="whitespace-pre-line text-foreground wrap-anywhere">{text}</p>
    </div>
  );
}
