/**
 * Факты о xReels для страниц «О сервисе» и «Для ИИ-агентов», машиночитаемых описаний и llms.txt.
 * Источник цен - публичная страница «Цены» (/credits-pricing). Без названий сторонних сервисов,
 * только короткое тире "-", обращение на «ты».
 */
import { SITE_ORIGIN } from "./page-meta";

export const PRODUCT_FACTS_UPDATED = "2026-12-31";

export const SUBSCRIPTIONS = [
  {
    id: "free",
    name: { ru: "Бесплатная версия", en: "Free version" },
    priceRub: 0,
    period: null,
    includes: {
      ru: [
        "До 5 роликов с подложкой из своих видео",
        "До 5 загруженных подложек в библиотеке",
        "До 5 сценариев Яппинга с телесуфлёром",
        "Текстовый чат с помощником OKI",
        "100 кредитов в месяц на генерации и ответы OKI",
        "По 1 подключённому аккаунту Instagram и TikTok",
      ],
      en: [
        "Up to 5 reels built on your own clips",
        "Up to 5 uploaded clips in the library",
        "Up to 5 Yapping scripts with the teleprompter",
        "Text chat with the OKI assistant",
        "100 credits per month for generations and OKI replies",
        "1 connected Instagram account and 1 TikTok account",
      ],
    },
  },
  {
    id: "basic",
    name: { ru: "«Базовый»", en: "Basic" },
    priceRub: 1690,
    period: "month",
    includes: {
      ru: [
        "Ролики с подложкой без лимита в 5 штук",
        "Автосоздание роликов с подложкой - до 3 в день",
        "Полный автопилот: OKI собирает ролики и ставит их в «Медиаплан»",
        "Публикация сразу или по расписанию в Instagram, TikTok и Facebook",
        "Яппинг с телесуфлёром без лимита сценариев",
        "Разбор аккаунта и персональная база знаний о тебе",
        "100 кредитов в месяц",
      ],
      en: [
        "Backing-clip reels without the 5-reel limit",
        "Automatic backing-clip reels - up to 3 per day",
        "Full autopilot: OKI builds reels and adds them to the media plan",
        "Instant or scheduled posting to Instagram, TikTok and Facebook",
        "Yapping with the teleprompter, unlimited scripts",
        "Account analysis and a personal knowledge base about you",
        "100 credits per month",
      ],
    },
  },
  {
    id: "full",
    name: { ru: "«Полный доступ»", en: "Full access" },
    priceRub: 4990,
    period: "month",
    includes: {
      ru: [
        "Всё из «Базового»",
        "Автосоздание роликов с подложкой - до 10 в день",
        "2 500 кредитов каждый месяц",
        "Видео с нейросетями по шаблонам или своему описанию",
        "Видео по сценарию с цифровым аватаром",
        "Экспертные ролики с монтажом и озвучкой",
        "Картинки и карусели по готовым шаблонам",
      ],
      en: [
        "Everything in Basic",
        "Automatic backing-clip reels - up to 10 per day",
        "2,500 credits every month",
        "AI video from templates or your own description",
        "Scripted video with a digital avatar",
        "Expert videos edited from your clips with voiceover",
        "Images and carousels from ready templates",
      ],
    },
  },
] as const;

export const MCP_ENDPOINT = SITE_ORIGIN + "/mcp";

