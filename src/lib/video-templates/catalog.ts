/**
 * Клиентский каталог 1-клик видео-шаблонов для раздела «Мой контент -> Шаблоны».
 * Все названия и описания - на чистом клиентском языке (без упоминания сторонних движков и длинных тире).
 */
export const VIDEO_TEMPLATE_RENDER_CREDITS = 15;

export interface VideoTemplateSlotField {
  key: string;
  label: { ru: string; en: string };
  placeholder: { ru: string; en: string };
  defaultValue: { ru: string; en: string };
  required?: boolean;
  maxLength?: number;
}

export interface VideoTemplateCatalogEntry {
  id: string;
  credits: number;
  title: { ru: string; en: string };
  badge: { ru: string; en: string };
  description: { ru: string; en: string };
  supportsHookTitle: boolean;
  defaultHookTitle: { ru: string; en: string };
  slotFields: VideoTemplateSlotField[];
}

export const VIDEO_TEMPLATE_CATALOG: VideoTemplateCatalogEntry[] = [
  {
    id: "walk_talk_3d_bold_v1",
    credits: VIDEO_TEMPLATE_RENDER_CREDITS,
    title: {
      ru: "Прогулка и 3D-титры",
      en: "Walk & Talk 3D",
    },
    badge: {
      ru: "Хит для экспертов",
      en: "Creator pick",
    },
    description: {
      ru: "Динамичный 9:16 с плавным наездом камеры, крупными пословными титрами и чистым звуком.",
      en: "Dynamic 9:16 edit with subtle zoom, bold word-synced captions, and balanced audio.",
    },
    supportsHookTitle: false,
    defaultHookTitle: { ru: "", en: "" },
    slotFields: [],
  },
  {
    id: "kostya-montazh-01",
    credits: VIDEO_TEMPLATE_RENDER_CREDITS,
    title: {
      ru: "Динамичный монтаж",
      en: "Dynamic Reels Edit",
    },
    badge: {
      ru: "С выезжающим заголовком",
      en: "With sliding title",
    },
    description: {
      ru: "Вертикальный ролик 9:16 с выезжающим заголовком на старте, пословными субтитрами ниже лица и уникализацией.",
      en: "Vertical 9:16 reel with a sliding intro title, below-chin word captions, and unique export.",
    },
    supportsHookTitle: true,
    defaultHookTitle: { ru: "КАК ЭТО РАБОТАЕТ", en: "HOW IT WORKS" },
    slotFields: [
      {
        key: "hook_text",
        label: { ru: "Заголовок в начале ролика (необязательно)", en: "Intro title (optional)" },
        placeholder: { ru: "КАК ЭТО РАБОТАЕТ", en: "HOW IT WORKS" },
        defaultValue: { ru: "КАК ЭТО РАБОТАЕТ", en: "HOW IT WORKS" },
        maxLength: 120,
      },
    ],
  },
  {
    id: "walk_talk_3d_bold_v2",
    credits: VIDEO_TEMPLATE_RENDER_CREDITS,
    title: {
      ru: "Прогулка 3D - динамичный",
      en: "Walk & Talk 3D Dynamic",
    },
    badge: {
      ru: "Вырезка пауз и ритм-бит",
      en: "Pause trim & beat",
    },
    description: {
      ru: "Быстрые наезды камеры каждые 2 секунды, вспышки на склейках, удаление пауз, мягкий фоновый бит и крупные титры.",
      en: "Fast camera punch-ins every 2 seconds, flash cuts, silence trimming, subtle beat, and bold captions.",
    },
    supportsHookTitle: false,
    defaultHookTitle: { ru: "", en: "" },
    slotFields: [
      {
        key: "cta_text",
        label: { ru: "Призыв в конце ролика (необязательно)", en: "Closing call to action (optional)" },
        placeholder: { ru: "напиши ОКИ ↓", en: "comment OKI ↓" },
        defaultValue: { ru: "напиши ОКИ ↓", en: "comment OKI ↓" },
        maxLength: 100,
      },
    ],
  },
  {
    id: "when_punchline_v1",
    credits: VIDEO_TEMPLATE_RENDER_CREDITS,
    title: {
      ru: "«Когда…»: ситуация и развязка",
      en: "\"When...\": setup & twist",
    },
    badge: {
      ru: "Короткий 9-13 с",
      en: "Short 9-13 s",
    },
    description: {
      ru: "Узнаваемая ситуация в верхней части кадра, резкая смена плана со вспышкой и яркая развязка.",
      en: "Relatable setup at the top, quick flash transition, and a punchy closing twist.",
    },
    supportsHookTitle: false,
    defaultHookTitle: { ru: "", en: "" },
    slotFields: [
      {
        key: "situation_text",
        label: { ru: "Текст ситуации сверху", en: "Top setup text" },
        placeholder: {
          ru: "Когда клиент пишет «я подумаю» и пропадает на неделю",
          en: "When a client says I will think about it and disappears for a week",
        },
        defaultValue: {
          ru: "Когда клиент пишет «я подумаю» и пропадает на неделю",
          en: "When a client says I will think about it and disappears for a week",
        },
        required: true,
        maxLength: 180,
      },
      {
        key: "punchline_text",
        label: { ru: "Текст развязки", en: "Closing twist text" },
        placeholder: {
          ru: "А потом спрашивает, почему квартира уже продана?",
          en: "And then asks why the apartment is already sold?",
        },
        defaultValue: {
          ru: "А потом спрашивает, почему квартира уже продана?",
          en: "And then asks why the apartment is already sold?",
        },
        required: true,
        maxLength: 180,
      },
    ],
  },
  {
    id: "in_car_situational_v1",
    credits: VIDEO_TEMPLATE_RENDER_CREDITS,
    title: {
      ru: "«За рулём»: живой момент",
      en: "In-car situational",
    },
    badge: {
      ru: "Короткий 8-12 с",
      en: "Short 8-12 s",
    },
    description: {
      ru: "Камерный формат из салона авто с крупным ситуативным текстом сверху и резким приближением на эмоции.",
      en: "Authentic in-car style with bold top text and a sharp reaction zoom.",
    },
    supportsHookTitle: false,
    defaultHookTitle: { ru: "", en: "" },
    slotFields: [
      {
        key: "situation_text",
        label: { ru: "Ситуация в начале", en: "Opening setup" },
        placeholder: {
          ru: "Когда записал десять роликов на неделю вперёд",
          en: "When you filmed ten reels for the week ahead",
        },
        defaultValue: {
          ru: "Когда записал десять роликов на неделю вперёд",
          en: "When you filmed ten reels for the week ahead",
        },
        required: true,
        maxLength: 160,
      },
      {
        key: "punchline_text",
        label: { ru: "Развязка", en: "Closing reaction" },
        placeholder: {
          ru: "И вспомнил, что забыл включить микрофон!",
          en: "And realized you forgot to turn on the mic!",
        },
        defaultValue: {
          ru: "И вспомнил, что забыл включить микрофон!",
          en: "And realized you forgot to turn on the mic!",
        },
        required: true,
        maxLength: 160,
      },
    ],
  },
  {
    id: "screen_chat_dialogue_v1",
    credits: VIDEO_TEMPLATE_RENDER_CREDITS,
    title: {
      ru: "Переписка на экране",
      en: "On-screen chat dialogue",
    },
    badge: {
      ru: "Диалог 10-15 с",
      en: "Dialogue 10-15 s",
    },
    description: {
      ru: "Всплывающие сообщения клиента и эксперта со звуковыми акцентами и итоговым выводом в финале.",
      en: "Pop-up chat messages between client and expert with sound cues and a closing takeaway.",
    },
    supportsHookTitle: false,
    defaultHookTitle: { ru: "", en: "" },
    slotFields: [
      {
        key: "msg_1",
        label: { ru: "Сообщение 1 (клиент)", en: "Message 1 (client)" },
        placeholder: {
          ru: "Здравствуйте! А можно посмотреть квартиру завтра?",
          en: "Hi! Can I view the apartment tomorrow?",
        },
        defaultValue: {
          ru: "Здравствуйте! А можно посмотреть квартиру завтра?",
          en: "Hi! Can I view the apartment tomorrow?",
        },
        required: true,
        maxLength: 140,
      },
      {
        key: "msg_2",
        label: { ru: "Сообщение 2 (ответ)", en: "Message 2 (reply)" },
        placeholder: {
          ru: "Можно. Во сколько вам удобно?",
          en: "Sure. What time works best for you?",
        },
        defaultValue: {
          ru: "Можно. Во сколько вам удобно?",
          en: "Sure. What time works best for you?",
        },
        required: true,
        maxLength: 140,
      },
      {
        key: "msg_3",
        label: { ru: "Сообщение 3 (клиент)", en: "Message 3 (client)" },
        placeholder: {
          ru: "А вы риелтор или собственник?",
          en: "Are you an agent or the owner?",
        },
        defaultValue: {
          ru: "А вы риелтор или собственник?",
          en: "Are you an agent or the owner?",
        },
        required: true,
        maxLength: 140,
      },
      {
        key: "msg_4",
        label: { ru: "Сообщение 4 (ответ)", en: "Message 4 (reply)" },
        placeholder: {
          ru: "Я брокер. Подберу ещё два похожих варианта в этом доме.",
          en: "I am a broker. I will prepare two similar options in this building.",
        },
        defaultValue: {
          ru: "Я брокер. Подберу ещё два похожих варианта в этом доме.",
          en: "I am a broker. I will prepare two similar options in this building.",
        },
        required: true,
        maxLength: 140,
      },
      {
        key: "msg_5",
        label: { ru: "Сообщение 5 (клиент)", en: "Message 5 (client)" },
        placeholder: {
          ru: "Отлично, давайте в семь.",
          en: "Great, let us do 7 PM.",
        },
        defaultValue: {
          ru: "Отлично, давайте в семь.",
          en: "Great, let us do 7 PM.",
        },
        required: true,
        maxLength: 140,
      },
      {
        key: "insight_text",
        label: { ru: "Главный вывод в финале", en: "Closing takeaway" },
        placeholder: {
          ru: "Отвечай на вопрос клиента и сразу предлагай следующий шаг.",
          en: "Answer the question and suggest the next step right away.",
        },
        defaultValue: {
          ru: "Отвечай на вопрос клиента и сразу предлагай следующий шаг.",
          en: "Answer the question and suggest the next step right away.",
        },
        required: true,
        maxLength: 160,
      },
      {
        key: "cta_text",
        label: { ru: "Призыв в конце (необязательно)", en: "Closing call to action (optional)" },
        placeholder: {
          ru: "Напиши «план» - пришлю сценарий ответов.",
          en: "Comment plan - I will send the reply script.",
        },
        defaultValue: {
          ru: "Напиши «план» - пришлю сценарий ответов.",
          en: "Comment plan - I will send the reply script.",
        },
        maxLength: 120,
      },
    ],
  },
  {
    id: "comment_hook_reply_v1",
    credits: VIDEO_TEMPLATE_RENDER_CREDITS,
    title: {
      ru: "Комментарий как старт",
      en: "Comment reply opener",
    },
    badge: {
      ru: "Разбор 15-28 с",
      en: "Reply 15-28 s",
    },
    description: {
      ru: "Плашка с вопросом подписчика в начале, динамичный разбор со сменой планов и финальный призыв.",
      en: "Viewer comment card up front, dynamic speaker reply with camera cuts, and a closing call to action.",
    },
    supportsHookTitle: false,
    defaultHookTitle: { ru: "", en: "" },
    slotFields: [
      {
        key: "comment_text",
        label: { ru: "Текст комментария зрителя", en: "Viewer comment text" },
        placeholder: {
          ru: "А если у меня маленький город, кому мне там продавать через видео?",
          en: "What if I live in a small town, who can I sell to with video?",
        },
        defaultValue: {
          ru: "А если у меня маленький город, кому мне там продавать через видео?",
          en: "What if I live in a small town, who can I sell to with video?",
        },
        required: true,
        maxLength: 200,
      },
      {
        key: "cta_text",
        label: { ru: "Финальный призыв (необязательно)", en: "Closing call to action (optional)" },
        placeholder: {
          ru: "Задай свой вопрос в комментариях",
          en: "Ask your question in the comments",
        },
        defaultValue: {
          ru: "Задай свой вопрос в комментариях",
          en: "Ask your question in the comments",
        },
        maxLength: 120,
      },
    ],
  },
];

export function findCatalogTemplate(id: string): VideoTemplateCatalogEntry | undefined {
  return VIDEO_TEMPLATE_CATALOG.find((item) => item.id === id);
}
