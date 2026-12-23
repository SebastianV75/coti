import { FileTextIcon } from "lucide-react";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import StatusBadge from "@/components/StatusBadge";
import { money2 } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CLIENT_GREETING, CLIENT_LINK, DEPOSIT, FOLIO, TOTAL } from "./sample";

/**
 * The WhatsApp message a quote is sent with (same text as `quoteMessage` in lib/client/send.ts), with
 * sample data. It is an image: the link cannot be tapped. `accepted` adds the client's answer below.
 */
export default function SampleMessage({ accepted = false, className }: { accepted?: boolean; className?: string }) {
  return (
    <div aria-hidden className={cn("flex select-none flex-col rounded-2xl rounded-br-sm bg-card p-1.5 shadow-xl", className)}>
      <div className="flex flex-col gap-2 rounded-xl rounded-br-sm bg-success-soft px-3 py-2.5">
        <p className="type-micro flex items-center gap-1.5 font-semibold text-success">
          <WhatsAppIcon className="size-4" />
          Para {CLIENT_GREETING}
        </p>
        <p className="type-caption text-foreground">
          Buen día, {CLIENT_GREETING}. Le comparto la cotización de su azotea{" "}
          <span className="whitespace-nowrap">{FOLIO}</span>:{" "}
          <span className="font-medium whitespace-nowrap text-primary-text underline underline-offset-2">coti{CLIENT_LINK}</span>
        </p>
        <p className="type-micro tnum text-muted-foreground">
          Total {money2(TOTAL)} · Anticipo {money2(DEPOSIT)}
        </p>
      </div>
      <div className="flex items-center justify-between gap-2 px-2 pb-1 pt-2">
        {accepted ? (
          <>
            <span className="type-micro text-muted-foreground">Tu cliente contestó</span>
            <StatusBadge status="accepted" />
          </>
        ) : (
          <span className="type-micro flex items-center gap-1.5 text-muted-foreground">
            <FileTextIcon className="size-4" />
            Con PDF para descargar
          </span>
        )}
      </div>
    </div>
  );
}
