import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import {
  LEGAL_REVISION,
  LEGAL_REVISION_EN,
  type LegalDoc,
} from "@/lib/legal-content";
import { detectLang, type Lang } from "@/lib/i18n";
import { Wordmark } from "@/components/Wordmark";

/** Общая вёрстка для оферты и политики: один столбец текста, крупный шрифт. */
export function LegalPage({ docRu, docEn }: { docRu: LegalDoc; docEn: LegalDoc }) {
  const [lang, setLang] = useState<Lang>("ru");
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem("reels-lang");
    } catch {
      /* ignore */
    }
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    setLang(detectLang(saved, navigator.languages ?? [navigator.language], tz));
  }, []);

  const doc = lang === "en" ? docEn : docRu;
  const revision = lang === "en" ? LEGAL_REVISION_EN : LEGAL_REVISION;
  const backLabel = lang === "en" ? "Back to home" : "Вернуться на главную";
  const revisionLabel = lang === "en" ? `Last updated ${revision}` : `Редакция от ${revision}`;

  const backLink = (
    <Link
      to="/"
      className="inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {backLabel}
    </Link>
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border px-5 py-5">
        <div className="mx-auto flex max-w-[760px] items-center justify-between gap-4">
          <Link to="/">
            <Wordmark className="text-lg" />
          </Link>
          {backLink}
        </div>
      </header>

      <main className="mx-auto max-w-[760px] px-5 pb-20 pt-10">
        <h1 className="text-[32px] leading-tight">{doc.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{revisionLabel}</p>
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

        <p className="mt-12">{backLink}</p>
      </main>
    </div>
  );
}
