import { cn } from "@/lib/utils";

/** Логотип. Один на сайт, кабинет, вход и документы — чтобы написание
 *  не разъезжалось по страницам. Размер задаётся классом. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-display font-bold tracking-tight", className)}>
      Хитрые&nbsp;Reels<span className="text-brand">.</span>
    </span>
  );
}
