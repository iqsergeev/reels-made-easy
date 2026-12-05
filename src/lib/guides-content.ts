/**
 * Статьи и FAQ для поиска и ИИ-ассистентов (GEO/AEO): /guides, /faq и английские /en/guides, /en/faq.
 * Правила текста: только короткое тире "-", обращение на «ты», без названий сторонних сервисов,
 * только реальные возможности продукта, без выдуманных цифр, отзывов и кейсов.
 */

export type GuideLang = "ru" | "en";

export type GuideSection = {
  h: string;
  p?: string[];
  list?: string[];
};

export type GuideStep = { name: string; text: string };

export type GuideFaq = { q: string; a: string };

export type Guide = {
  slug: string;
  lang: GuideLang;
  /** <title> */
  title: string;
  description: string;
  h1: string;
  /** Короткий прямой ответ в начале страницы. */
  lead: string;
  sections: GuideSection[];
  howTo?: { name: string; description: string; steps: GuideStep[] };
  faq: GuideFaq[];
  related: string[];
  /** Пара на другом языке (slug), для hreflang. */
  alternate?: string;
  keywords: string[];
};

export const GUIDES_UPDATED = "2026-12-05";

export const RU_DISCLAIMER =
  "Instagram и Facebook - продукты компании Meta, деятельность которой признана экстремистской и запрещена на территории РФ.";

