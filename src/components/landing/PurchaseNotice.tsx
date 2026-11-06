import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";

const BUYERS: [string, string, "a" | "o"][] = [
  ["Лилия Романова", "маникюр", "a"],
  ["Анна", "нутрициолог", "a"],
  ["Марина", "психолог", "a"],
  ["Дмитрий", "фитнес-тренер", "o"],
  ["Екатерина", "бровист", "a"],
  ["Ольга", "косметолог", "a"],
  ["Игорь", "риелтор", "o"],
  ["Светлана", "таролог", "a"],
];

export function PurchaseNotice() {
  const [index, setIndex] = useState(-1);
  const [visible, setVisible] = useState(false);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    if (closed) return;
    let i = 0;
    let hideTimer: ReturnType<typeof setTimeout>;
    const show = () => {
      setIndex(i % BUYERS.length);
      setVisible(true);
      i += 1;
      hideTimer = setTimeout(() => setVisible(false), 5000);
    };
    const first = setTimeout(show, 8000);
    const loop = setInterval(show, 25000);
    return () => { clearTimeout(first); clearTimeout(hideTimer); clearInterval(loop); };
  }, [closed]);

  if (closed || index < 0) return null;
  const [name, job, g] = BUYERS[index]!;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed inset-x-3 top-3 z-50 mx-auto max-w-md transition-all duration-500 ${
        visible ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-4 opacity-0"
      }`}
    >
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-card/90 px-4 py-3 text-card-foreground shadow-card backdrop-blur-md">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted">
          <Check className="size-4 text-peach" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 text-sm leading-snug">
          <p className="truncate font-semibold">{name} | {job}</p>
          <p className="text-muted-foreground">только что оплатил{g === "a" ? "а" : ""} Магию</p>
        </div>
        <button type="button" aria-label="Скрыть" onClick={() => setClosed(true)} className="text-muted-foreground hover:text-foreground">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
