import type { ChatAccount } from "@/lib/chat-account";
import { Input } from "@/components/ui/input";
import { useLang } from "@/lib/i18n";
import type { ProductionTextNote } from "@/lib/production-text-brief";
import { CONFIRMED_AUTHOR_SOURCE, ProductionAuthorPicker } from "./ProductionAuthorPicker";

export function ProductionTextSource({
  accounts, source, onSource, note, onNote, disabled, showManualScenario = false, hideTopicFields = false,
}: {
  accounts: readonly ChatAccount[];
  source: string;
  onSource: (source: string) => void;
  note: ProductionTextNote;
  onNote: (note: ProductionTextNote) => void;
  disabled: boolean;
  showManualScenario?: boolean;
  hideTopicFields?: boolean;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const fields = (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid min-w-0 gap-1">
        {en ? "Topic or product" : "Тема или продукт"}
        <Input value={note.topic} maxLength={200} disabled={disabled}
          autoComplete="off" onChange={(event) => onNote({ ...note, topic: event.target.value })} />
      </label>
      <label className="grid min-w-0 gap-1">
        {en ? "Who it's for" : "Для кого"}
        <Input value={note.audience} maxLength={200} disabled={disabled}
          autoComplete="off" onChange={(event) => onNote({ ...note, audience: event.target.value })} />
      </label>
    </div>
  );
  return (
    <div className="min-w-0 space-y-2" data-testid="production-text-source">
      <ProductionAuthorPicker accounts={accounts} includeOwnAuthor value={source} onChange={onSource}
        noneLabel={en ? "No Instagram account" : "Без Instagram-аккаунта"} disabled={disabled} />
      {!hideTopicFields && (showManualScenario && !source ? (
        <div className="space-y-2 text-[13px]" data-testid="workshop-manual-scenario-brief">
          <p className="text-muted-foreground">{en
              ? "The text uses only your topic and audience, not saved knowledge base about you."
              : "Для текста возьмём только твою тему и аудиторию, без сохранённой базы знаний о тебе."}
          </p>
          {fields}
        </div>
      ) : source && source !== CONFIRMED_AUTHOR_SOURCE ? (
        <details className="min-w-0 text-[13px]">
          <summary className="cursor-pointer font-medium">{en ? "Specify the topic and audience" : "Указать тему и для кого"}</summary>
          <div className="mt-2">{fields}</div>
        </details>
      ) : null)}
    </div>
  );
}
