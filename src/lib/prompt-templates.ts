/** Готовые шаблоны промптов для «Видео с нейросетями» и «Картинок» (1.522). */
export type PromptTemplate = {
  id: string;
  /** Иконка карточки (lucide), выбирается в компоненте. */
  icon: "film" | "box" | "quote" | "move" | "sun" | "mic" | "image" | "user" | "layout" | "megaphone" | "city";
  /** Нейтральный тон превью: dark | mid | light. */
  tone: "dark" | "mid" | "light";
  aspect: string;
  /** Только для видео. */
  duration?: number;
  title: { ru: string; en: string };
  lead: { ru: string; en: string };
  prompt: { ru: string; en: string };
};

export const VIDEO_TEMPLATES: PromptTemplate[] = [
  { id: "broll-street", icon: "city", tone: "dark", aspect: "9:16", duration: 6,
    title: { ru: "Уличный B-roll", en: "Street B-roll" },
    lead: { ru: "Кинематографичная вечерняя улица", en: "Cinematic evening street" },
    prompt: { ru: "Кинематографичный B-roll: вечерняя городская улица после дождя, мокрый асфальт отражает огни витрин, люди проходят мимо в лёгком размытии, камера медленно движется вперёд на уровне глаз, тёплый и холодный свет, плёночное зерно", en: "Cinematic B-roll: an evening city street after rain, wet asphalt reflecting shop lights, people passing in soft blur, the camera slowly moves forward at eye level, warm and cool light, film grain" } },
  { id: "product", icon: "box", tone: "light", aspect: "9:16", duration: 5,
    title: { ru: "Предметка продукта", en: "Product shot" },
    lead: { ru: "Продукт крупно на чистом фоне", en: "Close-up product on a clean background" },
    prompt: { ru: "Предметная съёмка: [твой продукт] стоит на светлом каменном постаменте, мягкий студийный свет, камера плавно облетает продукт по полукругу, лёгкие блики на поверхности, чистый минималистичный фон", en: "Product shot: [your product] on a light stone pedestal, soft studio light, the camera smoothly orbits the product in a half circle, subtle highlights, clean minimal background" } },
  { id: "quote-bg", icon: "quote", tone: "mid", aspect: "9:16", duration: 10,
    title: { ru: "Фон для цитаты", en: "Quote background" },
    lead: { ru: "Спокойный фон под текст", en: "Calm background for text" },
    prompt: { ru: "Атмосферный фон для цитаты: туман медленно стелется над озером на рассвете, приглушённые цвета, почти статичная камера, много свободного пространства в центре кадра под текст, спокойное настроение", en: "Atmospheric quote background: fog slowly drifting over a lake at dawn, muted colors, almost static camera, plenty of empty space in the center for text, calm mood" } },
  { id: "flythrough", icon: "move", tone: "dark", aspect: "9:16", duration: 5,
    title: { ru: "Пролёт камеры", en: "Camera fly-through" },
    lead: { ru: "Динамичный переход для начала ролика", en: "Dynamic opener transition" },
    prompt: { ru: "Динамичный пролёт камеры: быстрый полёт сквозь окно в уютную комнату и дальше к рабочему столу, плавное ускорение и торможение, эффект FPV-дрона, чёткая детализация, энергичный ритм", en: "Dynamic camera fly-through: a fast flight through a window into a cozy room and on to a desk, smooth acceleration and braking, FPV drone feel, crisp detail, energetic pace" } },
  { id: "lifestyle", icon: "sun", tone: "light", aspect: "9:16", duration: 6,
    title: { ru: "Лайфстайл-сцена", en: "Lifestyle scene" },
    lead: { ru: "Тёплое утро, живой момент", en: "Warm morning, real moment" },
    prompt: { ru: "Лайфстайл-сцена: человек утром наливает кофе у окна, солнечный свет падает на стол, лёгкий пар над чашкой, ручная камера с мягким покачиванием, естественные цвета, ощущение спокойного начала дня", en: "Lifestyle scene: a person pours coffee by the window in the morning, sunlight on the table, light steam over the cup, handheld camera with gentle sway, natural colors, calm start of the day" } },
  { id: "expert-teaser", icon: "mic", tone: "mid", aspect: "9:16", duration: 8,
    title: { ru: "Тизер эксперта", en: "Expert teaser" },
    lead: { ru: "Эксперт в кадре, уверенный образ", en: "Confident expert on camera" },
    prompt: { ru: "Экспертный тизер: уверенный эксперт в современном офисе поворачивается к камере и слегка улыбается, медленный наезд камеры, мягкий контровой свет, размытый фон, дорогой деловой стиль", en: "Expert teaser: a confident expert in a modern office turns to the camera with a slight smile, slow camera push-in, soft backlight, blurred background, premium business look" } },
  { id: "food", icon: "film", tone: "dark", aspect: "9:16", duration: 5,
    title: { ru: "Еда крупным планом", en: "Food close-up" },
    lead: { ru: "Аппетитная макросъёмка", en: "Appetizing macro shot" },
    prompt: { ru: "Макросъёмка еды: горячий соус медленно стекает по стопке блинчиков, пар поднимается вверх, замедленное движение, тёплый боковой свет, тёмный фон, сочные текстуры", en: "Food macro: hot syrup slowly dripping down a stack of pancakes, rising steam, slow motion, warm side light, dark background, rich textures" } },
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
