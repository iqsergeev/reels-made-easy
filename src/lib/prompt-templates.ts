/** Готовые шаблоны промптов для «Видео с нейросетями» и «Картинок» (1.522). */
export type PromptTemplate = {
  id: string;
  /** Иконка карточки (lucide), используется для шаблонов без видео-превью. */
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
  /** Готовая картинка-пример для шаблона картинки (открывается в модалке). */
  imageUrl?: string;
  title: { ru: string; en: string };
  lead: { ru: string; en: string };
  prompt: { ru: string; en: string };
};

export const VIDEO_TEMPLATES: PromptTemplate[] = [
  {
    id: "sunset-coast",
    icon: "move",
    tone: "dark",
    aspect: "16:9",
    duration: 5,
    videoUrl: "/templates/video/01-sunset-coast.mp4",
    posterUrl: "/templates/video/01-sunset-coast.jpg",
    title: { ru: "Пролёт над океаном", en: "Ocean sunset flyover" },
    lead: { ru: "Дрон над скалами и волнами на закате", en: "Drone shot over coastal rocks at sunset" },
    prompt: {
      ru: "Кинематографичный пролёт дрона над скалистым побережьем океана на закате, белые волны накатывают на берег, тёплое оранжевое небо, чайки парят в воздухе, плавное движение камеры вперёд, мягкий золотой свет",
      en: "Cinematic drone flyover above a rocky ocean coastline at sunset, white waves rolling onto the shore, warm orange sky, seagulls gliding through the air, smooth forward camera motion, soft golden light",
    },
  },
  {
    id: "jazz-bar",
    icon: "film",
    tone: "dark",
    aspect: "16:9",
    duration: 5,
    videoUrl: "/templates/video/02-jazz-bar.mp4",
    posterUrl: "/templates/video/02-jazz-bar.jpg",
    title: { ru: "Вечерний джаз-бар", en: "Evening jazz bar" },
    lead: { ru: "Тёплый атмосферный B-roll в клубе", en: "Warm atmospheric club B-roll" },
    prompt: {
      ru: "Кинематографичный B-roll в камерном джаз-баре вечером: пара разговаривает за столиком с тёплой настольной лампой, на сцене играет саксофонист в мягком луче света, лёгкая дымка, тёплый янтарный цвет, плёночное зерно, медленное движение камеры",
      en: "Cinematic B-roll in an intimate jazz bar at night: a couple talking at a table lit by a warm lamp, a saxophonist performing on stage in a soft spotlight, subtle haze, warm amber tones, film grain, slow camera drift",
    },
  },
  {
    id: "expert-teaser",
    icon: "mic",
    tone: "mid",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/03-creator-studio.mp4",
    posterUrl: "/templates/video/03-creator-studio.jpg",
    title: { ru: "Тизер эксперта", en: "Expert teaser" },
    lead: { ru: "Живой портрет в уютной студии", en: "Natural portrait in a cozy studio" },
    prompt: {
      ru: "Средний крупный план: улыбающийся эксперт сидит за деревянным столом в светлой уютной студии у окна, смотрит прямо в камеру и уверенно рассказывает, мягкий естественный дневной свет, размытый фон с растениями, спокойная стабильная камера",
      en: "Medium close-up: a smiling creator sits at a wooden desk in a sunlit cozy studio by the window, looking directly into the camera and speaking warmly, soft natural daylight, blurred background with plants, steady framing",
    },
  },
  {
    id: "street-lifestyle",
    icon: "city",
    tone: "light",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/04-street-lifestyle.mp4",
    posterUrl: "/templates/video/04-street-lifestyle.jpg",
    title: { ru: "Городской лайфстайл", en: "City lifestyle" },
    lead: { ru: "Прогулка по солнечному центру", en: "Walk through a sunlit downtown" },
    prompt: {
      ru: "Лайфстайл-сцена на современной городской улице днём: стильная девушка со стаканом айс-кофе идёт навстречу камере и улыбается, стеклянные фасады и прохожие в мягком размытии, естественный солнечный свет, плавное сопровождение камерой",
      en: "Lifestyle scene on a modern sunlit city street: a stylish young woman holding an iced drink walks toward the camera and smiles, glass facades and passersby in soft bokeh, natural daylight, smooth tracking camera",
    },
  },
  {
    id: "quote-bg",
    icon: "quote",
    tone: "mid",
    aspect: "9:16",
    duration: 10,
    videoUrl: "/templates/video/05-art-gallery.mp4",
    posterUrl: "/templates/video/05-art-gallery.jpg",
    title: { ru: "Фон для цитаты", en: "Quote background" },
    lead: { ru: "Тихая эстетика в арт-галерее", en: "Quiet art gallery aesthetic" },
    prompt: {
      ru: "Атмосферный фон для цитаты: человек в тёмном пиджаке спокойно стоит в тихой художественной галерее и смотрит на классическую картину, тёплый музейный свет, приглушённые тона, почти статичная камера, много чистого пространства под текст",
      en: "Atmospheric quote background: a person in a dark jacket stands quietly in an art gallery admiring a classic painting, warm museum lighting, muted tones, nearly static camera, clean framing with room for text",
    },
  },
  {
    id: "asmr-macro",
    icon: "box",
    tone: "dark",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/06-asmr-macro.mp4",
    posterUrl: "/templates/video/06-asmr-macro.jpg",
    title: { ru: "Вирусный макро-ASMR", en: "Viral macro ASMR" },
    lead: { ru: "Необычная предметка крупным планом", en: "Surreal close-up product macro" },
    prompt: {
      ru: "Вирусная макросъёмка в стиле ASMR: руки аккуратно разрезают ножом мягкий вязаный бургер из шерстяной пряжи на тёмном каменном столе, чёткая фактура нитей, боковой студийный свет, глубокий тёмный фон, плавное замедленное движение",
      en: "Viral ASMR macro shot: hands gently slicing a soft knitted wool burger on a dark slate table, crisp yarn texture, soft side studio lighting, deep dark background, smooth slow motion",
    },
  },
  {
    id: "sunny-lifestyle",
    icon: "sun",
    tone: "light",
    aspect: "16:9",
    duration: 5,
    videoUrl: "/templates/video/07-sunny-lifestyle.mp4",
    posterUrl: "/templates/video/07-sunny-lifestyle.jpg",
    title: { ru: "Летний лайфстайл", en: "Sunny lifestyle" },
    lead: { ru: "Тёплый кадр на траве под солнцем", en: "Warm outdoor moment on grass" },
    prompt: {
      ru: "Стильный летний лайфстайл: молодая пара в светлой одежде отдыхает на зелёном газоне в солнечный день, съёмка с низкой точки на широкоугольный объектив, чистое голубое небо и белый дом на фоне, свежие естественные цвета, лёгкое движение камеры",
      en: "Stylish summer lifestyle: a young couple in light outfits relaxing on green grass on a sunny day, low-angle wide-lens shot, clear blue sky and white house in the background, fresh natural colors, gentle camera drift",
    },
  },
  {
    id: "scifi-orbit",
    icon: "film",
    tone: "dark",
    aspect: "16:9",
    duration: 5,
    videoUrl: "/templates/video/08-scifi-orbit.mp4",
    posterUrl: "/templates/video/08-scifi-orbit.jpg",
    title: { ru: "Космический пролёт", en: "Sci-fi orbit" },
    lead: { ru: "Киношный корабль у колец планеты", en: "Cinematic ship by planetary rings" },
    prompt: {
      ru: "Кинематографичный sci-fi кадр: массивный космический корабль медленно пролетает вдоль ледяных колец огромной голубой планеты, реалистичная детализация корпуса, холодный космический свет, плавный облёт камерой, масштаб и глубина",
      en: "Cinematic sci-fi shot: a massive spacecraft slowly gliding past the icy rings of a giant blue planet, realistic hull detail, crisp cosmic lighting, smooth camera orbit, grand scale and depth",
    },
  },
];

