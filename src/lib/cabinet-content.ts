/** Контент кабинета: направления, периоды, демо-данные.
 *  Правится здесь, а не в компонентах. */
import { DEFAULT_SLOT_TIMES } from "./calendar-slots";

/** «Направления» (в коде и базе по-прежнему niche): ровно три.
 *  Старые id (expert, beauty, auto, fitness, food) остаются только в истории сборок
 *  (reel_batches.niche) и читаются через normalizeNicheId. */
export const NICHE_IDS = ["realty", "mlm", "blog"] as const;
export type NicheId = (typeof NICHE_IDS)[number];

/** Старые ниши (до направлений): где они ещё встречаются, считаем их «Личный блог / эксперт». */
export const LEGACY_NICHE_IDS = ["expert", "beauty", "auto", "fitness", "food"] as const;

/** Подтип направления. Новый подтип - одна строка здесь и подпись в cabinet-i18n (nicheSubtypes). */
export type NicheSubtype = {
  id: string;
  /** Подпись для промптов генерации (русская). */
  prompt: string;
  /** «Личная» подача: сценарии про жизнь и личные истории, а не про клиентов и договоры. */
  personal?: boolean;
};

export type Niche = {
  id: NicheId;
  /** Подпись для промптов генерации (русская). Подписи в интерфейсе - cabinet-i18n. */
  label: string;
  subtypes: NicheSubtype[];
  /** Можно вписать свой подтип («Другое»). */
  allowCustom: boolean;
};

export const NICHES: Niche[] = [
  {
    id: "realty",
    label: "Недвижимость",
    subtypes: [
      { id: "realtor", prompt: "риелтор" },
      { id: "broker", prompt: "брокер по недвижимости" },
    ],
    allowCustom: false,
  },
  {
    id: "mlm",
    label: "МЛМ / сетевой бизнес",
    subtypes: [],
    allowCustom: false,
  },
  {
    id: "blog",
    label: "Личный блог / эксперт",
    subtypes: [
      { id: "personal", prompt: "личный блог о своей жизни", personal: true },
      { id: "psychologist", prompt: "психолог" },
      { id: "tarot", prompt: "таролог" },
    ],
    allowCustom: true,
  },
];

/** Сколько символов в своём подтипе («Другое»). */
export const NICHE_SUBTYPE_MAX = 40;

export function isNicheId(value: unknown): value is NicheId {
  return typeof value === "string" && (NICHE_IDS as readonly string[]).includes(value);
}

/** Текущее направление по любому сохранённому значению: старые ниши - в «Личный блог / эксперт». */
export function normalizeNicheId(value: unknown): NicheId | null {
  if (isNicheId(value)) return value;
  if (typeof value === "string" && (LEGACY_NICHE_IDS as readonly string[]).includes(value)) return "blog";
  return null;
}

export function nicheById(id: NicheId): Niche {
  return NICHES.find((n) => n.id === id)!;
}

/** Известный подтип направления или null (тогда значение - свой текст из «Другое»). */
export function knownSubtype(niche: NicheId, subtype: string | null | undefined): NicheSubtype | null {
  if (!subtype) return null;
  return nicheById(niche).subtypes.find((s) => s.id === subtype) ?? null;
}

/** Чистит подтип: известный id, свой текст (если направление разрешает) или "". */
export function cleanSubtype(niche: string | null | undefined, subtype: string | null | undefined): string {
  if (!isNicheId(niche)) return "";
  const raw = (subtype ?? "").replace(/\s+/g, " ").trim().slice(0, NICHE_SUBTYPE_MAX);
  if (!raw) return "";
  if (knownSubtype(niche, raw)) return raw;
  return nicheById(niche).allowCustom ? raw : "";
}

/** Контекст для промптов генерации: «Личный блог / эксперт (психолог)». */
export function nichePrompt(
  niche: unknown,
  subtype?: string | null,
): {
  id: NicheId;
  label: string;
  /** Подача про жизнь и личные истории. */
  personal: boolean;
} {
  const id = normalizeNicheId(niche) ?? "blog";
  const sub = cleanSubtype(id, subtype);
  const known = knownSubtype(id, sub);
  const detail = known ? known.prompt : sub;
  const base = nicheById(id).label;
  return { id, label: detail ? `${base} (${detail})` : base, personal: Boolean(known?.personal) };
}

export type PeriodId = "week" | "two" | "month";

export type Period = {
  id: PeriodId;
  label: string;
  /** Короткая форма для фразы «хватит на …». */
  short: string;
  days: number;
};

export const PERIODS: readonly [Period, Period, Period] = [
  { id: "week", label: "на неделю", short: "неделю", days: 7 },
  { id: "two", label: "на 2 недели", short: "2 недели", days: 14 },
  { id: "month", label: "на месяц", short: "месяц", days: 30 },
];

/** Сколько роликов выходит в день — отсюда считается размер партии. */
export const POSTS_PER_DAY = 3;

/** Сколько подложек система берёт в одну очередь сборки. Это служебный лимит, не обещание на сайте. */
export const BACKINGS_PER_BATCH = 14;

