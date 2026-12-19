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
    id: "shadow-smoke",
    icon: "film",
    tone: "mid",
    aspect: "9:16",
    duration: 10,
    videoUrl: "/templates/video/01-shadow-smoke.mp4",
    posterUrl: "/templates/video/01-shadow-smoke.jpg",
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
    posterUrl: "/templates/video/02-melt-transition.jpg",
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
    posterUrl: "/templates/video/03-flying-portal.jpg",
    title: { ru: "Пролёт сквозь портал", en: "Flying portal transition" },
    lead: { ru: "Киношный перелёт из пустыни в комнату", en: "Cinematic fly-through from desert to loft" },
    prompt: {
      ru: "Кинематографичный пролёт камеры одним кадром: силуэт человека идёт по оранжевой песчаной пустыне на фоне дымки и далёкого города, проходит через светящуюся арку-портал и мгновенно оказывается в тёплой современной гостиной с солнечными окнами, плавный пролёт вперёд",
      en: "Cinematic one-take fly-through: a lone figure walks across a dusty amber desert with a distant skyline, steps through a glowing archway portal and emerges directly into a warm sunlit modern living room, smooth forward camera glide",
    },
  },
  {
    id: "twilight-pan",
    icon: "film",
    tone: "dark",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/04-twilight-pan.mp4",
    posterUrl: "/templates/video/04-twilight-pan.jpg",
    title: { ru: "Фэшн-панорама на закате", en: "Twilight fashion pan" },
    lead: { ru: "Плавный проезд камеры в сумерках", en: "Smooth camera pan at dusk" },
    prompt: {
      ru: "Стильная фэшн-съёмка в сумерках: европейская модель в серебристом металлическом костюме и тёмных очках позирует на открытой площадке на фоне фиолетово-оранжевого заката, плавный горизонтальный проезд камеры влево в сторону неонового бокса, чистая киношная картинка",
      en: "Stylish dusk fashion shoot: a European model in a silver metallic outfit and dark sunglasses poses outdoors against a twilight orange-violet horizon, smooth horizontal pan left toward an illuminated modern garage, crisp cinematic look",
    },
  },
  {
    id: "pink-cloud",
    icon: "sun",
    tone: "mid",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/05-pink-cloud.mp4",
    posterUrl: "/templates/video/05-pink-cloud.jpg",
    title: { ru: "Розовые облака в кадре", en: "Pink cloud burst" },
    lead: { ru: "Вирусный VFX-эффект за спиной героя", en: "Viral pastel cloud burst behind subject" },
    prompt: {
      ru: "Вирусный вертикальный ролик на подземной парковке: блондинка в кожаной куртке и солнцезащитных очках уверенно стоит в полный рост рядом с синим мотоциклом, пока за её спиной эффектно распускаются объёмные пушистые пастельно-розовые облака дыма, контрастный городской свет",
      en: "Viral vertical clip in an urban parking garage: a blonde woman in a leather racing jacket and sunglasses stands confidently next to a blue motorcycle as voluminous fluffy pastel-pink smoke clouds bloom dramatically behind her, crisp urban lighting",
    },
  },
  {
    id: "coffee-pose",
    icon: "city",
    tone: "light",
    aspect: "9:16",
    duration: 5,
    videoUrl: "/templates/video/06-coffee-pose.mp4",
    posterUrl: "/templates/video/06-coffee-pose.jpg",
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
    posterUrl: "/templates/video/07-golden-halo.jpg",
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
    posterUrl: "/templates/video/08-street-timelapse.jpg",
    title: { ru: "Селфи-таймлапс на улице", en: "Street selfie timelapse" },
    lead: { ru: "Чёткий портрет на фоне спешащего города", en: "Sharp portrait amid fast-moving crowd" },
    prompt: {
      ru: "Трендовый селфи-таймлапс сверху на европейской брусчатой улице: девушка в коричневой кожаной куртке и узких солнцезащитных очках спокойно и чётко смотрит в камеру, пока вокруг неё в динамичном ускоренном размытии проносятся прохожие и ритм города, живой естественный свет",
      en: "Trendy top-down selfie timelapse on a European cobblestone street: a brunette woman in a brown leather jacket and slim sunglasses looks calmly and sharply into the camera while blurred passersby rush past in accelerated motion, natural daylight",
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
