/**
 * Карточки-сценарии нового чата OKI: превью, название, короткая подпись,
 * готовый стартовый запрос в чат и пошаговые вопросы до результата.
 * Без React и сети. Все клиентские тексты: на «ты», короткое тире «-»,
 * без упоминания сторонних сервисов и без слов «тариф» / «Цех».
 */

export type OkiScenarioCategory = "all" | "video" | "content" | "growth";

export type OkiScenarioPreviewId =
  | "backing-video"
  | "yapping"
  | "montage-footage"
  | "neural-video"
  | "script-video"
  | "content-studio"
  | "hooks-30"
  | "carousel"
  | "mediaplan-30"
  | "unpack"
  | "account-audit"
  | "reels-teardown";

export type OkiScenarioOption = {
  id: string;
  label: string;
  hint?: string;
  recommended?: boolean;
};

export type OkiScenarioStep = {
  id: string;
  question: string;
  options: readonly OkiScenarioOption[];
  allowCustom?: boolean;
  customPlaceholder?: string;
};

export type OkiScenarioCard = {
  id: OkiScenarioPreviewId;
  category: Exclude<OkiScenarioCategory, "all">;
  title: string;
  subtitle: string;
  starterPrompt: string;
  introReply: string;
  /** Приветствие для демо-доступа (tier free), если отличается от обычного. */
  demoIntroReply?: string;
  steps: readonly OkiScenarioStep[];
  resultSummary: string;
};

export const OKI_SCENARIO_CATEGORIES: readonly { id: OkiScenarioCategory; label: string }[] = [
  { id: "all", label: "Все" },
  { id: "video", label: "Видео" },
  { id: "content", label: "Контент" },
  { id: "growth", label: "Рост" },
];

