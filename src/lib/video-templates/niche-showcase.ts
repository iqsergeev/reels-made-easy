/**
 * Витрина готовых видео-шаблонов по нишам и форматам сборки для раздела «Мой контент -> Шаблоны».
 * Все клиентские подписи - на чистом русском (без сторонних названий, длинных тире и англицизмов).
 */
import type { VideoTemplateSlotField } from "./catalog";

export const TEMPLATE_NICHES = [
  "real_estate",
  "business_marketing",
  "beauty",
  "content",
] as const;

export type TemplateNiche = (typeof TEMPLATE_NICHES)[number];
export type TemplateNicheFilter = "all" | TemplateNiche;

export const TEMPLATE_ASSEMBLY_FORMATS = [
  "avatar_voice",
  "object_scenes",
  "hybrid",
] as const;

export type TemplateAssemblyFormat = (typeof TEMPLATE_ASSEMBLY_FORMATS)[number];

export interface NicheTabOption {
  id: TemplateNicheFilter;
  label: { ru: string; en: string };
}

export const TEMPLATE_NICHE_TABS: readonly NicheTabOption[] = [
  { id: "all", label: { ru: "Все", en: "All" } },
  { id: "real_estate", label: { ru: "Недвижимость", en: "Real estate" } },
  { id: "business_marketing", label: { ru: "Бизнес и маркетинг", en: "Business & marketing" } },
  { id: "beauty", label: { ru: "Бьюти и красота", en: "Beauty & care" } },
  { id: "content", label: { ru: "Контент", en: "Content" } },
];

export const ASSEMBLY_FORMAT_META: Record<
  TemplateAssemblyFormat,
  {
    badge: { ru: string; en: string };
    summary: { ru: string; en: string };
    defaultInputs: { ru: string; en: string };
  }
> = {
  avatar_voice: {
    badge: { ru: "Аватар + голос", en: "Avatar + voice" },
    summary: {
      ru: "Личный блог и экспертный ролик: твой аватар, озвучка, титры и оформление.",
      en: "Personal blog & expert reel: your avatar, voiceover, subtitles, and styling.",
    },
    defaultInputs: {
      ru: "Аватар, голос и короткий текст",
      en: "Avatar, voice, and short script",
    },
  },
  object_scenes: {
    badge: { ru: "Сцены по фото", en: "Scenes from photos" },
    summary: {
      ru: "Живые сцены объекта или продукта из фото с озвучкой и субтитрами.",
      en: "Live object or product scenes generated from photos with voiceover and subtitles.",
    },
    defaultInputs: {
      ru: "Фото, планировка и описание объекта",
      en: "Photos, floor plan, and object description",
    },
  },
  hybrid: {
    badge: { ru: "Гибрид: аватар + сцены", en: "Hybrid: avatar + scenes" },
    summary: {
      ru: "Аватар ведёт вступление и финал, а в середине идут живые сцены объекта или продукта.",
      en: "Avatar hosts intro and outro while generated object or product scenes play in the middle.",
    },
    defaultInputs: {
      ru: "Аватар, голос, фото объекта и короткий текст",
      en: "Avatar, voice, object photos, and short script",
    },
  },
};

export interface NicheShowcaseTemplate {
  id: string;
  niche: TemplateNiche;
  assemblyFormat: TemplateAssemblyFormat;
  mode: "video_montage" | "photo_to_video_montage";
  credits: number;
  title: { ru: string; en: string };
  description: { ru: string; en: string };
  requiredInputs: { ru: string; en: string };
  previewVideoUrl: string;
  posterUrl: string;
  supportsInteriorTransform?: boolean;
  aiPromptTemplate: string;
  slotFields: VideoTemplateSlotField[];
}

export function normalizeTemplateNiche(raw: string | null | undefined, category?: string | null): TemplateNiche {
  const val = String(raw ?? "").trim().toLowerCase();
  if (val === "real_estate" || val === "business_marketing" || val === "beauty" || val === "content") {
    return val;
  }
  const cat = String(category ?? "").trim().toLowerCase();
  if (cat.includes("real_estate") || cat.includes("estate") || cat.includes("broker")) return "real_estate";
  if (cat.includes("business") || cat.includes("marketing") || cat.includes("sales")) return "business_marketing";
  if (cat.includes("beauty") || cat.includes("care") || cat.includes("salon")) return "beauty";
  return "content";
}

export function normalizeAssemblyFormat(
  raw: string | null | undefined,
  mode?: string | null,
): TemplateAssemblyFormat {
  const val = String(raw ?? "").trim().toLowerCase();
  if (val === "avatar_voice" || val === "object_scenes" || val === "hybrid") {
    return val;
  }
  return mode === "photo_to_video_montage" ? "object_scenes" : "avatar_voice";
}

export function getNicheLabel(niche: TemplateNiche, lang: "ru" | "en"): string {
  return TEMPLATE_NICHE_TABS.find((t) => t.id === niche)?.label[lang] ?? (lang === "en" ? "Content" : "Контент");
}

