import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  CircleCheck,
  ExternalLink,
  Facebook,
  Instagram,
  LoaderCircle,
  KeyRound,
  Plus,
  Send,
  Youtube,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Switch } from "@/components/ui/switch";
import { useIsMobile } from "@/hooks/use-mobile";
import { useZernioPaid } from "./useZernioPaid";
import { useLang } from "@/lib/i18n";
import { ZERNIO_KEYS_URL } from "@/lib/zernio-key";
import { useT } from "@/lib/cabinet-i18n";
import { addonPrice, type AccountAccess } from "@/lib/account-addons";
import {
  useZernioModuleLive,
  zernioAccountKey,
  type ZernioKeyUi,
  type ZernioLiveAccount,
} from "@/lib/zernio-module-live";

/**
 * Модуль Zernio в разделе «Модули» (макет подключения аккаунта, одобрен владельцем 08.12 - внедрён как есть).
 * С 1.346: на карточке в «Модулях» - только кружки подключённых сетей, по клику открывается вкладка Zernio
 * (?section=zernio, ZernioAccountsTab): полные имена аккаунтов, дата подключения, «Отключить», «Подключить дополнительный аккаунт».
 * Раздела «Социальные сети» в настройках больше нет, его функции здесь.
 * Боевой режим (без параметра, для всех пользователей):
 *   - список аккаунтов - настоящие подключённые соцсети кабинета (social_accounts + profiles);
 *   - «Продолжить» - вход в соцсеть в новой вкладке (startInstagramConnect + openConnectTab, возврат ?ig=modules);
 *   - «Ждём подтверждения…» - опрос статусов и обновление при возврате на вкладку; появился новый аккаунт - «Аккаунт подключён»;
 *   - «Отключить» - серверная функция отключения из «Социальных сетей»;
 *   - YouTube - «Скоро», без серверной части.
 * Для разработки остаётся ?mock=zernio-<состояние> (только показ, без запросов):
 *   zernio-off | zernio-connected | zernio-picker | zernio-explain | zernio-waiting | zernio-success.
 */

export type ZernioMockState = "off" | "connected" | "picker" | "explain" | "waiting" | "success";

export type ZernioPlatform = "instagram" | "tiktok" | "facebook" | "youtube";

const PLATFORMS: ZernioPlatform[] = ["instagram", "tiktok", "facebook", "youtube"];

type ZernioAccount = {
  id: string;
  platform: ZernioPlatform;
  username: string;
  primary?: boolean;
  connectedAt?: string;
  autopilot?: boolean;
  addon?: ZernioLiveAccount["addon"];
};

/** Возврат из входа уже показан (один показ на одно возвращение). */
const SHOWN_RETURNS = new WeakSet<object>();

/** Мок подключённых аккаунтов (не данные владельца). */
const MOCK_ACCOUNTS: ZernioAccount[] = [
  {
    id: "ig-my-brand",
    platform: "instagram",
    username: "my.brand",
    connectedAt: "2026-12-05T10:00:00Z",
  },
  {
    id: "tt-my-brand",
    platform: "tiktok",
    username: "my.brand.tt",
    connectedAt: "2026-12-06T10:00:00Z",
  },
];

/** Мок аккаунта, который «подключается» в потоке. */
const MOCK_NEW_ACCOUNT: Record<ZernioPlatform, string> = {
  instagram: "brand.shop",
  tiktok: "new.brand.tt",
  facebook: "New Brand",
  youtube: "New Brand",
};

function TikTokGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M14.5 3h2.05c.2 1.86 1.3 3.5 3.2 4.22V9.4c-1.18.12-2.25-.2-3.2-.86v6.2a6.36 6.36 0 1 1-6.36-6.36c.22 0 .44.01.65.04v2.16a4.2 4.2 0 1 0 3.66 4.16V3Z" />
    </svg>
  );
}

function PlatformGlyph({ platform, className }: { platform: ZernioPlatform; className?: string }) {
  const cls = className ?? "size-4";
  if (platform === "instagram") return <Instagram className={cls} aria-hidden="true" />;
  if (platform === "facebook") return <Facebook className={cls} aria-hidden="true" />;
  if (platform === "youtube") return <Youtube className={cls} aria-hidden="true" />;
  return <TikTokGlyph className={cls} />;
}

const PLATFORM_NAME: Record<ZernioPlatform, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  facebook: "Facebook",
  youtube: "YouTube",
};