const RU_GUIDES: Guide[] = [
  {
    slug: "kak-uvelichit-ohvaty-v-instagram",
    lang: "ru",
    alternate: "how-to-increase-instagram-reach",
    title: "Как увеличить охваты в Instagram: Reels, хуки и регулярность - xReels",
    description:
      "Почему падают охваты в Instagram и что реально помогает их поднять: Reels для новой аудитории, хук в первые секунды, регулярные публикации и пробные ролики.",
    h1: "Как увеличить охваты в Instagram",
    lead: "Охваты в Instagram сейчас растут в основном за счёт Reels: их показывают людям, которые на тебя ещё не подписаны. Чтобы охваты росли стабильно, нужны три вещи - цепляющий хук в первые секунды, регулярные публикации и тест разных вариантов, чтобы понять, что заходит твоей аудитории.",
    keywords: ["увеличить охваты в инстаграм", "как поднять охваты", "упали охваты", "охваты reels", "как попасть в рекомендации"],
    sections: [
      {
        h: "Почему охваты падают",
        p: [
          "Обычные посты и сторис видят в основном текущие подписчики, и то не все. Если публиковаться редко, тебя показывают всё реже. Ещё одна частая причина - ролики, которые смотрят пару секунд и листают дальше: короткий просмотр говорит алгоритму, что видео не интересно.",
          "Хорошая новость: охват Reels слабо зависит от числа подписчиков. Даже новый аккаунт может получить просмотры, если ролик удерживает внимание.",
        ],
      },
      {
        h: "Что реально поднимает охваты",
        list: [
          "Reels вместо статичных постов. Короткое вертикальное видео 9:16 - главный формат для рекомендаций.",
          "Хук в первые 1-2 секунды. Фраза на экране, в которой зритель узнаёт себя, решает, досмотрят ли ролик.",
          "Регулярность. Несколько роликов в неделю дают больше шансов попасть в рекомендации, чем один идеальный ролик в месяц.",
          "Тест вариантов. Один и тот же кадр с разными хуками показывает, какая подача работает.",
          "Пробные Reels. В Instagram можно выпускать ролики, которые сначала видят только неподписанные люди, - так хуки тестируются без риска для ленты.",
        ],
      },
      {
        h: "Где взять столько роликов",
        p: [
          "Главное препятствие - время. Снимать говорящую голову и монтировать каждый ролик тяжело, поэтому публикации быстро становятся редкими.",
          "Работающий подход - собирать ролики из того, что уже снято: прогулки, поездки, рабочие моменты из галереи телефона. Кадр служит подложкой, а смысл несёт хук текстом на экране. Один кадр с разными хуками даёт несколько разных роликов.",
        ],
      },
      {
        h: "Как с этим помогает xReels",
        p: [
          "xReels - сервис, который делает эту работу за тебя. Ты загружаешь видео из галереи, сервис разбирает их по сюжетам и убирает дубли, тёмные и размытые кадры. Потом один раз спрашивает, про что твой блог, пишет хуки под твою нишу по механикам роликов-миллионников и собирает готовые Reels: текст стоит в безопасной зоне и не перекрывает лицо.",
          "Если подключить Instagram, автопилот сам публикует ролики по календарю и подбирает музыку. По умолчанию ролики выходят пробными Reels и переносятся в ленту, если зашли. Подключение идёт через официальный API, пароль от аккаунта не нужен.",
        ],
      },
      {
        h: "Чек-лист на неделю",
        list: [
          "Выбери 10-20 коротких вертикальных видео из галереи.",
          "Сформулируй, для кого твой блог и с какой задачей к тебе приходят.",
          "Напиши 5-10 хуков под эту задачу или поручи это сервису.",
          "Выпускай хотя бы один Reels в день.",
          "Через неделю посмотри, какие ролики досматривают дольше, и сделай больше вариантов вокруг лучших.",
        ],
      },
    ],
    faq: [
      {
        q: "Сколько Reels нужно выкладывать, чтобы росли охваты?",
        a: "Точного числа нет, но регулярность важнее идеальности. Ориентир - от нескольких роликов в неделю до одного в день. Если на это нет времени, ролики можно собрать пачкой заранее и поставить в расписание.",
      },
      {
        q: "Влияет ли число подписчиков на охват Reels?",
        a: "Слабо. Reels показывают в рекомендациях людям, которые на тебя не подписаны, поэтому охват зависит прежде всего от того, досматривают ли ролик.",
      },
      {
        q: "Можно ли поднять охваты, не снимая себя на камеру?",
        a: "Да. Ролик может состоять из кадра из галереи и хука текстом на экране, без лица и озвучки. Так устроены ролики в xReels.",
      },
      {
        q: "Что такое пробные Reels?",
        a: "Это режим Instagram, при котором ролик сначала показывают только тем, кто на тебя не подписан. Если он заходит, его переносят в основную ленту. В xReels этот режим стоит по умолчанию, а перенос в ленту происходит автоматически.",
      },
    ],
    related: ["kak-nabrat-podpischikov-v-instagram", "huki-dlya-rils", "kak-sdelat-rils"],
  },
  {
    slug: "kak-nabrat-podpischikov-v-instagram",
    lang: "ru",
    title: "Как набрать подписчиков в Instagram без рекламы - xReels",
    description:
      "Откуда берутся живые подписчики в Instagram: Reels для новой аудитории, понятный профиль, регулярные публикации. Почему не стоит покупать подписчиков.",
    h1: "Как набрать подписчиков в Instagram",
    lead: "Подписчики в Instagram приходят, когда новый человек видит твой ролик, узнаёт в нём себя и заходит в профиль. Поэтому рост начинается с охватов через Reels, а продолжается понятным профилем: из шапки должно быть сразу ясно, кто ты и чем полезен.",
    keywords: ["набрать подписчиков в инстаграм", "как набрать подписчиков", "раскрутка инстаграм", "подписчики без рекламы"],
    sections: [
      {
        h: "Откуда берутся новые подписчики",
        p: [
          "Большинство новых людей приходит из рекомендаций Reels. Сторис и посты видят те, кто уже подписан, поэтому для роста нужен формат, который показывают незнакомым людям.",
          "Ролик должен дать зрителю причину остаться: узнаваемую ситуацию, пользу или интригу. Хук отвечает за то, досмотрят ли видео, а профиль - за то, подпишутся ли после него.",
        ],
      },
      {
        h: "Что сделать с профилем",
        list: [
          "Имя и шапка: кто ты, кому помогаешь и что получит подписчик.",
          "Закреплённые ролики: 2-3 видео, по которым понятна твоя тема.",
          "Один призыв к действию: подписка, сообщение в директ или кодовое слово в комментариях.",
        ],
      },
      {
        h: "Почему не стоит покупать подписчиков",
        p: [
          "Купленные и ботовые аккаунты не смотрят ролики и не взаимодействуют с ними. Это снижает вовлечённость, и рекомендации работают хуже. Живые подписчики из Reels приходят медленнее, зато остаются и становятся клиентами.",
        ],
      },
      {
        h: "Регулярность важнее вирусности",
        p: [
          "Один залетевший ролик даёт всплеск, а стабильный поток роликов даёт постоянный приток людей. Удобнее всего готовить ролики пачкой на неделю или месяц и выпускать их по расписанию.",
        ],
      },
      {
        h: "Как в этом помогает xReels",
        p: [
          "xReels собирает Reels из видео, которые уже есть у тебя в галерее: пишет хуки под твою нишу, ставит их на подложки и складывает готовые ролики в библиотеку. Автопилот выпускает их по календарю в Instagram, а если нужно, ещё в TikTok и Facebook. В подпись можно добавить кодовое слово, чтобы зрители писали его в комментариях.",
          "Первые три ролика собираются бесплатно, карта не нужна.",
        ],
      },
    ],
    faq: [
      {
        q: "Как быстро набрать подписчиков в Instagram?",
        a: "Быстрых честных способов нет, но самый короткий путь - много Reels с сильными хуками для новой аудитории. Чем больше роликов выходит, тем больше шансов, что часть из них попадёт в рекомендации.",
      },
      {
        q: "Можно ли набрать подписчиков без рекламы?",
        a: "Да, за счёт рекомендаций Reels. Реклама ускоряет процесс, но не обязательна.",
      },
      {
        q: "Нужно ли показывать лицо, чтобы набрать подписчиков?",
        a: "Нет. Многие блоги растут на роликах с кадрами из жизни и текстом на экране. Лицо помогает доверию, но для старта хватает подложек и хуков.",
      },
      {
        q: "Что выкладывать, если нечего снимать?",
        a: "Загляни в галерею: поездки, прогулки, кофе, природа, рабочий процесс. Эти кадры подходят как подложки, а смысл несёт текст на экране.",
      },
    ],
    related: ["kak-uvelichit-ohvaty-v-instagram", "video-dlya-socsetey-bez-lica", "avtoposting-rils"],
  },
  {
    slug: "kak-nabrat-podpischikov-v-tiktok",
    lang: "ru",
    alternate: "how-to-get-tiktok-followers",
    title: "Как набрать подписчиков в TikTok: рекомендации, хуки, частота - xReels",
    description:
      "Как TikTok решает, кому показать видео, и что помогает набрать подписчиков: одна тема, хук в первую секунду, частые публикации и серии роликов.",
    h1: "Как набрать подписчиков в TikTok",
    lead: "В TikTok подписчиков приносит лента рекомендаций: каждое новое видео сначала показывают небольшой группе людей, и если его досматривают, показ расширяется. Поэтому важны хук в первую секунду, частые публикации и одна понятная тема аккаунта.",
    keywords: ["набрать подписчиков в тикток", "как попасть в рекомендации тикток", "раскрутка тикток", "просмотры тикток"],
    sections: [
      {
        h: "Как TikTok решает, кому показать видео",
        p: [
          "Новое видео сначала показывают небольшой аудитории. Если люди досматривают, пересматривают, ставят лайки и пишут комментарии, его показывают дальше. Число подписчиков на старте почти не важно, поэтому новый аккаунт тоже может набрать просмотры.",
        ],
      },
      {
        h: "Что помогает набрать подписчиков",
        list: [
          "Одна тема. Когда ролики про одно и то же, алгоритму проще найти твою аудиторию, а зрителю понятно, зачем подписываться.",
          "Хук в первую секунду: вопрос, узнаваемая ситуация или неожиданное утверждение текстом на экране.",
          "Частота. В TikTok нормально выпускать по ролику в день и чаще.",
          "Серии. Связанные ролики дают повод подписаться, чтобы не пропустить продолжение.",
          "Ответы на комментарии. Вопросы зрителей - готовые темы для следующих видео.",
        ],
      },
      {
        h: "Одни и те же ролики для TikTok и Reels",
        p: [
          "Форматы почти совпадают: короткое вертикальное видео 9:16 с текстом на экране. Один и тот же ролик можно выпускать и в TikTok, и в Instagram, так охват складывается из двух площадок.",
        ],
      },
      {
        h: "Как в этом помогает xReels",
        p: [
          "xReels собирает вертикальные ролики с хуками из твоих видео из галереи и публикует их по расписанию в TikTok и Instagram. Аккаунтов можно подключить сколько нужно, ролики выходят в каждый. Снимать заново и монтировать не нужно, всё работает в браузере, в том числе с телефона.",
        ],
      },
    ],
    faq: [
      {
        q: "Сколько видео выкладывать в TikTok?",
        a: "Чем чаще, тем больше попыток попасть в рекомендации. Ориентир - от одного видео в день. Главное - не пропадать надолго.",
      },
      {
        q: "Можно ли выкладывать в TikTok те же ролики, что и в Reels?",
        a: "Да, формат одинаковый. Удобно, когда один сервис публикует ролик сразу в обе соцсети, как это делает автопилот xReels.",
      },
      {
        q: "Почему видео в TikTok не набирают просмотры?",
        a: "Частые причины - слабое начало, из-за которого видео сразу листают, нарушение правил площадки или слишком редкие публикации. Начни с хука в первую секунду и регулярности.",
      },
      {
        q: "Нужны ли голос и лицо в TikTok?",
        a: "Нет. Многие аккаунты растут на видео с текстом на экране и музыкой.",
      },
    ],
    related: ["kak-sdelat-rils", "huki-dlya-rils", "avtoposting-rils"],
  },
  {
    slug: "kak-sdelat-rils",
    lang: "ru",
    alternate: "how-to-make-reels-without-filming",
    title: "Как сделать Reels без съёмки и монтажа: пошаговая инструкция - xReels",
    description:
      "Из чего состоит хороший Reels, как сделать его вручную и как собрать сразу пачку роликов из видео в галерее без съёмки, монтажа и озвучки.",
    h1: "Как сделать Reels без съёмки и монтажа",
    lead: "Чтобы сделать Reels, не нужно снимать себя и сидеть в монтажке. Достаточно короткого вертикального видео из галереи как подложки и хука - цепляющей фразы текстом на экране. Ниже - как сделать такой ролик вручную и как собрать сразу пачку в xReels.",
    keywords: ["как сделать рилс", "как сделать reels", "рилс без монтажа", "рилс из фото и видео", "сделать рилс с телефона"],
    sections: [
      {
        h: "Из чего состоит хороший Reels",
        list: [
          "Подложка - короткое вертикальное видео 9:16: прогулка, процесс работы, вид из окна.",
          "Хук - фраза на экране в первые секунды, которая останавливает скролл.",
          "Текст в безопасной зоне - не под кнопками и подписью Instagram и не поверх лица.",
          "Музыка - трендовый трек или спокойный фон.",
          "Подпись - пара строк с пользой и призывом: подписаться или написать кодовое слово.",
        ],
      },
      {
        h: "Как сделать Reels вручную",
        p: [
          "Открываешь видеоредактор, обрезаешь видео, добавляешь текст и музыку, сохраняешь в формате 9:16 и публикуешь. Для одного ролика это нормально, но выпускать так ролики каждый день тяжело: на каждый уходит время, а хуки нужно каждый раз придумывать заново.",
        ],
      },
      {
        h: "Как собрать пачку Reels в xReels",
        p: [
          "xReels берёт на себя всю ручную часть: разбор видео, хуки, сборку и, по желанию, публикацию. Шаги ниже.",
        ],
      },
      {
        h: "Частые ошибки",
        list: [
          "Длинное вступление без текста - зритель уходит в первую секунду.",
          "Текст внизу экрана, где его закрывают подпись и кнопки.",
          "Горизонтальное видео с чёрными полосами.",
          "Один ролик раз в неделю вместо регулярного потока.",
        ],
      },
    ],
    howTo: {
      name: "Как собрать Reels в xReels",
      description: "Пять шагов: от регистрации до готовых роликов и автопубликации.",
      steps: [
        { name: "Зарегистрируйся", text: "Создай аккаунт на xreels.one. Карта не нужна, первые три ролика собираются бесплатно." },
        {
          name: "Расскажи про свою нишу",
          text: "Напиши в чате одной фразой, чем занимаешься, или пройди экспресс-распаковку. Можно надиктовать голосом.",
        },
        {
          name: "Загрузи видео из галереи",
          text: "Подойдут короткие видео, которые уже есть в телефоне: прогулки, поездки, рабочие моменты. Сервис сам уберёт дубли, тёмные и размытые кадры.",
        },
        {
          name: "Получи хуки и готовые ролики",
          text: "Сервис напишет хуки под твою нишу и соберёт ролики: текст в безопасной зоне, лицо не перекрывается.",
        },
        {
          name: "Сохрани ролики или включи автопилот",
          text: "Готовые ролики можно сохранить себе или подключить Instagram и TikTok - автопилот выпустит их по календарю.",
        },
      ],
    },
    faq: [
      {
        q: "Как сделать Reels из старых видео?",
        a: "Старые видео из галереи - хорошая подложка: на них накладывается новый хук, и получается новый ролик. В xReels подложками служат именно видео из твоей галереи.",
      },
      {
        q: "Какой длины должен быть Reels?",
        a: "Для ролика с хуком хватает нескольких секунд - столько, чтобы прочитать фразу. Важнее не длина, а то, досматривают ли ролик до конца.",
      },
      {
        q: "Как сделать Reels с телефона?",
        a: "В xReels всё работает в браузере телефона: загружаешь видео прямо из галереи и забираешь готовые ролики, ничего устанавливать не нужно.",
      },
      {
        q: "Нужно ли платить, чтобы попробовать?",
        a: "Нет. Первые три ролика в xReels собираются бесплатно и без карты, дальше - по подписке, которую можно отменить в любой момент.",
      },
    ],
    related: ["huki-dlya-rils", "video-dlya-socsetey-bez-lica", "avtoposting-rils"],
  },
  {
    slug: "huki-dlya-rils",
    lang: "ru",
    title: "Хуки для Reels и TikTok: что написать в первые секунды - xReels",
    description:
      "Что такое хук в Reels, какие бывают хуки, как написать хук под свою нишу и почему выгодно тестировать много вариантов на одном кадре.",
    h1: "Хуки для Reels: что написать в первые секунды",
    lead: "Хук - это первая фраза ролика, которая за 1-2 секунды объясняет зрителю, зачем досматривать. В Reels и TikTok его обычно пишут текстом на экране. Хороший хук попадает в боль или желание твоей аудитории и обещает ответ.",
    keywords: ["хуки для рилс", "что такое хук", "заголовки для рилс", "как удержать внимание в рилс"],
    sections: [
      {
        h: "Какие бывают хуки",
        list: [
          "Вопрос-боль: «Ты всё ещё снимаешь каждый день?»",
          "Узнавание: «Если ты тоже монтируешь до ночи - это для тебя»",
          "Обещание результата: «Один вечер съёмки - контент на всю неделю»",
          "Противоречие: «Не нужен новый образ - нужен новый заголовок»",
          "Интрига: «Почему эти кадры я не удаляю»",
          "Призыв сохранить: «Сохрани, чтобы не потерять»",
        ],
      },
      {
        h: "Как написать хук под свою нишу",
        p: [
          "Начни с аудитории: кто смотрит, что у него болит, чего он хочет. Потом возьми проверенную механику - вопрос, узнавание, обещание - и подставь в неё свою тему. Пиши коротко: зритель должен успеть прочитать фразу, пока не пролистнул.",
        ],
      },
      {
        h: "Почему нужно много хуков",
        p: [
          "Заранее не угадаешь, какая фраза зайдёт. Поэтому работает тест: один и тот же кадр с разными хуками. Через несколько дней видно, какие варианты досматривают, и следующие ролики строятся вокруг них.",
        ],
      },
      {
        h: "Как xReels пишет хуки",
        p: [
          "xReels один раз спрашивает, про что твой блог, и пишет хуки по механикам роликов-миллионников, адаптируя их под твою нишу. После полной распаковки - про тебя, аудиторию и конкурентов - хуки и заголовки не повторяются. Каждая пара «хук + подложка» становится отдельным роликом, поэтому из небольшого набора кадров получается много разных Reels.",
        ],
      },
    ],
    faq: [
      {
        q: "Где взять хуки для Reels?",
        a: "Смотри, какие первые фразы цепляют в роликах твоей ниши, и адаптируй механику под свою тему. Или поручи это сервису: xReels пишет хуки под твою нишу сам.",
      },
      {
        q: "Какой длины должен быть хук?",
        a: "Такой, чтобы прочитать его за 1-2 секунды. Обычно это одна короткая фраза.",
      },
      {
        q: "Можно ли использовать один хук несколько раз?",
        a: "Да, с разными подложками. Но если повторять одну фразу слишком часто, аудитории надоест - лучше держать запас вариантов.",
      },
      {
        q: "Может ли ИИ написать хуки для Reels?",
        a: "Да. В xReels хуки пишутся на стороне сервиса, своя подписка на ИИ не нужна.",
      },
    ],
    related: ["kak-sdelat-rils", "kak-uvelichit-ohvaty-v-instagram", "kak-nabrat-podpischikov-v-tiktok"],
  },
  {
    slug: "kak-sdelat-shorts",
    lang: "ru",
    title: "Как делать YouTube Shorts и набирать подписчиков на YouTube - xReels",
    description:
      "Чем YouTube Shorts похожи на Reels и TikTok, как набирать подписчиков на YouTube с помощью коротких видео и где взять ролики для Shorts.",
    h1: "Как делать YouTube Shorts и набирать подписчиков",
    lead: "YouTube Shorts - вертикальные видео до трёх минут, которые показывают в отдельной ленте. Они работают по той же логике, что Reels и TikTok: решают первая секунда и регулярность. Значит, один и тот же короткий ролик с хуком можно выпускать на всех трёх площадках.",
    keywords: ["как сделать шортс", "youtube shorts", "набрать подписчиков на ютуб", "шортсы для ютуба"],
    sections: [
      {
        h: "Чем Shorts похожи на Reels и TikTok",
        p: [
          "Формат тот же - вертикальное видео 9:16. Лента тоже рекомендательная: ролик показывают людям, которые ещё не подписаны на канал, и смотрят на то, досматривают ли его. Поэтому хуки и подход к регулярности переносятся один к одному.",
        ],
      },
      {
        h: "Как набирать подписчиков с помощью Shorts",
        list: [
          "Одна тема канала, чтобы зритель понимал, зачем подписываться.",
          "Хук в начале: фраза на экране или вопрос в первую секунду.",
          "Регулярные публикации вместо редких «идеальных» роликов.",
          "Связка с длинными видео: Shorts приводят новых людей, длинные видео удерживают.",
        ],
      },
      {
        h: "Где взять ролики для Shorts",
        p: [
          "Если ты уже делаешь Reels или TikTok, эти же ролики подходят для Shorts. Лучше загружать исходный файл, а не видео, скачанное с другой площадки.",
        ],
      },
      {
        h: "Как в этом помогает xReels",
        p: [
          "xReels собирает вертикальные ролики 9:16 с хуками из твоих видео из галереи. Автопубликация сейчас работает для Instagram, TikTok и Facebook. В YouTube Shorts готовые ролики можно выложить вручную: сохраняешь ролик из библиотеки и публикуешь на канале.",
        ],
      },
    ],
    faq: [
      {
        q: "Публикует ли xReels в YouTube автоматически?",
        a: "Пока нет. Автопилот выпускает ролики в Instagram, TikTok и Facebook, а в YouTube Shorts ролик можно сохранить и загрузить вручную.",
      },
      {
        q: "Можно ли выкладывать в Shorts те же ролики, что в Reels?",
        a: "Да, формат подходит. Главное - загружать исходный файл без чужих водяных знаков.",
      },
      {
        q: "Какой длины делать Shorts?",
        a: "Площадка допускает до трёх минут, но ролику с хуком хватает нескольких секунд. Короткое видео проще досмотреть до конца.",
      },
    ],
    related: ["kak-nabrat-podpischikov-v-tiktok", "kak-sdelat-rils", "huki-dlya-rils"],
  },
  {
    slug: "avtoposting-rils",
    lang: "ru",
    title: "Автопостинг Reels и TikTok: публикации каждый день без ручной работы - xReels",
    description:
      "Как настроить автопубликацию Reels и TikTok по календарю, составить контент-план на неделю или месяц и безопасно подключить аккаунты через официальный API.",
    h1: "Автопостинг Reels и TikTok",
    lead: "Автопостинг - это когда ролики заранее стоят в календаре и выходят сами в нужное время. Он решает главную проблему регулярности: не нужно каждый день вспоминать о публикации. Нужны две вещи - запас готовых роликов и сервис, который публикует их через официальный API соцсетей.",
    keywords: ["автопостинг reels", "отложенный постинг инстаграм", "автопубликация тикток", "контент-план для рилс"],
    sections: [
      {
        h: "Зачем публиковать по расписанию",
        p: [
          "Рост в Reels и TikTok строится на регулярности. Когда ролики выходят сами, поток не прерывается из-за загруженной недели или отпуска, а ты тратишь время на работу с клиентами, а не на ежедневную публикацию.",
        ],
      },
      {
        h: "Как составить контент-план для Reels",
        list: [
          "Определи нишу и аудиторию: кто смотрит и что хочет получить.",
          "Подготовь запас подложек - коротких видео из галереи.",
          "Собери пачку роликов с разными хуками на неделю, две или месяц.",
          "Расставь ролики по дням и времени.",
          "Раз в неделю смотри статистику и добавляй варианты вокруг удачных роликов.",
        ],
      },
      {
        h: "Безопасно ли подключать аккаунт",
        p: [
          "Безопасное подключение идёт через официальный API соцсети: ты разрешаешь публикацию в окне самой соцсети, а логин и пароль сервису не передаёшь. Именно так подключаются аккаунты в xReels.",
        ],
      },
      {
        h: "Как устроен автопилот в xReels",
        p: [
          "В разделе «Медиаплан» - календарь выходов по дням для Instagram и TikTok. Автопилот берёт готовые ролики из библиотеки, расставляет их по времени, подбирает музыку и публикует. В Instagram ролик по умолчанию выходит пробным Reels и переносится в ленту, если зашёл.",
          "Аккаунтов можно подключить сколько нужно, ролики выходят в каждый. В «Статистике» видны просмотры и комментарии за 7, 30 или 90 дней с разбивкой по Instagram и TikTok.",
        ],
      },
    ],
    howTo: {
      name: "Как включить автопубликацию в xReels",
      description: "Подготовка роликов, подключение соцсетей и запуск автопилота.",
      steps: [
        { name: "Собери ролики", text: "Загрузи видео из галереи - сервис напишет хуки и соберёт ролики в библиотеку." },
        {
          name: "Подключи соцсети",
          text: "В разделе «Соцсети» подключи Instagram, TikTok или Facebook через официальное окно соцсети, без пароля.",
        },
        { name: "Проверь календарь", text: "В «Медиаплане» посмотри дни и время выходов и поправь, если нужно." },
        { name: "Включи автопилот", text: "Автопилот сам выпустит ролики по расписанию и подберёт музыку." },
        { name: "Смотри статистику", text: "Просмотры и комментарии видны за 7, 30 или 90 дней." },
      ],
    },
    faq: [
      {
        q: "Можно ли запланировать Reels заранее?",
        a: "Да. Через сервисы с официальным API ролики ставятся в календарь и выходят сами. В xReels для этого есть «Медиаплан» и автопилот.",
      },
      {
        q: "На сколько вперёд готовить ролики?",
        a: "Удобно держать запас хотя бы на неделю. xReels собирает пачку роликов на неделю, две или месяц.",
      },
      {
        q: "Можно ли публиковать в несколько аккаунтов?",
        a: "Да. В xReels можно подключить сколько угодно аккаунтов Instagram, TikTok и Facebook, ролики выходят в каждый.",
      },
      {
        q: "Нужно ли давать сервису пароль от Instagram?",
        a: "Нет. Подключение идёт через официальный API, пароль сервису не передаётся.",
      },
    ],
    related: ["kak-uvelichit-ohvaty-v-instagram", "kak-nabrat-podpischikov-v-tiktok", "kak-sdelat-rils"],
  },
  {
    slug: "video-dlya-socsetey-bez-lica",
    lang: "ru",
    alternate: "faceless-videos-for-social-media",
    title: "Видео для соцсетей без лица и голоса: форматы и идеи - xReels",
    description:
      "Как делать видео для Reels, TikTok и Shorts без лица и озвучки: форматы, где брать кадры и как сделать так, чтобы ролик досматривали.",
    h1: "Видео для соцсетей без лица и голоса",
    lead: "Видео для соцсетей не обязательно снимать с лицом и голосом. Рабочий формат без лица - кадр из жизни как подложка, цепляющая фраза текстом на экране и музыка. Так делают ролики для Reels, TikTok и Shorts в самых разных нишах.",
    keywords: ["видео для соцсетей", "рилс без лица", "контент без лица", "видео без озвучки", "контент для соцсетей"],
    sections: [
      {
        h: "Форматы видео без лица",
        list: [
          "Кадры процесса: руки за работой, инструменты, результат.",
          "Атмосфера: прогулка, дорога, кофе, вид из окна, природа.",
          "Текст-мысль: короткая фраза на спокойном фоне.",
          "Список: несколько советов, которые сменяются на экране.",
          "До и после: два кадра и подпись, что изменилось.",
        ],
      },
      {
        h: "Где брать кадры",
        p: [
          "Начни с галереи телефона: там почти у всех есть поездки, прогулки и рабочие моменты. Если подходящего нет, сними несколько коротких вертикальных видео на прогулке. Один кадр можно использовать много раз с разными фразами.",
        ],
      },
      {
        h: "Как сделать, чтобы ролик досматривали",
        list: [
          "Хук в первую секунду - главная фраза сразу, без вступления.",
          "Крупный читаемый текст в безопасной зоне экрана.",
          "Спокойная подложка, которая не отвлекает от текста.",
          "Подходящая музыка.",
        ],
      },
      {
        h: "Как это делает xReels",
        p: [
          "В xReels ролики устроены именно так: подложка из твоей галереи, хук текстом на экране и музыка. Лицо и озвучка не нужны. Сервис разбирает видео по сюжетам, пишет хуки под твою нишу и собирает готовые ролики, а если в кадре есть лицо, текст ставится так, чтобы его не перекрывать.",
        ],
      },
    ],
    faq: [
      {
        q: "Можно ли вести блог без лица?",
        a: "Да. Многие аккаунты растут на роликах с кадрами из жизни и текстом на экране. Для старта этого достаточно.",
      },
      {
        q: "Что снять, если в галерее ничего нет?",
        a: "Выйди на прогулку и сними несколько коротких вертикальных видео: дорога, небо, кофе, улица. Этого хватит на первые ролики.",
      },
      {
        q: "Нужна ли озвучка?",
        a: "Нет. Смысл передаёт текст на экране, а атмосферу - музыка.",
      },
    ],
    related: ["kak-sdelat-rils", "huki-dlya-rils", "kak-nabrat-podpischikov-v-instagram"],
  },
];