/** Публичный список инструментов MCP-сервера xReels (сами вызовы требуют входа в аккаунт). */
export const MCP_TOOLS: Array<{ name: string; ru: string; en: string; writes: boolean }> = [
  {
    name: "get_profile",
    ru: "Профиль автора: подписка, ниша, бриф, время публикаций, база знаний о тебе. Только чтение.",
    en: "Author profile: subscription, niche, brief, posting times, knowledge base. Read only.",
    writes: false,
  },
  {
    name: "get_niche",
    ru: "Ниша, бриф и кодовое слово. Только чтение.",
    en: "Niche, brief and code word. Read only.",
    writes: false,
  },
  {
    name: "list_backings",
    ru: "Загруженные подложки (исходные видео). Только чтение.",
    en: "Uploaded backing clips (source videos). Read only.",
    writes: false,
  },
  {
    name: "list_library",
    ru: "«Мой контент»: видео, изображения и карусели. Только чтение.",
    en: "My content: videos, images and carousels. Read only.",
    writes: false,
  },
  {
    name: "get_calendar",
    ru: "Медиаплан: запланированные ролики, дата, время и статус публикации. Только чтение.",
    en: "Media plan: scheduled reels with date, time and publishing status. Read only.",
    writes: false,
  },
  {
    name: "generate_hooks",
    ru: "Хуки под нишу и базу знаний о тебе. Списывает кредиты.",
    en: "Hooks for your niche and knowledge base. Spends credits.",
    writes: true,
  },
  {
    name: "start_reel_build",
    ru: "Запуск сборки роликов из подложек и хуков.",
    en: "Starts building reels from clips and hooks.",
    writes: true,
  },
  {
    name: "get_build_status",
    ru: "Статус сборок роликов. Только чтение.",
    en: "Reel build status. Read only.",
    writes: false,
  },
  {
    name: "generate_media",
    ru: "Создание картинки или видео по описанию в «Моём контенте».",
    en: "Creates an image or video from a description in My content.",
    writes: true,
  },
  {
    name: "get_media_status",
    ru: "Статус генераций и ссылка на готовый файл. Только чтение.",
    en: "Generation status and a link to the finished file. Read only.",
    writes: false,
  },
  {
    name: "upload_media",
    ru: "Загрузка фото, видео или аудио, в том числе готового MP4 до 300 МБ.",
    en: "Uploads a photo, video or audio file, including a finished MP4 up to 300 MB.",
    writes: true,
  },
  {
    name: "import_reel",
    ru: "Импорт готового MP4 в медиаплан без сжатия.",
    en: "Imports a finished MP4 into the media plan without compression.",
    writes: true,
  },
  {
    name: "import_carousel",
    ru: "Импорт готовой карусели из 2-20 слайдов в «Мой контент».",
    en: "Imports a finished carousel of 2-20 slides into My content.",
    writes: true,
  },
  {
    name: "schedule_reel",
    ru: "Постановка готового ролика в медиаплан на дату и время.",
    en: "Schedules a finished reel in the media plan.",
    writes: true,
  },
  {
    name: "schedule_carousel",
    ru: "Постановка карусели в медиаплан на Instagram-аккаунт.",
    en: "Schedules a carousel for an Instagram account.",
    writes: true,
  },
  {
    name: "unschedule_reel",
    ru: "Снятие ролика с медиаплана. Файл остаётся в «Моём контенте».",
    en: "Removes a reel from the media plan. The file stays in My content.",
    writes: true,
  },
  {
    name: "list_voices",
    ru: "Голоса для озвучки: встроенные, сохранённые и свои. Только чтение.",
    en: "Voiceover voices: built-in, saved and your own. Read only.",
    writes: false,
  },
  {
    name: "clone_voice",
    ru: "Создание своего голоса по аудиореференсу с чистой речью 3-30 секунд.",
    en: "Creates your own voice from a clean 3-30 second audio reference.",
    writes: true,
  },
  {
    name: "delete_voice",
    ru: "Удаление своего голоса.",
    en: "Deletes your own voice.",
    writes: true,
  },
  {
    name: "estimate_voiceover",
    ru: "Стоимость озвучки до запуска. Только чтение.",
    en: "Voiceover cost before launch. Read only.",
    writes: false,
  },
  {
    name: "generate_voiceover",
    ru: "Озвучка текста сохранённым голосом, результат - MP3. Русский текст получает ударения автоматически.",
    en: "Voices text with a saved voice and returns an MP3. Russian text gets stress marks automatically.",
    writes: true,
  },
];

export function productJson() {
  return {
    name: "xReels",
    alternateName: ["икс рилс", "xReels."],
    url: SITE_ORIGIN + "/",
    description: {
      ru: "xReels - онлайн-сервис, который собирает готовые Reels и короткие вертикальные видео из видео в твоей галерее: пишет хуки под твою нишу, собирает ролики и публикует их по расписанию в Instagram, TikTok и Facebook.",
      en: "xReels is an online service that builds ready Reels and short vertical videos from videos in your camera roll: it writes hooks for your niche, assembles reels and posts them on a schedule to Instagram, TikTok and Facebook.",
    },
    category: "MultimediaApplication",
    operatingSystem: "Web",
    languages: ["ru", "en"],
    audience: {
      ru: "Эксперты, авторы, малый бизнес и специалисты, которым нужны регулярные Reels, TikTok и Shorts без съёмки себя и монтажа.",
      en: "Experts, creators, small businesses and specialists who need regular Reels, TikTok and Shorts without filming themselves or editing.",
    },
    features: {
      ru: [
        "OKI - личный ИИ-ассистент: хуки, сценарии, тексты каруселей и идеи",
        "Ролики из видео в галерее без съёмки и монтажа",
        "Сортировка подложек: дубли, тёмные и размытые кадры убираются",
        "Текст в безопасной зоне, не перекрывает лицо",
        "Яппинг: запись видео с телесуфлёром",
        "Карусели, картинки и видео с нейросетями",
        "Медиаплан и автопубликация по расписанию",
        "Пробные Reels в Instagram",
        "Статистика просмотров и комментариев за 7, 30 и 90 дней",
        "MCP-сервер для ИИ-агентов",
      ],
      en: [
        "OKI - a personal AI assistant: hooks, scripts, carousel copy and ideas",
        "Reels from camera roll videos without filming or editing",
        "Clip sorting: duplicates, dark and blurry clips removed",
        "Text in the safe zone, away from faces",
        "Yapping: recording video with a teleprompter",
        "Carousels, images and AI video",
        "Media plan and scheduled autoposting",
        "Instagram trial reels",
        "Views and comments statistics for 7, 30 and 90 days",
        "MCP server for AI agents",
      ],
    },
    subscriptions: SUBSCRIPTIONS.map((s) => ({
      id: s.id,
      name: s.name,
      price: s.priceRub,
      currency: "RUB",
      period: s.period,
      includes: s.includes,
    })),
    credits: {
      ru: "1 кредит равен 1 ₽. Точная стоимость видна перед запуском.",
      en: "1 credit equals 1 RUB. The exact cost is shown before launch.",
    },
    links: {
      home: SITE_ORIGIN + "/",
      pricing: SITE_ORIGIN + "/credits-pricing",
      about: SITE_ORIGIN + "/about",
      faq: SITE_ORIGIN + "/faq",
      guides: SITE_ORIGIN + "/guides",
      signup: SITE_ORIGIN + "/register",
      agents: SITE_ORIGIN + "/ai",
      llms: SITE_ORIGIN + "/llms.txt",
      llmsFull: SITE_ORIGIN + "/llms-full.txt",
      openapi: SITE_ORIGIN + "/openapi.json",
      sitemap: SITE_ORIGIN + "/sitemap.xml",
    },
    mcp: {
      endpoint: MCP_ENDPOINT,
      transport: "streamable-http",
      authentication: {
        oauth: {
          protectedResourceMetadata: SITE_ORIGIN + "/.well-known/oauth-protected-resource",
          authorizationServerMetadata: SITE_ORIGIN + "/.well-known/oauth-authorization-server",
        },
        apiKey: "Authorization: Bearer <key>",
      },
      tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.ru, readOnly: !t.writes })),
    },
    publisher: {
      name: "ИП Сергеев Александр Сергеевич",
      email: "sergeevmlm@gmail.com",
      telegram: "https://t.me/x_reels",
    },
    updated: PRODUCT_FACTS_UPDATED,
  };
}

