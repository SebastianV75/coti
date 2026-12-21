import AppLink from "@/components/AppLink";
import { GUIDES, type Guide } from "@/lib/guides";

/** The public guides with their summary: the /guias index, the landing page and the end of each guide. */
export default function GuideList({ as: Heading = "h3", except }: { as?: "h2" | "h3"; except?: Guide }) {
  return (
    <ul className="flex max-w-[720px] flex-col border-t">
      {Object.values(GUIDES)
        .filter((g) => g.path !== except?.path)
        .map((g) => (
          <li key={g.path} className="flex flex-col gap-1 border-b py-5">
            <Heading className="type-title text-foreground">
              <AppLink href={g.path} className="underline decoration-cut underline-offset-4 hover:decoration-foreground">
                {g.heading}
              </AppLink>
            </Heading>
            <p className="type-body text-muted-foreground">{g.summary}</p>
          </li>
        ))}
    </ul>
  );
}
