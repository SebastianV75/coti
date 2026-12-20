import { cn } from "@/lib/utils";

/**
 * Width and side margins of every page: 1120 px at most, 16 px on the sides on phones,
 * 24 px from `sm` and 32 px from `xl`, where the page sits next to the sidebar. Vertical space
 * and layout are set by each screen.
 */
export default function Container({
  as: Label = "div",
  className,
  ...props
}: React.ComponentProps<"div"> & { as?: "div" | "main" }) {
  return <Label className={cn("mx-auto max-w-page px-4 sm:px-6 xl:px-8", className)} {...props} />;
}
