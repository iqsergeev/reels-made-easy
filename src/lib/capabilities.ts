/**
 * Блок «Возможности xReels» под чатом на стартовом экране (новый чат, OKI).
 * ВСЕ тексты карточек - только в этом массиве (CAPABILITIES) и в CAPABILITIES_TEXT:
 * чтобы поменять формулировки, правь только этот файл.
 * Правила: «ты», только короткое тире, без названий сторонних сервисов, не «тарифы», не «продюсер».
 * Клик по карточке только открывает раздел или редактор, платную генерацию не запускает.
 */

export type CapabilityCategory = "video" | "images" | "carousels" | "modules" | "other";

/** Куда ведёт карточка. «soon» - карточка без перехода, с отметкой «скоро». */
export type CapabilityRoute =
  | { type: "kind"; kind: "backing" | "images" | "neural" | "carousels" }
  | { type: "module"; module: "heygen" | "elevenlabs" }
  | { type: "section"; id: "unpack" | "mediaplan" }
  | { type: "oki" }
  | { type: "soon" };

/** Имя иконки (lucide), её выбирает вёрстка. */
export type CapabilityIcon =
  | "clapperboard"
  | "image"
  | "gallery"
  | "film"
  | "avatar"
  | "mic"
  | "hooks"
  | "memory"
  | "calendar"
  | "oki"
  | "trend";

export type Capability = {
  id: string;
  category: CapabilityCategory;
  title: string;
  description: string;
  /** Короткая отметка на карточке: «Новое», «Скоро». */
  badge?: "new" | "soon";
  route: CapabilityRoute;
  icon: CapabilityIcon;
};

/** Подписи блока, вкладок и отметок. */
export const CAPABILITIES_TEXT = {
  title: "Возможности xReels",
  subtitle: "Выбери, что хочешь сделать - откроется нужный раздел.",
  tabsLabel: "Категории возможностей",
  tabs: {
    all: "Все",
    video: "Видео",
    images: "Картинки",
    carousels: "Карусели",
    modules: "Модули",
    other: "Ещё",
  } satisfies Record<"all" | CapabilityCategory, string>,
  badges: { new: "Новое", soon: "Скоро" } satisfies Record<"new" | "soon", string>,
};

/** Вкладки фильтра (категория «other» показывается только во «Все»). */
export const CAPABILITY_TABS = ["all", "video", "images", "carousels", "modules"] as const;
export type CapabilityTab = (typeof CAPABILITY_TABS)[number];

export const CAPABILITIES: Capability[] = [
  {
    id: "neural-video",
    category: "video",
    title: "Видео с нейросетями",
    description: "Опиши сцену словами - нейросеть нарисует короткий клип.",
    route: { type: "kind", kind: "neural" },
    icon: "clapperboard",
  },
  {
    id: "backing-video",
    category: "video",
    title: "Ролики с подложкой",
    description: "Твоё видео и цепляющий текст сверху - собираем пачкой.",
    route: { type: "kind", kind: "backing" },
    icon: "film",
  },
  {
    id: "hooks",
    category: "video",
    title: "Хуки и сценарии",
    description: "Заголовки и сценарии, на которых хочется досмотреть до конца.",
    route: { type: "kind", kind: "backing" },
    icon: "hooks",
  },
  {
    id: "images",
    category: "images",
    title: "Картинки",
    description: "Картинка с сильным заголовком для поста или обложки.",
    route: { type: "kind", kind: "images" },
    icon: "image",
  },
  {
    id: "carousels",
    category: "carousels",
    title: "Карусели",
    description: "Мысль по шагам: слайды с фонами от нейросети.",
    badge: "new",
    route: { type: "kind", kind: "carousels" },
    icon: "gallery",
  },
  {
    id: "avatar",
    category: "modules",
    title: "Видео с аватаром",
    description: "Говорящий аватар в кадре без съёмки: вставь текст, субтитры добавятся сами.",
    badge: "new",
    route: { type: "module", module: "heygen" },
    icon: "avatar",
  },
  {
    id: "voice",
    category: "modules",
    title: "Голос для аватара",
    description: "Подключи свои голоса и выбирай, кто озвучит ролик.",
    badge: "new",
    route: { type: "module", module: "elevenlabs" },
    icon: "mic",
  },
  {
    id: "memory",
    category: "other",
    title: "Разбор аккаунта",
    description: "Разберём твой Instagram и соберём бренд-профиль: что заходит, для кого и каким тоном.",
    route: { type: "section", id: "unpack" },
    icon: "memory",
  },
  {
    id: "mediaplan",
    category: "other",
    title: "Медиаплан",
    description: "Расписание публикаций: что и когда выходит в твоих аккаунтах.",
    route: { type: "section", id: "mediaplan" },
    icon: "calendar",
  },
  {
    id: "oki",
    category: "other",
    title: "OKI - контент-ассистент",
    description: "Спроси про идею, сценарий или ролик - ответ в чате выше.",
    route: { type: "oki" },
    icon: "oki",
  },
  {
    id: "trends",
    category: "other",
    title: "В тренде",
    description: "Ролики, которые сейчас набирают просмотры.",
    badge: "soon",
    route: { type: "soon" },
    icon: "trend",
  },
];

/** Карточки выбранной вкладки: «Все» - все, остальные - своя категория. */
export function capabilitiesForTab(tab: CapabilityTab, list: readonly Capability[] = CAPABILITIES): Capability[] {
  return tab === "all" ? [...list] : list.filter((c) => c.category === tab);
}
