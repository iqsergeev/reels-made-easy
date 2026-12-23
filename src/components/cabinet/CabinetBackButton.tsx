import { ArrowLeft } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { cabinetBackAction } from "@/lib/cabinet-back";
import { cn } from "@/lib/utils";

/** «Назад» в шапке раздела: на предыдущий экран кабинета, а без истории (прямая ссылка) - в чат OKI. */
export function CabinetBackButton({ onChat, className }: { onChat: () => void; className?: string }) {
  const { lang } = useLang();
  const onClick = () => {
    if (typeof window !== "undefined" && cabinetBackAction(window.history.state) === "history") {
      window.history.back();
      return;
    }
    onChat();
  };
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="cabinet-back"
      className={cn(
        "inline-flex h-9 max-w-full items-center gap-1.5 rounded-full border border-border bg-transparent px-3 text-[14px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
      <span>{lang === "en" ? "Back" : "Назад"}</span>
    </button>
  );
}
