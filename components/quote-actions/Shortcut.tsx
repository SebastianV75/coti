import ExternalLink from "@/components/ExternalLink";
import { Button } from "@/components/ui/button";

/**
 * Reference action: icon on top and short text below, so three fit in one phone row.
 * `disabled`: WhatsApp without a phone. `name` lengthens the text for the screen reader.
 */
export default function Shortcut({
  href,
  disabled = false,
  label,
  name,
  icon,
}: {
  href: string | undefined;
  disabled?: boolean;
  label: string;
  name?: string;
  icon: React.ReactNode;
}) {
  const className = "h-auto min-h-16 w-full min-w-0 flex-col gap-1 px-2 py-2.5 whitespace-normal text-center leading-tight";
  if (disabled) {
    return (
      <Button variant="outline" size="sm" className={className} disabled aria-label={name} aria-describedby="wa-no-phone">
        {icon}
        {label}
      </Button>
    );
  }
  return (
    <Button asChild variant="outline" size="sm" className={className}>
      <ExternalLink href={href} icon={icon} aria-label={name}>
        {label}
      </ExternalLink>
    </Button>
  );
}
