import { accountHandle, type ChatAccount } from "@/lib/chat-account";
import { useLang } from "@/lib/i18n";

export const CONFIRMED_AUTHOR_SOURCE = ":author";

/** У редакторов нет переноса выбранного аккаунта из другого чата. Память подключают явно. */
export function ProductionAuthorPicker({
  accounts,
  value,
  onChange,
  disabled,
  includeOwnAuthor = false,
  noneLabel,
}: {
  accounts: readonly ChatAccount[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  includeOwnAuthor?: boolean;
  noneLabel?: string;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const instagram = accounts.filter((account) => account.platform === "instagram");
  if (!includeOwnAuthor && !instagram.length) return null;
  const valid = (includeOwnAuthor && value === CONFIRMED_AUTHOR_SOURCE) || instagram.some((account) => account.id === value);
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[13px]">
      {includeOwnAuthor ? (en ? "Knowledge base source" : "Источник базы знаний о тебе") : (en ? "Use account knowledge base" : "База знаний аккаунта")}
      <select
        className="min-w-0 rounded-lg border border-border bg-background px-2 py-1.5"
        data-testid="production-author-account"
        value={valid ? value : ""}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      >
        <option value="">{noneLabel ?? (en ? "Do not use" : "Не использовать")}</option>
        {includeOwnAuthor && <option value={CONFIRMED_AUTHOR_SOURCE}>{en ? "My confirmed author profile" : "Мой подтверждённый профиль автора"}</option>}
        {instagram.map((account) => (
          <option key={account.id} value={account.id}>
            {accountHandle(account)}
          </option>
        ))}
      </select>
    </label>
  );
}