const COPY = {
  ru: {
    role: "Автопостинг в соцсети",
    text: "Публикуй ролики в Instagram, TikTok и другие соцсети по расписанию из медиаплана.",
    freeNote: "Первые 2 аккаунта в Zernio бесплатно, дальше - платно на стороне Zernio.",
    notConnected: "Не подключено",
    connected: "Подключено",
    connectAccount: "Подключить аккаунт",
    connectMore: "Подключить дополнительный аккаунт",
    needKey: "Нужен ключ",
    addKey: "Добавить ключ",
    keyTitle: "Ключ Zernio",
    keyLead:
      "Zernio - отдельный сервис, оплачиваешь его ты сам: xReels к оплате не причастен. Создай ключ в личном кабинете Zernio и вставь сюда.",
    keySteps: [
      [
        "Что это",
        "Zernio - официальный коннектор xReels. Он работает через официальный API Instagram, поэтому данные передаются официально и безопасно.",
      ],
      ["Зачем", "Чтобы xReels мог читать статистику твоих рилсов."],
      ["Что нажать", "Кнопку «Сохранить» под полем для ключа."],
      ["Где взять ключ", ""],
      [
        "Сколько стоит",
        "Первые два аккаунта - бесплатно, дальше - платная подписка Zernio. Это подписка Zernio, не xReels.",
      ],
    ] as readonly (readonly [string, string])[],
    keyHow: [
      "Зарегистрируйся или войди в кабинет Zernio.",
      "Открой раздел «API keys» и нажми «Create API key».",
      "Скопируй ключ - Zernio показывает его только один раз.",
      "Вставь ключ в поле ниже.",
      "Нажми «Сохранить».",
    ] as readonly string[],
    keyWhere: "Где взять ключ",
    keyHowTitle: "Где взять ключ",
    keyPlaceholder: "Вставь ключ, он начинается с sk_",
    keySave: "Сохранить",
    keyChecking: "Проверяем…",
    keySaved: (m: string) => `Ключ сохранён: ${m}`,
    keyReplace: "Заменить",
    keyRemove: "Удалить",
    keyRemoveTitle: "Удалить ключ?",
    keyRemoveText:
      "Публикация через Zernio остановится, пока ты не вставишь новый ключ. Аккаунты и ролики в xReels останутся.",
    keySaveError: "Не получилось сохранить ключ. Попробуй ещё раз.",
    keyRemoveError: "Не получилось удалить ключ. Попробуй ещё раз.",
    keyNeedHint: "Сначала вставь ключ Zernio - без него подключить аккаунт нельзя.",
    open: "Открыть",
    accountsCount: (n: number) => `Аккаунтов: ${n}`,
    accountsLimit: (n: number) => `${n} из 2`,
    toModules: "Модули",
    emptyTab:
      "Пока нет подключённых аккаунтов. Подключи соцсеть, и ролики из медиаплана будут выходить в неё по расписанию.",
    connectedOn: (d: string) => `Подключён: ${d}`,
    noDate: "Дата подключения не указана",
    primary: "основной",
    accounts: "Аккаунты",
    tiktokForeign:
      "Один из аккаунтов TikTok уже привязан к другому пользователю xReels, поэтому здесь он не показан.",
    addAccount: "Добавить аккаунт",
    disconnect: "Отключить",
    pickerTitle: "Какую соцсеть подключить?",
    pickerLead: "Выбери соцсеть - дальше покажем, как пройдёт вход.",
    explainTitle: (p: string) => `Вход в ${p}`,
    explainText: (p: string) =>
      `Вход в ${p} откроется в новом окне. Войди там и разреши доступ - потом вернись сюда, мы дождёмся подтверждения.`,
    continue: "Продолжить",
    back: "Назад",
    cancel: "Отмена",
    waitingTitle: "Ждём подтверждения…",
    waitingText: (p: string) =>
      `Заверши вход в ${p} в новом окне. Как только подтвердишь, аккаунт появится здесь.`,
    openAgain: "Открыть окно ещё раз",
    successTitle: "Аккаунт подключён",
    successText: (h: string, p: string) =>
      h ? `${h} (${p}) теперь в модуле Zernio.` : `${p} теперь в модуле Zernio.`,
    done: "Готово",
    soon: "Скоро",
    byPlan: "По подписке",
    disconnectError: "Не получилось отключить. Попробуй ещё раз.",
    connectError: (p: string) => `Не получилось подключить ${p}. Попробуй ещё раз.`,
    confirmTitle: (h: string) => `Отключить ${h}?`,
    confirmText:
      "Автопубликация в этот аккаунт остановится. Подключить его снова можно в любой момент.",
    confirmYes: "Отключить",
  },
  en: {
    role: "Social media autoposting",
    text: "Schedule posts to Instagram, TikTok and other social networks from the media plan.",
    freeNote: "The first 2 accounts in Zernio are free, after that it is paid on the Zernio side.",
    notConnected: "Not connected",
    connected: "Connected",
    connectAccount: "Connect account",
    connectMore: "Connect another account",
    needKey: "Key needed",
    addKey: "Add key",
    keyTitle: "Zernio key",
    keyLead:
      "Zernio is a separate service and you pay for it yourself: xReels is not involved in billing. Create a key in your Zernio account and paste it here.",
    keySteps: [
      [
        "What it is",
        "Zernio is the official xReels connector. It works through the official Instagram API, so data is transferred officially and safely.",
      ],
      ["Why", "So xReels can read your reels statistics."],
      ["What to press", "The «Save» button under the key field."],
      ["Where to get the key", ""],
      [
        "Price",
        "The first two accounts are free, after that it is a paid Zernio subscription. It is Zernio's subscription, not xReels'.",
      ],
    ] as readonly (readonly [string, string])[],
    keyHow: [
      "Sign up or log in to your Zernio dashboard.",
      "Open «API keys» and click «Create API key».",
      "Copy the key - Zernio shows it only once.",
      "Paste the key into the field below.",
      "Press «Save».",
    ] as readonly string[],
    keyWhere: "Where to get the key",
    keyHowTitle: "Where to get the key",
    keyPlaceholder: "Paste the key, it starts with sk_",
    keySave: "Save",
    keyChecking: "Checking…",
    keySaved: (m: string) => `Key saved: ${m}`,
    keyReplace: "Replace",
    keyRemove: "Remove",
    keyRemoveTitle: "Remove the key?",
    keyRemoveText:
      "Publishing through Zernio stops until you paste a new key. Accounts and reels in xReels stay.",
    keySaveError: "Could not save the key. Try again.",
    keyRemoveError: "Could not remove the key. Try again.",
    keyNeedHint: "Paste your Zernio key first - accounts cannot be connected without it.",
    open: "Open",
    accountsCount: (n: number) => `Accounts: ${n}`,
    accountsLimit: (n: number) => `${n} of 2`,
    toModules: "Modules",
    emptyTab:
      "No connected accounts yet. Connect a social network and reels from the media plan will go out there on schedule.",
    connectedOn: (d: string) => `Connected: ${d}`,
    noDate: "Connection date not available",
    primary: "primary",
    accounts: "Accounts",
    tiktokForeign:
      "One of the TikTok accounts is already linked to another xReels user, so it is not shown here.",
    addAccount: "Add account",
    disconnect: "Disconnect",
    pickerTitle: "Which social network to connect?",
    pickerLead: "Pick a network - next we show how the login works.",
    explainTitle: (p: string) => `Log in to ${p}`,
    explainText: (p: string) =>
      `The ${p} login opens in a new window. Log in there and allow access - then come back here and we will wait for the confirmation.`,
    continue: "Continue",
    back: "Back",
    cancel: "Cancel",
    waitingTitle: "Waiting for confirmation…",
    waitingText: (p: string) =>
      `Finish logging in to ${p} in the new window. Once you confirm, the account shows up here.`,
    openAgain: "Open the window again",
    successTitle: "Account connected",
    successText: (h: string, p: string) =>
      h ? `${h} (${p}) is now in the Zernio module.` : `${p} is now in the Zernio module.`,
    done: "Done",
    soon: "Soon",
    byPlan: "With a plan",
    disconnectError: "Could not disconnect. Try again.",
    connectError: (p: string) => `Could not connect ${p}. Try again.`,
    confirmTitle: (h: string) => `Disconnect ${h}?`,
    confirmText: "Autoposting to this account will stop. You can connect it again at any time.",
    confirmYes: "Disconnect",
  },
};

