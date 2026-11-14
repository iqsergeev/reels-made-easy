import { Input } from "@/components/ui/input";
import { ChoiceChip } from "./ChoiceChip";
import { CODE_WORD_MAX, normalizeCodeWord } from "@/lib/hook-text";
import { CODE_WORD_MODES, type CodeWordMode } from "@/lib/code-words";
import { useT } from "@/lib/cabinet-i18n";

/**
 * Кодовое слово при создании партии: одно на все, своё у каждого или без слова.
 * В режиме «своё на каждый» поля для слов рисует сам список роликов
 * (карточки хуков или строки загрузки) через CodeWordInput.
 * В режиме «без слова» поле ввода скрыто, призыва в подписи не будет.
 */
export function CodeWordPicker({
  mode,
  word,
  onMode,
  onWord,
  onWordBlur,
  disabled = false,
}: {
  mode: CodeWordMode;
  word: string;
  onMode: (mode: CodeWordMode) => void;
  onWord: (word: string) => void;
  onWordBlur?: () => void;
  disabled?: boolean;
}) {
  const t = useT();
  const label = (m: CodeWordMode) =>
    m === "single" ? t.codeWords.single : m === "per_reel" ? t.codeWords.perReel : t.codeWords.none;
  return (
    <section aria-label={t.codeWords.title} className="max-w-[560px]">
      <div className="text-sm font-semibold">{t.codeWords.title}</div>
      <div role="group" aria-label={t.codeWords.title} className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {CODE_WORD_MODES.map((m) => (
          <ChoiceChip
            key={m}
            active={mode === m}
            disabled={disabled}
            onClick={() => onMode(m)}
            className="h-11 py-0 text-center text-sm"
          >
            {label(m)}
          </ChoiceChip>
        ))}
      </div>
      {mode === "single" && (
        <Input
          aria-label={t.codeWords.title}
          value={word}
          maxLength={CODE_WORD_MAX}
          placeholder={t.codeWords.placeholder}
          disabled={disabled}
          onChange={(e) => onWord(e.target.value)}
          onBlur={onWordBlur}
          className="mt-2 h-12 uppercase"
        />
      )}
    </section>
  );
}

/** Поле слова для одного ролика (режим «своё на каждый»). Пусто — берём слово «на все». */
export function CodeWordInput({
  index,
  value,
  fallback,
  onChange,
  onBlur,
  disabled = false,
  className = "",
}: {
  index: number;
  value: string;
  fallback: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const t = useT();
  return (
    <Input
      aria-label={t.codeWords.forReel(index + 1)}
      value={value}
      maxLength={CODE_WORD_MAX}
      placeholder={t.codeWords.sameAsAll(normalizeCodeWord(fallback))}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      className={`h-10 uppercase ${className}`}
    />
  );
}
