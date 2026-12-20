export type Topic = { id: string; title: string; content: React.ReactNode };

/** Estilo del texto de cada tema: listas, negritas y definiciones. */
export const PROSE =
  "type-body flex flex-col gap-3 text-muted-foreground [&_b]:font-semibold [&_b]:text-foreground [&_dd]:mb-4 [&_dt]:font-semibold [&_dt]:text-foreground [&_li]:pl-1 [&_ol]:flex [&_ol]:list-decimal [&_ol]:flex-col [&_ol]:gap-2 [&_ol]:pl-5 [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-2 [&_ul]:pl-5";

/** Texto largo por temas, con su índice: Ayuda, aviso de privacidad y términos. */
export default function Topics({ topics, children }: { topics: Topic[]; children?: React.ReactNode }) {
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-14">
      <nav aria-label="Temas" className="lg:sticky lg:top-24">
        <ul className="flex flex-col border-y-[1.5px] border-dashed border-cut py-2">
          {topics.map((t) => (
            <li key={t.id}>
              <a
                href={`#${t.id}`}
                className="type-body-sm flex min-h-11 items-center text-muted-foreground hover:text-foreground lg:min-h-9"
              >
                {t.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="flex min-w-0 max-w-[640px] flex-col gap-10">
        {topics.map((t) => (
          <section key={t.id} id={t.id} aria-labelledby={`${t.id}-titulo`} className="flex scroll-mt-32 flex-col gap-3">
            <h2 id={`${t.id}-titulo`} className="type-title text-foreground">
              {t.title}
            </h2>
            <div className={PROSE}>
              {t.content}
            </div>
          </section>
        ))}
        {children}
      </div>
    </div>
  );
}