/** Размер партии не фиксирован: он считается от периода публикации. */
export function batchSize(period: Period) {
  const total = period.days * POSTS_PER_DAY;
  return {
    total,
    backings: BACKINGS_PER_BATCH,
    hooks: Math.max(3, Math.ceil(total / BACKINGS_PER_BATCH)),
  };
}

export const DEMO_HOOKS = [
  "Я больше не снимаю рилс каждый день",
  "Рилс на неделю за 2 минуты. Без монтажёра",
  "Этот рилс смонтировал не я",
  "Монтаж за 0 ₽ и 0 токенов",
  "1 кадр = 5 разных рилс",
];

/** Градиенты вместо превью видео — прототип не держит настоящие файлы. */
export const THUMB_GRADIENTS = [
  "linear-gradient(160deg,#FF8A5B,#7A3FA8)",
  "linear-gradient(160deg,#1FB5A8,#0F6F68)",
  "linear-gradient(160deg,#3A6BFF,#14205A)",
  "linear-gradient(160deg,#FFD23F,#2B1B4D)",
  "linear-gradient(160deg,#7A3FA8,#14151A)",
];

export const WEEK_DAYS = ["ПН 11", "ВТ 12", "СР 13", "ЧТ 14", "ПТ 15", "СБ 16", "ВС 17"];
export const SLOT_TIMES: readonly string[] = DEFAULT_SLOT_TIMES;

export const HOOK_STATS = [
  { hook: "Я больше не снимаю…", width: "40%", winner: false },
  { hook: "Рилс на неделю за 2 минуты", width: "88%", winner: true },
  { hook: "Этот рилс смонтировал не я", width: "35%", winner: false },
  { hook: "Монтаж за 0 ₽", width: "55%", winner: false },
  { hook: "1 кадр = 5 рилс", width: "48%", winner: false },
];

/** Бриф заполняется один раз и дальше кормит все хуки и подписи. */
export type Brief = {
  niche: NicheId | "";
  /** Подтип направления: id из NICHES[].subtypes или свой текст («Другое»); "" - не выбран. */
  nicheSubtype: string;
  product: string;
  audience: string;
  /** Слово «на все» ролики; по умолчанию — из профиля. */
  codeWord: string;
  /** Одно слово на все ролики или своё у каждого — выбирается при создании партии. */
  codeWordMode: "single" | "per_reel" | "none";
  /** Что получит подписчик за слово (оффер в подписи); по умолчанию — из профиля. */
  codeWordReward: string;
  tone: "ty" | "vy";
  /** Пара слов о себе и сайт из онбординга (если не было скриншота). */
  about: string;
  site: string;
  /** Наблюдения по профилю (из скриншота или текста) — подсказка для хуков. */
  notes: string[];
};

export const EMPTY_BRIEF: Brief = {
  niche: "",
  nicheSubtype: "",
  product: "",
  audience: "",
  codeWord: "",
  codeWordMode: "none",
  codeWordReward: "",
  tone: "ty",
  about: "",
  site: "",
  notes: [],
};

/** Экраны кабинета. Онбординг показывается один раз, пока направление не выбрано. */
export type Screen =
  | "onboard"
  /** «Чат»: онбординг-чат как постоянная вкладка - продолжить, уточнить или пройти заново. */
  | "chat"
  | "start"
  | "hooks"
  | "queued"
  | "magic"
  | "done"
  | "memes"
  | "calendar"
  /** Старый экран «Ниша»: кабинет сразу открывает «Распаковку». */
  | "niche"
  /** «Кодовые слова»: боты по кодовым словам (?section=keywords). */
  | "keywords"
  /** Экран «Оплата и подписка» (?section=billing). Раздела «Социальные сети» больше нет: подключение сетей - во вкладке Zernio. */
  | "socials"
  /** Вкладка Zernio: подключённые аккаунты, даты, подключение и отключение (?section=zernio). */
  | "zernio"
  /** «Статистика»: просмотры, кодовые слова, комментарии и воронка. */
  | "stats"
  /** «Настройки аккаунта»: не вкладка, открываются из меню аккаунта и из «Профиля». */
  | "settings"
  /** Устаревший экран «Подписка»: кабинет сразу открывает блок в «Социальных сетях». */
  | "subscription"
  /** «Пригласи друга»: реферальная ссылка, статистика и начисления (?section=referral). */
  | "referral"
  /** «История генераций»: списания и генерации пользователя (?section=history). */
  | "history"
  /** «Полная распаковка»: анкета и разбор (?section=unpack). */
  | "unpack"
  /** Старый раздел «Работа агентов»: кабинет уводит на /admin?tab=agents. */
  | "agent"
  /** «Подключить MCP»: xReels в ИИ-ассистенте по URL и API-ключу, список ключей (?section=mcp). */
  | "mcp"
  /** «Модули»: внешние сервисы (публикация, голос, аватар) ключом клиента, статус «Скоро» (?section=modules). */
  | "modules"
  /** «В тренде»: трендовые ролики, их собирает отдельный сервер - не локальное производство (?section=trends). */
  | "trends"
  /** «Разбор аккаунта»: бренд-профиль и статистика рилсов привязанного Instagram (?section=analysis). */
  | "analysis";