export function openApiJson() {
  const jsonResponse = (description: string) => ({
    description,
    content: { "application/json": { schema: { type: "object" } } },
  });
  const textResponse = (description: string, type = "text/plain") => ({
    description,
    content: { [type]: { schema: { type: "string" } } },
  });
  return {
    openapi: "3.1.0",
    info: {
      title: "xReels public API",
      version: PRODUCT_FACTS_UPDATED,
      description:
        "Публичные машиночитаемые описания xReels и точка подключения MCP-сервера. Действия в аккаунте выполняются через MCP после входа.",
    },
    servers: [{ url: SITE_ORIGIN }],
    paths: {
      "/api/public/product.json": {
        get: {
          operationId: "getProduct",
          summary: "Описание xReels, подписки, ссылки и MCP",
          responses: { "200": jsonResponse("Описание продукта") },
        },
      },
      "/api/public/app-release": {
        get: {
          operationId: "getAppRelease",
          summary: "Текущая версия приложения",
          responses: { "200": jsonResponse("Версия") },
        },
      },
      "/llms.txt": {
        get: {
          operationId: "getLlmsTxt",
          summary: "Краткое описание для языковых моделей",
          responses: { "200": textResponse("llms.txt") },
        },
      },
      "/llms-full.txt": {
        get: {
          operationId: "getLlmsFullTxt",
          summary: "Полное описание и краткие ответы всех статей",
          responses: { "200": textResponse("llms-full.txt") },
        },
      },
      "/sitemap.xml": {
        get: {
          operationId: "getSitemap",
          summary: "Карта сайта",
          responses: { "200": textResponse("sitemap", "application/xml") },
        },
      },
      "/mcp": {
        post: {
          operationId: "mcp",
          summary:
            "MCP-сервер xReels (JSON-RPC 2.0, Streamable HTTP). Нужен вход через OAuth или API-ключ.",
          security: [{ bearerAuth: [] }, { oauth: ["mcp"] }],
          requestBody: {
            required: true,
            content: { "application/json": { schema: { type: "object" } } },
          },
          responses: {
            "200": jsonResponse("Ответ JSON-RPC"),
            "401": jsonResponse("Нужна авторизация"),
          },
        },
      },
    },
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer" },
        oauth: {
          type: "oauth2",
          flows: {
            authorizationCode: {
              authorizationUrl: SITE_ORIGIN + "/oauth/authorize",
              tokenUrl: SITE_ORIGIN + "/oauth/token",
              scopes: { mcp: "Доступ к MCP-серверу xReels от имени пользователя" },
            },
          },
        },
      },
    },
  };
}

export function mcpManifestJson() {
  return {
    name: "xReels",
    description:
      "MCP-сервер xReels: медиаплан, сборка роликов, хуки, «Мой контент», озвучка и свои голоса.",
    endpoint: MCP_ENDPOINT,
    transport: "streamable-http",
    documentation: SITE_ORIGIN + "/ai",
    product: SITE_ORIGIN + "/api/public/product.json",
    openapi: SITE_ORIGIN + "/openapi.json",
    authentication: {
      type: "oauth2",
      protectedResourceMetadata: SITE_ORIGIN + "/.well-known/oauth-protected-resource",
      authorizationServerMetadata: SITE_ORIGIN + "/.well-known/oauth-authorization-server",
      apiKeyHeader: "Authorization: Bearer <key>",
    },
    tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.ru, readOnly: !t.writes })),
  };
}
