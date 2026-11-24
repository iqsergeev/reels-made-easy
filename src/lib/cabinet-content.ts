/** Контент кабинета: ниши, периоды, демо-данные.
 *  Правится здесь, а не в компонентах. */
import { DEFAULT_SLOT_TIMES } from "./calendar-slots";

export type NicheId = "expert" | "beauty" | "realty" | "auto" | "fitness" | "food";

export type Niche = {
  id: NicheId;
  label: string;
  /** Пример хука — показываем сразу при выборе ниши, чтобы ответ был не вслепую. */
  sampleHook: string;
  /** Подсказки в полях «что продаёшь» и «кому это нужно». */
  placeholders: [product: string, audience: string];
};

export const NICHES: Niche[] = [
  {
    id: "expert",
    label: "Эксперт / консультант",
    sampleHook: "Клиенты платят не за час консультации. Вот за что",
    placeholders: ["Консультации по…", "Предпринимателям, которые…"],
  },
  {
    id: "beauty",
    label: "Бьюти и уход",
    sampleHook: "Эта ошибка в уходе старит на пять лет",
    placeholders: ["Уход и процедуры", "Женщинам 30-45, которые…"],
  },
  {
    id: "realty",
    label: "Недвижимость",
    sampleHook: "Эту квартиру смотрели сорок раз и не купили. Почему",
    placeholders: ["Подбор квартир", "Семьям, которые переезжают"],
  },
  {
    id: "auto",
    label: "Авто",
    sampleHook: "Не бери этот пробег, даже если дёшево",
    placeholders: ["Подбор авто с пробегом", "Тем, кто боится купить битую"],
  },
  {
    id: "fitness",
    label: "Фитнес и питание",
    sampleHook: "Ты не толстеешь от еды после шести. Причина в другом",
    placeholders: ["Программы питания", "Тем, кто сбрасывал и возвращал"],
  },
  {
    id: "food",
    label: "Кафе и еда",
    sampleHook: "Почему дома кофе никогда не будет как в кафе",
    placeholders: ["Кофейня у метро", "Тем, кто работает рядом"],
  },
];

export const DEFAULT_PLACEHOLDERS: [string, string] = [
  "Например: консультации по питанию",
  "Например: женщинам 30-45",
];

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

/** Сколько подложек система берёт в одну партию.
 *  14 × 3 хука = ровно 42 ролика на две недели — та же арифметика, что на лендинге. */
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
  "Рилс на неделю за две минуты. Без монтажёра",
  "Этот рилс смонтировал не я",
  "Монтаж за 0 ₽ и 0 токенов",
  "Один кадр = 5 разных рилс",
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
  { hook: "Рилс на неделю за две минуты", width: "88%", winner: true },
  { hook: "Этот рилс смонтировал не я", width: "35%", winner: false },
  { hook: "Монтаж за 0 ₽", width: "55%", winner: false },
  { hook: "Один кадр = 5 рилс", width: "48%", winner: false },
];

/** Бриф заполняется один раз и дальше кормит все хуки и подписи. */
export type Brief = {
  niche: NicheId | "";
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

/** Экраны кабинета. Онбординг показывается один раз, пока ниша не выбрана. */
export type Screen =
  | "onboard"
  | "start"
  | "hooks"
  | "queued"
  | "magic"
  | "done"
  | "memes"
  | "calendar"
  | "profile"
  /** «Статистика»: просмотры, кодовые слова, комментарии и воронка. */
  | "stats"
  /** «Настройки аккаунта»: не вкладка, открываются из меню аккаунта и из «Профиля». */
  | "settings"
  /** «Подписка»: тариф и оплата, не вкладка - из меню аккаунта и кнопок «Выбрать тариф». */
  | "subscription";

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
export const SUPPORT_TELEGRAM_HANDLE = "@trygrowing_support";
export const SUPPORT_TELEGRAM_URL = "https://t.me/trygrowing_support";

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

/** Заготовки фраз для первого кадра. Под нишу они дописываются при сборке. */
export const MEME_LINES = [
  "Когда клиент пишет «а можно скидку»",
  "Когда пообещал выложить рилс каждый день",
  "Когда открыл монтаж в одиннадцать вечера",
  "Когда снял сторис, а звук не записался",
];

/** Заготовки фраз для первого кадра по нишам: на них опирается генерация
 *  и они же идут в ролик, если генерация не удалась. До 60 символов. */
export const NICHE_HOOKS: Record<NicheId, { ru: string[]; en: string[] }> = {
  expert: {
    ru: ["Клиенты платят не за час консультации", "Три вопроса, которые я задаю каждому клиенту", "Почему советы из интернета не работают"],
    en: ["Clients don't pay for the hour. Here's what for", "3 questions I ask every new client", "Why free advice online never works"],
  },
  beauty: {
    ru: ["Эта ошибка в уходе старит на пять лет", "Что я никогда не нанесу на лицо", "Уход, который делают все. И зря"],
    en: ["This skincare mistake adds five years", "What I'd never put on my face", "Everyone does this routine. Don't"],
  },
  realty: {
    ru: ["Эту квартиру смотрели сорок раз. Почему не купили", "Не подписывай договор, пока не проверишь это", "Как мы сбили цену на миллион"],
    en: ["40 viewings, no buyer. Here's why", "Don't sign until you check this", "How we cut the price by 10%"],
  },
  auto: {
    ru: ["Не бери этот пробег, даже если дёшево", "Что продавец скрывает под ковриком", "Три минуты, чтобы понять: машина битая"],
    en: ["Skip this mileage, even if it's cheap", "What sellers hide under the floor mat", "3 minutes to spot a crashed car"],
  },
  fitness: {
    ru: ["Ты не толстеешь от еды после шести", "Почему вес возвращается через месяц", "Я перестал считать калории. Вот что вышло"],
    en: ["Eating after 6pm isn't why you gain", "Why the weight comes back in a month", "I stopped counting calories. Result:"],
  },
  food: {
    ru: ["Почему дома кофе не будет как в кафе", "Что мы делаем с тестом за ночь", "Этот десерт заканчивается к обеду"],
    en: ["Why home coffee never tastes like ours", "What we do to the dough overnight", "This dessert sells out by noon"],
  },
};

export const HOOK_MAX = 60;
export type HookLang = "ru" | "en";

export function isNicheId(value: unknown): value is NicheId {
  return typeof value === "string" && NICHES.some((n) => n.id === value);
}

/** Хуки-заготовки под нишу по кругу: запасной путь, когда генерация не ответила. */
export function fallbackHooks(niche: string | null | undefined, lang: HookLang, count: number): string[] {
  const set = NICHE_HOOKS[isNicheId(niche) ? niche : "expert"][lang];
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