export const IMAGE_TEMPLATES: PromptTemplate[] = [
  { id: "reels-cover", icon: "image", tone: "dark", aspect: "9:16",
    title: { ru: "Обложка для Reels", en: "Reels cover" },
    lead: { ru: "Яркий кадр со свободным местом под заголовок", en: "Bold frame with room for a title" },
    prompt: { ru: "Обложка для Reels: человек крупным планом с эмоцией удивления, смотрит в камеру, контрастный свет, чистый фон, свободное место в верхней трети кадра под крупный заголовок, вертикальный кадр", en: "Reels cover: close-up of a person with a surprised expression looking at the camera, contrasty light, clean background, empty space in the top third for a large title, vertical frame" } },
  { id: "expert-portrait", icon: "user", tone: "mid", aspect: "4:5",
    title: { ru: "Портрет эксперта", en: "Expert portrait" },
    lead: { ru: "Студийный деловой портрет", en: "Studio business portrait" },
    prompt: { ru: "Студийный портрет эксперта: уверенный человек в однотонной одежде, мягкий рисующий свет, нейтральный серый фон, взгляд в камеру, лёгкая улыбка, фотореализм, высокая детализация", en: "Studio expert portrait: a confident person in plain clothes, soft key light, neutral gray background, looking at the camera, slight smile, photorealistic, high detail" } },
  { id: "brand-product", icon: "box", tone: "light", aspect: "1:1",
    title: { ru: "Предметное фото", en: "Product photo" },
    lead: { ru: "Продукт бренда на чистом фоне", en: "Brand product on a clean background" },
    prompt: { ru: "Предметное фото для бренда: [твой продукт] на светлом фоне с мягкой тенью, рядом натуральные материалы - камень и лён, рассеянный дневной свет, минимализм, коммерческая съёмка", en: "Brand product photo: [your product] on a light background with a soft shadow, natural materials nearby - stone and linen, diffused daylight, minimalism, commercial photography" } },
  { id: "text-bg", icon: "layout", tone: "light", aspect: "4:5",
    title: { ru: "Фон под текст", en: "Text background" },
    lead: { ru: "Минималистичная подложка для поста", en: "Minimal post backdrop" },
    prompt: { ru: "Минималистичный фон под текст: мягкая бумажная текстура, светлые нейтральные тона, лёгкая тень от листьев в углу, много пустого пространства в центре, спокойная эстетика", en: "Minimal text background: soft paper texture, light neutral tones, a faint leaf shadow in the corner, lots of empty space in the center, calm aesthetic" } },
  { id: "lifestyle", icon: "sun", tone: "mid", aspect: "4:5",
    title: { ru: "Лайфстайл-кадр", en: "Lifestyle shot" },
    lead: { ru: "Живой момент из жизни автора", en: "A real moment from the author's life" },
    prompt: { ru: "Лайфстайл-кадр: человек работает за ноутбуком в уютном кафе, утренний свет из окна, чашка кофе на столе, естественные цвета, лёгкая глубина резкости, атмосфера спокойной продуктивности", en: "Lifestyle shot: a person working on a laptop in a cozy cafe, morning window light, a cup of coffee on the table, natural colors, shallow depth of field, calm productive mood" } },
  { id: "ad", icon: "megaphone", tone: "dark", aspect: "1:1",
    title: { ru: "Визуал для рекламы", en: "Ad visual" },
    lead: { ru: "Цепляющий кадр для креатива", en: "Scroll-stopping ad frame" },
    prompt: { ru: "Рекламный визуал: [твой продукт] в центре кадра на контрастном тёмном фоне, драматичный направленный свет, брызги воды вокруг, ощущение динамики, свободное место снизу под оффер, коммерческое качество", en: "Ad visual: [your product] in the center on a contrasting dark background, dramatic directional light, water splashes around, sense of motion, empty space at the bottom for the offer, commercial quality" } },
  { id: "thumbnail", icon: "film", tone: "mid", aspect: "16:9",
    title: { ru: "Превью для ролика", en: "Video thumbnail" },
    lead: { ru: "Горизонтальное превью с эмоцией", en: "Horizontal thumbnail with emotion" },
    prompt: { ru: "Превью для видео: человек слева показывает на пустое место справа, яркая эмоция, контрастный свет, размытый фон, место справа под крупный текст, горизонтальный кадр", en: "Video thumbnail: a person on the left pointing at empty space on the right, strong emotion, contrasty light, blurred background, room on the right for big text, horizontal frame" } },
];
