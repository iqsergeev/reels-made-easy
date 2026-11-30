import { Input } from "@/components/ui/input";
import { ChoiceChip } from "./ChoiceChip";
import { CODE_WORD_MAX, CODE_WORD_REWARD_MAX, normalizeCodeWord } from "@/lib/hook-text";
import { CODE_WORD_MODES, type CodeWordMode } from "@/lib/code-words";
import { useT } from "@/lib/cabinet-i18n";

/**
 * Кодовое слово при создании партии: одно на все, своё у каждого или без слова.
 * Рядом — «Что получит подписчик» (оффер в подписи). В режиме «своё на каждый»
 * поля для слов и оффера рисует список роликов через CodeWordInput / CodeWordRewardInput.
 * В режиме «без слова» оба поля скрыты.
 */
export function CodeWordPicker({
  mode,
  word,
  onMode,
  onWord,
  onWordBlur,
  reward = "",
  onReward,
  onRewardBlur,
  rewardPersistable = true,
  disabled = false,
}: {
  mode: CodeWordMode;
  word: string;
  onMode: (mode: CodeWordMode) => void;
  onWord: (word: string) => void;
  onWordBlur?: () => void;
  reward?: string;
  onReward?: (reward: string) => void;
  onRewardBlur?: () => void;
  /** false — колонки code_word_reward ещё нет (до миграции 0018). */
  rewardPersistable?: boolean;
  disabled?: boolean;
}) {
  const t = useT();
  const label = (m: CodeWordMode) =>
    m === "single" ? t.codeWords.single : m === "per_reel" ? t.codeWords.perReel : t.codeWords.none;
  const showReward = mode !== "none" && onReward;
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
      {mode !== "none" && (
        <p className="mt-2 text-xs text-muted-foreground" data-testid="code-word-bot-hint">
          {t.keywordBots.workshopHint}
        </p>
      )}
      {showReward && (
        <label className="mt-3 block">
          <span className="text-sm font-semibold">{t.codeWords.rewardLabel}</span>
          <Input
            aria-label={t.codeWords.rewardLabel}
            value={reward}
            maxLength={CODE_WORD_REWARD_MAX}
            placeholder={t.codeWords.rewardPlaceholder}
            disabled={disabled || !rewardPersistable}
            onChange={(e) => onReward(e.target.value.slice(0, CODE_WORD_REWARD_MAX))}
            onBlur={onRewardBlur}
            className="mt-2 h-12"
          />
          <span className="mt-1 block text-xs text-muted-foreground">
            {rewardPersistable ? t.codeWords.rewardHelp : t.codeWords.rewardNotReady}
          </span>
        </label>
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

/** Оффер «что получит подписчик» для одного ролика. Пусто — берём значение «на все». */
export function CodeWordRewardInput({
  index,
  value,
  fallback,
  onChange,
  onBlur,
  disabled = false,
  persistable = true,
  className = "",
}: {
  index: number;
  value: string;
  fallback: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  persistable?: boolean;
  className?: string;
}) {
  const t = useT();
  return (
    <Input
      aria-label={t.codeWords.rewardForReel(index + 1)}
      value={value}
      maxLength={CODE_WORD_REWARD_MAX}
      placeholder={fallback.trim() || t.codeWords.rewardPlaceholder}
      disabled={disabled || !persistable}
      onChange={(e) => onChange(e.target.value.slice(0, CODE_WORD_REWARD_MAX))}
      onBlur={onBlur}
      className={`h-10 ${className}`}
    />
  );
}
