import { Link } from "@tanstack/react-router";
import { LEGAL_REVISION, type LegalDoc } from "@/lib/legal-content";
import { Wordmark } from "@/components/Wordmark";

/** Общая вёрстка для оферты и политики: один столбец текста, крупный шрифт. */
export function LegalPage({ doc }: { doc: LegalDoc }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border px-5 py-5">
        <Link to="/">
          <Wordmark className="text-lg" />
        </Link>
      </header>

      <main className="mx-auto max-w-[760px] px-5 pb-20 pt-10">
        <h1 className="text-[32px] leading-tight">{doc.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Редакция от {LEGAL_REVISION}</p>
        <p className="mt-6 leading-relaxed">{doc.intro}</p>

        {doc.sections.map((section) => (
          <section key={section.title} className="mt-9">
            <h2 className="text-[19px]">{section.title}</h2>
            {section.paragraphs.map((text, i) => (
              <p key={i} className="mt-3 leading-relaxed">
                {text}
              </p>
            ))}
          </section>
        ))}

        <p className="mt-12 text-sm">
          <Link to="/" className="inline-flex min-h-10 items-center underline underline-offset-2">
            Вернуться на главную
          </Link>
        </p>
      </main>
    </div>
  );
}
