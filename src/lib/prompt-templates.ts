import { COMMUNITY_VIDEO_PROMPTS } from "./community-video-prompts";
import {
  IMAGE_MOODBOARDS,
  IMAGE_STYLE_PRESETS,
  IMAGE_TEMPLATE_CATEGORIES,
  TRENDING_IMAGE_TEMPLATES,
  type ImageMoodboardPreset,
  type ImageStylePreset,
  type ImageTemplateCategory,
} from "./trending-image-templates";

export {
  COMMUNITY_VIDEO_PROMPTS,
  IMAGE_MOODBOARDS,
  IMAGE_STYLE_PRESETS,
  IMAGE_TEMPLATE_CATEGORIES,
  TRENDING_IMAGE_TEMPLATES,
  type ImageMoodboardPreset,
  type ImageStylePreset,
  type ImageTemplateCategory,
};

export type VideoTemplateCategory =
  | "cinema"
  | "viral"
  | "character"
  | "product"
  | "transitions"
  | "pro-prompts";

export const VIDEO_TEMPLATE_CATEGORIES: readonly {
  id: VideoTemplateCategory;
  label: { ru: string; en: string };
}[] = [
  { id: "cinema", label: { ru: "Кино и VFX", en: "Cinema & VFX" } },
  { id: "viral", label: { ru: "Вирусные хуки", en: "Viral hooks" } },
  { id: "character", label: { ru: "Персонаж и аватар", en: "Character & avatar" } },
  { id: "product", label: { ru: "Продукт и реклама", en: "Product & ads" } },
  { id: "transitions", label: { ru: "Переходы", en: "Transitions" } },
  { id: "pro-prompts", label: { ru: "Про-промпты и раскадровки", en: "Pro prompts & storyboards" } },
];

export type TemplateInputSlot = "firstFrame" | "lastFrame" | "imageRefs" | "videoRefs" | "audioRefs" | "refs";

/** Готовые шаблоны промптов для «Видео с нейросетями» и «Картинок» (1.524). */
export type PromptTemplate = {
  id: string;
  /** Иконка карточки (lucide), используется для шаблонов без медиа-превью. */
  icon: "film" | "box" | "quote" | "move" | "sun" | "mic" | "image" | "user" | "layout" | "megaphone" | "city";
  /** Нейтральный тон превью: dark | mid | light. */
  tone: "dark" | "mid" | "light";
  aspect: string;
  /** Только для видео. */
  duration?: number;
  /** Локальное превью-видео для галереи (проигрывается при наведении). */
  videoUrl?: string;
  /** Постер-кадр для видео-карточки до наведения. */
  posterUrl?: string;
  /** Локальное превью-изображение для галереи картинок (открывается в модалке). */
  imageUrl?: string;
  /** Идентификатор пользовательского шаблона для ремикса. */
  communityTemplateId?: string;
  /** Предпочтительная модель видео-генератора из шаблона. */
  model?: string;
  /** Категория трендового видеошаблона. */
  category?: VideoTemplateCategory;
  /** Категория трендового фотошаблона. */
  imageCategory?: ImageTemplateCategory;
  /** Какие слоты загрузки ожидает шаблон (например фото, 2 кадра или фото + голос). */
  inputSlots?: readonly TemplateInputSlot[];
  /** Короткая подсказка пользователю, что загрузить перед запуском. */
  inputHint?: { ru: string; en: string };
  /** Включить ли встроенный звук модели по умолчанию. */
  sound?: boolean;
  /** Пометка трендовой подборки из 20 видеошаблонов. */
  trending?: boolean;
  /** Сколько ремиксов уже сделали по этому шаблону. */
  remixCount?: number;
  title: { ru: string; en: string };
  lead: { ru: string; en: string };
  prompt: { ru: string; en: string };
};


