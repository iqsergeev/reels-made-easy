import { useEffect, useRef, useState } from "react";
import type { ChatAccount } from "@/lib/chat-account";
import { useLang } from "@/lib/i18n";
import { prepareVideoMemory } from "@/lib/production-video-memory.functions";
import { selectedProductionAccount } from "@/lib/production-author-copy";
import type { VideoMemoryFormat } from "@/lib/production-video-memory";
import { CONFIRMED_AUTHOR_SOURCE, ProductionAuthorPicker } from "./ProductionAuthorPicker";

export function ProductionVideoMemory({
  accounts,
  format,
  value,
  onChange,
  onDraft,
  brief = "",
  edited = "",
  count = 1,
  disabled = false,
  showPicker = true,
}: {
  accounts: readonly ChatAccount[];
  format: VideoMemoryFormat;
  value?: string;
  onChange?: (source: string) => void;
  onDraft: (source: string, text: string, headlines: string[]) => void;
  count?: number;
  brief?: string;
  /** Текст поля на момент нажатия: не затираем правки, сделанные во время запроса. */
  edited?: string;
  disabled?: boolean;
  showPicker?: boolean;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const [picked, setPicked] = useState("");
  const choice = value ?? picked;
  const scope = choice === CONFIRMED_AUTHOR_SOURCE ? choice : selectedProductionAccount(accounts, choice)?.id ?? "";
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState("");
  const ticket = useRef(0);
  const eligible = Boolean(scope) && !disabled && brief.trim().length <= 2000;
  const current = useRef({ scope, eligible, brief, edited, count, onDraft });
  current.current = { scope, eligible, brief, edited, count, onDraft };

  useEffect(() => {
    setPending(false);
    setNote("");
    return () => { ticket.current += 1; };
  }, [scope, format, lang]);

  // Отключённый аккаунт не восстанавливает прежний выбор сам при повторном подключении.
  useEffect(() => {
    if (choice && !scope) (onChange ?? setPicked)("");
  }, [choice, scope, onChange]);

  const prepare = async () => {
    if (!eligible || pending) return;
    const run = ++ticket.current;
    const profile = scope === CONFIRMED_AUTHOR_SOURCE;
    const request = { ...current.current };
    setPending(true);
    setNote("");
    try {
      const result = await prepareVideoMemory({
        data: {
          source: profile ? { kind: "author" } : { kind: "instagram", accountId: request.scope },
          format,
          count: request.count,
          brief: request.brief,
          lang,
        },
      });
      if (run !== ticket.current || current.current.scope !== request.scope || !current.current.eligible) return;
      if (current.current.edited !== request.edited || current.current.brief !== request.brief || current.current.count !== request.count) {
        setNote(en ? "Your edits were kept. Ask for a new draft when ready." : "Твои правки сохранены. Если нужно, запроси черновик ещё раз.");
      } else if (result.ok) {
        current.current.onDraft(request.scope, result.text, result.headlines);
      } else {
        setNote(profile
          ? (en ? "Confirm your author profile in the knowledge base about you first." : "Сначала подтверди профиль автора в «Базе знаний о тебе».")
          : (en ? "This Instagram account has no confirmed analysis." : "Для этого Instagram-аккаунта ещё нет готового разбора."));
      }
    } catch {
      if (run === ticket.current && current.current.scope === request.scope)
        setNote(en ? "Couldn't prepare a draft. Try again." : "Не удалось подготовить текст. Попробуй ещё раз.");
    } finally {
      if (run === ticket.current) setPending(false);
    }
  };

  return (
    <details className="min-w-0 w-full rounded-xl border border-border px-2.5 py-2 text-sm" data-testid="production-video-memory">
      <summary className="cursor-pointer font-semibold">
        {en ? "Draft from the knowledge base about you" : "Черновик из базы знаний о тебе"}
      </summary>
      <div className="mt-2 flex min-w-0 flex-col gap-2">
        {showPicker && <ProductionAuthorPicker
          accounts={accounts}
          includeOwnAuthor
          value={choice}
          onChange={(source) => {
            ticket.current += 1;
            setPending(false);
            setNote("");
            (onChange ?? setPicked)(source);
          }}
          disabled={disabled}
        />}
        <button
          type="button"
          className="min-h-9 w-fit rounded-lg border border-border px-2.5 py-1 font-semibold hover:bg-muted disabled:opacity-50"
          disabled={!eligible || pending}
          onClick={() => void prepare()}
          data-testid="production-video-memory-prepare"
        >
          {pending ? (en ? "Preparing…" : "Готовлю…") : format === "video"
            ? (en ? "Prepare editable text" : "Подготовить текст")
            : (en ? "Insert headline" : "Вставить заголовок")}
        </button>
        {note && <p className="text-muted-foreground" role="status">{note}</p>}
      </div>
    </details>
  );
}