export const NICHE_SHOWCASE_TEMPLATES: readonly NicheShowcaseTemplate[] = [
  // --- НЕДВИЖИМОСТЬ (10) ---
  {
    id: "re-broker-personal-blog",
    niche: "real_estate",
    assemblyFormat: "avatar_voice",
    mode: "video_montage",
    credits: 15,
    title: {
      ru: "Разбор рынка от брокера",
      en: "Broker market breakdown",
    },
    description: {
      ru: "Личный блог брокера: твой аватар разбирает цены и тренды района, на экране крупные титры и акцент на цифрах.",
      en: "Broker personal blog: your avatar breaks down district prices and trends with bold captions and key numbers.",
    },
    requiredInputs: {
      ru: "Аватар, голос и короткий текст",
      en: "Avatar, voice, and short script",
    },
    previewVideoUrl: "/templates/niche/re-broker-personal-blog.mp4",
    posterUrl: "/templates/niche/re-broker-personal-blog.webp",
    aiPromptTemplate:
      "Vertical 9:16 real estate broker personal blog reel, confident expert delivery, clean bold subtitles below face, crisp urban contrast.",
    slotFields: [
      {
        key: "hook_text",
        label: { ru: "Заголовок сверху", en: "Top headline" },
        placeholder: { ru: "ЦЕНЫ В РАЙОНЕ ВЫРОСЛИ НА 14%", en: "DISTRICT PRICES UP 14%" },
        defaultValue: { ru: "ЦЕНЫ В РАЙОНЕ ВЫРОСЛИ НА 14%", en: "DISTRICT PRICES UP 14%" },
        maxLength: 100,
      },
      {
        key: "cta_text",
        label: { ru: "Призыв в конце", en: "Closing call to action" },
        placeholder: { ru: "Напиши РАЙОН - пришлю подборку", en: "Comment AREA for the list" },
        defaultValue: { ru: "Напиши РАЙОН - пришлю подборку", en: "Comment AREA for the list" },
        maxLength: 100,
      },
    ],
  },
  {
    id: "re-unfinished-to-interior",
    niche: "real_estate",
    assemblyFormat: "object_scenes",
    mode: "photo_to_video_montage",
    credits: 20,
    title: {
      ru: "Квартира без отделки и готовый интерьер",
      en: "Unfinished flat to finished interior",
    },
    description: {
      ru: "Загрузи фото бетонных стен и планировку - система создаст плавное превращение в готовый дизайн-интерьер с озвучкой и титрами.",
      en: "Upload raw concrete photos and a floor plan to generate a smooth transformation into a finished designed interior with voiceover.",
    },
    requiredInputs: {
      ru: "Фото без отделки, планировка и описание объекта",
      en: "Unfinished photo, floor plan, and object description",
    },
    previewVideoUrl: "/templates/niche/re-unfinished-to-interior.mp4",
    posterUrl: "/templates/niche/re-unfinished-to-interior.webp",
    supportsInteriorTransform: true,
    aiPromptTemplate:
      "Vertical 9:16 smooth architectural transformation of an unfinished bare concrete apartment from the uploaded photo into a warm modern designed interior with oak flooring, soft daylight, and designer furniture, keeping exact room geometry and window placement. {{script_text}}",
    slotFields: [
      {
        key: "object_params",
        label: { ru: "Площадь и район", en: "Area & district" },
        placeholder: { ru: "64 м2, ЖК у парка, сдача в этом году", en: "64 m2, Park Residence" },
        defaultValue: { ru: "64 м2, ЖК у парка", en: "64 m2, Park Residence" },
        maxLength: 120,
      },
      {
        key: "interior_style",
        label: { ru: "Стиль готового интерьера", en: "Target interior style" },
        placeholder: { ru: "Тёплый минимализм, светлое дерево", en: "Warm minimalism, light oak" },
        defaultValue: { ru: "Тёплый минимализм, светлое дерево", en: "Warm minimalism, light oak" },
        maxLength: 100,
      },
    ],
  },
  {
    id: "re-object-showcase-tour",
    niche: "real_estate",
    assemblyFormat: "object_scenes",
    mode: "photo_to_video_montage",
    credits: 20,
    title: {
      ru: "Показ квартиры или дома по фото",
      en: "Apartment or house tour from photos",
    },
    description: {
      ru: "Живой видеообзор квартиры, дома или участка из твоих фотографий с плавным движением камеры, цифрами площади и озвучкой.",
      en: "Lively video tour of an apartment, house, or land plot from your photos with smooth camera motion, specs, and voiceover.",
    },
    requiredInputs: {
      ru: "Фото объекта, планировка и описание",
      en: "Object photos, floor plan, and description",
    },
    previewVideoUrl: "/templates/niche/re-object-showcase-tour.mp4",
    posterUrl: "/templates/niche/re-object-showcase-tour.webp",
    supportsInteriorTransform: true,
    aiPromptTemplate:
      "Vertical 9:16 real estate showcase walkthrough generated from the uploaded property photo, smooth gimbal pan across the room and windows, natural architectural lighting, clean cinematic footage without on-screen text. {{script_text}}",
    slotFields: [
      {
        key: "object_params",
        label: { ru: "Параметры объекта", en: "Property specs" },
        placeholder: { ru: "78 м2, 3 комнаты, вид на парк", en: "78 m2, 3 rooms, park view" },
        defaultValue: { ru: "78 м2, 3 комнаты, вид на парк", en: "78 m2, 3 rooms, park view" },
        maxLength: 120,
      },
    ],
  },
  {
    id: "re-broker-hybrid-listing",
    niche: "real_estate",
    assemblyFormat: "hybrid",
    mode: "photo_to_video_montage",
    credits: 25,
    title: {
      ru: "Брокер + обзор объекта",
      en: "Broker + property showcase",
    },
    description: {
      ru: "Твой аватар открывает и закрывает ролик с призывом на просмотр, а в середине идут оживлённые сцены квартиры или дома.",
      en: "Your avatar opens and closes the reel with a viewing invite while lively property scenes play in the middle.",
    },
    requiredInputs: {
      ru: "Аватар, голос, фото объекта и короткий текст",
      en: "Avatar, voice, property photo, and short script",
    },
    previewVideoUrl: "/templates/niche/re-broker-hybrid-listing.mp4",
    posterUrl: "/templates/niche/re-broker-hybrid-listing.webp",
    supportsInteriorTransform: true,
    aiPromptTemplate:
      "Vertical 9:16 hybrid real estate reel: smooth architectural showcase scenes of the uploaded property photo for the middle segment between host intro and outro, crisp daylight, clean footage. {{script_text}}",
    slotFields: [
      {
        key: "object_params",
        label: { ru: "Главный плюс объекта", en: "Key highlight" },
        placeholder: { ru: "Кухня-гостиная 28 м2 и терраса", en: "28 m2 living kitchen & terrace" },
        defaultValue: { ru: "Кухня-гостиная 28 м2 и терраса", en: "28 m2 living kitchen & terrace" },
        maxLength: 120,
      },
    ],
  },

  {
    id: "re-broker-story",
    niche: "real_estate",
    assemblyFormat: "avatar_voice",
    mode: "video_montage",
    credits: 15,
    title: {
      ru: "История из практики брокера",
      en: "Broker case story"
    },
    description: {
      ru: "Личный блог брокера: короткая история сделки с завязкой, поворотом и выводом для зрителя.",
      en: "Broker personal blog: a short deal story with a setup, a twist, and a takeaway."
    },
    requiredInputs: {
      ru: "Аватар или видео, голос и короткий текст",
      en: "Avatar or video, voice, and short script"
    },
    previewVideoUrl: "/templates/niche/re-broker-story.mp4",
    posterUrl: "/templates/niche/re-broker-story.webp",
    aiPromptTemplate: "Vertical 9:16 real estate reel: Broker case story. Clean footage without on-screen text.",
    slotFields: [
      {
        key: "hook_text",
        label: {
          ru: "Заголовок сверху",
          en: "Top headline"
        },
        placeholder: {
          ru: "Клиент чуть не купил квартиру с долгами",
          en: "A client almost bought a flat with debts"
        },
        defaultValue: {
          ru: "Клиент чуть не купил квартиру с долгами",
          en: "A client almost bought a flat with debts"
        },
        maxLength: 120
      },
      {
        key: "cta_text",
        label: {
          ru: "Призыв в конце",
          en: "Closing call to action"
        },
        placeholder: {
          ru: "Напиши ПОКАЗ - договоримся о просмотре",
          en: "Comment VIEW to book a visit"
        },
        defaultValue: {
          ru: "Напиши ПОКАЗ - договоримся о просмотре",
          en: "Comment VIEW to book a visit"
        },
        maxLength: 120
      }
    ]
  },
  {
    id: "re-broker-tips",
    niche: "real_estate",
    assemblyFormat: "avatar_voice",
    mode: "video_montage",
    credits: 15,
    title: {
      ru: "Три совета покупателю",
      en: "Three tips for buyers"
    },
    description: {
      ru: "Экспертный ролик брокера: три понятных совета с номерами на экране и призывом в конце.",
      en: "Expert broker reel: three clear tips numbered on screen and a closing call to action."
    },
    requiredInputs: {
      ru: "Аватар или видео, голос и короткий текст",
      en: "Avatar or video, voice, and short script"
    },
    previewVideoUrl: "/templates/niche/re-broker-tips.mp4",
    posterUrl: "/templates/niche/re-broker-tips.webp",
    aiPromptTemplate: "Vertical 9:16 real estate reel: Three tips for buyers. Clean footage without on-screen text.",
    slotFields: [
      {
        key: "hook_text",
        label: {
          ru: "Заголовок сверху",
          en: "Top headline"
        },
        placeholder: {
          ru: "3 ошибки при покупке квартиры",
          en: "3 mistakes when buying a flat"
        },
        defaultValue: {
          ru: "3 ошибки при покупке квартиры",
          en: "3 mistakes when buying a flat"
        },
        maxLength: 120
      },
      {
        key: "tip_1",
        label: {
          ru: "Совет 1",
          en: "Tip 1"
        },
        placeholder: {
          ru: "1. Проверь документы",
          en: "1. Check the documents"
        },
        defaultValue: {
          ru: "1. Проверь документы",
          en: "1. Check the documents"
        },
        maxLength: 120
      },
      {
        key: "tip_2",
        label: {
          ru: "Совет 2",
          en: "Tip 2"
        },
        placeholder: {
          ru: "2. Приезжай вечером",
          en: "2. Visit in the evening"
        },
        defaultValue: {
          ru: "2. Приезжай вечером",
          en: "2. Visit in the evening"
        },
        maxLength: 120
      },
      {
        key: "tip_3",
        label: {
          ru: "Совет 3",
          en: "Tip 3"
        },
        placeholder: {
          ru: "3. Считай полную цену",
          en: "3. Count the full price"
        },
        defaultValue: {
          ru: "3. Считай полную цену",
          en: "3. Count the full price"
        },
        maxLength: 120
      },
      {
        key: "cta_text",
        label: {
          ru: "Призыв в конце",
          en: "Closing call to action"
        },
        placeholder: {
          ru: "Напиши ПОКАЗ - договоримся о просмотре",
          en: "Comment VIEW to book a visit"
        },
        defaultValue: {
          ru: "Напиши ПОКАЗ - договоримся о просмотре",
          en: "Comment VIEW to book a visit"
        },
        maxLength: 120
      }
    ]
  },
  {
    id: "re-house-listing",
    niche: "real_estate",
    assemblyFormat: "object_scenes",
    mode: "photo_to_video_montage",
    credits: 20,
    title: {
      ru: "Объявление загородного дома",
      en: "Country house listing"
    },
    description: {
      ru: "Обзор дома по фото: фасад, комнаты, терраса, площадь и цена на плашках.",
      en: "House tour from photos: facade, rooms, terrace, area and price on screen."
    },
    requiredInputs: {
      ru: "Фото объекта, планировка и описание",
      en: "Property photos, floor plan, and description"
    },
    previewVideoUrl: "/templates/niche/re-house-listing.mp4",
    posterUrl: "/templates/niche/re-house-listing.webp",
    supportsInteriorTransform: true,
    aiPromptTemplate: "Vertical 9:16 real estate reel: Country house listing. Clean footage without on-screen text.",
    slotFields: [
      {
        key: "object_params",
        label: {
          ru: "Параметры дома",
          en: "House specs"
        },
        placeholder: {
          ru: "Дом 180 м2 на участке 10 соток",
          en: "180 m2 house on a 1000 m2 plot"
        },
        defaultValue: {
          ru: "Дом 180 м2 на участке 10 соток",
          en: "180 m2 house on a 1000 m2 plot"
        },
        maxLength: 120
      },
      {
        key: "price_text",
        label: {
          ru: "Цена",
          en: "Price"
        },
        placeholder: {
          ru: "24 млн ₽",
          en: "24M RUB"
        },
        defaultValue: {
          ru: "24 млн ₽",
          en: "24M RUB"
        },
        maxLength: 120
      },
      {
        key: "cta_text",
        label: {
          ru: "Призыв в конце",
          en: "Closing call to action"
        },
        placeholder: {
          ru: "Напиши ПОКАЗ - договоримся о просмотре",
          en: "Comment VIEW to book a visit"
        },
        defaultValue: {
          ru: "Напиши ПОКАЗ - договоримся о просмотре",
          en: "Comment VIEW to book a visit"
        },
        maxLength: 120
      }
    ]
  },
  {
    id: "re-land-listing",
    niche: "real_estate",
    assemblyFormat: "object_scenes",
    mode: "photo_to_video_montage",
    credits: 20,
    title: {
      ru: "Объявление земельного участка",
      en: "Land plot listing"
    },
    description: {
      ru: "Презентация участка по фото: площадь, подъезд, коммуникации и окружение.",
      en: "Land plot showcase from photos: area, access, utilities, and surroundings."
    },
    requiredInputs: {
      ru: "Фото объекта, планировка и описание",
      en: "Property photos, floor plan, and description"
    },
    previewVideoUrl: "/templates/niche/re-land-listing.mp4",
    posterUrl: "/templates/niche/re-land-listing.webp",
    aiPromptTemplate: "Vertical 9:16 real estate reel: Land plot listing. Clean footage without on-screen text.",
    slotFields: [
      {
        key: "object_params",
        label: {
          ru: "Параметры участка",
          en: "Plot specs"
        },
        placeholder: {
          ru: "Участок 12 соток, ИЖС",
          en: "1200 m2 residential plot"
        },
        defaultValue: {
          ru: "Участок 12 соток, ИЖС",
          en: "1200 m2 residential plot"
        },
        maxLength: 120
      },
      {
        key: "price_text",
        label: {
          ru: "Цена",
          en: "Price"
        },
        placeholder: {
          ru: "3,2 млн ₽",
          en: "3.2M RUB"
        },
        defaultValue: {
          ru: "3,2 млн ₽",
          en: "3.2M RUB"
        },
        maxLength: 120
      },
      {
        key: "cta_text",
        label: {
          ru: "Призыв в конце",
          en: "Closing call to action"
        },
        placeholder: {
          ru: "Напиши ПОКАЗ - договоримся о просмотре",
          en: "Comment VIEW to book a visit"
        },
        defaultValue: {
          ru: "Напиши ПОКАЗ - договоримся о просмотре",
          en: "Comment VIEW to book a visit"
        },
        maxLength: 120
      }
    ]
  },
  {
    id: "re-commercial-listing",
    niche: "real_estate",
    assemblyFormat: "object_scenes",
    mode: "photo_to_video_montage",
    credits: 20,
    title: {
      ru: "Объявление коммерческого помещения",
      en: "Commercial space listing"
    },
    description: {
      ru: "Офис, магазин или кафе: фасад, зал, поток людей и условия сделки.",
      en: "Office, shop, or cafe: facade, interior, foot traffic, and deal terms."
    },
    requiredInputs: {
      ru: "Фото объекта, планировка и описание",
      en: "Property photos, floor plan, and description"
    },
    previewVideoUrl: "/templates/niche/re-commercial-listing.mp4",
    posterUrl: "/templates/niche/re-commercial-listing.webp",
    supportsInteriorTransform: true,
    aiPromptTemplate: "Vertical 9:16 real estate reel: Commercial space listing. Clean footage without on-screen text.",
    slotFields: [
      {
        key: "object_params",
        label: {
          ru: "Параметры помещения",
          en: "Space specs"
        },
        placeholder: {
          ru: "Помещение 120 м2, первая линия",
          en: "120 m2 street-front space"
        },
        defaultValue: {
          ru: "Помещение 120 м2, первая линия",
          en: "120 m2 street-front space"
        },
        maxLength: 120
      },
      {
        key: "price_text",
        label: {
          ru: "Цена или аренда",
          en: "Price or rent"
        },
        placeholder: {
          ru: "Аренда 350 тыс ₽ в месяц",
          en: "Rent 350K RUB per month"
        },
        defaultValue: {
          ru: "Аренда 350 тыс ₽ в месяц",
          en: "Rent 350K RUB per month"
        },
        maxLength: 120
      },
      {
        key: "cta_text",
        label: {
          ru: "Призыв в конце",
          en: "Closing call to action"
        },
        placeholder: {
          ru: "Напиши ПОКАЗ - договоримся о просмотре",
          en: "Comment VIEW to book a visit"
        },
        defaultValue: {
          ru: "Напиши ПОКАЗ - договоримся о просмотре",
          en: "Comment VIEW to book a visit"
        },
        maxLength: 120
      }
    ]
  },
  {
    id: "re-infrastructure",
    niche: "real_estate",
    assemblyFormat: "hybrid",
    mode: "photo_to_video_montage",
    credits: 25,
    title: {
      ru: "Объект и район вокруг",
      en: "Property and neighborhood"
    },
    description: {
      ru: "Брокер представляет объект, а дальше идут фото квартиры и того, что рядом: школы, парки, транспорт.",
      en: "The broker introduces the property, followed by photos of the home and nearby schools, parks, and transit."
    },
    requiredInputs: {
      ru: "Аватар или видео, фото объекта и описание",
      en: "Avatar or video, property photos, and description"
    },
    previewVideoUrl: "/templates/niche/re-infrastructure.mp4",
    posterUrl: "/templates/niche/re-infrastructure.webp",
    supportsInteriorTransform: true,
    aiPromptTemplate: "Vertical 9:16 real estate reel: Property and neighborhood. Clean footage without on-screen text.",
    slotFields: [
      {
        key: "object_params",
        label: {
          ru: "Параметры объекта",
          en: "Property specs"
        },
        placeholder: {
          ru: "2-комнатная, 58 м2",
          en: "2-room, 58 m2"
        },
        defaultValue: {
          ru: "2-комнатная, 58 м2",
          en: "2-room, 58 m2"
        },
        maxLength: 120
      },
      {
        key: "infra_text",
        label: {
          ru: "Что рядом",
          en: "Nearby"
        },
        placeholder: {
          ru: "Школа 5 минут, парк 3 минуты",
          en: "School 5 min, park 3 min"
        },
        defaultValue: {
          ru: "Школа 5 минут, парк 3 минуты",
          en: "School 5 min, park 3 min"
        },
        maxLength: 120
      },
      {
        key: "cta_text",
        label: {
          ru: "Призыв в конце",
          en: "Closing call to action"
        },
        placeholder: {
          ru: "Напиши ПОКАЗ - договоримся о просмотре",
          en: "Comment VIEW to book a visit"
        },
        defaultValue: {
          ru: "Напиши ПОКАЗ - договоримся о просмотре",
          en: "Comment VIEW to book a visit"
        },
        maxLength: 120
      }
    ]
  },

  // --- БИЗНЕС И МАРКЕТИНГ (4) ---
  {
    id: "bm-network-expert-blog",
    niche: "business_marketing",
    assemblyFormat: "avatar_voice",
    mode: "video_montage",
    credits: 15,
    title: {
      ru: "Личный блог и разбор дохода",
      en: "Personal blog & income breakdown",
    },
    description: {
      ru: "Экспертный ролик для сетевого бизнеса и маркетинга: твой аватар в кадре, динамичные титры и чёткий призыв в конце.",
      en: "Expert reel for network business and marketing: your avatar on camera, dynamic captions, and a clear closing call to action.",
    },
    requiredInputs: {
      ru: "Аватар, голос и короткий текст",
      en: "Avatar, voice, and short script",
    },
    previewVideoUrl: "/templates/niche/bm-network-expert-blog.mp4",
    posterUrl: "/templates/niche/bm-network-expert-blog.webp",
    aiPromptTemplate:
      "Vertical 9:16 business & marketing personal blog reel with confident speaker, punch-in rhythm, crisp subtitles.",
    slotFields: [
      {
        key: "hook_text",
        label: { ru: "Заголовок на старте", en: "Opening headline" },
        placeholder: { ru: "3 ШАГА К СИСТЕМЕ ЗАЯВОК", en: "3 STEPS TO DAILY LEADS" },
        defaultValue: { ru: "3 ШАГА К СИСТЕМЕ ЗАЯВОК", en: "3 STEPS TO DAILY LEADS" },
        maxLength: 100,
      },
    ],
  },
  {
    id: "bm-product-scenes-demo",
    niche: "business_marketing",
    assemblyFormat: "object_scenes",
    mode: "photo_to_video_montage",
    credits: 20,
    title: {
      ru: "Презентация продукта из фото",
      en: "Product showcase from photo",
    },
    description: {
      ru: "Оживлённые рекламные сцены твоего продукта из обычного фото с мягким светом, озвучкой преимуществ и субтитрами.",
      en: "Animated commercial scenes of your product from a single photo with studio light, benefit voiceover, and subtitles.",
    },
    requiredInputs: {
      ru: "Фото продукта и короткое описание",
      en: "Product photo and short description",
    },
    previewVideoUrl: "/templates/niche/bm-product-scenes-demo.mp4",
    posterUrl: "/templates/niche/bm-product-scenes-demo.webp",
    aiPromptTemplate:
      "Vertical 9:16 commercial product reveal from the uploaded product photo, smooth slow orbit camera motion, soft studio rim light, premium editorial aesthetics, clean footage without text. {{script_text}}",
    slotFields: [
      {
        key: "product_benefit",
        label: { ru: "Главная выгода продукта", en: "Main product benefit" },
        placeholder: { ru: "Видимый результат уже через 7 дней", en: "Visible results in 7 days" },
        defaultValue: { ru: "Видимый результат уже через 7 дней", en: "Visible results in 7 days" },
        maxLength: 120,
      },
    ],
  },
  {
    id: "bm-case-study-hybrid",
    niche: "business_marketing",
    assemblyFormat: "hybrid",
    mode: "photo_to_video_montage",
    credits: 25,
    title: {
      ru: "Кейс клиента: эксперт + сцены",
      en: "Client case study: expert + scenes",
    },
    description: {
      ru: "Аватар задаёт интригу в начале и даёт призыв в конце, а в середине показываются живые сцены продукта или результата клиента.",
      en: "Avatar opens with the story and closes with an invite while lively product or client result scenes play in the middle.",
    },
    requiredInputs: {
      ru: "Аватар, голос, фото результата и текст кейса",
      en: "Avatar, voice, result photo, and case text",
    },
    previewVideoUrl: "/templates/niche/bm-case-study-hybrid.mp4",
    posterUrl: "/templates/niche/bm-case-study-hybrid.webp",
    aiPromptTemplate:
      "Vertical 9:16 hybrid business case study middle visual scene animated from the uploaded product or result photo, sleek studio motion, clean footage. {{script_text}}",
    slotFields: [
      {
        key: "case_result",
        label: { ru: "Цифра результата", en: "Result metric" },
        placeholder: { ru: "Рост заявок в 3 раза за месяц", en: "3x leads in one month" },
        defaultValue: { ru: "Рост заявок в 3 раза за месяц", en: "3x leads in one month" },
        maxLength: 120,
      },
    ],
  },
  {
    id: "bm-objection-answer-avatar",
    niche: "business_marketing",
    assemblyFormat: "avatar_voice",
    mode: "video_montage",
    credits: 15,
    title: {
      ru: "Ответ на возражение за 15 секунд",
      en: "15-second objection answer",
    },
    description: {
      ru: "Короткий ролик для снятия главного возражения клиентов и партнёров: плашка с вопросом сверху и уверенная подача аватара.",
      en: "Short reel to address a key client or partner objection: question badge on top and confident avatar delivery.",
    },
    requiredInputs: {
      ru: "Аватар, голос и текст ответа",
      en: "Avatar, voice, and answer script",
    },
    previewVideoUrl: "/templates/niche/bm-objection-answer-avatar.mp4",
    posterUrl: "/templates/niche/bm-objection-answer-avatar.webp",
    aiPromptTemplate:
      "Vertical 9:16 short Q&A business reel with confident expert speaker, crisp question header, clean captions.",
    slotFields: [
      {
        key: "question_text",
        label: { ru: "Возражение или вопрос сверху", en: "Top objection or question" },
        placeholder: { ru: "Говорят, сейчас уже поздно начинать?", en: "Is it too late to start now?" },
        defaultValue: { ru: "Говорят, сейчас уже поздно начинать?", en: "Is it too late to start now?" },
        maxLength: 120,
      },
    ],
  },

  // --- БЬЮТИ И КРАСОТА (3) ---
  {
    id: "beauty-master-tips-avatar",
    niche: "beauty",
    assemblyFormat: "avatar_voice",
    mode: "video_montage",
    credits: 15,
    title: {
      ru: "Совет мастера в кадре",
      en: "Beauty expert tip on camera",
    },
    description: {
      ru: "Экспертный мини-урок от мастера или косметолога: аватар в кадре, аккуратные титры и приглашение на запись.",
      en: "Short expert tip from a stylist or esthetician: avatar on camera, clean subtitles, and booking invite.",
    },
    requiredInputs: {
      ru: "Аватар, голос и короткий текст",
      en: "Avatar, voice, and short script",
    },
    previewVideoUrl: "/templates/niche/beauty-master-tips-avatar.mp4",
    posterUrl: "/templates/niche/beauty-master-tips-avatar.webp",
    aiPromptTemplate:
      "Vertical 9:16 beauty expert tip reel, soft editorial lighting, clean modern subtitles.",
    slotFields: [
      {
        key: "hook_text",
        label: { ru: "Тема совета", en: "Tip topic" },
        placeholder: { ru: "Главная ошибка домашнего ухода", en: "Main home-care mistake" },
        defaultValue: { ru: "Главная ошибка домашнего ухода", en: "Main home-care mistake" },
        maxLength: 100,
      },
    ],
  },
  {
    id: "beauty-before-after-scenes",
    niche: "beauty",
    assemblyFormat: "object_scenes",
    mode: "photo_to_video_montage",
    credits: 20,
    title: {
      ru: "До и после процедуры по фото",
      en: "Before & after from photo",
    },
    description: {
      ru: "Плавное оживление результата работы мастера с акцентом на детали, мягкой цветокоррекцией и закадровым голосом.",
      en: "Smooth animation of a beauty treatment result with detail focus, soft color grade, and voiceover.",
    },
    requiredInputs: {
      ru: "Фото работы и описание процедуры",
      en: "Work photo and treatment description",
    },
    previewVideoUrl: "/templates/niche/beauty-before-after-scenes.mp4",
    posterUrl: "/templates/niche/beauty-before-after-scenes.webp",
    aiPromptTemplate:
      "Vertical 9:16 beauty studio result showcase animated from the uploaded photo, gentle macro pan, soft luminous skin-friendly lighting, clean footage without text. {{script_text}}",
    slotFields: [
      {
        key: "procedure_name",
        label: { ru: "Название процедуры", en: "Treatment name" },
        placeholder: { ru: "Уход и сияние за 1 визит", en: "Glow care in 1 visit" },
        defaultValue: { ru: "Уход и сияние за 1 визит", en: "Glow care in 1 visit" },
        maxLength: 100,
      },
    ],
  },
  {
    id: "beauty-studio-hybrid",
    niche: "beauty",
    assemblyFormat: "hybrid",
    mode: "photo_to_video_montage",
    credits: 25,
    title: {
      ru: "Приглашение в студию: мастер + атмосфера",
      en: "Studio invite: master + atmosphere",
    },
    description: {
      ru: "Мастер приветствует зрителя в начале, в середине раскрываются живые сцены студии и процедуры, в финале - приглашение на запись.",
      en: "Master welcomes the viewer, studio and treatment scenes unfold in the middle, and the reel closes with a booking invite.",
    },
    requiredInputs: {
      ru: "Аватар, голос и фото студии или результата",
      en: "Avatar, voice, and studio or result photo",
    },
    previewVideoUrl: "/templates/niche/beauty-studio-hybrid.mp4",
    posterUrl: "/templates/niche/beauty-studio-hybrid.webp",
    aiPromptTemplate:
      "Vertical 9:16 hybrid beauty studio reel middle scene animated from the uploaded studio or result photo, warm airy aesthetic, smooth camera glide, clean footage. {{script_text}}",
    slotFields: [
      {
        key: "cta_text",
        label: { ru: "Призыв на запись", en: "Booking call to action" },
        placeholder: { ru: "Напиши ЗАПИСЬ - подберём окошко", en: "DM BOOK to pick a slot" },
        defaultValue: { ru: "Напиши ЗАПИСЬ - подберём окошко", en: "DM BOOK to pick a slot" },
        maxLength: 100,
      },
    ],
  },

  // --- КОНТЕНТ (3) ---
  {
    id: "content-viral-hook-avatar",
    niche: "content",
    assemblyFormat: "avatar_voice",
    mode: "video_montage",
    credits: 15,
    title: {
      ru: "Вирусное начало и мысль автора",
      en: "Viral opening & creator take",
    },
    description: {
      ru: "Быстрый авторский ролик с цепляющим заголовком в первые 2 секунды, пословными субтитрами и чётким ритмом.",
      en: "Fast creator reel with a strong opening line in the first 2 seconds, word-synced captions, and crisp pacing.",
    },
    requiredInputs: {
      ru: "Аватар, голос и короткий текст",
      en: "Avatar, voice, and short script",
    },
    previewVideoUrl: "/templates/niche/content-viral-hook-avatar.mp4",
    posterUrl: "/templates/niche/content-viral-hook-avatar.webp",
    aiPromptTemplate:
      "Vertical 9:16 dynamic creator reel with sharp opening hook, punch-ins, and bold word captions.",
    slotFields: [
      {
        key: "hook_text",
        label: { ru: "Первая фраза на экране", en: "Opening line on screen" },
        placeholder: { ru: "ОСТАНОВИ ПРОКРУТКУ НА 10 СЕКУНД", en: "STOP SCROLLING FOR 10 SECONDS" },
        defaultValue: { ru: "ОСТАНОВИ ПРОКРУТКУ НА 10 СЕКУНД", en: "STOP SCROLLING FOR 10 SECONDS" },
        maxLength: 100,
      },
    ],
  },
  {
    id: "content-visual-story-scenes",
    niche: "content",
    assemblyFormat: "object_scenes",
    mode: "photo_to_video_montage",
    credits: 20,
    title: {
      ru: "Визуальная история из фото",
      en: "Visual story from photo",
    },
    description: {
      ru: "Атмосферный ролик 9:16 из твоего снимка с кинематографичным движением камеры, голосовой озвучкой и чистыми титрами.",
      en: "Atmospheric 9:16 reel from your photo with cinematic camera motion, voiceover, and clean captions.",
    },
    requiredInputs: {
      ru: "Фото для сцены и текст истории",
      en: "Scene photo and story text",
    },
    previewVideoUrl: "/templates/niche/content-visual-story-scenes.mp4",
    posterUrl: "/templates/niche/content-visual-story-scenes.webp",
    aiPromptTemplate:
      "Vertical 9:16 atmospheric visual story animated from the uploaded photo, cinematic dolly-in camera movement, rich contrast, clean footage without text. {{script_text}}",
    slotFields: [
      {
        key: "story_title",
        label: { ru: "Заголовок истории", en: "Story title" },
        placeholder: { ru: "Один день, который всё изменил", en: "One day that changed everything" },
        defaultValue: { ru: "Один день, который всё изменил", en: "One day that changed everything" },
        maxLength: 100,
      },
    ],
  },
  {
    id: "content-review-hybrid",
    niche: "content",
    assemblyFormat: "hybrid",
    mode: "photo_to_video_montage",
    credits: 25,
    title: {
      ru: "Обзор тренда: автор + вставки",
      en: "Trend review: creator + inserts",
    },
    description: {
      ru: "Твой аватар ведёт вступление и вывод, а в середине визуальная вставка иллюстрирует главный тезис ролика.",
      en: "Your avatar hosts the intro and takeaway while a lively visual insert illustrates the main point in the middle.",
    },
    requiredInputs: {
      ru: "Аватар, голос, фото для вставки и текст",
      en: "Avatar, voice, insert photo, and script",
    },
    previewVideoUrl: "/templates/niche/content-review-hybrid.mp4",
    posterUrl: "/templates/niche/content-review-hybrid.webp",
    aiPromptTemplate:
      "Vertical 9:16 hybrid creator trend review middle visual insert animated from the uploaded photo, crisp modern lighting, smooth motion, clean footage. {{script_text}}",
    slotFields: [
      {
        key: "topic_title",
        label: { ru: "Тема обзора", en: "Review topic" },
        placeholder: { ru: "Новый формат недели", en: "New format of the week" },
        defaultValue: { ru: "Новый формат недели", en: "New format of the week" },
        maxLength: 100,
      },
    ],
  },
];

export function findNicheShowcaseTemplate(id: string): NicheShowcaseTemplate | undefined {
  return NICHE_SHOWCASE_TEMPLATES.find((t) => t.id === id);
}