const EN_GUIDES: Guide[] = [
  {
    slug: "how-to-increase-instagram-reach",
    lang: "en",
    alternate: "kak-uvelichit-ohvaty-v-instagram",
    title: "How to increase Instagram reach with Reels - xReels",
    description:
      "Why Instagram reach drops and what actually brings it back: Reels for new audiences, a hook in the first seconds, consistent posting and trial reels.",
    h1: "How to increase your Instagram reach",
    lead: "Instagram reach grows mostly through Reels, because they are shown to people who don't follow you yet. Steady growth needs three things: a hook in the first seconds, consistent posting and testing different versions to learn what your audience responds to.",
    keywords: ["increase instagram reach", "instagram reach dropped", "reels reach", "get on explore"],
    sections: [
      {
        h: "Why reach drops",
        p: [
          "Regular posts and stories are seen mostly by current followers, and not all of them. Posting rarely makes you show up less. Another common reason is reels people scroll past after a second: short watch time tells the algorithm the video isn't interesting.",
          "The good news: Reels reach barely depends on follower count. A new account can get views if the video holds attention.",
        ],
      },
      {
        h: "What actually grows reach",
        list: [
          "Reels instead of static posts. Short vertical 9:16 video is the main format for recommendations.",
          "A hook in the first 1-2 seconds. On-screen text the viewer relates to decides whether they keep watching.",
          "Consistency. Several reels a week give more chances to be recommended than one perfect reel a month.",
          "Testing. The same clip with different hooks shows which angle works.",
          "Trial reels. Instagram lets you post reels shown to non-followers first, so you can test hooks without cluttering your grid.",
        ],
      },
      {
        h: "How xReels helps",
        p: [
          "xReels does this work for you. You upload videos from your camera roll, it sorts them by subject and removes duplicates, dark and blurry clips. It asks once what your account is about, writes hooks for your niche based on the mechanics of viral reels and builds ready reels with text in the safe zone, away from faces.",
          "Connect Instagram and Autopilot posts the reels on a schedule and picks music. By default they go out as trial reels and move to your grid if they perform. Accounts connect through the official API, no password needed.",
        ],
      },
    ],
    faq: [
      {
        q: "How many reels should I post to grow reach?",
        a: "There is no exact number, but consistency beats perfection. Aim for several reels a week up to one a day. If you have no time, build a batch in advance and schedule it.",
      },
      {
        q: "Can I grow reach without showing my face?",
        a: "Yes. A reel can be a clip from your camera roll plus an on-screen hook, with no face or voiceover. That is how reels in xReels are built.",
      },
      {
        q: "What are trial reels?",
        a: "An Instagram mode where a reel is first shown only to people who don't follow you. If it performs, it moves to your main grid. In xReels this mode is the default and the move happens automatically.",
      },
    ],
    related: ["how-to-make-reels-without-filming", "how-to-get-tiktok-followers", "faceless-videos-for-social-media"],
  },
  {
    slug: "how-to-make-reels-without-filming",
    lang: "en",
    alternate: "kak-sdelat-rils",
    title: "How to make Reels without filming or editing - xReels",
    description:
      "What makes a good reel, how to make one by hand and how to build a batch of reels from videos already on your phone, with no filming, editing or voiceover.",
    h1: "How to make Reels without filming or editing",
    lead: "You don't need to film yourself or sit in an editor to make a reel. A short vertical clip from your camera roll as the background plus a hook, a catchy line of on-screen text, is enough. Here is how to make one by hand and how to build a whole batch in xReels.",
    keywords: ["how to make reels", "reels without editing", "make reels from old videos", "reels maker"],
    sections: [
      {
        h: "What makes a good reel",
        list: [
          "Background clip - a short vertical 9:16 video: a walk, your work process, a view.",
          "Hook - on-screen text in the first seconds that stops the scroll.",
          "Text in the safe zone - not under the app buttons and not over a face.",
          "Music - a trending track or a calm background.",
          "Caption - a couple of useful lines and a call to action.",
        ],
      },
      {
        h: "Making reels by hand",
        p: [
          "You trim the clip in an editor, add text and music, export in 9:16 and post. Fine for one reel, but hard to keep up daily: each reel takes time and you need a new hook every time.",
        ],
      },
    ],
    howTo: {
      name: "How to build reels in xReels",
      description: "Five steps from sign-up to ready reels and autoposting.",
      steps: [
        { name: "Sign up", text: "Create an account at xreels.one. No card needed, your first three reels are free." },
        { name: "Describe your niche", text: "Tell the chat in one sentence what you do, or take the express unpacking. You can dictate by voice." },
        {
          name: "Upload videos from your camera roll",
          text: "Short clips you already have work: walks, trips, work moments. Duplicates, dark and blurry clips are removed automatically.",
        },
        { name: "Get hooks and ready reels", text: "The service writes hooks for your niche and builds reels with text in the safe zone, away from faces." },
        { name: "Save or turn on Autopilot", text: "Save the reels or connect Instagram and TikTok so Autopilot posts them on schedule." },
      ],
    },
    faq: [
      {
        q: "Can I make reels from old videos?",
        a: "Yes. Old clips make great backgrounds: a new hook on top turns them into a new reel. xReels uses videos from your camera roll exactly this way.",
      },
      {
        q: "Can I make reels on my phone?",
        a: "Yes. xReels runs in the phone browser: upload clips straight from your camera roll and get ready reels, nothing to install.",
      },
      {
        q: "Is it free to try?",
        a: "Your first three reels in xReels are free and need no card. After that it is a subscription you can cancel anytime.",
      },
    ],
    related: ["how-to-increase-instagram-reach", "faceless-videos-for-social-media", "how-to-get-tiktok-followers"],
  },
  {
    slug: "how-to-get-tiktok-followers",
    lang: "en",
    alternate: "kak-nabrat-podpischikov-v-tiktok",
    title: "How to get TikTok followers: hooks, frequency, one topic - xReels",
    description:
      "How TikTok decides who sees your video and what helps you gain followers: one topic, a first-second hook, frequent posting and series.",
    h1: "How to get followers on TikTok",
    lead: "On TikTok followers come from the recommendation feed: each new video is first shown to a small group, and if they watch it through, it is shown to more people. So what matters is a first-second hook, frequent posting and one clear topic.",
    keywords: ["get tiktok followers", "tiktok for you page", "grow tiktok", "tiktok views"],
    sections: [
      {
        h: "What helps you gain followers",
        list: [
          "One topic, so the algorithm finds your audience and viewers know why to follow.",
          "A hook in the first second: a question, a relatable situation or a bold statement on screen.",
          "Frequency. Posting daily or more is normal on TikTok.",
          "Series. Connected videos give a reason to follow for the next part.",
          "Replies to comments. Viewer questions are ready topics for new videos.",
        ],
      },
      {
        h: "The same videos for TikTok and Reels",
        p: [
          "The formats nearly match: short vertical 9:16 video with on-screen text. Post the same video to TikTok and Instagram so your reach adds up across both.",
        ],
      },
      {
        h: "How xReels helps",
        p: [
          "xReels builds vertical videos with hooks from clips in your camera roll and posts them on schedule to TikTok and Instagram. Connect as many accounts as you need, each one gets the videos. No new filming or editing, everything runs in the browser, on a phone too.",
        ],
      },
    ],
    faq: [
      {
        q: "How often should I post on TikTok?",
        a: "The more often, the more chances to be recommended. Aim for one video a day and avoid long breaks.",
      },
      {
        q: "Can I post the same videos to TikTok and Reels?",
        a: "Yes, the format is the same. xReels Autopilot can post one video to both.",
      },
    ],
    related: ["how-to-make-reels-without-filming", "how-to-increase-instagram-reach", "faceless-videos-for-social-media"],
  },
  {
    slug: "faceless-videos-for-social-media",
    lang: "en",
    alternate: "video-dlya-socsetey-bez-lica",
    title: "Faceless videos for social media: formats and ideas - xReels",
    description:
      "How to make Reels, TikTok and Shorts videos without showing your face or recording your voice: formats, where to get footage and how to keep people watching.",
    h1: "Faceless videos for social media",
    lead: "Social media videos don't need your face or voice. A proven faceless format is a real-life clip as the background, a catchy line of on-screen text and music. It works for Reels, TikTok and Shorts in many niches.",
    keywords: ["faceless videos", "faceless reels", "social media video", "videos without voiceover"],
    sections: [
      {
        h: "Faceless formats",
        list: [
          "Process shots: hands at work, tools, results.",
          "Atmosphere: walks, the road, coffee, a window view, nature.",
          "A thought: one short line on a calm background.",
          "A list: several tips appearing one by one.",
          "Before and after: two shots and a caption.",
        ],
      },
      {
        h: "How xReels does it",
        p: [
          "Reels in xReels are built exactly this way: a clip from your camera roll, an on-screen hook and music. No face or voiceover needed. The service sorts your clips, writes hooks for your niche and builds ready reels; if there is a face in the shot, the text is placed so it doesn't cover it.",
        ],
      },
    ],
    faq: [
      {
        q: "Can I grow an account without showing my face?",
        a: "Yes. Many accounts grow on real-life clips with on-screen text. It is enough to start.",
      },
      {
        q: "Do I need a voiceover?",
        a: "No. On-screen text carries the message and music sets the mood.",
      },
    ],
    related: ["how-to-make-reels-without-filming", "how-to-increase-instagram-reach", "how-to-get-tiktok-followers"],
  },
];

