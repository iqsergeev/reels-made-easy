import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { LEGAL_REVISION, LEGAL_REVISION_EN, type LegalDoc } from "@/lib/legal-content";
import { useLang } from "@/lib/i18n";
import { Site } from "@/components/landing/site/Site";
import "@/components/landing/site/reading.css";

/** Общая вёрстка для оферты и политики: один столбец текста, крупный шрифт. */
export function LegalPage({ docRu, docEn }: { docRu: LegalDoc; docEn: LegalDoc }) {
  const { lang } = useLang();
  const doc = lang === "en" ? docEn : docRu;
  const revision = lang === "en" ? LEGAL_REVISION_EN : LEGAL_REVISION;
  const backLabel = lang === "en" ? "Back to home" : "Вернуться на главную";
  const revisionLabel = lang === "en" ? `Last updated ${revision}` : `Редакция от ${revision}`;

  const backLink = (
    <Link to="/" className="reading-back">
      <ArrowLeft className="size-4" aria-hidden />
      {backLabel}
    </Link>
  );

  return (
    <Site>
      <main className="wrap reading reading-legal">
        <div className="reading-crumbs">{backLink}</div>
        <article className="reading-body">
          <h1 className="reading-title">{doc.title}</h1>
          <p className="reading-date">{revisionLabel}</p>
          <p className="reading-lead">{doc.intro}</p>

          {doc.sections.map((section) => (
            <section key={section.title} className="reading-section">
              <h2>{section.title}</h2>
              {section.paragraphs.map((text, i) => (
                <p key={i} className="mt-3 leading-relaxed">
                  {text}
                </p>
              ))}
            </section>
          ))}

          <p className="mt-12">{backLink}</p>
        </article>
      </main>
    </Site>
  );
}