export const OKI_SCENARIO_CARDS: readonly OkiScenarioCard[] = [
  {
    id: "backing-video",
    category: "video",
    title: "Видео с подложкой",
    subtitle: "Готовый Reels: фоновое видео, хук и описание",
    starterPrompt: "Собери видео с подложкой и хуком для Reels",
    introReply: "Загрузи видео или фото для подложки или выбери из уже загруженных - дальше выберем тип текста («Простой» или «Сценарный») и соберём ролик прямо здесь.",
    demoIntroReply:
      "Сейчас у тебя демо-доступ: можно бесплатно загрузить до 5 подложек и собрать ролики прямо здесь. Загрузи видео или фото с устройства или выбери из уже загруженных.",
    steps: [
      {
        id: "topic",
        question: "О чём делаем ролик?",
        options: [
          { id: "pain", label: "Боль аудитории", hint: "Ситуация, в которой зритель сразу узнаёт себя", recommended: true },
          { id: "myth", label: "Разрушить миф", hint: "Спорим с популярным заблуждением в твоей нише" },
          { id: "story", label: "Личная история", hint: "Короткий реальный случай с выводом" },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши свою тему ролика...",
      },
      {
        id: "backing",
        question: "Какую подложку возьмём?",
        options: [
          { id: "own", label: "Загружу своё видео", hint: "Прикрепи клип через «+» в поле ввода", recommended: true },
          { id: "library", label: "Подобрать из готовых фонов", hint: "Возьмём подходящий фон из библиотеки xReels" },
          { id: "multi", label: "Сделать с несколькими подложками", hint: "Сразу несколько вариантов под разные фоны" },
        ],
        allowCustom: true,
        customPlaceholder: "Опиши нужный фон...",
      },
      {
        id: "text_mode",
        question: "Какой тип текста сделаем на подложке?",
        options: [
          {
            id: "scenario",
            label: "Сценарный",
            hint: "200-300 знаков с интригой на экране и 5-актная история в описании (1 400 - 1 950 знаков)",
            recommended: true,
          },
          {
            id: "simple",
            label: "Простой",
            hint: "Короткий хук-заголовок на видео и лаконичное описание",
          },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши, какой стиль текста нужен...",
      },
      {
        id: "cta",
        question: "Куда ведём зрителя в конце?",
        options: [
          { id: "keyword", label: "Кодовое слово в комментарии", hint: "Под воронку в директ", recommended: true },
          { id: "follow", label: "Подписка на профиль", hint: "Работа на рост аудитории" },
          { id: "save", label: "Сохранить ролик", hint: "Усиление охватов через сохранения" },
          { id: "none", label: "Без призыва", hint: "Чистый финал без продаж" },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши свой призыв...",
      },
    ],
    resultSummary: "Готовый хук, текст на экран, подобранная подложка и карточка запуска сборки ролика в «Мой контент».",
  },
  {
    id: "yapping",
    category: "video",
    title: "Яппинг",
    subtitle: "Ежедневные разговорные сценарии. Простой онлайн суфлер.",
    starterPrompt: "Сделай сценарий для яппинга, чтобы записать с первого дубля",
    introReply: "Сделаем живой сценарий для яппинга под телесуфлёр. Ответь на 4 вопроса, чтобы попасть точно в твою подачу.",
    steps: [
      {
        id: "angle",
        question: "Какую тему разбираем в яппинге?",
        options: [
          { id: "hot-take", label: "Спорная мысль по моей нише", hint: "Вызывает комментарии и репосты", recommended: true },
          { id: "mistake", label: "Ошибка, на которой теряют деньги", hint: "Чёткая польза и экспертность" },
          { id: "case", label: "Короткий разбор кейса", hint: "Было - стало на реальном примере" },
          { id: "founder", label: "Создатель платформы", hint: "От первого лица про свой продукт с цепляющим хуком" },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши тему яппинга...",
      },
      {
        id: "duration",
        question: "Какая длительность ролика?",
        options: [
          { id: "20s", label: "До 20 секунд (быстрый тезис)", hint: "1 главная мысль без раскачки" },
          { id: "40s", label: "30-45 секунд (стандарт)", hint: "Оптимальный формат для удержания", recommended: true },
          { id: "60s", label: "60 секунд (глубокий разбор)", hint: "Аргументы, пример и вывод" },
        ],
        allowCustom: true,
        customPlaceholder: "Укажи нужную длительность...",
      },
      {
        id: "tone",
        question: "Какая подача тебе ближе?",
        options: [
          { id: "casual", label: "Живой разговор на ходу", hint: "Естественно, как в машине или на прогулке", recommended: true },
          { id: "expert", label: "Спокойный эксперт", hint: "Уверенно, по делу, без лишней суеты" },
          { id: "irony", label: "Дерзко и с иронией", hint: "Короткие рубленые фразы с характером" },
        ],
        allowCustom: true,
        customPlaceholder: "Опиши нужную интонацию...",
      },
      {
        id: "ending",
        question: "Чем закрываем ролик?",
        options: [
          { id: "comment", label: "Вопрос в комментарии", hint: "Поднимает обсуждение под роликом", recommended: true },
          { id: "dm", label: "Кодовое слово в директ", hint: "Переводим зрителя в переписку" },
          { id: "series", label: "Подписка на продолжение", hint: "Заход на серию роликов" },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши свой финал...",
      },
    ],
    resultSummary: "Разговорный текст с паузами для телесуфлёра, 3 варианта первой фразы и переход к записи в «Яппинге».",
  },
  {
    id: "montage-footage",
    category: "video",
    title: "Монтаж из твоих видео",
    subtitle: "Уберёт паузы, добавит субтитры и соберёт динамичный ролик",
    starterPrompt: "Смонтируй динамичный Reels из моих видео",
    introReply: "Разберём твои исходники и соберём план монтажа. Ответь на 4 вопроса, и можно сразу загружать клипы через «+».",
    steps: [
      {
        id: "source",
        question: "Какие исходники у тебя есть?",
        options: [
          { id: "raw-take", label: "Один дубль с речью", hint: "Уберём паузы, слова-паразиты и добавим субтитры", recommended: true },
          { id: "clips", label: "Несколько коротких клипов", hint: "Соберём динамичную нарезку в один ролик" },
          { id: "no-speech", label: "Видео без речи", hint: "Соберём под музыку, хук или отдельную озвучку" },
        ],
        allowCustom: true,
        customPlaceholder: "Опиши свои видеофайлы...",
      },
      {
        id: "style",
        question: "Что добавить в монтаж?",
        options: [
          { id: "expert-cut", label: "Убрать паузы + субтитры + заголовок", hint: "Чистый экспертный монтаж", recommended: true },
          { id: "split", label: "Сплит 50/50 с визуалом сверху", hint: "Говорящая голова внизу, акценты сверху" },
          { id: "dynamic", label: "Субтитры + динамичная музыка", hint: "Бодрый ритм под короткий Reels" },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши пожелания по монтажу...",
      },
      {
        id: "pace",
        question: "Какой темп нарезки выбрать?",
        options: [
          { id: "fast", label: "Быстрый (смена кадра каждые 2-3 сек)", hint: "Максимальное удержание", recommended: true },
          { id: "medium", label: "Средний разговорный", hint: "Комфортный ритм без мельтешения" },
          { id: "calm", label: "Спокойный экспертный", hint: "Плавные склейки и паузы на смыслах" },
        ],
        allowCustom: true,
        customPlaceholder: "Укажи темп...",
      },
      {
        id: "cta",
        question: "Нужен ли финальный экран или призыв?",
        options: [
          { id: "keyword", label: "Да, кодовое слово", hint: "Крупный текст в последние 2 секунды" },
          { id: "follow", label: "Да, подписка", hint: "Короткий призыв подписаться" },
          { id: "clean", label: "Оставить чистый финал", hint: "Заканчиваем на сильной мысли", recommended: true },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши текст финала...",
      },
    ],
    resultSummary: "Посекундный план монтажа, заголовок первого кадра, текст субтитров и карточка подготовки сборки (без автоматического списания).",
  },
  {
    id: "neural-video",
    category: "video",
    title: "Видео с нейросетями",
    subtitle: "Вертикальный ролик по описанию или фото без съёмки",
    starterPrompt: "Создай вертикальное видео с нейросетями по моей идее",
    introReply: "Соберём точный сценарий и параметры кадра для нейровидео. Ответь на 4 вопроса, чтобы результат попал в цель с первой попытки.",
    steps: [
      {
        id: "format",
        question: "Какой ролик создаём?",
        options: [
          { id: "promo", label: "Промо продукта (15 сек)", hint: "Показ выгоды, визуальный хук и призыв", recommended: true },
          { id: "teaser", label: "Кино-тизер запуска", hint: "Атмосферные сцены для прогрева" },
          { id: "scene", label: "Атмосферная сцена под хук", hint: "Визуальный фон под текстовую подачу" },
        ],
        allowCustom: true,
        customPlaceholder: "Опиши идею ролика...",
      },
      {
        id: "refs",
        question: "Есть ли исходные фото или кадры?",
        options: [
          { id: "product-photo", label: "Прикреплю фото продукта / героя", hint: "Сохраним узнаваемость в кадре", recommended: true },
          { id: "from-scratch", label: "Сделаем с нуля по описанию", hint: "Полная генерация по текстовому сценарию" },
          { id: "start-end", label: "Есть стартовый и финальный кадр", hint: "Плавный переход между двумя картинками" },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши, какие материалы есть...",
      },
      {
        id: "visual",
        question: "Какой визуальный стиль берём?",
        options: [
          { id: "cinema", label: "Реалистичное кино 9:16", hint: "Киношный свет, глубина и движение камеры", recommended: true },
          { id: "minimal", label: "Стильный минимализм", hint: "Чистая композиция без визуального шума" },
          { id: "ad", label: "Динамичная реклама", hint: "Крупные планы, акценты, быстрый ритм" },
        ],
        allowCustom: true,
        customPlaceholder: "Опиши желаемый стиль...",
      },
      {
        id: "audio",
        question: "Что делаем со звуком?",
        options: [
          { id: "music", label: "Без речи, под трендовый звук", hint: "Чистый визуал + музыка", recommended: true },
          { id: "vo", label: "Короткая реплика диктора", hint: "Подготовим озвучку на 1-2 фразы" },
          { id: "text", label: "Текстовый хук на экране", hint: "Смысл читается даже без звука" },
        ],
        allowCustom: true,
        customPlaceholder: "Укажи пожелания по звуку...",
      },
    ],
    resultSummary: "Раскадровка по сценам, готовый промпт, параметры 9:16 и карточка подтверждения перед запуском генерации.",
  },
  {
    id: "script-video",
    category: "video",
    title: "Видео по сценарию",
    subtitle: "Ролик с ведущим или аватаром и озвучкой по твоему тексту",
    starterPrompt: "Сделай видео по готовому сценарию с ведущим и субтитрами",
    introReply: "Подготовим ролик по твоему сценарию. Ответь на 4 вопроса, и я соберу финальный текст под тайминг и настройки ведущего.",
    steps: [
      {
        id: "script",
        question: "Есть ли у тебя готовый текст?",
        options: [
          { id: "ready", label: "Вставлю готовый текст", hint: "Отшлифуем ритм и разобьём на кадры", recommended: true },
          { id: "bullets", label: "Есть только тезисы - допиши", hint: "Превращу заметки в живой сценарий" },
          { id: "scratch", label: "Напишем сценарий с нуля", hint: "Соберу текст под твою цель" },
        ],
        allowCustom: true,
        customPlaceholder: "Вставь текст или тезисы...",
      },
      {
        id: "presenter",
        question: "Кто будет в кадре?",
        options: [
          { id: "avatar", label: "Мой аватар / портретное фото", hint: "Сборка через модуль видео с аватаром", recommended: true },
          { id: "self", label: "Запишу сам по сценарию", hint: "Сделаю текст с разметкой под запись" },
          { id: "broll", label: "Только озвучка + видеоряд", hint: "Голос за кадром и смена сцен" },
        ],
        allowCustom: true,
        customPlaceholder: "Опиши ведущего...",
      },
      {
        id: "voice",
        question: "Какой язык и голос берём?",
        options: [
          { id: "ru-own", label: "Русский - мой голос", hint: "Собственная озвучка или клон голоса", recommended: true },
          { id: "ru-pick", label: "Русский - подобрать голос", hint: "Подберём чистый дикторский голос" },
          { id: "en", label: "Английский", hint: "Адаптация текста и озвучки на английский" },
        ],
        allowCustom: true,
        customPlaceholder: "Укажи язык и голос...",
      },
      {
        id: "extras",
        question: "Что добавить к видео?",
        options: [
          { id: "subs-music", label: "Субтитры + лёгкая музыка", hint: "Удобно смотреть и со звуком, и без", recommended: true },
          { id: "subs", label: "Только субтитры", hint: "Чистая подача без фона" },
          { id: "broll-subs", label: "Субтитры + перебивки", hint: "Визуальные акценты по ходу речи" },
        ],
        allowCustom: true,
        customPlaceholder: "Укажи дополнительные элементы...",
      },
    ],
    resultSummary: "Отредактированный сценарий под тайминг, параметры ведущего и озвучки и переход к сборке ролика.",
  },
  {
    id: "content-studio",
    category: "content",
    title: "Контент-студия",
    subtitle: "Из одной идеи - сценарий Reels, подпись и план публикации",
    starterPrompt: "Помоги собрать контент вокруг моей идеи или запуска",
    introReply: "Превратим идею в готовый пакет публикаций. Ответь на 4 вопроса, и я соберу сценарий, подпись и план выхода.",
    steps: [
      {
        id: "subject",
        question: "Что продвигаем и какая главная мысль?",
        options: [
          { id: "launch", label: "Новый продукт или услуга", hint: "Упакуем выгоду в понятный контент", recommended: true },
          { id: "blog", label: "Личный блог и рост подписчиков", hint: "Узнаваемые темы и регулярная подача" },
          { id: "rubric", label: "Экспертная рубрика", hint: "Серия роликов на одну сильную тему" },
        ],
        allowCustom: true,
        customPlaceholder: "Опиши идею или продукт...",
      },
      {
        id: "deliverable",
        question: "Что собрать в первую очередь?",
        options: [
          { id: "reel-caption", label: "Сценарий Reels + подпись", hint: "Готовый пост от хука до призыва", recommended: true },
          { id: "series3", label: "Серия из 3 роликов", hint: "Прогрев: интерес -> доверие -> действие" },
          { id: "reel-carousel", label: "Карусель + Reels на одну тему", hint: "Два формата из одной идеи" },
        ],
        allowCustom: true,
        customPlaceholder: "Укажи нужный формат...",
      },
      {
        id: "audience",
        question: "Кто твоя аудитория?",
        options: [
          { id: "memory", label: "Взять из «Базы знаний о тебе»", hint: "Использую сохранённый портрет аудитории", recommended: true },
          { id: "beginners", label: "Новички в теме", hint: "Простой язык без сложного жаргона" },
          { id: "biz", label: "Предприниматели и эксперты", hint: "Фокус на результат, время и цифры" },
        ],
        allowCustom: true,
        customPlaceholder: "Опиши свою аудиторию...",
      },
      {
        id: "goal",
        question: "Какая главная цель публикации?",
        options: [
          { id: "followers", label: "Новые подписчики", hint: "Охватный хук и понятный повод остаться", recommended: true },
          { id: "leads", label: "Заявки и продажи", hint: "Чёткий оффер и призыв в директ" },
          { id: "saves", label: "Сохранения и репосты", hint: "Плотная польза или точное попадание в эмоцию" },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши свою цель...",
      },
    ],
    resultSummary: "Готовый пакет контента: хуки, сценарий, подпись к посту и кнопка перенести в «Медиаплан».",
  },
  {
    id: "hooks-30",
    category: "content",
    title: "30 цепляющих хуков",
    subtitle: "Банк сильных первых фраз под твою нишу, которые держат внимание",
    starterPrompt: "Напиши 30 цепляющих хуков для Reels в моей нише",
    introReply: "Соберём банк из 30 рабочих хуков под твою аудиторию. Ответь на 3 вопроса, чтобы отсечь шаблонные фразы.",
    steps: [
      {
        id: "niche",
        question: "На какую тему делаем хуки?",
        options: [
          { id: "memory", label: "Взять мою нишу из базы знаний", hint: "Сразу под твой профиль и аудиторию", recommended: true },
          { id: "product", label: "Под конкретный продукт", hint: "Хуки, которые мягко подводят к покупке" },
          { id: "life", label: "Под лайф и личные истории", hint: "Жизненные наблюдения и эмоции" },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши свою тему или нишу...",
      },
      {
        id: "mix",
        question: "Какие типы хуков нужны больше?",
        options: [
          { id: "balanced", label: "Микс: боль + миф + история", hint: "Сбалансированный набор на месяц вперёд", recommended: true },
          { id: "provocation", label: "Провокация и разрушение мифов", hint: "Останавливает скролл с первой секунды" },
          { id: "numbers", label: "Личный опыт и цифры", hint: "Факты, сроки и конкретные кейсы" },
        ],
        allowCustom: true,
        customPlaceholder: "Укажи желаемые форматы хуков...",
      },
      {
        id: "voice",
        question: "Какой тон подачи выбрать?",
        options: [
          { id: "casual", label: "Живой разговорный на «ты»", hint: "Естественно и близко к зрителю", recommended: true },
          { id: "calm", label: "Спокойный экспертный", hint: "Уверенно и без крикливости" },
          { id: "irony", label: "Ироничный и короткий", hint: "Лаконичные фразы до 8-10 слов" },
        ],
        allowCustom: true,
        customPlaceholder: "Опиши нужный стиль речи...",
      },
    ],
    resultSummary: "30 готовых хуков по категориям с возможностью сразу оценить любой вариант и отправить его в «Видео с подложкой».",
  },
  {
    id: "carousel",
    category: "content",
    title: "Карусель в Instagram",
    subtitle: "Слайды с сильной обложкой, логикой и призывом на финальном кадре",
    starterPrompt: "Сделай карусель для Instagram с текстом по слайдам",
    introReply: "Соберём карусель, которую долистывают до последнего слайда. Ответь на 4 вопроса.",
    steps: [
      {
        id: "type",
        question: "Какой формат карусели делаем?",
        options: [
          { id: "howto", label: "Пошаговый разбор", hint: "Чёткая инструкция, которую хочется сохранить", recommended: true },
          { id: "mistakes", label: "Список ошибок", hint: "Быстро цепляет и вызывает отклик" },
          { id: "case", label: "Кейс «было - стало»", hint: "Показывает твой подход на практике" },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши тему карусели...",
      },
      {
        id: "slides",
        question: "Сколько слайдов делаем?",
        options: [
          { id: "6", label: "5-6 слайдов (быстро пролистать)", hint: "Коротко и динамично" },
          { id: "8", label: "7-9 слайдов (глубокий разбор)", hint: "Оптимально для сохранений", recommended: true },
          { id: "10", label: "10 слайдов (полный гайд)", hint: "Максимальная плотность пользы" },
        ],
        allowCustom: true,
        customPlaceholder: "Укажи количество слайдов...",
      },
      {
        id: "visual",
        question: "Какой визуальный стиль ближе?",
        options: [
          { id: "dark", label: "Строгий тёмный минимализм", hint: "Контрастная типографика без лишнего", recommended: true },
          { id: "editorial", label: "Светлая редакционная вёрстка", hint: "Чистый журнальный стиль" },
          { id: "photo", label: "Фото + короткие заголовки", hint: "Живые кадры и крупный текст" },
        ],
        allowCustom: true,
        customPlaceholder: "Опиши стиль слайдов...",
      },
      {
        id: "cta",
        question: "Что ставим на последний слайд?",
        options: [
          { id: "save", label: "Сохрани, чтобы не потерять", hint: "Усиливает охваты карусели", recommended: true },
          { id: "keyword", label: "Напиши кодовое слово", hint: "Перевод в директ или бота" },
          { id: "follow", label: "Подпишись на профиль", hint: "Прирост подписчиков с карусели" },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши свой финал...",
      },
    ],
    resultSummary: "Готовый текст каждого слайда (обложка, смысл, финал), подпись к посту и создание карусели прямо в чате.",
  },
  {
    id: "mediaplan-30",
    category: "content",
    title: "Контент-план на 30 дней",
    subtitle: "Календарь публикаций: тема, формат и хук на каждый день",
    starterPrompt: "Собери мне контент-план на 30 дней для медиаплана",
    introReply: "Составим понятный календарь на месяц, чтобы каждый день было ясно, что снимать. Ответь на 4 вопроса.",
    steps: [
      {
        id: "freq",
        question: "Как часто планируешь публиковать?",
        options: [
          { id: "daily", label: "Каждый день (30 публикаций)", hint: "Максимальный темп роста" },
          { id: "4-5", label: "4-5 раз в неделю", hint: "Золотая середина без выгорания", recommended: true },
          { id: "3", label: "3 раза в неделю", hint: "Стабильный ритм при плотном графике" },
        ],
        allowCustom: true,
        customPlaceholder: "Укажи удобный график...",
      },
      {
        id: "formats",
        question: "Какие форматы включаем в план?",
        options: [
          { id: "mix", label: "Reels + карусели", hint: "Разнообразие и охваты + сохранения", recommended: true },
          { id: "reels", label: "Только Reels (подложки + яппинг)", hint: "Быстрое производство видео" },
          { id: "types", label: "Охватные + экспертные + нарезки", hint: "Баланс всех типов роликов в календаре" },
        ],
        allowCustom: true,
        customPlaceholder: "Укажи нужные форматы...",
      },
      {
        id: "goal",
        question: "Главная цель на ближайшие 30 дней?",
        options: [
          { id: "growth", label: "Рост подписчиков", hint: "Упор на охватные хуки и виральные темы", recommended: true },
          { id: "sales", label: "Прогрев к продаже", hint: "Больше кейсов, смыслов и призывов" },
          { id: "habit", label: "Регулярность без выгорания", hint: "Простые в съёмке форматы" },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши цель на месяц...",
      },
      {
        id: "keywords",
        question: "Встраиваем кодовые слова под посты?",
        options: [
          { id: "all", label: "Да, встроить воронки в комментарии", hint: "Каждый пост ведёт в диалог" },
          { id: "sales-only", label: "Только в продающих постах", hint: "Без перегруза аудитории", recommended: true },
          { id: "none", label: "Без кодовых слов", hint: "Чистый контент и подписки" },
        ],
        allowCustom: true,
        customPlaceholder: "Укажи кодовые слова или оффер...",
      },
    ],
    resultSummary: "Календарь на 30 дней с датами, типами роликов, хуками и переносом в раздел «Медиаплан».",
  },
  {
    id: "unpack",
    category: "growth",
    title: "Экспресс-распаковка",
    subtitle: "Соберёт твою базу знаний: ниша, смыслы, голос и темы",
    starterPrompt: "Проведи экспресс-распаковку и заполни мою базу знаний",
    introReply: "Соберём твой профиль автора за 4 шага, чтобы OKI делал из твоих кадров готовые видео твоим голосом. Поехали.",
    steps: [
      {
        id: "offer",
        question: "Чем ты занимаешься и что продаёшь?",
        options: [
          { id: "services", label: "Услуги / экспертность", hint: "Консультации, сопровождение, наставничество", recommended: true },
          { id: "digital", label: "Онлайн-продукт / обучение", hint: "Курсы, клуб, цифровой сервис" },
          { id: "physical", label: "Физический товар / бренд", hint: "Магазин, производство, локальный бизнес" },
        ],
        allowCustom: true,
        customPlaceholder: "Расскажи в 1-2 фразах о своём деле...",
      },
      {
        id: "audience",
        question: "Кто твой идеальный клиент?",
        options: [
          { id: "biz", label: "Предприниматели и фрилансеры", hint: "Люди, которым важны деньги, клиенты и время" },
          { id: "wide", label: "Широкая аудитория 25-44", hint: "Жизнь, отношения, развитие, повседневные задачи", recommended: true },
          { id: "niche", label: "Узкая профессиональная ниша", hint: "Коллеги и специалисты по конкретной теме" },
        ],
        allowCustom: true,
        customPlaceholder: "Опиши своего зрителя...",
      },
      {
        id: "edge",
        question: "В чём твоя главная фишка или сильный опыт?",
        options: [
          { id: "cases", label: "Личные кейсы и цифры", hint: "Конкретные результаты и практика", recommended: true },
          { id: "view", label: "Нестандартный взгляд", hint: "Своя позиция, отличная от шаблонов рынка" },
          { id: "simple", label: "Простые объяснения сложного", hint: "Умеешь раскладывать по полочкам" },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши про свой опыт...",
      },
      {
        id: "voice",
        question: "Как ты обычно говоришь в кадре?",
        options: [
          { id: "direct", label: "Живо, коротко, без воды", hint: "Разговорно и прямо по делу", recommended: true },
          { id: "calm", label: "Спокойно и уверенно", hint: "Без суеты, тёплая экспертная подача" },
          { id: "humor", label: "С юмором и самоиронией", hint: "Лёгкость, жизненные ситуации, контрасты" },
        ],
        allowCustom: true,
        customPlaceholder: "Опиши свой стиль общения...",
      },
    ],
    resultSummary: "Заполненная «База знаний о тебе» (ниша, аудитория, голос, боли, истории) и первые 3 идеи Reels.",
  },
  {
    id: "account-audit",
    category: "growth",
    title: "Разбор аккаунта",
    subtitle: "Аудит профиля, шапки и роликов + план роста по шагам",
    starterPrompt: "Сделай разбор моего аккаунта и покажи точки роста",
    introReply: "Проверим твой профиль и найдём главные точки роста. Ответь на 3 вопроса, и я соберу конкретный план.",
    steps: [
      {
        id: "target",
        question: "Какой аккаунт разбираем?",
        options: [
          { id: "connected", label: "Подключённый аккаунт", hint: "Возьму данные твоего профиля в xReels", recommended: true },
          { id: "handle", label: "Введу @ник или ссылку Instagram", hint: "Быстрый разбор по открытым данным без подключения" },
          { id: "describe", label: "Опишу аккаунт словами", hint: "Если профиль пока закрыт или на старте" },
        ],
        allowCustom: true,
        customPlaceholder: "Вставь @ник или ссылку на профиль...",
      },
      {
        id: "focus",
        question: "Что важнее проверить сейчас?",
        options: [
          { id: "full", label: "Полный аудит + план на 30 дней", hint: "Шапка, ролики, подача и конкретные шаги", recommended: true },
          { id: "bio", label: "Упаковка профиля (шапка и ссылки)", hint: "5 вариантов шапки и структура хайлайтов" },
          { id: "views", label: "Почему не растут просмотры Reels", hint: "Разбор хуков, темпа и удержания" },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши, что волнует больше всего...",
      },
      {
        id: "goal",
        question: "Какая главная цель у профиля?",
        options: [
          { id: "subs", label: "Подписчики из Reels", hint: "Конверсия зрителя в подписку", recommended: true },
          { id: "dm", label: "Заявки в директ", hint: "Понятный путь от ролика к покупке" },
          { id: "brand", label: "Узнаваемость личного бренда", hint: "Единый стиль и запоминаемость" },
        ],
        allowCustom: true,
        customPlaceholder: "Укажи свою цель...",
      },
    ],
    resultSummary: "Разбор шапки и последних роликов, 3 главные точки роста, 5 вариантов шапки профиля и план действий.",
  },
  {
    id: "reels-teardown",
    category: "growth",
    title: "Разбор чужого Reels",
    subtitle: "Разложит вирусный ролик на хук, темп и структуру под твою нишу",
    starterPrompt: "Разбери вирусный Reels и адаптируй его под мою нишу",
    introReply: "Разберём, почему ролик залетел, и переложим механику на твой блог. Ответь на 3 вопроса.",
    steps: [
      {
        id: "source",
        question: "Как передашь ролик для разбора?",
        options: [
          { id: "file", label: "Загружу файл видео через «+»", hint: "Подойдёт MP4, MOV или WEBM - самый надёжный способ", recommended: true },
          { id: "text", label: "Опишу ролик в 2 строчках", hint: "Расскажи сюжет, хук и концовку - разберём сразу" },
          { id: "link", label: "Вставлю ссылку на Instagram / TikTok", hint: "Если ссылка не откроется - разберём по файлу или описанию" },
        ],
        allowCustom: true,
        customPlaceholder: "Вставь ссылку на ролик или опиши его...",
      },
      {
        id: "extract",
        question: "Что именно нужно вытащить из ролика?",
        options: [
          { id: "full", label: "Полный разбор + мой сценарий", hint: "Механика удержания и готовая адаптация", recommended: true },
          { id: "hook", label: "Только хук и первые 3 секунды", hint: "5 похожих заходов под мою тему" },
          { id: "structure", label: "Структуру монтажа и удержания", hint: "Ритм сцен, акценты и финальный поворот" },
        ],
        allowCustom: true,
        customPlaceholder: "Укажи, что разобрать подробнее...",
      },
      {
        id: "adapt",
        question: "Под какой формат адаптируем?",
        options: [
          { id: "backing", label: "Видео с подложкой", hint: "Быстрая сборка с фоном и хуком", recommended: true },
          { id: "yapping", label: "Яппинг (разговорный)", hint: "Живой монолог в кадре" },
          { id: "promo", label: "Короткий промо-ролик", hint: "Динамичная подача под продукт" },
        ],
        allowCustom: true,
        customPlaceholder: "Напиши желаемый формат...",
      },
    ],
    resultSummary: "Разбор механики удержания (хук, темп, визуал, финал) и готовый адаптированный сценарий под твою нишу.",
  },
];

export function filterScenarioCards(category: OkiScenarioCategory): readonly OkiScenarioCard[] {
  if (category === "all") return OKI_SCENARIO_CARDS;
  return OKI_SCENARIO_CARDS.filter((card) => card.category === category);
}

export function getScenarioCardById(id: OkiScenarioPreviewId): OkiScenarioCard | undefined {
  return OKI_SCENARIO_CARDS.find((card) => card.id === id);
}

export function formatScenarioAnswersBrief(
  card: OkiScenarioCard,
  answers: Record<string, string>,
  note?: string,
): string {
  const lines: string[] = [`Сценарий: ${card.title}`];
  for (const step of card.steps) {
    const val = (answers[step.id] ?? "").trim();
    lines.push(`- ${step.question} ${val || "Пропущено"}`);
  }
  const extra = (note ?? "").trim();
  if (extra) {
    lines.push(`- Дополнительно: ${extra}`);
  }
  return lines.join("\n");
}

/**
 * Распознаёт структурированный бриф пошагового сценария OKI, собранный через formatScenarioAnswersBrief.
 * Возвращает карточку сценария, если сообщение начинается с «Сценарий: <название>» и содержит строки ответов «- ...».
 */
export function parseScenarioBriefCard(text: string): OkiScenarioCard | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith("Сценарий:")) return null;
  const firstNl = trimmed.indexOf("\n");
  if (firstNl < 0) return null;
  const title = trimmed.slice("Сценарий:".length, firstNl).trim();
  const rest = trimmed.slice(firstNl + 1).trim();
  if (!rest.startsWith("- ")) return null;
  return OKI_SCENARIO_CARDS.find((card) => card.title === title) ?? null;
}

export function isScenarioAnswersBrief(text: string): boolean {
  return parseScenarioBriefCard(text) !== null;
}

/**
 * Дополнительное правило системного промпта для ответа на завершённый пошаговый сценарий.
 * OKI делает всё внутри чата, не отправляет в другие разделы и не подменяет результат рассказом о подписке.
 */
export function scenarioBriefPromptRule(card: OkiScenarioCard, lang: "ru" | "en" = "ru"): string {
  if (lang === "en") {
    const specific =
      card.id === "yapping"
        ? "Write a ready-to-read spoken teleprompter script with short pauses (...) matching the chosen topic, length, tone, and ending, plus 3 opening line options. If the chosen topic is «Создатель платформы», write in the first person as the founder of the user's own product or platform (use real product details from the profile and memory, e.g. the platform they build), with a sharp hook in the first 2-3 seconds, 3-4 dense blocks and a natural CTA, without advertising clichés."
        : `Deliver the finished result for "${card.title}" directly in this chat following every chosen answer.`;
    return [
      `The user just completed the step-by-step scenario "${card.title}" and sent their answers.`,
      `Always set intent="help" and ${specific}`,
      "Do not talk about xReels subscription, prices, or limits: any mention of subscription/follow in the user's answers is a viewer CTA for their own video, not a billing question.",
      "Do everything inside this chat and do not send the user to other dashboard sections or include cabinet links.",
      "Do not append [[oki-next:...]] tags.",
    ].join(" ");
  }
  const specific =
    card.id === "yapping"
      ? "Выдай готовый разговорный текст для телесуфлёра с короткими паузами (разбей по фразам с паузами «...») строго под выбранную тему, длительность, подачу и финал ролика, плюс 3 варианта первой фразы. Не пиши про хуки-подложки и не пересказывай чужой формат. Если выбрана тема «Создатель платформы» - пиши от первого лица создателя продукта или платформы пользователя (бери реальные детали продукта из профиля и памяти, без рекламного канцелярита и выдуманных цифр): цепляющий хук в первые 2-3 секунды (закулисье запуска, нестандартная мысль, контраст, факап или инсайт, цифра, провокационный вопрос), потом 3-4 плотных смысловых блока и естественный призыв в конце."
      : `Выдай готовый результат для сценария «${card.title}» строго по всем выбранным ответам пользователя. Ориентир по сути: ${card.resultSummary}`;
  return [
    `Пользователь завершил пошаговый сценарий «${card.title}» и прислал выбранные параметры.`,
    `Всегда ставь intent="help" и выполни задачу сразу прямо в этом чате. ${specific}`,
    "Не рассказывай про подписку xReels, цены, лимиты или бесплатные подложки: слово «подписка» в ответах пользователя означает призыв зрителей подписаться на его профиль или продолжение, а не вопрос о платной версии.",
    "Делай всё внутри этого чата, не отправляй пользователя в другие разделы кабинета и не вставляй ссылки вида [Название](cabinet:...).",
    "Не добавляй в конце метку [[oki-next:...]].",
  ].join(" ");
}
