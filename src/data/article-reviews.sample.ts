/**
 * ПРИМЕРЫ отзывов для блока отзывов в статьях (/guides/...).
 *
 * ВНИМАНИЕ: все отзывы ниже ВЫДУМАНЫ для макета. Это не отзывы реальных клиентов,
 * поэтому блок выключен на сайте (REVIEWS_ENABLED = false в src/lib/article-reviews.ts)
 * и виден только в режиме предпросмотра ?reviews_preview=1.
 *
 * Когда появятся настоящие отзывы: замени этот список (или заведи рядом
 * article-reviews.ts с реальными данными и переключи импорт в src/lib/article-reviews.ts),
 * затем поставь REVIEWS_ENABLED = true.
 *
 * Правила текста: только короткое тире "-", без выдуманных цифр и роста подписчиков,
 * без названий сторонних сервисов.
 */

export type ReviewTopic =
  | "hooks"
  | "ideas"
  | "editing"
  | "autopost"
  | "growth"
  | "business"
  | "expert"
  | "faceless"
  | "formats";

export type ArticleReview = {
  id: string;
  /** Имя (и первая буква фамилии, если есть). */
  name: string;
  /** Ниша или роль. */
  role: string;
  text: string;
  /** Темы, к которым отзыв подходит лучше всего. */
  topics: ReviewTopic[];
  /** Части slug статей, к которым автор подходит по нише (например «psiholog»). */
  niches?: string[];
};

export const SAMPLE_ARTICLE_REVIEWS: ArticleReview[] = [
  {
    id: "marina-fitness",
    name: "Марина",
    role: "фитнес-тренер",
    text: "Раньше я подолгу придумывала первую фразу для ролика. Теперь беру готовые хуки под свою нишу и за вечер собираю ролики на неделю вперёд.",
    topics: ["hooks", "expert"],
    niches: ["fitnes"],
  },
  {
    id: "dmitry-coach",
    name: "Дмитрий К.",
    role: "коуч по карьере",
    text: "Мне нравится, что не нужно сидеть в монтаже. Загружаю видео, выбираю вариант - и ролик готов. Освободилось время на клиентов.",
    topics: ["editing", "expert"],
  },
  {
    id: "olga-salon",
    name: "Ольга",
    role: "владелица салона красоты",
    text: "Между клиентами нет времени думать о контенте. Ставлю публикации по расписанию заранее и спокойно работаю.",
    topics: ["autopost", "business"],
  },
  {
    id: "anna-psychologist",
    name: "Анна",
    role: "психолог",
    text: "Боялась камеры и не знала, о чём говорить. Идеи и сценарии под мою тему помогли начать выкладывать ролики регулярно.",
    topics: ["ideas", "expert", "faceless"],
    niches: ["psiholog"],
  },
  {
    id: "kirill-blogger",
    name: "Кирилл",
    role: "блогер",
    text: "Удобно делать ролики сразу для нескольких площадок из одного видео. Меньше рутины, больше времени на сами идеи.",
    topics: ["autopost", "formats"],
  },
  {
    id: "elena-nutrition",
    name: "Елена",
    role: "нутрициолог",
    text: "Хуки стали короче и понятнее, и мне самой нравится, как звучит начало ролика.",
    topics: ["hooks", "growth"],
    niches: ["nutriciolog"],
  },
  {
    id: "sergey-realtor",
    name: "Сергей",
    role: "риелтор",
    text: "Снимаю объекты на телефон, а дальше сервис собирает ролик с текстом на экране. Получается аккуратно и без сложных программ.",
    topics: ["editing", "business"],
    niches: ["rieltor"],
  },
  {
    id: "anastasia-nails",
    name: "Анастасия",
    role: "мастер маникюра",
    text: "Формат «до и после» стал моим любимым. Показываю работы, а подпись и хук подбираются быстро.",
    topics: ["formats", "business"],
    niches: ["manikyur"],
  },
  {
    id: "irina-cosmetologist",
    name: "Ирина",
    role: "косметолог",
    text: "Раньше выкладывала ролики от случая к случаю. Теперь у меня есть календарь публикаций, и я держу ритм без стресса.",
    topics: ["autopost", "growth"],
    niches: ["kosmetolog"],
  },
  {
    id: "pavel-lawyer",
    name: "Павел",
    role: "юрист",
    text: "Сложные темы трудно объяснить коротко. Готовые сценарии помогают разложить мысль по шагам и уложиться в минуту.",
    topics: ["ideas", "expert"],
    niches: ["yurist"],
  },
  {
    id: "alina-cafe",
    name: "Алина",
    role: "владелица кофейни",
    text: "Снимаем зал и десерты на телефон, а ролики собираются сами. Гостям нравится атмосфера, а у нас больше времени на работу.",
    topics: ["business", "faceless"],
    niches: ["restoran|kofeyn"],
  },
  {
    id: "maxim-expert",
    name: "Максим",
    role: "эксперт по маркетингу",
    text: "Пользуюсь, чтобы быстро проверять разные начала ролика. Так проще понять, какой хук цепляет мою аудиторию.",
    topics: ["hooks", "growth", "formats"],
  },
];