/** Русские склонения: 1 ролик, 2 ролика, 5 роликов. */
export function plural(n: number, one: string, few: string, many: string) {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 14) return many;
  const mod10 = n % 10;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

export const reelWord = (n: number) => plural(n, "ролик", "ролика", "роликов");
export const hookWord = (n: number) => plural(n, "хук", "хука", "хуков");
export const backingWord = (n: number) => plural(n, "подложка", "подложки", "подложек");

/** Куда писать, если оплата прошла, а доступ не открылся.
 *  Пустая строка — контакт не показываем. Подставьте канал поддержки. */
export const SUPPORT_CONTACT = "";

/** Поддержка в Telegram: блок в «Аккаунте» (и ссылка «Сменить почту можно через поддержку»). */
export const SUPPORT_TELEGRAM_HANDLE = "@xReels_support_bot";
export const SUPPORT_TELEGRAM_URL = "https://t.me/xReels_support_bot";

/** Мем-ролики: кадр с лицом → фраза поверх → резкий переход на мем.
 *  В библиотеке только наши собственные ролики: чужие мемы вырезаны из
 *  чужих фильмов и видео, раздавать их внутри платного продукта нельзя. */
export type MemeClip = { id: string; title: string; mood: string };

export const MEME_CLIPS: MemeClip[] = [
  { id: "door", title: "Хлопок дверью", mood: "резкий финал" },
  { id: "sigh", title: "Тяжёлый вздох", mood: "«ну опять»" },
  { id: "spill", title: "Разлитый кофе", mood: "всё пошло не так" },
  { id: "fridge", title: "Поиск в холодильнике", mood: "пустота" },
  { id: "phone", title: "Залипание в телефон", mood: "прокрастинация" },
  { id: "joy", title: "Внезапный восторг", mood: "получилось" },
];

/** Заготовки фраз для первого кадра. Под направление они дописываются при сборке. */
export const MEME_LINES = [
  "Когда клиент пишет «а можно скидку»",
  "Когда пообещал выложить рилс каждый день",
  "Когда открыл монтаж в одиннадцать вечера",
  "Когда снял сторис, а звук не записался",
];

/** Заготовки фраз для первого кадра по направлениям: на них опирается генерация
 *  и они же идут в ролик, если генерация не удалась. До 60 символов.
 *  ВРЕМЕННО: хуки «МЛМ» и «Личный блог / эксперт» - заглушки до хуков от клиента. */
export const NICHE_HOOKS: Record<NicheId, { ru: string[]; en: string[] }> = {
  realty: {
    ru: ["Эту квартиру смотрели 40 раз. Почему не купили", "Не подписывай договор, пока не проверишь это", "Как мы сбили цену на 1 млн"],
    en: ["40 viewings, no buyer. Here's why", "Don't sign until you check this", "How we cut the price by 10%"],
  },
  // ВРЕМЕННЫЕ хуки: заменить на хуки от клиента.
  mlm: {
    ru: ["Я думал, сетевой бизнес - это развод", "Почему моя команда растёт без уговоров", "Что я не говорю на презентациях"],
    en: ["I thought network marketing was a scam", "Why my team grows without pushing", "What I never say at presentations"],
  },
  // ВРЕМЕННЫЕ хуки: заменить на хуки от клиента.
  blog: {
    ru: ["Я долго молчал об этом. Рассказываю", "Один день, который поменял мой год", "Чему меня научила самая глупая ошибка"],
    en: ["I kept quiet about this for too long", "One day that changed my whole year", "What my dumbest mistake taught me"],
  },
};

export const HOOK_MAX = 60;
export type HookLang = "ru" | "en";

/** Хуки-заготовки под направление по кругу: запасной путь, когда генерация не ответила. */
export function fallbackHooks(niche: string | null | undefined, lang: HookLang, count: number): string[] {
  const set = NICHE_HOOKS[normalizeNicheId(niche) ?? "blog"][lang];
  return Array.from({ length: count }, (_, i) => set[i % set.length]!.slice(0, HOOK_MAX));
}

/** Запасной расчёт слотов (МСК, по умолчанию 09:00 / 13:00 / 18:00), начиная с завтрашнего
 *  дня и не дальше выбранного периода. Календарь кабинета назначает слоты
 *  через assignCalendarSlots и пишет их в scheduled_for; publishOutputs
 *  берёт уже сохранённое время. */
export function scheduleSlots(count: number, periodDays: number, now = new Date()): string[] {
  const msk = new Date(now.getTime() + 3 * 3600_000);
  const base = Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), msk.getUTCDate());
  return Array.from({ length: count }, (_, i) => {
    const day = 1 + (Math.floor(i / POSTS_PER_DAY) % Math.max(1, periodDays));
    const [h, m] = SLOT_TIMES[i % POSTS_PER_DAY]!.split(":").map(Number);
    return new Date(base + day * 86400_000 + ((h! - 3) * 60 + m!) * 60_000).toISOString();
  });
}
