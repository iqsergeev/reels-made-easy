/** Контент кабинета: ниши, периоды, демо-данные.
 *  Правится здесь, а не в компонентах. */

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
    placeholders: ["Уход и процедуры", "Женщинам 30–45, которые…"],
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
  "Например: женщинам 30–45",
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
  "Партия рилс за две минуты. Без монтажёра",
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
export const SLOT_TIMES = ["12:00", "16:30", "20:00"];

export const HOOK_STATS = [
  { hook: "Я больше не снимаю…", width: "40%", winner: false },
  { hook: "Партия рилс за две минуты", width: "88%", winner: true },
  { hook: "Этот рилс смонтировал не я", width: "35%", winner: false },
  { hook: "Монтаж за 0 ₽", width: "55%", winner: false },
  { hook: "Один кадр = 5 рилс", width: "48%", winner: false },
];

/** Бриф заполняется один раз и дальше кормит все хуки и подписи. */
export type Brief = {
  niche: NicheId | "";
  product: string;
  audience: string;
  codeWord: string;
  tone: "ty" | "vy";
};

export const EMPTY_BRIEF: Brief = {
  niche: "",
  product: "",
  audience: "",
  codeWord: "",
  tone: "ty",
};

/** Экраны кабинета. Онбординг показывается один раз, пока ниша не выбрана. */
export type Screen =
  "onboard" | "start" | "queued" | "magic" | "done" | "memes" | "calendar" | "settings";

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