function useCopy() {
  const { lang } = useLang();
  return lang === "en" ? COPY.en : COPY.ru;
}

function handleOf(a: { platform: ZernioPlatform; username: string }) {
  const u = a.username.replace(/^@/, "");
  return a.platform === "facebook" || a.platform === "youtube" ? u : `@${u}`;
}

/** Круглый аватар: иконка соцсети (своих аватаров соцсетей у нас нет), как в шапке «Чата». */
function AccountAvatar({ platform }: { platform: ZernioPlatform }) {
  return (
    <span
      aria-hidden="true"
      className="chat-account-avatar grid size-8 shrink-0 place-items-center rounded-full"
    >
      <PlatformGlyph platform={platform} className="size-4" />
    </span>
  );
}

type Step = "picker" | "explain" | "waiting" | "success" | "disconnect";

function mockNewAccount(platform: ZernioPlatform): ZernioAccount {
  return { id: `new-${platform}`, platform, username: MOCK_NEW_ACCOUNT[platform] };
}

function isFlowStep(s: ZernioMockState): s is Exclude<Step, "disconnect"> {
  return s === "picker" || s === "explain" || s === "waiting" || s === "success";
}

/**
 * Карточка Zernio. initial = null - боевая (аккаунты и вход через кабинет);
 * иначе показ состояния по ?mock= (для разработки): сами не переключаются по таймеру, запросов нет.
 */
