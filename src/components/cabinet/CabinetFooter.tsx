import { Link } from "@tanstack/react-router";
import { useT } from "@/lib/cabinet-i18n";

/**
 * Подвал кабинета: ссылки на оферту и политику. Тексты — в src/lib/legal-content.ts.
 * Открываются в новой вкладке, как в «Настройках»: со страницы документа ссылка
 * «назад» ведёт на лендинг, и человек терял кабинет.
 */
export function CabinetFooter() {
  const t = useT();
  return (
    <footer className="mt-14 flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-5 text-[13px] text-muted-foreground">
      <Link
        to="/oferta"
        target="_blank"
        className="underline underline-offset-2 hover:text-foreground"
      >
        {t.footer.offer}
      </Link>
      <Link
        to="/privacy"
        target="_blank"
        className="underline underline-offset-2 hover:text-foreground"
      >
        {t.footer.privacy}
      </Link>
    </footer>
  );
}
