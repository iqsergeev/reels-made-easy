export const formatIds = [
  "backing",
  "images",
  "carousels",
  "neural",
  "teleprompter",
  "expert",
] as const;
export type FormatId = (typeof formatIds)[number];
export const systemIds = ["oki", "plan", "connections", "articles"] as const;
export type SystemId = (typeof systemIds)[number];
export type ProductId = FormatId | SystemId;
export function isProduct(s: string): s is ProductId {
  return [...formatIds, ...systemIds].some((id) => id === s);
}
export function isFormat(s: ProductId): s is FormatId {
  return formatIds.some((id) => id === s);
}

export const siteCopy = {
  ru: {
    formats: {
      backing: {
        label: "Видео с подложкой",
        teaser: "Добавь хук и текст на видео из галереи",
        heading: "Твой кадр. Твоя история.",
        description:
          "Сними, как пьёшь кофе перед встречей. Это уже подложка. Подбери первую фразу с OKI, поправь описание и посмотри, как текст ляжет на видео.",
        cta: "Собрать ролик",
        note: "Можно начать без Instagram. Нужны только видео и тема.",
        how: "Как собрать Reels из одного видео",
        steps: [
          [
            "Выбери видео",
            "Загрузи короткий фрагмент из галереи. Звук и речь в кадре не обязательны.",
          ],
          [
            "Подготовь текст",
            "Расскажи, о чём ролик и для кого. OKI предложит сценарий и описание.",
          ],
          [
            "Проверь и собери",
            "Исправь текст и выбери его положение в кадре. Затем подтверди сборку.",
          ],
        ],
        guide: ["Как придумать начало для Reels", "/guides/huki-dlya-rils"],
      },
      images: {
        label: "Картинки",
        teaser: "Сделай обложку или иллюстрацию по описанию",
        heading: "Картинки под твою идею",
        description:
          "Опиши обложку, иллюстрацию или фон. По желанию добавь референс, выбери формат и проверь настройки перед генерацией.",
        cta: "Начать в xReels",
        note: "Доступ к моделям зависит от тарифа и лимита.",
        how: "Как сделать картинку",
        steps: [
          ["Задай сцену", "Опиши, что должно быть в кадре, какой нужен свет и настроение."],
          ["Выбери формат", "Поставь пропорции под место, где будешь использовать картинку."],
          [
            "Проверь и создай",
            "Посмотри модель и стоимость. Результат найдёшь в «Готовом контенте».",
          ],
        ],
        guide: ["Как сделать Reels из старых кадров", "/guides/kak-sdelat-rils"],
      },
      carousels: {
        label: "Карусели",
        teaser: "Расскажи одну идею в нескольких слайдах",
        heading: "Одна идея. Несколько слайдов.",
        description:
          "Преврати совет, историю или мини-инструкцию в карусель. Сначала проверь заголовки и текст, потом выбери оформление и скачай слайды.",
        cta: "Начать в xReels",
        note: "Свои ИИ-фоны для слайдов зависят от тарифа и лимитов.",
        how: "От тезиса до карусели",
        steps: [
          ["Опиши тему", "Расскажи, какой опыт хочешь показать или какую задачу помочь решить."],
          ["Проверь текст", "Поправь заголовок обложки, порядок слайдов и финальный призыв."],
          ["Скачай", "Выбери цвета и шрифт, сохрани картинки по одной или одним архивом."],
        ],
        guide: ["Как придумать начало для Reels", "/guides/huki-dlya-rils"],
      },
      neural: {
        label: "Видео с нейросетями",
        teaser: "Придумай сцену для рекламы, анимации или истории",
        heading: "Собери историю из новых кадров",
        description:
          "Сделай рекламу продукта, анимацию или короткую историю. Добавь персонажа, свою внешность, упаковку или платье как референс, если модель это поддерживает.",
        cta: "Начать в xReels",
        note: "Генерация по сценам. Точность внешности и деталей зависит от модели.",
        how: "От идеи до ролика",
        steps: [
          [
            "Придумай сцены",
            "Разбей историю на отдельные кадры: кто в них, что делает и как движется камера.",
          ],
          [
            "Добавь референсы",
            "Возьми фото персонажа, вещи или продукта. Проверь, работает ли выбранная модель с таким референсом.",
          ],
          [
            "Сгенерируй кадры",
            "Проверь стоимость, создай отдельные сцены и собери из них историю.",
          ],
        ],
        guide: ["Как сделать Reels из старых кадров", "/guides/kak-sdelat-rils"],
      },
      teleprompter: {
        label: "Яппинг · Телесуфлёр",
        teaser: "Получи сценарий и прочитай его с экрана",
        heading: "Сценарий от xReels. Читай с экрана.",
        description:
          "xReels пишет текст под твою тему. Открой готовый сценарий в телесуфлёре и читай его прямо с экрана. Отдельная программа не нужна.",
        cta: "Начать в xReels",
        note: "Телесуфлёр показывает текст. Видео записывай отдельно.",
        how: "От темы до записи",
        steps: [
          [
            "Задай тему",
            "Скажи, о чём снимешь ролик и кому он адресован. xReels предложит сценарий.",
          ],
          [
            "Открой телесуфлёр",
            "В карточке сценария нажми «Открыть телесуфлёр». Не нужно копировать текст в другое приложение.",
          ],
          [
            "Читай в своём темпе",
            "Настрой размер букв и скорость, а затем запиши ролик привычным способом.",
          ],
        ],
        guide: ["Как придумать начало для Reels", "/guides/huki-dlya-rils"],
      },
      expert: {
        label: "Видео с аватаром",
        teaser: "В разработке",
        heading: "Ты пишешь текст. Аватар говорит.",
        description:
          "Говорящий аватар в кадре объясняет тему, показывает продукт или ведёт короткий урок. Ты готовишь текст, а вместо тебя говорит виртуальный ведущий.",
        cta: "Посмотреть идею",
        note: "Встроенный формат «Экспертное видео» в разработке. Отдельная студия в «Модулях» подключается своим ключом.",
        how: "Как это будет работать",
        steps: [
          [
            "Выбери ведущего",
            "Попробуй аватара для урока, обзора продукта или ответа на частый вопрос.",
          ],
          ["Напиши реплику", "Сформулируй одну мысль так, как сказал бы её клиенту при встрече."],
          [
            "Посмотри результат",
            "Проверь, как звучит текст. Если фраза длинная, упрости её до финальной сборки.",
          ],
        ],
        guide: ["Как сделать Reels из старых кадров", "/guides/kak-sdelat-rils"],
      },
    },
    system: {
      oki: {
        label: "Чат OKI",
        eyebrow: "ОКИ В ЛИЧНОМ КАБИНЕТЕ",
        heading: "Скажи, что хочешь сделать",
        description:
          "OKI помогает начать с идеи или клипа, написать хук и подготовить сценарий. Результат можно открыть в нужном разделе и проверить перед сборкой.",
        cta: "Начать в xReels",
      },
      plan: {
        label: "Медиаплан",
        eyebrow: "МЕДИАПЛАН И АВТОПУБЛИКАЦИЯ",
        heading: "Контент по расписанию",
        description:
          "Заранее видно, что запланировано и что уже вышло. Планирование не означает, что ролик опубликуется сам.",
        cta: "Открыть xReels",
      },
      connections: {
        label: "Интеграции",
        eyebrow: "МОДУЛИ И MCP",
        heading: "Интеграции с понятными правами",
        description:
          "Модули открывают функции сторонних сервисов в xReels. MCP подключает внешний ИИ к xReels. Это разные подключения.",
        cta: "Открыть xReels",
      },
      articles: {
        label: "Статьи",
        eyebrow: "ГАЙДЫ XREELS",
        heading: "Статьи, чтобы начать",
        description:
          "Короткие инструкции под реальные задачи: придумать первую фразу, снять ролик без лица и настроить расписание.",
        cta: "",
      },
    },
    guides: [
      ["Как сделать Reels из старых кадров", "/guides/kak-sdelat-rils"],
      ["Как придумать начало для Reels", "/guides/huki-dlya-rils"],
      ["Как снимать без лица", "/guides/video-dlya-socsetey-bez-lica"],
      ["Как запланировать Reels", "/guides/avtoposting-rils"],
    ],
    faq: [
      [
        "Нужно ли сразу подключать Instagram?",
        "Нет. Для Reels с подложкой достаточно загрузить видео, указать тему и рассказать, кому адресован ролик. Разбор подключённого аккаунта можно использовать как дополнительный контекст.",
      ],
      [
        "Можно поменять сценарий до монтажа?",
        "Да. В видео с подложкой сначала проверь сценарий и описание. Сборка начнётся, когда ты её подтвердишь.",
      ],
      [
        "Где посмотреть стоимость генерации?",
        "Студии картинок и ИИ-видео показывают модель и условия до запуска. Доступ к конкретным моделям и генерациям зависит от тарифа и лимита.",
      ],
      [
        "Можно ли скачать слайды карусели?",
        "Да. Можно скачать каждую картинку отдельно или все слайды одним архивом. Обычные оформленные фоны не требуют отдельной генерации фонов.",
      ],
      [
        "Как работает Яппинг?",
        "xReels пишет сценарий. Нажми «Открыть телесуфлёр» в карточке сценария и читай текст с экрана. Отдельный суфлёр не нужен. Видео записывай отдельно.",
      ],
      [
        "Уже можно сделать видео с аватаром?",
        "Модуль аватаров подключается своим ключом и использует твой аккаунт провайдера. Встроенный формат «Экспертное видео» в «Производстве» пока закрыт.",
      ],
    ],
    steps: [
      [
        "Начни с того, что есть",
        "Возьми своё видео, набросай идею или расскажи OKI, для кого делаешь контент.",
      ],
      [
        "Подготовь текст",
        "Попроси OKI предложить хук, сценарий и описание. Если есть разбор Instagram, используй его как контекст. Если нет, укажи тему и аудиторию.",
      ],
      [
        "Выбери формат и проверь",
        "Собери ролик, картинку или карусель. В ролике с подложкой можно поправить сценарий и описание до монтажа.",
      ],
    ],
    plan: [
      ["Календарь", "Добавь готовый ролик и выбери дату и время."],
      [
        "Подключение",
        "Для отправки нужен доступ к автопубликации и поддерживаемая сеть: Instagram, TikTok или страница Facebook. У сетей свои условия подключения.",
      ],
      [
        "Публикация",
        "Запланируй отправку. Автопилот сам отправляет ролики при отдельном включении «Публиковать сам».",
      ],
    ],
    sample: "У меня было 10 минут до первой встречи",
    modules: [
      [
        "Zernio",
        "Публикации",
        "Подключение соцсетей для выпуска роликов по расписанию. Доступ зависит от подписки и подключённых аккаунтов.",
      ],
      [
        "HeyGen",
        "Видео с говорящим аватаром",
        "Отдельная студия в «Модулях». Подключается своим ключом HeyGen, оплата генераций у провайдера.",
      ],
      [
        "ElevenLabs",
        "Голоса для озвучки",
        "Подключи ключ ElevenLabs, чтобы выбирать голоса для озвучки. Расходы идут через аккаунт провайдера.",
      ],
    ],
  },
  en: {
    formats: {
      backing: {
        label: "Text over video",
        teaser: "Add a hook to a clip from your camera roll",
        heading: "Your clip. Your story.",
        description:
          "A few seconds of coffee before a meeting can carry a story. Get a hook and caption from OKI, edit them, and check the on-screen text before rendering.",
        cta: "Get started",
        note: "No Instagram account needed. Start with a clip and a topic.",
        how: "Make a Reel from one clip",
        steps: [
          ["Pick a clip", "Upload a short video. You don’t need to speak on camera."],
          ["Prepare the words", "Tell OKI what the Reel is about and who it’s for."],
          ["Review and render", "Adjust the text and its position in the frame, then confirm."],
        ],
        guide: ["Write a hook for your next Reel", "/en/guides/reels-hooks"],
      },
      images: {
        label: "Images",
        teaser: "Generate a cover or illustration from a prompt",
        heading: "An image for your idea",
        description:
          "Describe a cover, illustration, or background. Add a reference if you have one, then review the format and settings before you generate.",
        cta: "Get started",
        note: "Model access depends on your plan and limits.",
        how: "Make an image",
        steps: [
          ["Set the scene", "Describe the subject, lighting, and feel you want."],
          ["Pick a format", "Set the aspect ratio to match how you’ll use the image."],
          [
            "Review and create",
            "Check the model and cost. Find the result under Finished Content.",
          ],
        ],
        guide: [
          "Make Reels without filming anything new",
          "/en/guides/how-to-make-reels-without-filming",
        ],
      },
      carousels: {
        label: "Carousels",
        teaser: "Tell one story over several slides",
        heading: "One idea. A few slides.",
        description:
          "Turn a tip, a story, or a short guide into a carousel. Review the headings and copy, pick a design, and download your slides.",
        cta: "Get started",
        note: "Custom AI backgrounds depend on your plan and limits.",
        how: "From a rough idea to a carousel",
        steps: [
          [
            "Choose a topic",
            "Share the experience you want to show or the problem you want to solve.",
          ],
          ["Edit the copy", "Review the cover, the slide order, and the final call to action."],
          [
            "Download",
            "Choose your colors and fonts, then download slides one at a time or as a ZIP.",
          ],
        ],
        guide: ["Write a hook for your next Reel", "/en/guides/reels-hooks"],
      },
      neural: {
        label: "AI video",
        teaser: "Create scenes for an ad, animation, or story",
        heading: "Build a story one shot at a time",
        description:
          "Make a product ad, an animation, or a short film. Bring in a character, your own likeness, packaging, or an outfit as a reference when the model supports it.",
        cta: "Get started",
        note: "Generate one scene at a time. Results vary by model.",
        how: "From idea to footage",
        steps: [
          [
            "Break down the story",
            "List the shots: who’s in the frame, what they do, and how the camera moves.",
          ],
          [
            "Add references",
            "Try a photo of a character, an outfit, or a product with a model that supports references.",
          ],
          [
            "Make the shots",
            "Review the cost, generate scenes individually, and put them together.",
          ],
        ],
        guide: [
          "Make Reels without filming anything new",
          "/en/guides/how-to-make-reels-without-filming",
        ],
      },
      teleprompter: {
        label: "Teleprompter",
        teaser: "Get a script and read it on screen",
        heading: "Get a script. Read it to camera.",
        description:
          "xReels writes a script for your topic. Open it in the built-in teleprompter and read it straight from the screen. No separate app needed.",
        cta: "Get started",
        note: "The teleprompter displays your script. Record separately.",
        how: "From topic to take",
        steps: [
          [
            "Pick a topic",
            "Tell xReels what you want to cover and who it’s for. It will draft a script.",
          ],
          [
            "Open the teleprompter",
            "Launch it from the script card, without copying the text to another app.",
          ],
          ["Read at your own pace", "Set the size and pace, then record the way you normally do."],
        ],
        guide: ["Write a hook for your next Reel", "/en/guides/reels-hooks"],
      },
      expert: {
        label: "Avatar video",
        teaser: "In development",
        heading: "You write it. An avatar says it.",
        description:
          "A speaking avatar presents to camera. Give it lines for a product intro, a lesson, or an answer to a common question.",
        cta: "See the concept",
        note: "The built-in Expert Video format is in development. The separate avatar studio connects with your own key.",
        how: "How it could work",
        steps: [
          [
            "Choose a presenter",
            "Pick an avatar for a lesson, a product tour, or an answer to a common question.",
          ],
          ["Write the line", "Explain one idea as you would to a customer in person."],
          [
            "Review the result",
            "Listen to the delivery. Shorten sentences before rendering if they’re hard to say.",
          ],
        ],
        guide: [
          "Make Reels without filming anything new",
          "/en/guides/how-to-make-reels-without-filming",
        ],
      },
    },
    system: {
      oki: {
        label: "OKI chat",
        eyebrow: "OKI IN XREELS",
        heading: "Say what you want to make",
        description:
          "Bring an idea or a clip to OKI to get a hook and script. Open the result in the right studio and review it before you render.",
        cta: "Get started",
      },
      plan: {
        label: "Media plan",
        eyebrow: "MEDIA PLAN & PUBLISHING",
        heading: "Put your content on a schedule",
        description:
          "See what’s coming up and what’s already been published. Adding a video to your calendar does not publish it automatically.",
        cta: "Open xReels",
      },
      connections: {
        label: "Integrations",
        eyebrow: "MODULES & MCP",
        heading: "Integrations with clear permissions",
        description:
          "Modules bring separate services into xReels. MCP lets an outside AI assistant connect to xReels. These are separate connections.",
        cta: "Open xReels",
      },
      articles: {
        label: "Guides",
        eyebrow: "XREELS GUIDES",
        heading: "Guides to get started",
        description:
          "Practical guides to writing your first hook, filming without showing your face, and scheduling Reels.",
        cta: "",
      },
    },
    guides: [
      ["Make Reels without filming anything new", "/en/guides/how-to-make-reels-without-filming"],
      ["Write a hook for your next Reel", "/en/guides/reels-hooks"],
      ["How to schedule Reels", "/en/guides/how-to-schedule-instagram-reels"],
    ],
    faq: [
      [
        "Do I need to connect Instagram?",
        "No. To make a Reel from your own footage, upload a clip and describe your topic and audience. You can use your Instagram analysis as extra context if you have one.",
      ],
      [
        "Can I edit the script before rendering?",
        "Yes. Review the script and caption first. Your Reel only renders after you confirm.",
      ],
      [
        "Where can I check the cost of generation?",
        "The image and AI video tools show the model and cost before you generate. Model availability and usage limits depend on your access.",
      ],
      [
        "Can I download carousel slides?",
        "Yes. Download slides individually or as one ZIP. Designed backgrounds don’t need a separate image generation.",
      ],
      [
        "How does the teleprompter work?",
        "Create a script in xReels, then open the teleprompter from the script card to read it. You don’t need another teleprompter app. Record your video separately.",
      ],
      [
        "Can I make an avatar video today?",
        "The avatar module connects to your own provider account with your key. The first-party Expert Video format in the studio is still in development.",
      ],
    ],
    steps: [
      [
        "Start with what you have",
        "Pick a clip, jot down an idea, or tell OKI who you’re making content for.",
      ],
      [
        "Get the words right",
        "Ask OKI for hooks, a script, or a caption. Use your Instagram analysis if it’s available, or enter a topic and an audience.",
      ],
      [
        "Choose a format and review",
        "Make a Reel, an image, or a carousel. For a Reel from your own clip, edit the script and caption before rendering.",
      ],
    ],
    plan: [
      ["Calendar", "Add a finished Reel and pick a date and time."],
      [
        "Connection",
        "Publishing requires access and a supported account connected: Instagram, TikTok, or a Facebook Page. Requirements vary by platform.",
      ],
      [
        "Publish",
        "Schedule a post. Autopilot only submits posts automatically when its separate publishing switch is on.",
      ],
    ],
    sample: "I had ten minutes before my first meeting",
    modules: [
      [
        "Zernio",
        "Publishing",
        "Connect social accounts to publish scheduled videos. Access depends on your subscription and connected accounts.",
      ],
      [
        "HeyGen",
        "Talking-avatar video",
        "A separate studio under Modules. Connect your own HeyGen key and pay for generations through the provider.",
      ],
      [
        "ElevenLabs",
        "Voiceover voices",
        "Connect an ElevenLabs key to choose voices for voiceovers. Usage is billed through your provider account.",
      ],
    ],
  },
} as const;
