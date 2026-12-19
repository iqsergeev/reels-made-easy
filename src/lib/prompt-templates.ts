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
  {
    id: "expert-portrait",
    icon: "user",
    tone: "mid",
    aspect: "4:5",
    imageUrl: "/templates/image/01-expert-portrait.jpg",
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
    imageUrl: "/templates/image/02-brand-product.jpg",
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
    imageUrl: "/templates/image/03-text-bg.jpg",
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
    imageUrl: "/templates/image/04-neon-street.jpg",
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
    imageUrl: "/templates/image/05-lifestyle.jpg",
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
    imageUrl: "/templates/image/06-studio-macro.jpg",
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
    imageUrl: "/templates/image/07-modern-arch.jpg",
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
    imageUrl: "/templates/image/08-fashion-editorial.jpg",
    title: { ru: "Фэшн-съёмка", en: "Fashion editorial" },
    lead: { ru: "Стильный образ на фоне камня", en: "Editorial look against stone wall" },
    prompt: {
      ru: "Фэшн-съёмка для журнала: стильный образ в объёмном бежевом шерстяном пальто и лаконичных очках на фоне фактурной каменной стены, чёткий послеполуденный свет с диагональными тенями, средний формат, чистая эстетика",
      en: "High-fashion editorial portrait: stylish look in an oversized tailored camel wool trench coat and minimal sunglasses against a warm textured stone wall, crisp afternoon sun casting diagonal shadows, medium format film aesthetic",
    },
  },
];
