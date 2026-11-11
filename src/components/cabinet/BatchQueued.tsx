import { Clock3, FileVideo } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Lead } from "./ChoiceChip";

export function BatchQueued({ onNewBatch }: { onNewBatch: () => void }) {
  return (
    <section className="max-w-[760px]">
      <div className="flex size-12 items-center justify-center rounded-lg bg-accent text-brand">
        <Clock3 className="size-6" aria-hidden="true" />
      </div>
      <h1 className="mt-5 text-[32px] leading-tight">Партия в очереди</h1>
      <Lead>
        Видео сохранены в твоём кабинете. Когда обработчик подключится, он возьмёт эту партию из
        очереди, отсортирует подложки и соберёт готовые Reels.
      </Lead>
      <div className="mt-6 flex items-start gap-3 rounded-lg border border-border bg-card p-5 text-sm text-muted-foreground">
        <FileVideo className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden="true" />
        <p>Исходники не пропадут при обновлении страницы: они сохранены в защищённом хранилище.</p>
      </div>
      <Button variant="outline" size="lg" className="mt-6" onClick={onNewBatch}>
        Загрузить ещё видео
      </Button>
    </section>
  );
}