function ZernioConnect({
  initial = null,
  variant,
  onBack,
  backLabel,
}: {
  initial?: ZernioMockState | null;
  variant: "card" | "tab";
  onBack?: (() => void) | undefined;
  backLabel?: string | undefined;
}) {
  const c = useCopy();
  const { lang } = useLang();
  const t = useT();
  const isTab = variant === "tab";
  const isMobile = useIsMobile();
  const liveCtx = useZernioModuleLive();
  const live = initial ? null : liveCtx;
  const frozen = useRef<ZernioMockState | null>(initial);
  const [mockAccounts, setAccounts] = useState<ZernioAccount[]>(() =>
    initial === "connected"
      ? MOCK_ACCOUNTS
      : initial === "success"
        ? [...MOCK_ACCOUNTS, mockNewAccount("instagram")]
        : [],
  );
  const accounts: ZernioAccount[] = live ? live.accounts : mockAccounts;
  const [step, setStep] = useState<Step | null>(initial && isFlowStep(initial) ? initial : null);
  const [platform, setPlatform] = useState<ZernioPlatform>("instagram");
  const [pending, setPending] = useState<ZernioAccount | null>(null);
  const [flowError, setFlowError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [toDisconnect, setToDisconnect] = useState<ZernioAccount | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const baseline = useRef<Set<string>>(new Set());
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Ждём подтверждения: входим в новой вкладке, здесь раз в 3 секунды перечитываем аккаунты.
  const liveRefresh = live?.refresh;
  useEffect(() => {
    if (!isTab || !live || step !== "waiting" || !liveRefresh) return;
    let ticks = 0;
    const id = setInterval(() => {
      ticks += 1;
      if (ticks > 200) return clearInterval(id);
      void liveRefresh().catch(() => undefined);
    }, 3000);
    return () => clearInterval(id);
    // live меняется на каждый рендер кабинета, нужен только факт «боевой режим».
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(live), step, liveRefresh]);

  // Появился аккаунт, которого не было до входа: «Аккаунт подключён».
  useEffect(() => {
    if (!isTab || !live || step !== "waiting") return;
    const fresh = live.accounts.find((a) => !baseline.current.has(zernioAccountKey(a)));
    if (fresh) {
      setPending(fresh);
      setPlatform(fresh.platform);
      setStep("success");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live?.accounts, step]);

  // Вернулись с входа в этой же вкладке (?ig=modules): успех или понятная ошибка.
  const returned = live?.returned ?? null;
  const returnError = live?.returnError ?? null;
  const returnBusy = live?.busy ?? false;
  useEffect(() => {
    if (!isTab || !returned || SHOWN_RETURNS.has(returned.token) || returnBusy) return;
    SHOWN_RETURNS.add(returned.token);
    setPlatform(returned.platform);
    if (!returned.ok || returnError) {
      setListError(returnError ?? c.connectError(PLATFORM_NAME[returned.platform]));
      return;
    }
    setListError(null);
    setPending({ id: "returned", platform: returned.platform, username: returned.username });
    setStep("success");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returned, returnError, returnBusy]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const connected = accounts.length > 0;
  const keyUi = live?.key;
  const zernioPaid = useZernioPaid(Boolean(live) && keyUi?.status === "set", keyUi?.mask ?? null);
  // Без своего ключа (у админов тоже): подключать аккаунты нельзя, пока не вставит ключ.
  const needKey = keyUi?.status === "none";

  /** «Открыть окно ещё раз»: тот же вход, без сброса того, что было до подключения. */
  const reopenLive = async () => {
    if (!live || platform === "youtube") return;
    const another =
      platform !== "facebook" && accountsRef.current.some((a) => a.platform === platform);
    const res = await live.connect(platform, another);
    if (!res.ok) setFlowError(res.error ?? c.connectError(PLATFORM_NAME[platform]));
  };

  const openPicker = () => {
    setFlowError(null);
    setStep("picker");
  };

  const pick = (p: ZernioPlatform) => {
    if (p === "youtube") return;
    if (live && p !== "instagram" && live.locked[p]) {
      setStep(null);
      live.onUpgrade();
      return;
    }
    setPlatform(p);
    setFlowError(null);
    setStep("explain");
  };

  /** Боевой вход: новая вкладка открывается сразу по клику, дальше ждём аккаунт в списке. */
  const proceedLive = async () => {
    if (!live || platform === "youtube") return;
    baseline.current = new Set(accountsRef.current.map(zernioAccountKey));
    setFlowError(null);
    const another =
      platform !== "facebook" && accountsRef.current.some((a) => a.platform === platform);
    const pr = live.connect(platform, another);
    setStep("waiting");
    const res = await pr;
    if (!res.ok) {
      setFlowError(res.error ?? c.connectError(PLATFORM_NAME[platform]));
      setStep("explain");
    }
  };

  const proceed = () => {
    if (live) return void proceedLive();
    // Макет: новое окно входа не открываем. Через пару секунд «подтверждение» приходит само.
    setStep("waiting");
    if (frozen.current === "waiting") return;
    timer.current = setTimeout(() => {
      const acc = mockNewAccount(platform);
      setPending(acc);
      // Аккаунт появляется в списке сразу на экране успеха - за окном уже «Подключено».
      setAccounts((prev) =>
        prev.some((a) => a.platform === acc.platform && a.username === acc.username)
          ? prev
          : [...prev, acc],
      );
      setStep("success");
    }, 2500);
  };

  const finish = () => {
    const acc = live
      ? null
      : (pending ?? (frozen.current === "success" ? mockNewAccount(platform) : null));
    if (acc) {
      setAccounts((prev) =>
        prev.some((a) => a.platform === acc.platform && a.username === acc.username)
          ? prev
          : [...prev, acc],
      );
    }
    setPending(null);
    setStep(null);
  };

  const closeFlow = () => {
    if (timer.current) clearTimeout(timer.current);
    if (step === "success") finish();
    else setStep(null);
  };

  const askDisconnect = (a: ZernioAccount) => {
    if (!live) return disconnect(a.id);
    setListError(null);
    setToDisconnect(a);
    setStep("disconnect");
  };

  const confirmDisconnect = async () => {
    if (!live || !toDisconnect) return;
    setDisconnecting(true);
    const res = await live
      .disconnect(toDisconnect as ZernioLiveAccount)
      .catch(() => ({ ok: false as const, error: null }));
    setDisconnecting(false);
    setToDisconnect(null);
    setStep(null);
    if (!res.ok) setListError(res.error ?? c.disconnectError);
  };

  const disconnect = (id: string) => {
    setAccounts((prev) => prev.filter((a) => a.id !== id));
  };

  // Успех: новый аккаунт (после «Продолжить» или для скрина ?mock=zernio-success).
  const successAccount: ZernioAccount = pending ?? mockNewAccount(platform);
  const successHandle = live && !successAccount.username ? "" : handleOf(successAccount);

  const body: ReactNode = (
    <>
      {step === "picker" && (
        <div data-testid="zernio-step-picker">
          <FlowHeader title={c.pickerTitle} lead={c.pickerLead} mobile={isMobile} />
          <ul className="mt-4 space-y-2">
            {PLATFORMS.map((p) => {
              const soon = p === "youtube";
              const byPlan = Boolean(
                live && p !== "instagram" && p !== "youtube" && live.locked[p],
              );
              return (
                <li key={p}>
                  <button
                    type="button"
                    onClick={() => pick(p)}
                    disabled={soon}
                    data-testid={`zernio-platform-${p}`}
                    className="flex min-h-12 w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-border bg-card px-3 text-left text-[15px] font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 dark:bg-muted dark:hover:bg-background"
                  >
                    <AccountAvatar platform={p} />
                    <span className="min-w-0 flex-1 truncate">{PLATFORM_NAME[p]}</span>
                    {(soon || byPlan) && (
                      <span
                        className="inline-flex min-h-6 shrink-0 items-center rounded-full border border-border bg-muted px-2 text-[11px] font-semibold text-muted-foreground dark:bg-background"
                        data-testid={`zernio-platform-badge-${p}`}
                      >
                        {soon ? c.soon : c.byPlan}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {step === "explain" && (
        <div data-testid="zernio-step-explain">
          <FlowHeader
            title={c.explainTitle(PLATFORM_NAME[platform])}
            lead={c.explainText(PLATFORM_NAME[platform])}
            mobile={isMobile}
            onBack={() => setStep("picker")}
            backLabel={c.back}
          />
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-border bg-muted px-3 py-3 dark:bg-background">
            <AccountAvatar platform={platform} />
            <span className="min-w-0 flex-1 truncate text-[14px] font-medium">
              {PLATFORM_NAME[platform]}
            </span>
            <ExternalLink className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </div>
          {flowError && (
            <p
              role="alert"
              className="mt-3 text-[13px] leading-snug text-destructive"
              data-testid="zernio-flow-error"
            >
              {flowError}
            </p>
          )}
          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setStep(null)}
              className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-border px-4 text-[15px] font-semibold hover:bg-muted"
            >
              {c.cancel}
            </button>
            <button
              type="button"
              onClick={proceed}
              data-testid="zernio-continue"
              className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl bg-primary px-5 text-[15px] font-semibold text-primary-foreground hover:opacity-90"
            >
              {c.continue}
            </button>
          </div>
        </div>
      )}

      {step === "waiting" && (
        <div data-testid="zernio-step-waiting" role="status" aria-live="polite">
          <div className="flex justify-center">
            <span className="relative grid size-14 place-items-center rounded-full bg-muted dark:bg-background">
              <AccountAvatar platform={platform} />
              <LoaderCircle
                className="absolute -inset-1 size-16 animate-spin text-muted-foreground/60"
                strokeWidth={1.25}
                aria-hidden="true"
              />
            </span>
          </div>
          <FlowHeader
            title={c.waitingTitle}
            lead={c.waitingText(PLATFORM_NAME[platform])}
            mobile={isMobile}
            center
          />
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => live && platform !== "youtube" && void reopenLive()}
              className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border px-4 text-[15px] font-semibold hover:bg-muted"
            >
              <ExternalLink className="size-4" aria-hidden="true" />
              {c.openAgain}
            </button>
            <button
              type="button"
              onClick={closeFlow}
              className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl px-4 text-[15px] font-semibold text-muted-foreground hover:bg-muted"
            >
              {c.cancel}
            </button>
          </div>
        </div>
      )}

      {step === "disconnect" && toDisconnect && (
        <div data-testid="zernio-step-disconnect">
          <FlowHeader
            title={c.confirmTitle(handleOf(toDisconnect))}
            lead={c.confirmText}
            mobile={isMobile}
          />
          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => {
                setToDisconnect(null);
                setStep(null);
              }}
              className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-border px-4 text-[15px] font-semibold hover:bg-muted"
            >
              {c.cancel}
            </button>
            <button
              type="button"
              disabled={disconnecting}
              onClick={() => void confirmDisconnect()}
              data-testid="zernio-disconnect-confirm"
              className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl bg-primary px-5 text-[15px] font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              {c.confirmYes}
            </button>
          </div>
        </div>
      )}

      {step === "success" && (
        <div data-testid="zernio-step-success" role="status" aria-live="polite">
          <div className="flex justify-center">
            <span className="grid size-14 place-items-center rounded-full bg-foreground text-background">
              <CircleCheck className="size-7" aria-hidden="true" />
            </span>
          </div>
          <FlowHeader
            title={c.successTitle}
            lead={c.successText(successHandle, PLATFORM_NAME[successAccount.platform])}
            mobile={isMobile}
            center
          />
          <button
            type="button"
            onClick={finish}
            data-testid="zernio-success-done"
            className="mt-4 inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-primary px-5 text-[15px] font-semibold text-primary-foreground hover:opacity-90"
          >
            {c.done}
          </button>
        </div>
      )}
    </>
  );

  const open = step !== null;

  const statusBadge = (
    <span
      className={`inline-flex min-h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-semibold ${
        connected
          ? "bg-foreground text-background"
          : "border border-border bg-muted text-muted-foreground dark:bg-background"
      }`}
      data-testid="zernio-status"
    >
      {connected && <Check className="size-3" aria-hidden="true" />}
      {connected ? c.connected : needKey ? c.needKey : c.notConnected}
    </span>
  );

  const head = (
    <div className="flex min-w-0 items-start gap-3">
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-foreground"
      >
        <Send className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[16px] font-semibold leading-tight">Zernio</p>
        <p className="mt-0.5 text-[13px] text-muted-foreground">{c.role}</p>
      </div>
      {statusBadge}
    </div>
  );

  // Карточка в «Модулях»: только кружки подключённых сетей, весь список - во вкладке Zernio.
  if (!isTab) {
    const nets = PLATFORMS.filter((p) => accounts.some((a) => a.platform === p));
    const inner = (
      <>
        {head}
        <p className="mt-3 text-[14px] leading-snug">{c.text}</p>
        <p
          className="mt-1.5 text-[12px] leading-snug text-muted-foreground"
          data-testid="zernio-free-note"
        >
          {c.freeNote}
        </p>
        {connected && (
          <div
            className="mt-4 flex min-w-0 flex-wrap items-center gap-2"
            data-testid="zernio-circles"
          >
            {nets.map((p) => {
              const n = accounts.filter((a) => a.platform === p).length;
              return (
                <span
                  key={p}
                  title={PLATFORM_NAME[p]}
                  role="img"
                  aria-label={n > 1 ? `${PLATFORM_NAME[p]}: ${n}` : PLATFORM_NAME[p]}
                  data-testid={`zernio-circle-${p}`}
                  className="chat-account-avatar relative grid size-8 shrink-0 place-items-center rounded-full"
                >
                  <PlatformGlyph platform={p} className="size-4" />
                  {n > 1 && (
                    <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-foreground px-1 text-[10px] font-bold leading-none text-background">
                      {n}
                    </span>
                  )}
                </span>
              );
            })}
            <span className="ml-1 text-[12.5px] text-muted-foreground">
              {c.accountsCount(accounts.length)}
            </span>
          </div>
        )}
        <div className="mt-auto min-w-0 pt-4">
          {connected ? (
            <span className="inline-flex items-center gap-1 text-[13px] font-semibold">
              {c.open}
              <ChevronRight className="size-4" aria-hidden="true" />
            </span>
          ) : (
            <span
              data-testid="zernio-connect-account"
              className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-primary px-4 text-[14px] font-semibold text-primary-foreground"
            >
              {needKey ? c.addKey : c.connectAccount}
            </span>
          )}
        </div>
      </>
    );
    return (
      <li
        className="flex min-w-0 flex-col rounded-2xl border border-border bg-card dark:bg-muted"
        data-testid="module-card-zernio"
        data-module="zernio"
        data-zernio-mock={connected ? "connected" : "off"}
      >
        {live?.openTab ? (
          <button
            type="button"
            onClick={live.openTab}
            data-testid="zernio-open"
            className="flex min-w-0 flex-1 cursor-pointer flex-col rounded-2xl p-4 text-left hover:bg-muted/60 dark:hover:bg-background/40"
          >
            {inner}
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 flex-col p-4">{inner}</div>
        )}
      </li>
    );
  }

  const fmtDate = (iso: string | undefined): string | null => {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString(lang === "en" ? "en-US" : "ru-RU", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  };
  const price = addonPrice(lang);
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString(t.locale, { day: "numeric", month: "long" });
  const coveredLine = (access: AccountAccess): string | null => {
    if (!access.covered || !("until" in access)) return null;
    if (access.reason === "grandfathered")
      return t.addons.grandfatheredUntil(day(access.until), price);
    return access.cancelled
      ? t.addons.cancelledUntil(day(access.until))
      : t.addons.paidUntil(day(access.until));
  };

  return (
    <section
      className="mx-auto w-full min-w-0 max-w-[720px]"
      data-testid="zernio-tab"
      aria-label="Zernio"
    >
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          data-testid="zernio-back"
          className="-ml-1 mb-3 inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg px-1 text-[14px] font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {backLabel ?? c.toModules}
        </button>
      )}
      <div
        className="min-w-0 rounded-2xl border border-border bg-card p-4 dark:bg-muted"
        data-testid="module-card-zernio"
        data-module="zernio"
        data-zernio-mock={connected ? "connected" : "off"}
      >
        {head}
        <p className="mt-3 text-[14px] leading-snug">{c.text}</p>
      </div>

      {keyUi && (keyUi.status === "set" || keyUi.status === "none") && (
        <ZernioKeyBlock c={c} keyUi={keyUi} />
      )}

      <div className="mt-5 min-w-0" data-testid="zernio-accounts">
        <h2 className="mb-2 text-[15px] font-semibold">{c.accounts}</h2>
        {connected ? (
          <ul className="overflow-hidden rounded-2xl border border-border bg-card dark:bg-muted">
            {accounts.map((a) => {
              const h = handleOf(a);
              const date = fmtDate(a.connectedAt);
              const addon = a.addon;
              const showAddon =
                addon && addon.access.reason !== "free" && addon.access.reason !== "owner";
              const canToggle =
                Boolean(live?.toggleAutopilot) &&
                a.autopilot !== undefined &&
                a.platform !== "facebook";
              const busyRow = live?.busyAccountId === a.id;
              return (
                <li
                  key={`${a.platform}:${a.id}`}
                  className="min-w-0 border-t border-border px-3 py-3 first:border-t-0"
                  data-testid="zernio-account-row"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <AccountAvatar platform={a.platform} />
                    <div className="min-w-0 flex-1">
                      <p
                        className="break-all text-[15px] font-medium leading-snug"
                        data-testid="zernio-account-handle"
                      >
                        {h}
                      </p>
                      <p className="mt-0.5 text-[12px] text-muted-foreground">
                        {PLATFORM_NAME[a.platform]}
                        {a.primary && accounts.filter((x) => x.platform === a.platform).length > 1
                          ? `, ${c.primary}`
                          : ""}
                      </p>
                      <p
                        className="mt-0.5 text-[12px] text-muted-foreground"
                        data-testid="zernio-account-date"
                      >
                        {date ? c.connectedOn(date) : c.noDate}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => askDisconnect(a)}
                      disabled={busyRow}
                      data-testid="zernio-disconnect"
                      aria-label={`${c.disconnect} ${h}`}
                      className="inline-flex h-9 shrink-0 cursor-pointer items-center rounded-lg px-2 text-[13px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-60 dark:hover:bg-background"
                    >
                      {c.disconnect}
                    </button>
                  </div>
                  {canToggle && (
                    <label className="mt-2 flex items-center gap-2 pl-11 text-[12px] text-muted-foreground">
                      <Switch
                        checked={a.autopilot ?? false}
                        disabled={busyRow}
                        aria-label={t.socials.autopilotAria(h)}
                        onCheckedChange={(on) =>
                          live?.toggleAutopilot?.(a as ZernioLiveAccount, on)
                        }
                        className="scale-75"
                      />
                      {t.socials.autopilot}
                    </label>
                  )}
                  {showAddon && addon && (
                    <div
                      className="mt-2 pl-11 text-[12px] leading-snug"
                      data-testid={`addon-${a.platform}`}
                    >
                      {addon.access.covered ? (
                        <p className="text-muted-foreground">{coveredLine(addon.access)}</p>
                      ) : (
                        <>
                          <p className="text-muted-foreground">{t.addons.unpaid}</p>
                          {addon.onPay ? (
                            <button
                              type="button"
                              disabled={Boolean(addon.busy)}
                              onClick={addon.onPay}
                              data-testid={`addon-pay-${a.platform}`}
                              className="mt-1.5 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
                            >
                              {addon.busy && (
                                <LoaderCircle
                                  className="size-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                              )}
                              {addon.busy ? t.addons.opening : t.addons.payCta(price)}
                            </button>
                          ) : null}
                        </>
                      )}
                      {addon.notice ? (
                        <p
                          role={addon.notice.kind === "error" ? "alert" : "status"}
                          className={`mt-1 ${addon.notice.kind === "error" ? "text-destructive" : "text-muted-foreground"}`}
                        >
                          {addon.notice.text}
                        </p>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p
            className="rounded-2xl border border-dashed border-border px-4 py-5 text-[14px] leading-snug text-muted-foreground"
            data-testid="zernio-empty"
          >
            {c.emptyTab}
          </p>
        )}
        {live?.tiktokForeign && (
          <p
            role="alert"
            className="mt-2 text-[13px] leading-snug text-destructive"
            data-testid="zernio-tiktok-foreign"
          >
            {c.tiktokForeign}
          </p>
        )}
        {listError && (
          <p
            role="alert"
            className="mt-2 text-[13px] leading-snug text-destructive"
            data-testid="zernio-list-error"
          >
            {listError}
          </p>
        )}
        <button
          type="button"
          onClick={openPicker}
          disabled={needKey}
          aria-describedby={needKey ? "zernio-key-need-hint" : undefined}
          data-testid={connected ? "zernio-add-account" : "zernio-connect-account"}
          className="mt-4 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-4 text-[15px] font-semibold text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          <Plus className="size-4" aria-hidden="true" />
          {connected ? c.connectMore : c.connectAccount}
        </button>
        {/* Счётчик лимита аккаунтов - только для платного аккаунта Zernio (есть карта). Бесплатный или неизвестно - не показываем. */}
        {zernioPaid && (
          <p
            className="mt-3 text-right text-[12.5px] tabular-nums text-muted-foreground"
            data-testid="zernio-accounts-limit"
          >
            {c.accountsLimit(accounts.length)}
          </p>
        )}
        {needKey && (
          <p
            id="zernio-key-need-hint"
            className="mt-2 text-[13px] leading-snug text-muted-foreground"
            data-testid="zernio-key-need-hint"
          >
            {c.keyNeedHint}
          </p>
        )}
      </div>

      {isMobile ? (
        <Drawer open={open} onOpenChange={(o) => !o && closeFlow()}>
          <DrawerContent
            className="max-h-[90dvh] overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
            data-testid="zernio-flow-sheet"
          >
            {body}
          </DrawerContent>
        </Drawer>
      ) : (
        <Dialog open={open} onOpenChange={(o) => !o && closeFlow()}>
          <DialogContent
            className="w-[calc(100%-2rem)] max-w-[420px] rounded-2xl"
            data-testid="zernio-flow-dialog"
          >
            {body}
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

/** Карточка модуля Zernio в «Модулях»: кружки подключённых соцсетей, по клику открывается вкладка Zernio. */
export function ZernioConnectCard({ initial = null }: { initial?: ZernioMockState | null }) {
  return <ZernioConnect initial={initial} variant="card" />;
}

/** Вкладка Zernio (?section=zernio): подключённые аккаунты с датами, подключение и отключение. */
export function ZernioAccountsTab({
  initial = null,
  onBack,
  backLabel,
}: {
  initial?: ZernioMockState | null;
  onBack?: () => void;
  /** Подпись кнопки «назад»: «Назад», если вернулись бы туда, откуда пришли; иначе «Модули». */
  backLabel?: string;
}) {
  return (
    <ZernioConnect
      initial={initial}
      variant="tab"
      onBack={onBack}
      {...(backLabel ? { backLabel } : {})}
    />
  );
}

function FlowHeader({
  title,
  lead,
  mobile,
  center = false,
  onBack,
  backLabel,
}: {
  title: string;
  lead: string;
  mobile: boolean;
  center?: boolean;
  onBack?: () => void;
  backLabel?: string;
}) {
  const Title = mobile ? DrawerTitle : DialogTitle;
  const Lead = mobile ? DrawerDescription : DialogDescription;
  const Header = mobile ? DrawerHeader : DialogHeader;
  return (
    <Header className={`px-0 ${center ? "mt-3 text-center sm:text-center" : "text-left"}`}>
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="-ml-1 mb-1 inline-flex h-8 w-fit cursor-pointer items-center gap-1 rounded-lg px-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {backLabel}
        </button>
      )}
      <Title className="text-[18px] font-semibold leading-tight">{title}</Title>
      <Lead className="text-[13px] leading-snug text-muted-foreground">{lead}</Lead>
    </Header>
  );
}

type KeyCopy = ReturnType<typeof useCopy>;

/** Свой ключ Zernio: вставить, заменить, удалить. Сам ключ из браузера на сервер, обратно приходит только маска. */
function ZernioKeyBlock({ c, keyUi }: { c: KeyCopy; keyUi: ZernioKeyUi }) {
  const has = keyUi.status === "set";
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const showForm = !has || editing;

  const submit = async () => {
    if (busy || !value.trim()) return;
    setBusy(true);
    setError(null);
    const res = await keyUi
      .save(value)
      .catch(() => ({ ok: false as const, error: c.keySaveError }));
    setBusy(false);
    if (res.ok) {
      setValue("");
      setEditing(false);
    } else setError(res.error);
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    const ok = await keyUi.remove().catch(() => false);
    setBusy(false);
    setConfirmRemove(false);
    if (!ok) setError(c.keyRemoveError);
  };

  return (
    <div
      className="mt-5 min-w-0 rounded-2xl border border-border bg-card p-4 dark:bg-muted"
      data-testid="zernio-key-block"
    >
      <h2 className="flex items-center gap-2 text-[15px] font-semibold">
        <KeyRound className="size-4" aria-hidden="true" />
        {c.keyTitle}
      </h2>
      {has && !editing && (
        <p className="mt-2 text-[14px]" data-testid="zernio-key-mask">
          {c.keySaved(keyUi.mask ?? "sk_••••")}
        </p>
      )}
      {!has && (
        <div
          className="mt-2 min-w-0 space-y-1.5 text-[13px] leading-snug text-muted-foreground"
          data-testid="zernio-key-steps"
        >
          {c.keySteps.map(([title, text], i) => (
            <div key={title} className="min-w-0">
              <p className="min-w-0 break-words">
                <span className="font-semibold text-foreground">
                  {i + 1}. {title}
                </span>
                {text ? " - " + text : ""}
              </p>
              {title === c.keyHowTitle && (
                <ol className="mt-1 list-[lower-alpha] space-y-0.5 pl-6">
                  {c.keyHow.map((step) => (
                    <li key={step} className="min-w-0 break-words">
                      {step}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </div>
      )}
      {showForm && (
        <form
          className="mt-3 flex min-w-0 flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <input
            type="password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={c.keyPlaceholder}
            autoComplete="off"
            spellCheck={false}
            aria-label={c.keyTitle}
            data-testid="zernio-key-input"
            className="h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-[16px] md:text-[14px]"
          />
          <button
            type="submit"
            disabled={busy || !value.trim()}
            data-testid="zernio-key-save"
            className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-primary px-5 text-[15px] font-semibold text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? c.keyChecking : c.keySave}
          </button>
          {has && editing && (
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setValue("");
                setError(null);
              }}
              className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border px-4 text-[15px] font-semibold hover:bg-muted"
            >
              {c.cancel}
            </button>
          )}
        </form>
      )}
      {error && (
        <p
          role="alert"
          className="mt-2 text-[13px] leading-snug text-destructive"
          data-testid="zernio-key-error"
        >
          {error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        <a
          href={ZERNIO_KEYS_URL}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="zernio-key-where"
          className="inline-flex h-9 items-center gap-1 text-[13px] font-semibold underline underline-offset-2"
        >
          {c.keyWhere}
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
        {has && !editing && (
          <>
            <button
              type="button"
              onClick={() => setEditing(true)}
              data-testid="zernio-key-replace"
              className="inline-flex h-9 cursor-pointer items-center rounded-lg px-2 text-[13px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground dark:hover:bg-background"
            >
              {c.keyReplace}
            </button>
            <button
              type="button"
              onClick={() => setConfirmRemove(true)}
              data-testid="zernio-key-remove"
              className="inline-flex h-9 cursor-pointer items-center rounded-lg px-2 text-[13px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground dark:hover:bg-background"
            >
              {c.keyRemove}
            </button>
          </>
        )}
      </div>
      {confirmRemove && (
        <div
          className="mt-3 rounded-xl border border-border bg-background p-3"
          role="alertdialog"
          aria-label={c.keyRemoveTitle}
          data-testid="zernio-key-remove-confirm"
        >
          <p className="text-[14px] font-semibold">{c.keyRemoveTitle}</p>
          <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{c.keyRemoveText}</p>
          <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setConfirmRemove(false)}
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-border px-4 text-[14px] font-semibold hover:bg-muted"
            >
              {c.cancel}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void remove()}
              data-testid="zernio-key-remove-yes"
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl bg-primary px-4 text-[14px] font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              {c.keyRemove}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
