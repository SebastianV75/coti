import { cn } from "@/lib/utils";

/**
 * Width and side margins of every page: 1120 px at most, 16 px on the sides on phones
 * and 24 px from `sm`. Vertical space and layout are set by each screen.
 */
export default function Container({
  as: Label = "div",
  className,
  ...props
}: React.ComponentProps<"div"> & { as?: "div" | "main" }) {
  return <Label className={cn("mx-auto max-w-page px-4 sm:px-6", className)} {...props} />;
}