export const TRENDING_VIDEO_TEMPLATES: PromptTemplate[] = [
  {
    id: "earth-zoom-out",
    icon: "move",
    tone: "dark",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/19-earth-zoom-out.mp4",
    posterUrl: "/templates/video/19-earth-zoom-out.webp",
    model: "google-omni-flash",
    category: "cinema",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи своё фото в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload your photo to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "Отлёт до Земли", en: "Earth Zoom Out" },
    lead: {
      ru: "Камера стремительно отъезжает от героя, показывает город, континент и всю Землю",
      en: "The camera rapidly pulls back from the subject to city, continent, and planet Earth",
    },
    prompt: {
      ru: "Начни с крупного плана героя с загруженного фото, точно сохраняя лицо, одежду и образ. Камера стремительно отъезжает назад и взмывает вверх: сначала открывается улица и город вокруг, затем страна и континент, и в финале вся планета Земля из космоса с облаками и атмосферой. Плавный непрерывный отлёт одним дублем, эпичный кинематографичный масштаб, реалистичный свет, вертикальный кадр 9:16",
      en: "Start on a close shot of the subject from the uploaded photo, keeping their face, outfit, and identity exactly the same. The camera rapidly pulls back and rises: first revealing the street and city around them, then the country and continent, and finally the whole planet Earth seen from space with clouds and atmosphere. Smooth continuous one-take zoom-out, epic cinematic scale, realistic lighting, vertical 9:16",
    },
  },
  {
    id: "roller-coaster",
    icon: "film",
    tone: "mid",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/20-roller-coaster.mp4",
    posterUrl: "/templates/video/20-roller-coaster.webp",
    model: "seedance-2-fast",
    category: "viral",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи портретное фото в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload a portrait photo to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "Американские горки", en: "Roller Coaster" },
    lead: {
      ru: "Герой с фото мчится на высокой скорости на американских горках",
      en: "The subject races at high speed on a thrilling roller coaster",
    },
    prompt: {
      ru: "Герой с загруженного фото, сохраняя лицо, причёску и одежду, сидит в первом ряду стремительных американских горок, вцепившись в поручень. Вагонетка проваливается в крутой вираж, ветер треплет волосы и одежду, вокруг размываются парк аттракционов и рельсы на высокой скорости. Живая мимика - азарт, смех и удивление. Съёмка от первого лица с рук на экшн-камеру, яркий дневной свет, динамичная тряска, вертикальный кадр 9:16",
      en: "The person from the uploaded photo, keeping their exact face, hair, and outfit, is strapped into the front seat of a high-speed roller coaster holding the safety bar. The coaster plunges down a steep drop with wind blasting their hair and clothes, blurred amusement park and tracks rushing past at extreme speed. Vivid facial expressions of thrill and laughter. Handheld POV action-cam framing, bright sunlight, dynamic motion blur, vertical 9:16",
    },
  },
  {
    id: "rap-god",
    icon: "mic",
    tone: "dark",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/21-rap-god.mp4",
    posterUrl: "/templates/video/21-rap-god.webp",
    model: "muse-video-2",
    sound: true,
    category: "character",
    inputSlots: ["firstFrame", "audioRefs"],
    inputHint: {
      ru: "Загрузи фото в «Первый кадр» и при желании голос в «Аудио» - или запусти со встроенным звуком",
      en: "Upload a photo to «First frame» and optional voice to «Audio» - or generate with built-in sound",
    },
    trending: true,
    title: { ru: "Рэп-клип", en: "Rap Clip" },
    lead: {
      ru: "Превращает фото в динамичный рэп-клип с битом, подачей и опциональным голосом",
      en: "Turns your photo into a high-energy rap music video with optional voice",
    },
    prompt: {
      ru: "Музыкальный рэп-клип с героем с загруженного фото, с точным сохранением лица и образа. Герой уверенно читает рэп прямо в камеру с харизматичной жестикуляцией и точной артикуляцией в ритм бита. Широкоугольный объектив снизу, драматичная клубная и неоновая подсветка, лёгкая дымка, быстрые наезды камеры и дерзкая энергия музыкального клипа, вертикальный кадр 9:16",
      en: "High-energy rap music video featuring the person from the uploaded photo, keeping their exact face and identity. They rap confidently straight into the camera with rhythmic hand gestures and expressive delivery on the beat. Low-angle wide lens, dramatic moody neon and club lighting, subtle haze, punchy camera zooms, cinematic music-video color grade, vertical 9:16",
    },
  },
  {
    id: "mukbang",
    icon: "user",
    tone: "mid",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/22-mukbang.mp4",
    posterUrl: "/templates/video/22-mukbang.webp",
    model: "muse-video-2",
    sound: true,
    category: "viral",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи фото героя в «Первый кадр» - звук и атмосфера шоу подключатся автоматически",
      en: "Upload a portrait photo to «First frame» - sound and show ambiance are built in",
    },
    trending: true,
    title: { ru: "Мукбанг-шоу", en: "Mukbang Show" },
    lead: {
      ru: "Герой с фото ведёт вирусное шоу-поедание с резкими наездами камеры",
      en: "Viral mukbang show with close-ups, reactions, and crisp ASMR sound",
    },
    prompt: {
      ru: "Вирусный ролик в формате мукбанг-шоу с героем с загруженного фото, с сохранением лица и стиля. Герой сидит за столом, заставленным аппетитными блюдами, откусывает кусочек, реагирует яркой мимикой с удовольствием и смехом, показывает еду близко в камеру. Чёткий кольцевой свет, быстрые динамичные наезды на еду и реакции, вертикальный кадр 9:16",
      en: "Viral mukbang video starring the person from the uploaded photo, preserving their exact face and look. Seated at a table loaded with delicious food, they take an enthusiastic bite, react with playful surprise and delight, and hold food up close to the camera. Crisp ring-light illumination, punchy quick zoom-ins on reactions and food, authentic creator framing, vertical 9:16",
    },
  },
  {
    id: "comic-book",
    icon: "layout",
    tone: "mid",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/23-comic-book.mp4",
    posterUrl: "/templates/video/23-comic-book.webp",
    model: "seedance-2-fast",
    category: "character",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи фото в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload a photo to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "Комикс", en: "Comic Book" },
    lead: {
      ru: "Превращает фото в динамичный комикс с панелями и графичной прорисовкой",
      en: "Turns your photo into an animated comic book with ink outlines and action frames",
    },
    prompt: {
      ru: "Преврати героя с загруженного фото в живую анимацию страницы комикса, сохранив узнаваемое лицо и образ. Чёткие тушевые контуры, фактура растровых точек, насыщенные цвета поп-арта, динамичные рамки панелей, линии скорости и графичные вспышки. Камера стремительно переходит между кадрами страницы, пока герой принимает эффектную позу, вертикальный кадр 9:16",
      en: "Transform the person from the uploaded photo into a dynamic animated comic book while keeping their recognizable likeness. Bold ink outlines, halftone dots, vivid pop-art colors, snappy panel borders, speed lines, and stylized graphic bursts. Camera snaps between comic panels as the character strikes a bold heroic pose, vertical 9:16",
    },
  },
  {
    id: "on-fire-this-is-fine",
    icon: "sun",
    tone: "dark",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/24-on-fire-this-is-fine.mp4",
    posterUrl: "/templates/video/24-on-fire-this-is-fine.webp",
    model: "seedance-2-fast",
    category: "viral",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи своё фото в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload your photo to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "«Всё нормально» в огне", en: "On Fire Meme" },
    lead: {
      ru: "Герой спокойно сидит с кофе, пока вокруг всё полыхает, как в культовом меме",
      en: "Calmly sipping coffee while the room burns around you in iconic meme style",
    },
    prompt: {
      ru: "Герой с загруженного фото, точно сохраняя лицо и одежду, абсолютно спокойно сидит за столом с кружкой кофе и невозмутимо улыбается в камеру, пока вся комната вокруг объята реалистичным оранжевым пламенем, парящими искрами и лёгким дымом. Тёплые отсветы огня на лице, комедийный контраст полного спокойствия и хаоса, плавный медленный наезд камеры, вертикальный кадр 9:16",
      en: "The person from the uploaded photo, keeping their exact face and outfit, sits calmly at a table holding a coffee mug with a deadpan relaxed smile while the entire room around them is engulfed in realistic roaring orange flames, floating embers, and drifting smoke. Warm flickering firelight across their face, comedic contrast between total calm and chaos, slow push-in camera, vertical 9:16",
    },
  },
  {
    id: "renaissance",
    icon: "image",
    tone: "dark",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/25-renaissance.mp4",
    posterUrl: "/templates/video/25-renaissance.webp",
    model: "seedance-2-pro",
    category: "character",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи портретное фото в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload a portrait photo to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "Картина в галерее", en: "Renaissance Gallery" },
    lead: {
      ru: "Герой становится классической картиной в музее, которую снимают посетители",
      en: "Your portrait becomes an oil masterpiece in a museum admired by visitors",
    },
    prompt: {
      ru: "Герой с загруженного фото изображён в виде классического портрета маслом эпохи Возрождения в массивной золочёной раме в центре величественного музейного зала. Лицо и черты героя точно узнаваемы, заметны фактура холста и мазки кисти. Камера плавно отъезжает, открывая посетителей галереи, которые любуются картиной и снимают её на телефоны. Мягкий музейный свет, кинематографичная глубина резкости, вертикальный кадр 9:16",
      en: "The person from the uploaded photo is depicted as an ornate classical Renaissance oil painting in a gilded gold frame hanging at the center of a grand museum gallery. Exact facial likeness with painterly brushstrokes and canvas texture. The camera slowly pulls back revealing museum visitors admiring the masterpiece and taking photos on their phones. Soft gallery spotlights, cinematic depth of field, vertical 9:16",
    },
  },
  {
    id: "j-magazine",
    icon: "layout",
    tone: "light",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/26-j-magazine.mp4",
    posterUrl: "/templates/video/26-j-magazine.webp",
    model: "seedance-2-fast",
    category: "character",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи портретное или фэшн-фото в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload a portrait or fashion photo to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "Обложка японского журнала", en: "Japanese Magazine Cover" },
    lead: {
      ru: "Превращает фото в стильную обложку модного японского журнала с типографикой",
      en: "Turns your photo into a glossy Japanese fashion magazine cover in motion",
    },
    prompt: {
      ru: "Живая глянцевая обложка модного японского журнала с героем с загруженного фото в качестве главной модели, с точным сохранением лица и образа. Герой уверенно позирует с лёгким естественным движением, пока вокруг плавно проявляется крупная стильная журнальная типографика, вертикальные надписи, штрихкод и логотип издания. Чистый студийный свет, эффект плёнки 35мм, плавный наезд камеры, вертикальный кадр 9:16",
      en: "Animated high-fashion Japanese magazine cover starring the person from the uploaded photo as the cover model, keeping their exact likeness and style. Confident subtle editorial posing while bold stylish Japanese and Latin magazine typography, vertical captions, issue badge, and barcode animate cleanly around the frame. Crisp studio fashion lighting, subtle 35mm film grain, sleek slow push-in, vertical 9:16",
    },
  },
  {
    id: "cloud-surf",
    icon: "sun",
    tone: "light",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/27-cloud-surf.mp4",
    posterUrl: "/templates/video/27-cloud-surf.webp",
    model: "seedance-2-pro",
    category: "viral",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи фото в полный рост или портрет в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload a portrait or full-body photo to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "Сёрфинг по облакам", en: "Cloud Surf" },
    lead: {
      ru: "Герой с фото скользит на доске по розовым облакам в сказочном небе",
      en: "Surfing across glowing pink clouds in a surreal sunset sky",
    },
    prompt: {
      ru: "Герой с загруженного фото, точно сохраняя лицо и одежду, ловко скользит на сёрфборде по мягким светящимся розово-золотым облакам высоко в сказочном закатном небе. Из-под доски разлетаются невесомые вихри облачной дымки, ветер развивает одежду. Плавная динамичная съёмка с дрона с облётом героя, тёплое контровое солнце, сказочная кинематографичная атмосфера, вертикальный кадр 9:16",
      en: "The person from the uploaded photo, preserving their exact face and outfit, carves smoothly on a surfboard across glowing cotton-candy pink and golden clouds high in a dreamy sunset sky. Soft wisps of mist spray from under the board as wind flows through their hair and clothes. Sweeping dynamic drone tracking shot, golden-hour backlighting, surreal cinematic mood, vertical 9:16",
    },
  },
  {
    id: "burning-sunset",
    icon: "sun",
    tone: "dark",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/28-burning-sunset.mp4",
    posterUrl: "/templates/video/28-burning-sunset.webp",
    model: "seedance-2-pro",
    category: "cinema",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи фото героя в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload a photo to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "Пылающий закат", en: "Burning Sunset" },
    lead: {
      ru: "Герой на фоне пылающего заката среди огня, искр и киношной энергии",
      en: "Dramatic silhouette and embers against a blazing crimson sunset",
    },
    prompt: {
      ru: "Кинематографичный драматичный кадр с героем с загруженного фото, сохраняя лицо и образ. Герой спокойно и уверенно смотрит в кадр на фоне гигантского пылающего багрово-оранжевого заката, вокруг кружатся светящиеся искры, языки пламени и тёплая дымка. Контрастный контровой свет, золотые рефлексы на лице, медленный кинематографичный облёт камеры, лёгкая замедленная съёмка, вертикальный кадр 9:16",
      en: "Epic cinematic shot of the person from the uploaded photo, keeping their exact face and look, framed against a massive blazing crimson-and-amber sunset sky. Glowing embers, drifting sparks, and warm heat haze swirl around them. Intense rim lighting, rich contrast, slow sweeping orbit camera, subtle slow motion, vertical 9:16",
    },
  },
  {
    id: "behind-the-scenes",
    icon: "film",
    tone: "dark",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/29-behind-the-scenes.mp4",
    posterUrl: "/templates/video/29-behind-the-scenes.webp",
    model: "seedance-2-pro",
    category: "cinema",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи любое фото в «Первый кадр» - оно раскроется как кадр со съёмок кино",
      en: "Upload any photo to «First frame» - it pulls back into a movie set",
    },
    trending: true,
    title: { ru: "За кадром съёмки", en: "Behind The Scenes" },
    lead: {
      ru: "Показывает фото как кадр со съёмочной площадки: камеры, свет и команда вокруг",
      en: "Pulls back from your photo to reveal a full film crew, cameras, and lighting rigs",
    },
    prompt: {
      ru: "Начни точно с композиции загруженного фото с героем в кадре, сохраняя лицо, одежду и декорацию. Затем камера плавно отъезжает назад и раскрывает масштабную киносъёмочную площадку вокруг: кинокамеры на тележках, студийные прожекторы, микрофоны-удочки, мониторы режиссёра и съёмочная группа в работе. Реалистичный документальный бэкстейдж, живое движение, вертикальный кадр 9:16",
      en: "Begin framed tightly on the uploaded photo with the subject exactly as shown. The camera smoothly pulls back to reveal a bustling professional film set surrounding them: cinema cameras on dolly tracks, large studio lighting rigs, boom mics, director monitors, and crew members moving naturally in the background. Realistic backstage documentary look, vertical 9:16",
    },
  },
  {
    id: "billboard-ad",
    icon: "megaphone",
    tone: "mid",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/30-billboard-ad.mp4",
    posterUrl: "/templates/video/30-billboard-ad.webp",
    model: "seedance-2-fast",
    category: "product",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи своё фото или фото продукта в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload your photo or product photo to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "Билборд в городе", en: "City Billboard Ad" },
    lead: {
      ru: "Фото или продукт на огромном городском экране, мимо проносятся машины и люди в таймлапсе",
      en: "Your photo or product featured on a massive downtown LED billboard in timelapse",
    },
    prompt: {
      ru: "Изображение с загруженного фото крупно и чётко отображается на гигантском цифровом билборде на оживлённой центральной площади мегаполиса. Внизу в ускоренном таймлапсе проносятся потоки машин, свет фар и прохожие, по небу быстро плывут облака, пока билборд с фото остаётся идеально чётким и в центре внимания. Кинематографичный городской свет, плавный наезд камеры, вертикальный кадр 9:16",
      en: "The visual from the uploaded photo is prominently displayed on a massive bright digital LED billboard overlooking a bustling downtown square. Below, crowds, traffic, and light trails streak past in sleek accelerated timelapse while clouds race across the sky, keeping the billboard sharp and heroic. Cinematic urban lighting, smooth subtle push-in, vertical 9:16",
    },
  },
  {
    id: "giant-product",
    icon: "city",
    tone: "mid",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/31-giant-product.mp4",
    posterUrl: "/templates/video/31-giant-product.webp",
    model: "seedance-2-pro",
    category: "product",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи фото продукта в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload a product photo to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "Гигантский продукт в городе", en: "Giant Product in City" },
    lead: {
      ru: "Продукт в гигантском масштабе стоит посреди города, вид с высоты птичьего полёта",
      en: "A towering oversized version of your product stands in the middle of a city",
    },
    prompt: {
      ru: "Продукт с загруженного фото, точно сохраняя форму, этикетку, цвета и детали, возвышается в гигантском масштабе посреди современной городской площади между небоскрёбами. Реалистичные тени падают на асфальт, внизу движутся крошечные машины и прохожие. Эпичный пролёт дрона сверху с плавным облётом гигантского продукта, чистый дневной свет, стиль вирусной FOOH-рекламы, вертикальный кадр 9:16",
      en: "The product from the uploaded photo, preserving its exact shape, label, colors, and branding, stands in colossal skyscraper-sized scale right in the center of a modern city square. Realistic ground shadows, tiny moving cars and pedestrians below for massive scale. Sweeping aerial drone orbit shot, crisp daylight, viral FOOH commercial quality, vertical 9:16",
    },
  },
  {
    id: "bullet-time-scene",
    icon: "box",
    tone: "dark",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/32-bullet-time-scene.mp4",
    posterUrl: "/templates/video/32-bullet-time-scene.webp",
    model: "seedance-2-pro",
    category: "product",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи фото продукта в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload a product photo to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "Bullet time вокруг продукта", en: "Product Bullet Time" },
    lead: {
      ru: "Камера облетает застывший продукт на 360 градусов с парящими частицами вокруг",
      en: "Frozen 360-degree bullet-time orbit around your product with suspended particles",
    },
    prompt: {
      ru: "Премиальный рекламный кадр в стиле bullet time: продукт с загруженного фото, с точным сохранением формы, логотипа и текстур, застыл в воздухе в центре кадра, окружённый замершими брызгами, искрами и лёгкими частицами. Камера стремительно и плавно облетает продукт на 360 градусов, фон стильно гармонирует с палитрой продукта. Драматичный студийный свет, чистые блики, коммерческая съёмка, вертикальный кадр 9:16",
      en: "High-end commercial bullet-time shot: the product from the uploaded photo, keeping its exact shape, label, and materials, hangs frozen mid-air surrounded by suspended droplets and subtle floating particles. The camera executes a silky-smooth 360-degree orbit around the frozen product while the styled backdrop complements its palette. Crisp studio rim lighting, sleek specular reflections, vertical 9:16",
    },
  },
  {
    id: "truck-ad",
    icon: "megaphone",
    tone: "mid",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/33-truck-ad.mp4",
    posterUrl: "/templates/video/33-truck-ad.webp",
    model: "seedance-2-fast",
    category: "product",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи фото продукта или баннер бренда в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload a product photo or brand visual to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "Реклама на грузовике", en: "Truck Ad" },
    lead: {
      ru: "Продукт или бренд на борту едущего по городу грузовика в стиле эффектной рекламы",
      en: "Your product or brand wrapped on the side of a moving city truck",
    },
    prompt: {
      ru: "Глянцевый современный грузовик едет по оживлённой улице красивого мегаполиса, а на весь борт фургона чётко и крупно нанесено изображение продукта с загруженного фото. Камера плавно движется параллельно грузовику, подчёркивая рекламный борт с живыми отражениями города и солнечными бликами. Реалистичная коммерческая съёмка, чистая картинка, вертикальный кадр 9:16",
      en: "A sleek modern delivery truck cruises down a stylish city avenue with the product visual from the uploaded photo boldly wrapped across the entire side panel. Smooth tracking camera glides alongside the moving truck, showcasing the crisp branded side with realistic urban reflections and sunlight glints. Commercial film look, vertical 9:16",
    },
  },
  {
    id: "3d-rotation",
    icon: "box",
    tone: "dark",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/34-3d-rotation.mp4",
    posterUrl: "/templates/video/34-3d-rotation.webp",
    model: "seedance-2-fast",
    category: "product",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи фото героя или продукта в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload a subject or product photo to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "3D-вращение", en: "3D Rotation" },
    lead: {
      ru: "Герой или продукт плавно вращается на месте, показывая себя на 360 градусов",
      en: "Smooth 360-degree studio turntable rotation of your subject or product",
    },
    prompt: {
      ru: "Герой или продукт с загруженного фото, точно сохраняя все детали, текстуры, цвета и пропорции, совершает плавный полный оборот на 360 градусов вокруг своей оси на чистом студийном фоне. Ровное мягкое освещение с аккуратными объёмными бликами, идеальная плавность вращения, чёткий фокус на каждом ракурсе, вертикальный кадр 9:16",
      en: "The subject or product from the uploaded photo, preserving every exact detail, texture, color, and proportion, performs a smooth continuous 360-degree turntable rotation on a clean studio backdrop. Balanced softbox lighting with refined specular highlights, silky motion, crisp focus from every angle, vertical 9:16",
    },
  },
  {
    id: "money-rain",
    icon: "film",
    tone: "dark",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/35-money-rain.mp4",
    posterUrl: "/templates/video/35-money-rain.webp",
    model: "seedance-2-fast",
    category: "viral",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи своё фото в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload your photo to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "Денежный дождь", en: "Money Rain" },
    lead: {
      ru: "На героя в замедленной съёмке красиво сыплются с неба купюры",
      en: "Cinematic slow-motion shower of falling banknotes around the subject",
    },
    prompt: {
      ru: "Герой с загруженного фото, точно сохраняя лицо и одежду, уверенно стоит в центре кадра с довольной улыбкой, пока сверху в плавной замедленной съёмке кружатся и осыпаются сотни реалистичных купюр. Кинематографичный контрастный свет, малая глубина резкости с мягким боке на переднем и заднем плане, плавный наезд камеры, вертикальный кадр 9:16",
      en: "The person from the uploaded photo, keeping their exact face and outfit, stands confidently at center frame with a triumphant smile as hundreds of realistic banknotes flutter and rain down around them in sleek slow motion. Rich cinematic lighting, shallow depth of field with banknotes passing in soft foreground bokeh, smooth push-in camera, vertical 9:16",
    },
  },
  {
    id: "hero-flight",
    icon: "move",
    tone: "dark",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/36-hero-flight.mp4",
    posterUrl: "/templates/video/36-hero-flight.webp",
    model: "seedance-2-pro",
    category: "cinema",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи фото героя в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload a photo to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "Полёт героя", en: "Hero Flight" },
    lead: {
      ru: "Герой мощно взмывает в небо в стиле супергеройского блокбастера",
      en: "Dramatic superhero takeoff into the sky with cinematic camera follow",
    },
    prompt: {
      ru: "Герой с загруженного фото, точно сохраняя лицо, фигуру и одежду, совершает мощный супергеройский прыжок и взмывает высоко в небо. Ударная волна и лёгкая пыль у земли в момент отрыва, одежда и волосы развеваются на ветру. Камера динамично взлетает следом снизу вверх, эпичный свет блокбастера, высокая детализация, вертикальный кадр 9:16",
      en: "The person from the uploaded photo, preserving their exact face and outfit, launches powerfully off the ground into a dramatic superhero takeoff, soaring high into the sky. Subtle shockwave and dust kick up on liftoff, wind whipping through clothes and hair. Dynamic low-angle camera rockets upward tracking the ascent, blockbuster lighting, vertical 9:16",
    },
  },
  {
    id: "flying-cam-transition",
    icon: "move",
    tone: "dark",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/37-flying-cam-transition.mp4",
    posterUrl: "/templates/video/37-flying-cam-transition.webp",
    model: "seedance-2-pro",
    category: "transitions",
    inputSlots: ["firstFrame"],
    inputHint: {
      ru: "Загрузи стартовое фото в «Первый кадр» и нажми «Сгенерировать»",
      en: "Upload a starting photo to «First frame» and press «Generate»",
    },
    trending: true,
    title: { ru: "Пролёт камеры", en: "Flying Cam Transition" },
    lead: {
      ru: "Камера на высокой скорости ныряет и взмывает, увлекая зрителя в FPV-полёт",
      en: "High-speed FPV camera swoop diving and soaring through the scene",
    },
    prompt: {
      ru: "Начни с композиции загруженного фото с сохранением героя и окружения. Камера на головокружительной скорости FPV-дрона срывается с места, стремительно пролетает мимо героя, закладывает вираж и взмывает вверх с естественным смазом движения и кинематографичной сменой ракурса. Непрерывный динамичный пролёт, реалистичное освещение, вертикальный кадр 9:16",
      en: "Start from the exact scene of the uploaded photo keeping the subject and environment consistent. An ultra-fast FPV camera launches forward, swoops close past the subject, banks smoothly into a thrilling dive and soar with crisp natural motion blur and dramatic perspective shift. Continuous seamless camera flight, realistic lighting, vertical 9:16",
    },
  },
  {
    id: "splash-transition",
    icon: "move",
    tone: "mid",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/38-splash-transition.mp4",
    posterUrl: "/templates/video/38-splash-transition.webp",
    model: "seedance-2-pro",
    category: "transitions",
    inputSlots: ["firstFrame", "lastFrame"],
    inputHint: {
      ru: "Загрузи начальный кадр в «Первый кадр» и конечный в «Последний кадр» (можно и 1 кадр)",
      en: "Upload start image to «First frame» and end image to «Last frame» (or just 1 frame)",
    },
    trending: true,
    title: { ru: "Переход через волну", en: "Splash Transition" },
    lead: {
      ru: "Стена прозрачной воды накрывает первый кадр и плавно раскрывает второй",
      en: "A dramatic wall of clear water washes across the first frame to reveal the next",
    },
    prompt: {
      ru: "Начни с героя и сцены из первого загруженного кадра. Эффектная мощная волна кристально чистой воды с брызгами и солнечными бликами накрывает кадр по диагонали, заполняет объектив динамичным всплеском и плавно спадает, открывая следующий кадр и новый образ. Реалистичная физика воды, лёгкое замедление на пике всплеска, бесшовный кинематографичный переход, вертикальный кадр 9:16",
      en: "Begin on the subject and scene from the first uploaded frame. A dramatic, crystal-clear wall of water with sparkling droplets sweeps diagonally across the lens, filling the frame in a dynamic splash, then recedes seamlessly to reveal the final uploaded frame. Realistic fluid physics, crisp highlights, subtle slow motion at the peak of the splash, vertical 9:16",
    },
  },
];

