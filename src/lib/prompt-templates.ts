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
