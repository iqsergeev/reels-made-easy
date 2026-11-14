import { cn } from "@/lib/utils";
import { CONTENT } from "@/lib/landing-content";
import { useLang } from "@/lib/i18n";

/** Логотип. Один на сайт, кабинет, вход и документы — чтобы написание
 *  не разъезжалось по страницам. Размер задаётся классом. Название берётся
 *  из словаря языка: на английской версии — английское. Кабинет берёт язык
 *  из того же LangProvider; вход и документы остаются русскими. */
export function Wordmark({ className }: { className?: string }) {
  const { lang } = useLang();
  const brand = CONTENT[lang].brand.replace(" ", "\u00a0");
  return (
    <span className={cn("font-display font-bold tracking-tight", className)}>
      {brand}
      <span className="text-brand">.</span>
    </span>
  );
}