export const GUIDES: Record<GuideLang, Guide[]> = { ru: RU_GUIDES, en: EN_GUIDES };

export function findGuide(lang: GuideLang, slug: string): Guide | undefined {
  return GUIDES[lang].find((g) => g.slug === slug);
}

export function guidePath(lang: GuideLang, slug?: string): string {
  const base = lang === "en" ? "/en/guides" : "/guides";
  return slug ? `${base}/${slug}` : base;
}

export function faqPath(lang: GuideLang): string {
  return lang === "en" ? "/en/faq" : "/faq";
}

/** Общий FAQ про xReels (страницы /faq и /en/faq). */
export const PRODUCT_FAQ: Record<GuideLang, GuideFaq[]> = {
  ru: [
    {
      q: "Что такое xReels?",
      a: "xReels (X Reels, икс рилс) - онлайн-сервис, который собирает готовые Reels и короткие видео из видео в твоей галерее. Он сам разбирает кадры, пишет хуки под твою нишу и собирает ролики, а автопилот может публиковать их по календарю в Instagram, TikTok и Facebook.",
    },
    {
      q: "Как работает xReels?",
      a: "Ты загружаешь видео из галереи. Сервис разбирает их по сюжетам и убирает дубли, тёмное и размытое, один раз узнаёт, про что твой блог, пишет хуки по механикам роликов-миллионников и собирает из подложек и хуков готовые ролики. Дальше их можно сохранить или включить автопубликацию.",
    },
    {
      q: "Поможет ли xReels увеличить охваты и набрать подписчиков?",
      a: "xReels берёт на себя то, что обычно мешает росту: регулярный выпуск Reels с цепляющими хуками для новой аудитории. Ролики по умолчанию выходят пробными Reels, их видят люди, которые на тебя ещё не подписаны. Сколько придёт подписчиков, зависит от ниши и отклика аудитории, гарантий роста не даёт никто.",
    },
    {
      q: "Нужно ли показывать лицо или записывать голос?",
      a: "Нет. Достаточно видео из галереи. Хук появляется текстом на экране, без говорящей головы и озвучки.",
    },
    {
      q: "Нужно ли что-то устанавливать?",
      a: "Нет. Всё работает в браузере, с компьютера и с телефона.",
    },
    {
      q: "В какие соцсети публикует xReels?",
      a: "Автопилот публикует в Instagram, TikTok и Facebook. Аккаунтов можно подключить сколько нужно. Ролики для YouTube Shorts можно сохранить и загрузить вручную.",
    },
    {
      q: "Это безопасно для моих аккаунтов?",
      a: "Да. Подключение идёт через официальный API соцсетей, логин и пароль сервису не передаются.",
    },
    {
      q: "Сколько стоит xReels?",
      a: "Первые три ролика бесплатно, карта не нужна. Дальше подписка 1 590 ₽ в месяц, отменить можно в любой момент. Своя подписка на ИИ не нужна - хуки пишутся на стороне сервиса.",
    },
    {
      q: "Чем xReels отличается от видеоредактора?",
      a: "В редакторе ты сам монтируешь каждый ролик и придумываешь текст. xReels делает это за тебя: разбирает видео, пишет хуки, собирает пачку роликов и может сам их публиковать.",
    },
    {
      q: "Подойдёт ли xReels для нового аккаунта?",
      a: "Да. Охват Reels слабо зависит от числа подписчиков, поэтому начинать можно с нуля.",
    },
    {
      q: "Что такое распаковка в xReels?",
      a: "Это вопросы про тебя и твою аудиторию, по которым пишутся хуки. Экспресс-распаковка проходит в чате и бесплатна, полная - пять шагов про тебя, аудиторию и конкурентов, с подпиской. После полной распаковки хуки и заголовки не повторяются.",
    },
    {
      q: "Есть ли у xReels партнёрская программа?",
      a: "Да. Делись своей ссылкой: когда друг оплачивает подписку, тебе на баланс приходит 20% от суммы каждой его оплаты. Баланс идёт на твою подписку.",
    },
  ],
  en: [
    {
      q: "What is xReels?",
      a: "xReels (X Reels) is an online service that builds ready Reels and short videos from clips in your camera roll. It sorts your footage, writes hooks for your niche and assembles the reels, and Autopilot can post them on a schedule to Instagram, TikTok and Facebook.",
    },
    {
      q: "How does xReels work?",
      a: "You upload videos from your camera roll. The service sorts them by subject, removes duplicates, dark and blurry clips, asks once what your account is about, writes hooks based on the mechanics of viral reels and builds ready reels from clips and hooks. Then you save them or turn on autoposting.",
    },
    {
      q: "Will xReels help me grow reach and followers?",
      a: "xReels handles what usually blocks growth: posting reels with catchy hooks for new audiences, consistently. By default reels go out as trial reels, shown to people who don't follow you yet. How many followers you get depends on your niche and audience; nobody can guarantee growth.",
    },
    {
      q: "Do I need to show my face or record my voice?",
      a: "No. Videos from your camera roll are enough. The hook appears as on-screen text.",
    },
    {
      q: "Which social networks does xReels post to?",
      a: "Autopilot posts to Instagram, TikTok and Facebook, with as many accounts as you need. Reels for YouTube Shorts can be saved and uploaded by hand.",
    },
    {
      q: "Is it safe for my accounts?",
      a: "Yes. Accounts connect through the official social network APIs; no login or password is shared with the service.",
    },
    {
      q: "How much does xReels cost?",
      a: "Your first three reels are free, no card needed. After that it is 1,590 ₽ a month, cancel anytime. You don't need your own AI subscription.",
    },
    {
      q: "Do I need to install anything?",
      a: "No. Everything runs in the browser, on desktop and on a phone.",
    },
  ],
};
