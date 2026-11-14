import { Link } from "@tanstack/react-router";
import { useT } from "@/lib/cabinet-i18n";

/** Подвал кабинета: ссылки на оферту и политику. Тексты — в src/lib/legal-content.ts. */
export function CabinetFooter() {
  const t = useT();
  return (
    <footer className="mt-14 flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-5 text-[13px] text-muted-foreground">
      <Link to="/oferta" className="underline underline-offset-2 hover:text-foreground">
        {t.footer.offer}
      </Link>
      <Link to="/privacy" className="underline underline-offset-2 hover:text-foreground">
        {t.footer.privacy}
      </Link>
    </footer>
  );
}
