import { ChevronDown, ExternalLink } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { ZERNIO_KEYS_URL } from "@/lib/zernio-key";

/** Регистрация в Zernio (страница открывается и ведёт на форму «Create an account»). */
export const ZERNIO_SIGNUP_URL = "https://zernio.com/signup";

type GuideCopy = {
  title: string;
  steps: readonly { title: string; text: string }[];
  signup: string;
  keys: string;
  after: string;
};

const GUIDE: Record<"ru" | "en", GuideCopy> = {
  ru: {
    title: "Как получить ключ: 4 шага",
    steps: [
      {
        title: "Что такое ключ",
        text: "Ключ даёт xReels доступ к автопостингу, чтобы публиковать ролики по расписанию в твои соцсети. Ключ хранится только у тебя в аккаунте xReels.",
      },
      {
        title: "Регистрация в сервисе автопостинга",
        text: "Зарегистрируйся в сервисе автопостинга: можно через Google, GitHub или по почте. Первые 2 аккаунта там бесплатно.",
      },
      {
        title: "Создай ключ API",
        text: "Открой в кабинете сервиса автопостинга раздел «API keys» и нажми «Create API key». Скопируй ключ - он начинается с sk_ и показывается только один раз.",
      },
      {
        title: "Вставь ключ сюда",
        text: "Вернись сюда, вставь ключ в поле ниже и нажми «Сохранить».",
      },
    ],
    signup: "Зарегистрироваться для автопостинга",
    keys: "Открыть «API keys» для автопостинга",
    after: "После сохранения подключи свои соцсети кнопкой «Подключить аккаунт» ниже.",
  },
  en: {
    title: "How to get the key: 4 steps",
    steps: [
      {
        title: "What the key is",
        text: "The key gives xReels access to autoposting to publish reels to your social networks on schedule. The key is stored only in your xReels account.",
      },
      {
        title: "Sign up for autoposting",
        text: "Sign up for the autoposting service with Google, GitHub or email. The first 2 accounts there are free.",
      },
      {
        title: "Create an API key",
        text: "Open «API keys» in your autoposting service account and click «Create API key». Copy the key - it starts with sk_ and is shown only once.",
      },
      {
        title: "Paste the key here",
        text: "Come back here, paste the key into the field below and press «Save».",
      },
    ],
    signup: "Sign up for autoposting",
    keys: "Open «API keys» for autoposting",
    after: "After saving, connect your social networks with the «Connect account» button below.",
  },
};

const linkCls =
  "mt-2 inline-flex min-h-9 max-w-full items-center gap-1 break-words rounded-lg border border-border bg-background px-3 py-1.5 text-[13px] font-semibold text-foreground hover:bg-muted dark:bg-card";

/**
 * Пошаговая инструкция «Как получить ключ Zernio» вместо простой ссылки «Где взять ключ».
 * open - раскрыта ли инструкция сразу (без ключа - да, при замене ключа - свёрнута).
 */
/** Подсказка после шага 4: ставится под полем и кнопкой «Сохранить». */
export function ZernioKeyGuideAfter() {
  const { lang } = useLang();
  const g = lang === "en" ? GUIDE.en : GUIDE.ru;
  return (
    <p
      className="mt-3 min-w-0 break-words rounded-lg bg-muted px-3 py-2 text-[13px] leading-snug text-foreground dark:bg-card"
      data-testid="zernio-key-guide-after"
    >
      {g.after}
    </p>
  );
}

export function ZernioKeyGuide({ open = true }: { open?: boolean }) {
  const { lang } = useLang();
  const g = lang === "en" ? GUIDE.en : GUIDE.ru;
  return (
    <details
      open={open}
      className="group mt-3 min-w-0 rounded-xl border border-border bg-background/60 dark:bg-background/30"
      data-testid="zernio-key-guide"
    >
      <summary
        className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-[14px] font-semibold [&::-webkit-details-marker]:hidden"
        data-testid="zernio-key-guide-toggle"
      >
        <span className="min-w-0 break-words">{g.title}</span>
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="min-w-0 px-3 pb-3">
        <ol className="min-w-0 space-y-3">
          {g.steps.map((s, i) => (
            <li
              key={s.title}
              className="flex min-w-0 gap-2.5"
              data-testid={"zernio-key-guide-step-" + (i + 1)}
            >
              <span
                aria-hidden="true"
                className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary text-[12px] font-bold text-primary-foreground"
              >
                {i + 1}
              </span>
              <div className="min-w-0 flex-1 text-[13px] leading-snug">
                <p className="break-words text-[14px] font-semibold text-foreground">{s.title}</p>
                <p className="mt-0.5 break-words text-muted-foreground">{s.text}</p>
                {i === 1 && (
                  <a
                    href={ZERNIO_SIGNUP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkCls}
                    data-testid="zernio-key-guide-signup"
                  >
                    {g.signup}
                    <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                  </a>
                )}
                {i === 2 && (
                  <a
                    href={ZERNIO_KEYS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkCls}
                    data-testid="zernio-key-where"
                  >
                    {g.keys}
                    <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                  </a>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </details>
  );
}