export const VIDEO_TEMPLATES: PromptTemplate[] = [
  {
    id: "shadow-smoke",
    icon: "film",
    tone: "mid",
    aspect: "9:16",
    duration: 10,
    videoUrl: "/templates/video/01-shadow-smoke.mp4",
    posterUrl: "/templates/video/01-shadow-smoke.webp",
    title: { ru: "Дымный переход", en: "Smoke transition" },
    lead: { ru: "Смена образа через вихрь тёмного дыма", en: "Outfit change through swirling dark smoke" },
    prompt: {
      ru: "Фэшн-портрет европейской модели в мягком закатном свете с развевающимся янтарным шарфом на ветру: кадр плавно закручивается в плотный вихрь чёрного дыма и раскрывает новый стильный образ в минималистичном интерьере, киношная цветокоррекция, чёткая детализация",
      en: "Fashion portrait of a European model in soft sunset light with a flowing amber scarf in the breeze: the shot smoothly swirls into dense black smoke and reveals a bold new tailored look in a minimalist room, cinematic grading, crisp detail",
    },
  },
  {
    id: "melt-transition",
    icon: "move",
    tone: "mid",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/02-melt-transition.mp4",
    posterUrl: "/templates/video/02-melt-transition.webp",
    title: { ru: "Плавный переход сцен", en: "Liquid scene transition" },
    lead: { ru: "Креативная смена локации для Reels", en: "Creative location morph for Reels" },
    prompt: {
      ru: "Динамичный вертикальный переход для Reels: стильная европейская девушка в ярком зелёном образе сидит на красочном фруктовом рынке среди апельсинов, сцена эффектно перетекает жидким переходом в солнечный парк на зелёной траве, насыщенные цвета, плавное движение камеры",
      en: "Dynamic vertical Reels transition: a stylish European woman in a bright green look poses at a vibrant fruit market surrounded by oranges, then the scene melts smoothly into a sunlit park on green grass, rich colors, fluid camera motion",
    },
  },
  {
    id: "flying-portal",
    icon: "move",
    tone: "dark",
    aspect: "9:16",
    duration: 8,
    videoUrl: "/templates/video/03-flying-portal.mp4",
    posterUrl: "/templates/video/03-flying-portal.webp",
    title: { ru: "Пролёт сквозь портал", en: "Flying portal transition" },
    lead: { ru: "Киношный перелёт из пустыни в комнату", en: "Cinematic fly-through from desert to loft" },
    prompt: {
      ru: "Кинематографичный пролёт камеры одним кадром: силуэт человека идёт по оранжевой песчаной пустыне на фоне дымки и далёкого города, проходит через светящуюся арку-портал и мгновенно оказывается в тёплой современной гостиной с солнечными окнами, плавный пролёт вперёд",
      en: "Cinematic one-take fly-through: a lone figure walks across a dusty amber desert with a distant skyline, steps through a glowing archway portal and emerges directly into a warm sunlit modern living room, smooth forward camera glide",
    },
  },
  {
    id: "city-suit-run",
    icon: "city",
    tone: "mid",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/09-city-suit-run.mp4",
    posterUrl: "/templates/video/09-city-suit-run.webp",
    title: { ru: "Бег по мегаполису", en: "City suit sprint" },
    lead: { ru: "Динамичный мужской кадр в костюме среди небоскрёбов", en: "Dynamic man in suit sprinting down a city avenue" },
    prompt: {
      ru: "Живая ручная съёмка в движении: стильный европейский мужчина в чёрном деловом костюме и галстуке стремительно бежит по оживлённому проспекту мегаполиса среди высоток и прохожих, лёгкая тряска камеры, киношный дневной свет, ощущение драйва и срочности",
      en: "Dynamic handheld tracking shot: a sharp European man in a tailored black suit and tie sprinting down a busy metropolitan avenue lined with tall buildings and pedestrians, natural camera shake, crisp daylight, urgent cinematic energy",
    },
  },
  {
    id: "desert-muscle-car",
    icon: "film",
    tone: "dark",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/10-desert-muscle-car.mp4",
    posterUrl: "/templates/video/10-desert-muscle-car.webp",
    title: { ru: "Маслкар на трассе", en: "Desert highway muscle car" },
    lead: { ru: "Мужчина в костюме и дымящийся спорткар на закате", en: "Man in dark suit beside a smoking muscle car at sunset" },
    prompt: {
      ru: "Эпичный вертикальный кинокадр на пустынной трассе на закате: мужчина в строгом чёрном костюме стоит на двойной жёлтой полосе спиной к камере, рядом на обочине полыхает и дымит чёрный классический маслкар, густой чёрный дым поднимается в небо, золотые лучи солнца на асфальте",
      en: "Epic vertical cinema frame on an empty desert highway at golden hour: a man in a sharp black suit stands on the double yellow line facing a blazing black vintage muscle car on the shoulder, thick dark smoke rising into the sky, warm sunset reflections on asphalt",
    },
  },
  {
    id: "supercar-bullet-time",
    icon: "move",
    tone: "dark",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/11-supercar-bullet-time.mp4",
    posterUrl: "/templates/video/11-supercar-bullet-time.webp",
    title: { ru: "Спорткар в слоу-мо", en: "Supercar bullet time" },
    lead: { ru: "Эффект замирания времени на фоне взлетающего авто", en: "Frozen time orbit around a man and airborne coupe" },
    prompt: {
      ru: "Эффект Bullet Time: уверенный европейский парень в чёрной кожаной куртке и тёмных очках стоит в центре кадра, прямо за его спиной в воздухе зависает белый ретро-спорткар над языками огня, камера плавно облетает сцену в замедленной съёмке, дерзкий клиповый стиль",
      en: "Bullet time orbit shot: a confident European man in a black leather jacket and dark sunglasses stands center frame while a white vintage sports coupe hovers mid-air behind him above roaring flames, slow-motion camera arc, bold music-video aesthetic",
    },
  },
  {
    id: "night-car-mirror",
    icon: "city",
    tone: "dark",
    aspect: "9:16",
    duration: 10,
    videoUrl: "/templates/video/12-night-car-mirror.mp4",
    posterUrl: "/templates/video/12-night-car-mirror.webp",
    title: { ru: "Ночная поездка", en: "Night city car grip" },
    lead: { ru: "Киношный кадр через зеркало авто с огнями города", en: "Side-mirror night drive framed by glowing city bokeh" },
    prompt: {
      ru: "Атмосферная ночная поездка по мегаполису: камера закреплена на кузове чёрного автомобиля и смотрит в боковое зеркало с отражением лица водителя, мимо проносятся неоновые огни светофоров и размытое боке ночной дороги, глубокий контраст и плавный ход",
      en: "Atmospheric night drive through the city: camera mounted on a glossy black car looking into the side mirror reflecting the driver's face as neon traffic lights and blurred avenue bokeh glide past, rich dark contrast and smooth motion",
    },
  },
  {
    id: "twilight-pan",
    icon: "film",
    tone: "dark",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/04-twilight-pan.mp4",
    posterUrl: "/templates/video/04-twilight-pan.webp",
    title: { ru: "Фэшн-панорама на закате", en: "Twilight fashion pan" },
    lead: { ru: "Плавный проезд камеры в сумерках", en: "Smooth camera pan at dusk" },
    prompt: {
      ru: "Стильная фэшн-съёмка в сумерках: европейская модель в серебристом металлическом костюме и тёмных очках позирует на открытой площадке на фоне фиолетово-оранжевого заката, плавный горизонтальный проезд камеры влево в сторону неонового бокса, чистая киношная картинка",
      en: "Stylish dusk fashion shoot: a European model in a silver metallic outfit and dark sunglasses poses outdoors against a twilight orange-violet horizon, smooth horizontal pan left toward an illuminated modern garage, crisp cinematic look",
    },
  },
  {
    id: "street-truck-wipe",
    icon: "move",
    tone: "mid",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/13-street-truck-wipe.mp4",
    posterUrl: "/templates/video/13-street-truck-wipe.webp",
    title: { ru: "Переход грузовиком", en: "Street truck transition" },
    lead: { ru: "Стильный мужской образ на улице и резкая смена сцены", en: "Stylish man on a European street wiped by a passing truck" },
    prompt: {
      ru: "Стильный городской переход для Reels: европейский мужчина в длинном чёрном пальто опирается на фонарный столб у каменного фасада, перед камерой на высокой скорости проносится массивный фургон и эффектно перелистывает сцену в новый кадр, натуральный городской свет",
      en: "Gritty urban Reels transition: a stylish European man in a long black coat leans against a streetlamp beside a stone facade as a heavy truck barrels past the foreground, wiping seamlessly into the next scene, crisp natural street light",
    },
  },
  {
    id: "red-supercar-studio",
    icon: "film",
    tone: "light",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/14-red-supercar-studio.mp4",
    posterUrl: "/templates/video/14-red-supercar-studio.webp",
    title: { ru: "Красный суперкар", en: "Red supercar studio zoom" },
    lead: { ru: "Резкий отъезд камеры от спорткара в белой студии", en: "Rapid zoom-out from a red retro supercar in a clean studio" },
    prompt: {
      ru: "Стильный рекламный кадр в минималистичной белой циклораме: яркий красный ретро-суперкар с открытой дверью, рядом позирует парень в стритвир-образе, камера делает стремительный плавный отъезд назад с верхней точки, чистый студийный свет и чёткие тени",
      en: "Sleek editorial shot inside a minimalist white cyclorama studio: a vibrant red retro supercar with its door open and a man in streetwear standing beside it, rapid smooth camera pull-out to a high angle, crisp studio lighting and clean shadows",
    },
  },
  {
    id: "classic-car-driver",
    icon: "user",
    tone: "mid",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/15-classic-car-driver.mp4",
    posterUrl: "/templates/video/15-classic-car-driver.webp",
    title: { ru: "За рулём ретро-авто", en: "Classic car driver" },
    lead: { ru: "Брутальный мужской портрет в красном классическом авто", en: "Rugged man in sunglasses driving a red classic car" },
    prompt: {
      ru: "Киношный кадр через лобовое стекло: харизматичный бородатый мужчина в тёмных очках уверенно держит руль красного ретро-автомобиля во время поездки по солнечному пригороду, живые блики на стекле, лёгкая вибрация дороги, тёплая плёночная цветокоррекция",
      en: "Cinematic windshield shot: a charismatic bearded man in dark sunglasses confidently steering a red vintage car along a sunlit road, natural glass reflections, subtle road motion, warm analog film grading",
    },
  },
  {
    id: "pink-cloud",
    icon: "sun",
    tone: "mid",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/05-pink-cloud.mp4",
    posterUrl: "/templates/video/05-pink-cloud.webp",
    title: { ru: "Розовые облака в кадре", en: "Pink cloud burst" },
    lead: { ru: "Вирусный VFX-эффект за спиной героя", en: "Viral pastel cloud burst behind subject" },
    prompt: {
      ru: "Вирусный вертикальный ролик на подземной парковке: блондинка в кожаной куртке и солнцезащитных очках уверенно стоит в полный рост рядом с синим мотоциклом, пока за её спиной эффектно распускаются объёмные пушистые пастельно-розовые облака дыма, контрастный городской свет",
      en: "Viral vertical clip in an urban parking garage: a blonde woman in a leather racing jacket and sunglasses stands confidently next to a blue motorcycle as voluminous fluffy pastel-pink smoke clouds bloom dramatically behind her, crisp urban lighting",
    },
  },
  {
    id: "sunset-wheel-portrait",
    icon: "user",
    tone: "mid",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/16-sunset-wheel-portrait.mp4",
    posterUrl: "/templates/video/16-sunset-wheel-portrait.webp",
    title: { ru: "Портрет за рулём", en: "Sunset wheel portrait" },
    lead: { ru: "Камера на капоте и тёплый закатный свет в салоне", en: "Hood-mounted driving portrait in warm sunset light" },
    prompt: {
      ru: "Камера закреплена на капоте автомобиля и смотрит прямо на водителя через лобовое стекло: сосредоточенный мужской портрет за рулём в светлом кожаном салоне, мягкий золотой свет заката, плавное движение пейзажа за окнами, реалистичная динамика поездки",
      en: "Hood-mounted camera looking straight through the windshield at the driver: a focused male portrait behind the wheel inside a tan leather cabin, soft golden sunset light, scenery gliding past the rear window, authentic driving motion",
    },
  },
  {
    id: "gas-station-drone",
    icon: "sun",
    tone: "light",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/17-gas-station-drone.mp4",
    posterUrl: "/templates/video/17-gas-station-drone.webp",
    title: { ru: "Дрон над заправкой", en: "Gas station drone pullback" },
    lead: { ru: "Плавный взлёт камеры от синего спорт-хэтчбека", en: "Smooth aerial pull-out from a blue hatchback at a sunlit station" },
    prompt: {
      ru: "Солнечный лайфстайл-кадр с дрона: двое парней у ярко-синего спортивного хэтчбека на стильной автозаправке, камера плавно взлетает вверх и отдаляется под углом, раскрывая геометрию навеса и дороги, сочные летние цвета и кинематографичная плавность",
      en: "Sunlit aerial lifestyle shot: two men next to a sleek electric-blue hatchback at a modern fuel station as the drone smoothly rises and pulls back, revealing the canopy geometry and open road, vibrant summer colors, cinematic fluidity",
    },
  },
  {
    id: "suv-highway-rush",
    icon: "move",
    tone: "mid",
    aspect: "9:16",
    duration: 6,
    videoUrl: "/templates/video/18-suv-highway-rush.mp4",
    posterUrl: "/templates/video/18-suv-highway-rush.webp",
    title: { ru: "Внедорожник на скорости", en: "SUV highway rush" },
    lead: { ru: "Динамичный проезд чёрного премиум-авто по лесной трассе", en: "High-speed black luxury SUV speeding down a forest highway" },
    prompt: {
      ru: "Динамичная автомобильная съёмка с машины сопровождения: чёрный премиальный внедорожник с включёнными ходовыми огнями стремительно мчится по извилистой трассе через золотой осенний лес, выраженное размытие асфальта и деревьев на скорости, рекламный стиль авто-ролика",
      en: "High-speed automotive tracking shot from a chase car: a sleek black luxury SUV with bright LED headlights tearing down a winding highway through a golden autumn forest, dramatic motion blur on asphalt and trees, commercial car-reel polish",
    },
  },
  {
    id: "coffee-pose",
    icon: "city",
    tone: "light",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/06-coffee-pose.mp4",
    posterUrl: "/templates/video/06-coffee-pose.webp",
    title: { ru: "Утренний кофе в городе", en: "Urban coffee lifestyle" },
    lead: { ru: "Живой лайфстайл-кадр с отъездом камеры", en: "Natural lifestyle pullback shot" },
    prompt: {
      ru: "Живой лайфстайл-кадр для Reels: улыбающаяся европейская девушка с кудрявыми волосами в ретро-очках держит бумажный стаканчик кофе, поправляет образ и естественно позирует в солнечном городском пространстве, плавный отъезд камеры, тёплый дневной свет",
      en: "Natural Reels lifestyle clip: a European woman with curly hair and retro sunglasses holds a takeaway coffee cup, adjusts her pose effortlessly in a bright sunlit urban walkway, smooth gentle camera pullback, warm natural daylight",
    },
  },
  {
    id: "golden-halo",
    icon: "sun",
    tone: "light",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/07-golden-halo.mp4",
    posterUrl: "/templates/video/07-golden-halo.webp",
    title: { ru: "Сияние в салоне авто", en: "Car halo glow" },
    lead: { ru: "Яркий авто-Reels с золотым свечением", en: "Car portrait with golden halo glow" },
    prompt: {
      ru: "Яркий вертикальный портрет в салоне автомобиля: стильная европейская девушка в жёлтом кардигане и очках с тёплыми жёлтыми линзами складывает ладони и смотрит в камеру, над её головой мягко загорается золотой светящийся нимб с лёгкими бликами, чистый дневной свет",
      en: "Bright vertical car interior portrait: a stylish European woman in a yellow cardigan and amber-tinted sunglasses brings her hands together and looks into the camera as a soft glowing golden halo illuminates above her head, crisp natural daylight",
    },
  },
  {
    id: "street-timelapse",
    icon: "user",
    tone: "mid",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/08-street-timelapse.mp4",
    posterUrl: "/templates/video/08-street-timelapse.webp",
    title: { ru: "Селфи-таймлапс на улице", en: "Street selfie timelapse" },
    lead: { ru: "Чёткий портрет на фоне спешащего города", en: "Sharp portrait amid fast-moving crowd" },
    prompt: {
      ru: "Трендовый селфи-таймлапс сверху на европейской брусчатой улице: девушка в коричневой кожаной куртке и узких солнцезащитных очках спокойно и чётко смотрит в камеру, пока вокруг неё в динамичном ускоренном размытии проносятся прохожие и ритм города, живой естественный свет",
      en: "Trendy top-down selfie timelapse on a European cobblestone street: a brunette woman in a brown leather jacket and slim sunglasses looks calmly and sharply into the camera while blurred passersby rush past in accelerated motion, natural daylight",
    },
  },
  ...TRENDING_VIDEO_TEMPLATES,
  ...COMMUNITY_VIDEO_PROMPTS,
];

