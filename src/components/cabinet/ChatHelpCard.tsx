import { PlatformIcon } from "./AccountHandle";
import { useT } from "@/lib/cabinet-i18n";
import type { HelpAnswer, HelpCardItem } from "@/lib/cabinet-help";

export function ChatHelpCard({
  answer,
  onOpenCalendar,
}: {
  answer: HelpAnswer;
  onOpenCalendar?: (day: string | null) => void;
}) {
  const t = useT();
  if (answer.kind !== "cards") return null;
  const empty = answer.items.length === 0;
  const label = empty ? t.chatFlow.openCalendar : t.chatFlow.openInCalendar;
  return (
    <div data-testid="help-data-card" className="mt-2 max-w-[min(100%,22rem)] overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-sm">
      <ul className="divide-y divide-border">
        {answer.items.map((item) => (
          <HelpItemRow key={item.id} item={item} />
        ))}
      </ul>
      {answer.more > 0 && (
        <p className="px-3 py-1.5 text-[12px] text-muted-foreground">{t.chatFlow.andMore.replace("{n}", String(answer.more))}</p>
      )}
      <div className="p-2">
        <button
          type="button"
          data-testid="help-open-calendar"
          onClick={() => onOpenCalendar?.(answer.calendarDay ?? null)}
          className="inline-flex h-9 w-full items-center justify-center rounded-xl border border-border bg-background text-[13px] font-medium hover:bg-muted"
        >
          {label}
        </button>
      </div>
    </div>
  );
}

function HelpItemRow({ item }: { item: HelpCardItem }) {
  const hook = item.hook.trim();
  const title = hook.length > 42 ? `${hook.slice(0, 41).trimEnd()}…` : hook;
  return (
    <li className="flex items-center gap-2 px-3 py-2">
      {item.posterUrl ? (
        <img src={item.posterUrl} alt="" className="size-10 shrink-0 rounded-md object-cover" />
      ) : (
        <span className="size-10 shrink-0 rounded-md bg-muted" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-[11px] tabular-nums text-muted-foreground">{item.time}</p>
        <p className="truncate text-[13px] leading-snug">{title || ""}</p>
        {(item.handle || item.platform) && (
          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
            {item.platform && <PlatformIcon platform={item.platform} className="size-3" />}
            <span className="truncate">{item.handle ? `@${item.handle.replace(/^@/, "")}` : item.platform}</span>
          </p>
        )}
      </div>
    </li>
  );
}