export const IMAGE_TEMPLATES: PromptTemplate[] = [
  {
    id: "expert-portrait",
    icon: "user",
    tone: "mid",
    aspect: "4:5",
    imageUrl: "/templates/image/01-expert-portrait.webp",
    title: { ru: "Портрет эксперта", en: "Expert portrait" },
    lead: { ru: "Студийный журнальный портрет", en: "Editorial studio portrait" },
    prompt: {
      ru: "Студийный журнальный портрет эксперта: уверенный человек в тёмной водолазке и пиджаке, спокойный взгляд в камеру, лёгкая естественная улыбка, мягкий направленный свет, нейтральный серо-тёплый фон, объектив 85мм, фотореализм, высокая детализация",
      en: "Editorial studio portrait of a confident founder in a dark turtleneck and tailored jacket, calm gaze into the camera, subtle natural smile, soft directional Rembrandt light, neutral warm gray backdrop, 85mm lens, photorealistic, high detail",
    },
  },
  {
    id: "brand-product",
    icon: "box",
    tone: "light",
    aspect: "1:1",
    imageUrl: "/templates/image/02-brand-product.webp",
    title: { ru: "Предметное фото", en: "Product photo" },
    lead: { ru: "Премиальный кадр продукта на камне", en: "Luxury product shot on stone" },
    prompt: {
      ru: "Предметное фото для бренда: [твой продукт] на постаменте из натурального травертина рядом со сложенным бежевым льном, мягкий утренний свет из окна с деликатными тенями, чистый тёплый фон, минимализм, коммерческая съёмка",
      en: "Luxury brand product photo: [your product] resting on a natural travertine stone pedestal next to folded beige linen, soft morning window light with gentle shadows, clean warm backdrop, minimalism, commercial photography",
    },
  },
  {
    id: "text-bg",
    icon: "layout",
    tone: "light",
    aspect: "4:5",
    imageUrl: "/templates/image/03-text-bg.webp",
    title: { ru: "Фон под текст", en: "Text background" },
    lead: { ru: "Светлая текстура для цитат и постов", en: "Minimal backdrop for quotes" },
    prompt: {
      ru: "Минималистичный фон под текст и цитаты: фактурная кремовая хлопковая бумага, мягкий утренний солнечный свет, лёгкая размытая тень от оливковых листьев в правом верхнем углу, много свободного пространства в центре, спокойная эстетика",
      en: "Minimalist background for quotes and text: warm cream textured cotton paper, soft golden morning sunlight, delicate blurred shadow of olive leaves in the top right corner, generous empty space in the center, calm aesthetic",
    },
  },
  {
    id: "neon-street",
    icon: "city",
    tone: "dark",
    aspect: "9:16",
    imageUrl: "/templates/image/04-neon-street.webp",
    title: { ru: "Ночной неон", en: "Night neon street" },
    lead: { ru: "Киношная улица под дождём", en: "Cinematic rainy night street" },
    prompt: {
      ru: "Кинематографичная ночная улица после дождя: мокрый асфальт отражает тёплый янтарный свет фонарей и холодные бирюзовые витрины, вдали идёт силуэт в плаще с прозрачным зонтом, лёгкий туман, 35мм плёночный стиль, атмосферный вертикальный кадр",
      en: "Cinematic rainy city street at night: wet asphalt reflecting warm amber streetlights and cool teal storefront glow, a lone silhouette in a trench coat with a transparent umbrella in the misty distance, 35mm film look, atmospheric vertical frame",
    },
  },
  {
    id: "lifestyle",
    icon: "sun",
    tone: "mid",
    aspect: "4:5",
    imageUrl: "/templates/image/05-lifestyle.webp",
    title: { ru: "Лайфстайл-кадр", en: "Lifestyle shot" },
    lead: { ru: "Уютное утро в кофейне с ноутбуком", en: "Cozy sunlit cafe morning" },
    prompt: {
      ru: "Уютный лайфстайл-кадр в светлой кофейне: деревянный стол у окна, открытый ноутбук, керамическая чашка латте, блокнот и льняная салфетка в золотом утреннем свете, мягкое размытие фона с зеленью, естественные плёночные цвета",
      en: "Cozy lifestyle shot in a sunlit minimalist cafe: wooden table by the window with an open laptop, ceramic latte cup, notebook, and linen napkin in warm golden morning light, softly blurred plants in background, natural film tones",
    },
  },
  {
    id: "studio-macro",
    icon: "megaphone",
    tone: "dark",
    aspect: "1:1",
    imageUrl: "/templates/image/06-studio-macro.webp",
    title: { ru: "Студийное макро", en: "Studio macro" },
    lead: { ru: "Брызги воды и стекло на тёмном фоне", en: "Water splash macro on dark slate" },
    prompt: {
      ru: "Рекламное студийное макро: [твой продукт] в стеклянном флаконе на тёмном сланцевом фоне, вокруг застывшие в воздухе прозрачные брызги воды и мелкие капли, резкий контровой свет, динамика и свежесть, коммерческое качество",
      en: "High-speed commercial studio macro: [your product] glass bottle on matte dark charcoal slate, surrounded by frozen sparkling water splashes and fine droplets, crisp rim lighting, fresh dynamic mood, commercial advertising quality",
    },
  },
  {
    id: "modern-arch",
    icon: "film",
    tone: "mid",
    aspect: "16:9",
    imageUrl: "/templates/image/07-modern-arch.webp",
    title: { ru: "Архитектура", en: "Modern architecture" },
    lead: { ru: "Минималистичный павильон на закате", en: "Futuristic pavilion at golden hour" },
    prompt: {
      ru: "Архитектурная съёмка будущего: изогнутый минималистичный павильон из белого бетона и панорамного стекла в тёплом закатном свете, зеркальное отражение в спокойном бассейне на переднем плане, чистые геометрические тени, журнальное качество",
      en: "Futuristic minimalist architecture: sleek curved white concrete and floor-to-ceiling glass pavilion in warm golden hour light, calm mirror reflection in a foreground pool, clean geometric shadows, architectural magazine photography",
    },
  },
  {
    id: "fashion-editorial",
    icon: "image",
    tone: "mid",
    aspect: "9:16",
    imageUrl: "/templates/image/08-fashion-editorial.webp",
    title: { ru: "Фэшн-съёмка", en: "Fashion editorial" },
    lead: { ru: "Стильный образ на фоне камня", en: "Editorial look against stone wall" },
    prompt: {
      ru: "Фэшн-съёмка для журнала: стильный образ в объёмном бежевом шерстяном пальто и лаконичных очках на фоне фактурной каменной стены, чёткий послеполуденный свет с диагональными тенями, средний формат, чистая эстетика",
      en: "High-fashion editorial portrait: stylish look in an oversized tailored camel wool trench coat and minimal sunglasses against a warm textured stone wall, crisp afternoon sun casting diagonal shadows, medium format film aesthetic",
    },
  },
  {
    id: "cyberpunk-2026",
    icon: "city",
    tone: "dark",
    aspect: "9:16",
    imageUrl: "/templates/image/09-cyberpunk-2026.webp",
    title: { ru: "Киберпанк 2026", en: "Cyberpunk 2026" },
    lead: { ru: "Неоновый переулок и футуризм", en: "Neon alley futuristic portrait" },
    prompt: {
      ru: "Киберпанк-портрет в эстетике 2026 года: стильный образ в чёрной технологичной куртке и полупрозрачном футуристичном визоре на ночной дождливой улице, яркие пурпурные и бирюзовые неоновые блики на мокром хроме и каплях дождя, киношный объектив 85мм, малая глубина резкости, высокая детализация",
      en: "High-fashion cyberpunk 2026 editorial portrait in a sleek black techwear jacket and translucent futuristic visor standing in a rainy neon-lit alley at night, vibrant magenta and electric cyan reflections on wet chrome and rain droplets, cinematic 85mm lens, shallow depth of field, ultra-detailed",
    },
  },
  {
    id: "glass-3d-sculpture",
    icon: "box",
    tone: "mid",
    aspect: "1:1",
    imageUrl: "/templates/image/10-glass-3d-sculpture.webp",
    title: { ru: "3D-стекло и хром", en: "3D glass & chrome" },
    lead: { ru: "Футуристичный 3D-рендер из стекла", en: "Futuristic glass 3D render" },
    prompt: {
      ru: "Трендовый 3D-рендер: абстрактная скульптура из переливающегося матового стекла и жидкого хрома парит над чёрным гранёным постаментом, радужные призматические блики и каустика, чистый студийный контровой свет, футуристичный минимализм, сверхчёткая детализация",
      en: "Trendy 2026 3D render of an iridescent frosted glass and liquid chrome abstract sculpture floating above a matte obsidian geometric pedestal, prismatic rainbow caustics, crisp studio rim lighting, museum-grade futuristic minimalism, ultra-detailed",
    },
  },
  {
    id: "watercolor-art",
    icon: "image",
    tone: "light",
    aspect: "4:5",
    imageUrl: "/templates/image/11-watercolor-art.webp",
    title: { ru: "Акварельный арт", en: "Watercolor art" },
    lead: { ru: "Воздушная акварельная иллюстрация", en: "Airy editorial watercolor" },
    prompt: {
      ru: "Современная журнальная акварельная иллюстрация: солнечный средиземноморский балкон с цветущими лимонными ветвями в терракотовом горшке и лазурным морем на горизонте, живые переливы пигмента по фактурной хлопковой бумаге, лёгкий воздушный свет, без текста",
      en: "Delicate modern editorial watercolor illustration of a sunlit Mediterranean balcony with blooming lemon citrus branches in a warm terracotta pot and tranquil azure sea horizon, organic wet-on-wet pigment blooms on textured cotton paper, luminous airy aesthetic",
    },
  },
  {
    id: "retro-futurism",
    icon: "film",
    tone: "mid",
    aspect: "9:16",
    imageUrl: "/templates/image/12-retro-futurism.webp",
    title: { ru: "Ретро-футуризм", en: "Retro-futurism" },
    lead: { ru: "Эстетика 80-х и космос будущего", en: "80s chrome & futuristic horizon" },
    prompt: {
      ru: "Ретро-футуризм 2026: серебристое хромированное купе в стиле 80-х на пустынной трассе в сумерках, сияющий коралловый закат, две пастельные луны на глубоком фиолетовом небе, минималистичные бетонные арки вдалеке, тёплое плёночное зерно 35мм, чистый журнальный кадр",
      en: "Retro-futuristic 2026 scene: sleek 1980s silver chrome sports coupe parked on a desert highway at twilight, glowing coral-orange sunset horizon, twin pastel moons in a deep violet sky, minimalist concrete arches in the distance, warm 35mm analog film grain",
    },
  },
  {
    id: "neon-portrait",
    icon: "user",
    tone: "dark",
    aspect: "9:16",
    imageUrl: "/templates/image/13-neon-portrait.webp",
    title: { ru: "Неоновый портрет", en: "Neon portrait" },
    lead: { ru: "Студийный портрет в цветном свете", en: "Dual-tone neon studio portrait" },
    prompt: {
      ru: "Студийный неоновый портрет: харизматичный человек в лаконичном чёрном пиджаке, выразительный двухцветный свет - электрический фиолетовый и тёплый кораллово-розовый контурный блик, тёмный бархатный фон, объектив 85мм, журнальная ретушь и резкий фокус",
      en: "High-aesthetic studio portrait of a charismatic subject in a sleek black blazer, dramatic dual-tone neon lighting with electric violet key light and warm coral-pink rim light, dark velvet studio backdrop, 85mm fashion photography, ultra-sharp",
    },
  },
  {
    id: "clean-minimalism",
    icon: "layout",
    tone: "light",
    aspect: "4:5",
    imageUrl: "/templates/image/14-clean-minimalism.webp",
    title: { ru: "Чистый минимализм", en: "Clean minimalism" },
    lead: { ru: "Скульптурная предметка и воздух", en: "Sculptural minimalist still life" },
    prompt: {
      ru: "Скандинавский минимализм: матовая алебастровая керамическая ваза с изящной сухой веткой рядом с флаконом из матового янтарного стекла на тёплом известняковом подиуме, чёткий диагональный утренний луч солнца и мягкая тень на штукатурке, чистая предметная съёмка",
      en: "Scandinavian minimalist still life: matte alabaster ceramic vase holding a single sculptural dried branch beside a frosted amber glass bottle on a warm limestone plinth, crisp diagonal morning sunbeam and soft architectural shadow on plaster wall, editorial product photography",
    },
  },
  {
    id: "isometric-3d",
    icon: "box",
    tone: "mid",
    aspect: "1:1",
    imageUrl: "/templates/image/15-isometric-3d.webp",
    title: { ru: "Изометрия 3D", en: "Isometric 3D" },
    lead: { ru: "Миниатюрная 3D-сцена студии", en: "Miniature 3D creator studio" },
    prompt: {
      ru: "Изометрическая 3D-диорама уютной студии креатора на парящей скруглённой платформе: изогнутый монитор, кольцевая лампа, камера на штативе, тёплая настольная лампа и миниатюрные растения, мягкие матовые и стеклянные материалы, ровный глобальный свет, чистый 3D-стиль",
      en: "Trendy 2026 isometric 3D diorama of a cozy creative studio room floating on a rounded pastel-slate platform: curved monitor, ring light, camera on tripod, warm desk lamp and tiny plants, soft matte clay and frosted glass materials, smooth global illumination",
    },
  },
  {
    id: "luxury-collage",
    icon: "image",
    tone: "mid",
    aspect: "4:5",
    imageUrl: "/templates/image/16-luxury-collage.webp",
    title: { ru: "Журнальный коллаж", en: "Editorial collage" },
    lead: { ru: "Люксовый арт-коллаж и глянец", en: "Luxury mixed-media art collage" },
    prompt: {
      ru: "Современный люксовый журнальный коллаж: чёрно-белый профильный фэшн-портрет в сочетании с фактурной рваной хлопковой бумагой кремового оттенка, геометрическими акцентами из матовой золотой фольги и яркой алой орхидеей, мягкие тени растений на тёплом льняном фоне, стиль обложки глянца",
      en: "Contemporary 2026 luxury editorial mixed-media art collage: monochrome fashion portrait profile layered with torn cream archival cotton paper, brushed gold foil geometric accents, a vivid crimson orchid blossom and subtle botanical shadows on warm ivory linen",
    },
  },
  ...TRENDING_IMAGE_TEMPLATES,
];
